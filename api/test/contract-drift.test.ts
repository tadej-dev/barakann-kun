import {readFileSync} from "node:fs"

import {describe, expect, it} from "vitest"

import {EQUALITY_RULES} from "../../shared/part-compatibility-core"
// @ts-expect-error 監査スクリプト(.mjs)は型定義ファイルを持たないため
import {CATEGORY_SPEC_KEYS} from "../scripts/audit-master-data.mjs"
import {MAX_DISPLAY_NAME_LENGTH} from "../src/auth/display-name"
import {MAX_SAVED_BUILDS_PER_USER} from "../src/db/saved-build-repository"
import {parseConfigOrderPayload} from "../src/schemas/config-order"
import {parseCreateSavedBuildPayload} from "../src/schemas/saved-builds"

// 指定したフロントエンドファイルから数値定数の定義値を読み取る
function readNumericConstant(relativePath: string, constantName: string): number {
    const content = readFileSync(new URL(relativePath, import.meta.url), "utf8")
    const match = content.match(
        new RegExp(`export\\s+const\\s+${constantName}\\s*=\\s*(\\d+)`),
    )

    // 定数定義が見つからない場合は契約ずれ検知のため例外で落とす
    if (!match?.[1]) {
        throw new Error(`${relativePath} に定数 ${constantName} が見つかりません`)
    }

    return Number(match[1])
}

// APIとFrontendの定数・上限・規格キー定義の乖離を検知
describe("APIとFrontendの契約・規格キー整合性", () => {
    // 保存構成上限・表示名上限・構成名上限・表示順上限がAPIとFrontendで一致することを検証
    it("上限値定数がAPIとFrontendで一致している", () => {
        const frontendMaxSavedBuilds = readNumericConstant(
            "../../frontend/src/api/savedBuilds.ts",
            "MAX_SAVED_BUILDS",
        )
        const frontendMaxDisplayName = readNumericConstant(
            "../../frontend/src/features/auth/DisplayNameDialog.tsx",
            "MAX_DISPLAY_NAME_LENGTH",
        )
        const frontendMaxBuildName = readNumericConstant(
            "../../frontend/src/features/saved-builds/configRules.ts",
            "MAX_BUILD_NAME_LENGTH",
        )
        const frontendMaxConfigName = readNumericConstant(
            "../../frontend/src/features/simulator/useConfigListController.ts",
            "MAX_CONFIG_NAME_LENGTH",
        )
        const frontendMaxOrderItems = readNumericConstant(
            "../../frontend/src/api/configOrder.ts",
            "MAX_CONFIG_ORDER_ITEMS",
        )
        const frontendMaxOrderItemLength = readNumericConstant(
            "../../frontend/src/api/configOrder.ts",
            "MAX_CONFIG_ORDER_ITEM_LENGTH",
        )

        expect(frontendMaxSavedBuilds).toBe(MAX_SAVED_BUILDS_PER_USER)
        expect(frontendMaxDisplayName).toBe(MAX_DISPLAY_NAME_LENGTH)
        expect(frontendMaxBuildName).toBe(50)
        expect(frontendMaxConfigName).toBe(frontendMaxBuildName)

        // APIスキーマがフロントエンドの上限値ちょうどを受理し、+1を拒否することを確認
        expect(
            parseCreateSavedBuildPayload({
                name: "あ".repeat(frontendMaxBuildName),
                parts: [],
            }).success,
        ).toBe(true)
        expect(
            parseCreateSavedBuildPayload({
                name: "あ".repeat(frontendMaxBuildName + 1),
                parts: [],
            }).success,
        ).toBe(false)

        const maxItems = Array.from(
            {length: frontendMaxOrderItems},
            (_, index) => `saved:${index}`,
        )
        expect(parseConfigOrderPayload({items: maxItems}).success).toBe(true)
        expect(
            parseConfigOrderPayload({items: [...maxItems, "saved:overflow"]}).success,
        ).toBe(false)
        expect(
            parseConfigOrderPayload({
                items: ["a".repeat(frontendMaxOrderItemLength)],
            }).success,
        ).toBe(true)
        expect(
            parseConfigOrderPayload({
                items: ["a".repeat(frontendMaxOrderItemLength + 1)],
            }).success,
        ).toBe(false)
    })

    // 適合判定コアのEQUALITY_RULESが参照する規格キーが監査スクリプトの許可キー一覧に存在することを検証
    it("shared適合判定ルールの規格キーがaudit-master-dataのカテゴリー定義に揃っている", () => {
        const specKeysMap = CATEGORY_SPEC_KEYS as Map<string, Set<string>>
        const missingEntries: string[] = []

        for (const rule of EQUALITY_RULES) {
            for (const category of rule.categories) {
                const allowedKeys = specKeysMap.get(category)

                // カテゴリー定義または規格キーが監査一覧から抜けていれば記録
                if (!allowedKeys || !allowedKeys.has(rule.specificationKey)) {
                    missingEntries.push(`${category}.${rule.specificationKey}`)
                }
            }
        }

        expect(missingEntries).toEqual([])
    })
})
