import {getAuthUser} from "@hono/auth-js"
import type {Context} from "hono"

import type {AppEnv} from "../app-env"
import {
    parseCsrfToken,
    verifyCsrfToken,
} from "../auth/csrf"

// 公開カタログ用のキャッシュ指示（1時間鮮度・24時間再検証猶予）
export const PUBLIC_CATALOG_CACHE_CONTROL =
    "public, max-age=3600, stale-while-revalidate=86400"
export const NO_STORE_CACHE_CONTROL = "no-store" // ユーザー固有・認証API用のキャッシュ禁止指示
export const MAX_JSON_BODY_BYTES = 64 * 1024 // 変更系JSON本文の最大サイズ（64 KB）

// 認証・CSRFを使うAPIルートで共通利用するContext型
export type ApiRouteContext = Context<AppEnv>

// JSONリクエスト本文の読み取り結果（成功時は解析値、上限超過時はtoo_large）
export type ReadJsonResult =
    | {ok: true; value: unknown}
    | {ok: false; reason: "too_large"}

// 未ログイン状態の共通応答
export function unauthenticated(context: ApiRouteContext) {
    return context.json(
        {
            error: {
                code: "UNAUTHENTICATED",
                message: "ログインが必要です",
            },
        },
        401,
    )
}

// 変更系APIのCSRF検証エラー応答
export function invalidCsrf(context: ApiRouteContext) {
    return context.json(
        {
            error: {
                code: "INVALID_CSRF_TOKEN",
                message: "不正なリクエストです。ページを再読み込みして再試行してください",
            },
        },
        403,
    )
}

// リクエスト本文のサイズ上限超過エラー応答
export function payloadTooLarge(context: ApiRouteContext) {
    return context.json(
        {
            error: {
                code: "PAYLOAD_TOO_LARGE",
                message: "リクエストのサイズが大きすぎます",
            },
        },
        413,
    )
}

// 複数チャンクのバイト列を1つのUint8Arrayへ連結
function concatBytes(chunks: Uint8Array[], totalBytes: number): Uint8Array {
    const combined = new Uint8Array(totalBytes) // 連結後のバイト列
    let offset = 0 // 書き込み開始位置

    for (const chunk of chunks) {
        combined.set(chunk, offset)
        offset += chunk.byteLength
    }

    return combined
}

// 上限サイズ以内でリクエストJSONを読み取り、本文不正はnullへ統一
export async function readJson(
    context: ApiRouteContext,
): Promise<ReadJsonResult> {
    // Content-Lengthヘッダーの値（未指定はundefined）
    const contentLengthHeader = context.req.header("content-length")

    // 事前宣言されたサイズだけで上限を超えている場合は本文を読まずに拒否
    if (contentLengthHeader !== undefined) {
        const declaredLength = Number(contentLengthHeader)

        // 数値として解釈でき上限を超過している場合は早期拒否
        if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
            return {ok: false, reason: "too_large"}
        }
    }

    const bodyStream = context.req.raw.body

    // 本文ストリームが無い場合は空本文として扱う
    if (!bodyStream) {
        return {ok: true, value: null}
    }

    const reader = bodyStream.getReader()
    const chunks: Uint8Array[] = [] // 読み込んだバイト列の断片
    let totalBytes = 0 // 累積読み込みバイト数

    try {
        while (true) {
            const {done, value} = await reader.read()

            // 末尾に到達したら読み込みを終了
            if (done) {
                break
            }

            totalBytes += value.byteLength

            // Content-Length未指定・偽装時でも上限超過時点で読み込みを打ち切る
            if (totalBytes > MAX_JSON_BODY_BYTES) {
                // 上限超過確定後のストリーム破棄失敗で413判定を失わないよう独立して処理
                await reader.cancel().catch(() => undefined)
                return {ok: false, reason: "too_large"}
            }

            chunks.push(value)
        }
    } catch {
        // 読み取り途中で切断された不正本文も従来どおりnullへ揃える
        return {ok: true, value: null}
    } finally {
        reader.releaseLock()
    }

    // 空本文は不正JSONと同様にnullへ揃える
    if (totalBytes === 0) {
        return {ok: true, value: null}
    }

    try {
        const text = new TextDecoder().decode(concatBytes(chunks, totalBytes))

        return {ok: true, value: JSON.parse(text) as unknown}
    } catch {
        // 空本文や不正JSONは呼び出し元のスキーマ検証で処理できる形へ揃える
        return {ok: true, value: null}
    }
}

// 現在のセッションからアプリ内ユーザーIDを取得
export async function getUserId(
    context: ApiRouteContext,
): Promise<string | null> {
    // ユーザーIDはリクエスト本文ではなくAuth.jsのセッションから取得
    const authUser = await getAuthUser(context)

    return authUser?.user?.id ?? null
}

// 変更系APIが受け付ける本文のContent-Typeか判定
// application/json以外(form-urlencoded・multipart/form-data・text/plain)はクロスサイトの<form>から送信できるため受け付けない
export function isJsonContentType(contentType: string | null): boolean {
    // パラメータ（charset等）を除いたメディアタイプ本体
    const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase()

    return mediaType === "application/json"
}

// 本文のCSRFトークンとAuth.jsのCookieを照合
export async function hasValidCsrfToken(
    context: ApiRouteContext,
    payload: unknown,
): Promise<boolean> {
    // JSON以外の本文はCSRF検証を行わず失敗として返す
    if (!isJsonContentType(context.req.header("content-type") ?? null)) {
        return false
    }

    // 本文から取り出したCSRFトークン（未指定・文字列以外はnull）
    const csrfToken = parseCsrfToken(payload)

    // 本文にトークンがなければ暗号学的な検証を行わず失敗として返す
    return Boolean(
        csrfToken && await verifyCsrfToken(
            context.req.raw,
            context.env.AUTH_SECRET,
            csrfToken,
        ),
    )
}
