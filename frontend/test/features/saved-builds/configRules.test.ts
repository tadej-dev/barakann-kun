import {describe, expect, it} from "vitest"

import {
    MAX_BUILD_NAME_LENGTH,
    MAX_CONFIGS,
    MAX_ORDER_ITEMS,
    MAX_ORDER_KEY_LENGTH,
    configItemKey,
    normalizeBuildName,
    normalizeBuildParts,
    normalizeConfigOrder,
    normalizeConfigs,
} from "@/features/saved-builds/configRules"

// 構成名・構成一覧・パーツ一覧・表示順の正規化ルールを検証
describe("configRules", () => {
    // 構成IDから表示順キーへの変換を検証
    it("configItemKeyがconfig接頭辞付きキーを返す", () => {
        expect(configItemKey("abc")).toBe("config:abc")
    })

    // 構成名のトリム・空文字拒否・50文字上限を検証
    it("normalizeBuildNameが空白除去と1〜50文字境界を判定", () => {
        expect(normalizeBuildName("  ヒルクライム用  ")).toBe("ヒルクライム用")
        expect(normalizeBuildName("   ")).toBeNull()
        expect(normalizeBuildName("あ".repeat(MAX_BUILD_NAME_LENGTH))).toBe(
            "あ".repeat(MAX_BUILD_NAME_LENGTH),
        )
        expect(normalizeBuildName("あ".repeat(MAX_BUILD_NAME_LENGTH + 1))).toBeNull()
    })

    // パーツ一覧の非配列・不正要素・重複スロット・100件上限を検証
    it("normalizeBuildPartsが不正項目と重複スロットを除外し100件上限で打ち切る", () => {
        expect(normalizeBuildParts("invalid")).toEqual([])

        const validParts = [
            {slotKey: " frame ", partId: 1, price: 100000, weight: 800},
            {slotKey: "frame", partId: 2, price: 200000, weight: 900},
            {slotKey: "INVALID", partId: 3, price: 1000, weight: 100},
            {slotKey: "tire:front", partId: 0, price: 5000, weight: 250},
            {slotKey: "tire:rear", partId: 4, price: -1, weight: 250},
            null,
        ]
        expect(normalizeBuildParts(validParts)).toEqual([
            {slotKey: "frame", partId: 1, price: 100000, weight: 800},
        ])

        const overLimit = Array.from({length: 105}, (_, index) => ({
            slotKey: `slot_${index}`,
            partId: index + 1,
            price: 100,
            weight: 10,
        }))
        expect(normalizeBuildParts(overLimit)).toHaveLength(100)
    })

    // 構成一覧の重複ID・不正ID・不正名前・20件上限を検証
    it("normalizeConfigsが不正構成と重複IDを除外し20件上限で打ち切る", () => {
        expect(normalizeConfigs(null)).toEqual([])

        const validId = "11111111-1111-4111-8111-111111111111"
        const configs = [
            {id: validId, name: "  構成A ", parts: []},
            {id: validId, name: "重複ID", parts: []},
            {id: "", name: "空ID", parts: []},
            {id: "22222222-2222-4222-8222-222222222222", name: "   ", parts: []},
        ]
        expect(normalizeConfigs(configs)).toEqual([
            {id: validId, name: "構成A", parts: []},
        ])

        const manyConfigs = Array.from({length: MAX_CONFIGS + 5}, (_, index) => ({
            id: `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`,
            name: `構成${index}`,
            parts: [],
        }))
        expect(normalizeConfigs(manyConfigs)).toHaveLength(MAX_CONFIGS)
    })

    // 表示順の非配列・空白・重複・文字数上限・件数上限を検証
    it("normalizeConfigOrderが不正キーと重複を除外し上限で打ち切る", () => {
        expect(normalizeConfigOrder(123)).toEqual([])

        const result = normalizeConfigOrder([
            " config:1 ",
            "config:1",
            "",
            "   ",
            "a".repeat(MAX_ORDER_KEY_LENGTH + 1),
            42,
            "config:2",
        ])
        expect(result).toEqual(["config:1", "config:2"])

        const manyKeys = Array.from(
            {length: MAX_ORDER_ITEMS + 3},
            (_, index) => `config:${index}`,
        )
        expect(normalizeConfigOrder(manyKeys)).toHaveLength(MAX_ORDER_ITEMS)
    })
})
