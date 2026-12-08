import {describe, expect, it} from "vitest"

import {CatalogResponseError, readCatalogJson} from "@/api/catalogResponse"
import {
    isNonNegativeFiniteNumber,
    isNonNegativeSafeInteger,
    isOptionalNullableSafeInteger,
    isOptionalNullableString,
    isPartSlotKey,
    isPositiveSafeInteger,
    isRecord,
} from "@/api/responseValidation"

// APIレスポンス検証ヘルパーの正常系・境界値・不正値を検証
describe("responseValidation", () => {
    // プレーンオブジェクト判定でnullや配列を除外することを検証
    it("isRecordがオブジェクトのみ受理しnull・配列・プリミティブを拒否", () => {
        expect(isRecord({a: 1})).toBe(true)
        expect(isRecord(null)).toBe(false)
        expect(isRecord([])).toBe(false)
        expect(isRecord("text")).toBe(false)
    })

    // 正の安全整数・非負の安全整数・非負有限数の境界値を検証
    it("数値検証ヘルパーが境界値とNaN・Infinity・小数を正しく判定", () => {
        expect(isPositiveSafeInteger(1)).toBe(true)
        expect(isPositiveSafeInteger(0)).toBe(false)
        expect(isPositiveSafeInteger(1.5)).toBe(false)
        expect(isPositiveSafeInteger(Number.MAX_SAFE_INTEGER + 1)).toBe(false)

        expect(isNonNegativeSafeInteger(0)).toBe(true)
        expect(isNonNegativeSafeInteger(-1)).toBe(false)
        expect(isNonNegativeSafeInteger(0.5)).toBe(false)

        expect(isNonNegativeFiniteNumber(0)).toBe(true)
        expect(isNonNegativeFiniteNumber(12.5)).toBe(true)
        expect(isNonNegativeFiniteNumber(-0.1)).toBe(false)
        expect(isNonNegativeFiniteNumber(Number.NaN)).toBe(false)
        expect(isNonNegativeFiniteNumber(Number.POSITIVE_INFINITY)).toBe(false)
    })

    // 省略・null許容の文字列と整数の型ガードを検証
    it("省略・null許容ヘルパーが型違いと負数を拒否", () => {
        expect(isOptionalNullableString(undefined)).toBe(true)
        expect(isOptionalNullableString(null)).toBe(true)
        expect(isOptionalNullableString("ok")).toBe(true)
        expect(isOptionalNullableString(123)).toBe(false)

        expect(isOptionalNullableSafeInteger(undefined)).toBe(true)
        expect(isOptionalNullableSafeInteger(null)).toBe(true)
        expect(isOptionalNullableSafeInteger(2026)).toBe(true)
        expect(isOptionalNullableSafeInteger(-1)).toBe(false)
        expect(isOptionalNullableSafeInteger(2026.5)).toBe(false)
    })

    // スロットキー形式の正規表現と100文字上限を検証
    it("isPartSlotKeyが有効なスロット形式のみ受理し不正位置や超過長を拒否", () => {
        expect(isPartSlotKey("frame")).toBe(true)
        expect(isPartSlotKey("tire:front")).toBe(true)
        expect(isPartSlotKey("disc_rotor:rear")).toBe(true)
        expect(isPartSlotKey("a".repeat(100))).toBe(true)
        expect(isPartSlotKey("a".repeat(101))).toBe(false)
        expect(isPartSlotKey("tire:middle")).toBe(false)
        expect(isPartSlotKey("Frame")).toBe(false)
        expect(isPartSlotKey("")).toBe(false)
    })

    // JSONでないHTTP成功レスポンスでCatalogResponseErrorを送出することを検証
    it("readCatalogJsonが非JSONレスポンスでCatalogResponseErrorを送出", async () => {
        const validResponse = new Response(JSON.stringify({ok: true}), {
            status: 200,
            headers: {"content-type": "application/json"},
        })
        expect(await readCatalogJson(validResponse, "解析失敗")).toEqual({
            ok: true,
        })

        const htmlResponse = new Response("<html>error</html>", {status: 200})
        await expect(readCatalogJson(htmlResponse, "解析失敗")).rejects.toThrow(
            CatalogResponseError,
        )
    })
})
