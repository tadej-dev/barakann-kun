import {Hono} from "hono"

import {
    getUserId,
    hasValidCsrfToken,
    invalidCsrf,
    payloadTooLarge,
    readJson,
    unauthenticated,
    type ApiRouteContext,
} from "./route-helpers"
import type {AppEnv} from "../app-env"
import {
    ConfigOrderMigrationRequiredError,
    InvalidConfigOrderError,
} from "../db/config-order-repository"
import {parseConfigOrderPayload} from "../schemas/config-order"

// 構成の表示順API
export const configOrderRoute = new Hono<AppEnv>()
// 構成表示順APIのContext型
type ConfigOrderContext = ApiRouteContext

// 表示順入力の形式エラー応答
function invalidPayload(context: ConfigOrderContext) {
    return context.json(
        {
            error: {
                code: "INVALID_CONFIG_ORDER",
                message: "構成の並び順が正しくありません",
            },
        },
        400,
    )
}

// 表示順スキーマ未適用時の503応答（内部DB構成はログのみへ記録）
function migrationRequired(context: ConfigOrderContext) {
    console.error("Config order schema is unavailable; D1 migration required")

    return context.json(
        {
            error: {
                code: "CONFIG_ORDER_MIGRATION_REQUIRED",
                message: "現在並び順の保存機能を利用できません。しばらくしてからもう一度お試しください",
            },
        },
        503,
    )
}

// ログインユーザーの現在の表示順を取得
configOrderRoute.get("/", async (context) => {
    // 表示順はユーザー固有データなのでセッションから所有者を取得
    const userId = await getUserId(context)

    // 未ログイン時の401応答
    if (!userId) {
        return unauthenticated(context)
    }

    // 保存済みの構成キー（config:<id>形式）を表示順どおりに保持する配列
    let items: string[]

    try {
        // 保存順と現在存在する構成の照合はRepositoryへ任せる
        items = await context.var.configOrderRepository.list(userId)
    } catch (error) {
        // マイグレーション未適用時の503案内応答
        if (error instanceof ConfigOrderMigrationRequiredError) {
            return migrationRequired(context)
        }

        throw error
    }

    return context.json({items})
})

// 表示順をユーザー所有の構成だけで置き換え
configOrderRoute.put("/", async (context) => {
    // 本文からユーザーIDを受け取らずセッションの所有者へ保存
    const userId = await getUserId(context)

    // 未ログイン時の401応答
    if (!userId) {
        return unauthenticated(context)
    }

    const body = await readJson(context)

    // 本文サイズが上限を超える場合の413応答
    if (!body.ok) {
        return payloadTooLarge(context)
    }

    const payload = body.value

    // 並び替えもサーバー状態を変更するためCSRF検証を行う
    if (!(await hasValidCsrfToken(context, payload))) {
        return invalidCsrf(context)
    }

    // 本文のitemsを件数・文字数・重複まで検証した結果
    const parsedPayload = parseConfigOrderPayload(payload)

    // 配列の件数や重複を確認してからRepositoryへ渡す
    if (!parsedPayload.success) {
        return invalidPayload(context)
    }

    try {
        // Repositoryで現在の所有構成と一致する完全な順列か再確認
        const items = await context.var.configOrderRepository.save(
            userId,
            parsedPayload.data.items,
        )

        return context.json({items})
    } catch (error) {
        // マイグレーション未適用時の503案内応答
        if (error instanceof ConfigOrderMigrationRequiredError) {
            return migrationRequired(context)
        }

        // 所有構成と一致しない並び順の場合の400応答
        if (error instanceof InvalidConfigOrderError) {
            return invalidPayload(context)
        }

        throw error
    }
})
