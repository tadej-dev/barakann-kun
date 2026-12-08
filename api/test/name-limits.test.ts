import {describe, expect, it} from "vitest"

import {
    MAX_DISPLAY_NAME_LENGTH,
    normalizeDisplayName,
} from "../src/auth/display-name"
import {parseConfigOrderPayload} from "../src/schemas/config-order"
import {parseCategory, parsePartIds} from "../src/schemas/parts"
import {
    parseCreateSavedBuildPayload,
    parseDeleteSavedBuildPayload,
    parseRenameSavedBuildPayload,
    parseSavedBuildId,
    parseUpdateSavedBuildPayload,
} from "../src/schemas/saved-builds"

// 境界値だけを対象に、50文字=受理 / 51文字=拒否を固定
const nameAtLimit = "あ".repeat(50)
const nameOverLimit = "あ".repeat(51)

// 構成名の文字数上限を境界値で確認
describe("構成名の文字数制限", () => {
    // 作成リクエストの構成名に50文字の上限が効いていることを確認
    it.each([
        ["50文字は受理", nameAtLimit, true],
        ["51文字は拒否", nameOverLimit, false],
    ])("追加構成: %s", (_label, name, expected) => {
        expect(parseCreateSavedBuildPayload({name, parts: []}).success)
            .toBe(expected)
    })

    // サロゲートペア文字もDBのLENGTH()と同じく1文字として数えることを確認
    it("サロゲートペア絵文字50文字は受理し51文字は拒否", () => {
        expect(
            parseCreateSavedBuildPayload({name: "🚲".repeat(50), parts: []}).success,
        ).toBe(true)
        expect(
            parseCreateSavedBuildPayload({name: "🚲".repeat(51), parts: []}).success,
        ).toBe(false)
    })
})

// APIスキーマ境界値の網羅検証（保存構成・表示順・パーツ検索・表示名）
describe("APIスキーマ境界値検証", () => {
    // 保存構成ID（UUID）・パーツ上限（100件）・重複スロット・バージョン境界を検証
    it("saved-buildsスキーマの全パーサで境界値と不正値を判定", () => {
        const validId = "11111111-1111-4111-8111-111111111111"
        expect(parseSavedBuildId(validId).success).toBe(true)
        expect(parseSavedBuildId("not-a-uuid").success).toBe(false)

        // スロット100件は受理し101件は拒否
        const parts100 = Array.from({length: 100}, (_, index) => ({
            slotKey: `slot_${index}`,
            partId: index + 1,
        }))
        const parts101 = [...parts100, {slotKey: "slot_100", partId: 101}]
        expect(
            parseCreateSavedBuildPayload({name: "境界", parts: parts100}).success,
        ).toBe(true)
        expect(
            parseCreateSavedBuildPayload({name: "超過", parts: parts101}).success,
        ).toBe(false)

        // 重複スロットや不正な位置接尾辞は拒否
        expect(
            parseCreateSavedBuildPayload({
                name: "重複",
                parts: [
                    {slotKey: "frame", partId: 1},
                    {slotKey: "frame", partId: 2},
                ],
            }).success,
        ).toBe(false)
        expect(
            parseCreateSavedBuildPayload({
                name: "不正位置",
                parts: [{slotKey: "tire:middle", partId: 1}],
            }).success,
        ).toBe(false)

        // 更新・名称変更・削除のversionは1以上の安全整数のみ受理
        expect(
            parseUpdateSavedBuildPayload({
                name: "更新",
                parts: [],
                version: 1,
            }).success,
        ).toBe(true)
        expect(
            parseUpdateSavedBuildPayload({
                name: "更新",
                parts: [],
                version: 0,
            }).success,
        ).toBe(false)
        expect(
            parseRenameSavedBuildPayload({name: "名称変更", version: 1}).success,
        ).toBe(true)
        expect(
            parseRenameSavedBuildPayload({name: "   ", version: 1}).success,
        ).toBe(false)
        expect(parseDeleteSavedBuildPayload({version: 1}).success).toBe(true)
        expect(parseDeleteSavedBuildPayload({version: -1}).success).toBe(false)
    })

    // 構成表示順の件数（1〜20件）・長さ（200文字）・重複禁止を検証
    it("config-orderスキーマの境界値と重複を判定", () => {
        const items20 = Array.from({length: 20}, (_, index) => `saved:${index}`)
        expect(parseConfigOrderPayload({items: items20}).success).toBe(true)
        expect(parseConfigOrderPayload({items: []}).success).toBe(false)
        expect(
            parseConfigOrderPayload({items: [...items20, "saved:20"]}).success,
        ).toBe(false)
        expect(
            parseConfigOrderPayload({items: ["saved:1", "saved:1"]}).success,
        ).toBe(false)
        expect(
            parseConfigOrderPayload({items: ["a".repeat(200)]}).success,
        ).toBe(true)
        expect(
            parseConfigOrderPayload({items: ["a".repeat(201)]}).success,
        ).toBe(false)
    })

    // パーツクエリのカテゴリー形式とID件数上限・重複除去を検証
    it("partsスキーマのカテゴリー形式とID上限・重複除去を判定", () => {
        expect(parseCategory("frame").success).toBe(true)
        expect(parseCategory("a".repeat(50)).success).toBe(true)
        expect(parseCategory("a".repeat(51)).success).toBe(false)
        expect(parseCategory("Frame").success).toBe(false)
        expect(parseCategory("1frame").success).toBe(false)

        const ids100 = Array.from({length: 100}, (_, index) => String(index + 1))
        expect(parsePartIds(ids100).success).toBe(true)
        expect(parsePartIds([...ids100, "101"]).success).toBe(false)
        expect(parsePartIds(["0"]).success).toBe(false)
        expect(parsePartIds(["1", "2", "1"])).toEqual({
            success: true,
            data: [1, 2],
        })
    })

    // 表示名のコードポイント数上限（100文字）とトリム動作を検証
    it("normalizeDisplayNameが100文字境界と空白のみ・非文字列を判定", () => {
        expect(normalizeDisplayName("🚲".repeat(MAX_DISPLAY_NAME_LENGTH))).toBe(
            "🚲".repeat(MAX_DISPLAY_NAME_LENGTH),
        )
        expect(
            normalizeDisplayName("🚲".repeat(MAX_DISPLAY_NAME_LENGTH + 1)),
        ).toBeNull()
        expect(normalizeDisplayName("   ")).toBeNull()
        expect(normalizeDisplayName(123)).toBeNull()
    })
})
