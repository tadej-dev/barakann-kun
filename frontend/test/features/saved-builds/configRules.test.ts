import {describe, expect, it} from "vitest"

import {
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
        // API仕様(1〜50文字)の境界値を明示リテラルで固定
        expect(normalizeBuildName("あ".repeat(50))).toBe("あ".repeat(50))
        expect(normalizeBuildName("あ".repeat(51))).toBeNull()
        // サロゲートペアもサーバーと同じコードポイント単位で50/51文字を判定
        expect(normalizeBuildName(`  ${"🚲".repeat(50)}  `)).toBe("🚲".repeat(50))
        expect(normalizeBuildName("🚲".repeat(51))).toBeNull()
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

        // API仕様(最大20件)の境界値を明示リテラルで固定
        const manyConfigs = Array.from({length: 21}, (_, index) => ({
            id: `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`,
            name: `構成${index}`,
            parts: [],
        }))
        expect(normalizeConfigs(manyConfigs)).toHaveLength(20)
    })

    // 表示順の非配列・空白・重複・文字数上限・件数上限を検証
    it("normalizeConfigOrderが不正キーと重複を除外し上限で打ち切る", () => {
        expect(normalizeConfigOrder(123)).toEqual([])

        // API仕様(キー長最大200文字・件数最大20件)の境界値を明示リテラルで固定
        const maxLengthKey = "a".repeat(200)
        const result = normalizeConfigOrder([
            " config:1 ",
            "config:1",
            "",
            "   ",
            maxLengthKey,
            "a".repeat(201),
            42,
            "config:2",
        ])
        expect(result).toEqual(["config:1", maxLengthKey, "config:2"])

        const manyKeys = Array.from(
            {length: 21},
            (_, index) => `config:${index}`,
        )
        expect(normalizeConfigOrder(manyKeys)).toHaveLength(20)
    })
})
