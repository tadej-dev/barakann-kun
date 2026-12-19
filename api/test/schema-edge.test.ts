import {describe, expect, it} from "vitest"

import {normalizeDisplayName} from "../src/auth/display-name"
import {parseConfigOrderPayload} from "../src/schemas/config-order"
import {parseCategory, parsePartIds} from "../src/schemas/parts"
import {
    parseCreateSavedBuildPayload,
    parseDeleteSavedBuildPayload,
    parseRenameSavedBuildPayload,
    parseSavedBuildId,
    parseUpdateSavedBuildPayload,
} from "../src/schemas/saved-builds"

// 固定シードから0以上1未満の疑似乱数を返す生成器を作成
function createSeededRandom(initialSeed: number): () => number {
    let state = initialSeed >>> 0 // Mulberry32の内部状態（32ビット符号なし整数）

    // 0以上1未満の疑似乱数を生成
    return () => {
        state = (state + 0x6d2b79f5) >>> 0
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed

        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
    }
}

// 0以上max未満の疑似乱数整数を生成
function randomInt(nextRandom: () => number, max: number): number {
    return Math.floor(nextRandom() * max)
}

// ファズ入力に混ぜる特殊文字列プール（制御文字・結合文字・サロゲートペア・予約キーを含む）
const FUZZ_STRING_SAMPLES = [
    "",
    "   ",
    "\n\t\r",
    "\u0000",
    "frame\u0000key",
    "line1\nline2",
    "e\u0301".repeat(26),
    "🚴".repeat(51),
    "🚴".repeat(101),
    "a".repeat(101),
    "a".repeat(201),
    "1",
    "0",
    "-1",
    "9007199254740992",
    "__proto__",
    "constructor",
    "toString",
    "11111111-1111-4111-8111-111111111111",
    "frame:front",
    "Frame",
]

// ファズ入力に混ぜる特殊数値プール（境界・小数・非有限値を含む）
const FUZZ_NUMBER_SAMPLES = [
    0,
    -0,
    1,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MIN_SAFE_INTEGER,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
]

// 決定的な乱数生成器から任意のJSON相当値を再帰的に生成
function generateRandomJsonValue(
    nextRandom: () => number,
    depth = 0,
): unknown {
    // 深い再帰を防ぐため一定深度ではプリミティブ値のみ生成
    const maxKind = depth >= 3 ? 6 : 9
    const kind = randomInt(nextRandom, maxKind)

    // null値を生成
    if (kind === 0) {
        return null
    }

    // undefined値を生成
    if (kind === 1) {
        return undefined
    }

    // 真偽値を生成
    if (kind === 2) {
        return nextRandom() < 0.5
    }

    // 境界・異常数値または乱数値を生成
    if (kind === 3) {
        // 半分の確率で境界・異常数値プールから選択
        if (nextRandom() < 0.5) {
            return FUZZ_NUMBER_SAMPLES[randomInt(nextRandom, FUZZ_NUMBER_SAMPLES.length)]
        }

        return (nextRandom() - 0.5) * 100_000
    }

    // 制御文字や絵文字を含む文字列を生成
    if (kind === 4 || kind === 5) {
        return FUZZ_STRING_SAMPLES[randomInt(nextRandom, FUZZ_STRING_SAMPLES.length)]
    }

    // 任意要素の配列を生成
    if (kind === 6) {
        const length = randomInt(nextRandom, 6)
        const array: unknown[] = []

        for (let index = 0; index < length; index += 1) {
            array.push(generateRandomJsonValue(nextRandom, depth + 1))
        }

        return array
    }

    // 保存構成・並び順・表示名のキーを混ぜたオブジェクトを生成
    if (kind === 7) {
        return {
            name: generateRandomJsonValue(nextRandom, depth + 1),
            version: generateRandomJsonValue(nextRandom, depth + 1),
            parts: generateRandomJsonValue(nextRandom, depth + 1),
            items: generateRandomJsonValue(nextRandom, depth + 1),
            displayName: generateRandomJsonValue(nextRandom, depth + 1),
        }
    }

    // 任意キーのオブジェクトを生成（nullプロトタイプで予約キー衝突を避ける）
    const keyCount = randomInt(nextRandom, 5)
    const record: Record<string, unknown> = Object.create(null)

    for (let index = 0; index < keyCount; index += 1) {
        const key =
            FUZZ_STRING_SAMPLES[randomInt(nextRandom, FUZZ_STRING_SAMPLES.length)]!
        record[key] = generateRandomJsonValue(nextRandom, depth + 1)
    }

    return record
}

// 保存構成APIスキーマの型不正・境界値・制御文字・絵文字・結合文字を検証
describe("saved-builds schema edge cases", () => {
    // versionの小数・文字列・安全整数超過・0・負数を拒否し正の安全整数のみ許可
    it("versionは正の安全な整数のみ許可し小数・文字列・安全整数超過・0・負数を拒否", () => {
        const invalidVersions: unknown[] = [
            1.5,
            "1",
            Number.MAX_SAFE_INTEGER + 1,
            0,
            -1,
            Number.NaN,
            Number.POSITIVE_INFINITY,
            null,
            {},
        ]

        for (const version of invalidVersions) {
            expect(
                parseUpdateSavedBuildPayload({
                    name: "構成A",
                    version,
                    parts: [{slotKey: "frame", partId: 1}],
                }).success,
            ).toBe(false)
            expect(
                parseRenameSavedBuildPayload({
                    name: "構成A",
                    version,
                }).success,
            ).toBe(false)
            expect(parseDeleteSavedBuildPayload({version}).success).toBe(false)
        }

        for (const validVersion of [1, Number.MAX_SAFE_INTEGER]) {
            expect(
                parseUpdateSavedBuildPayload({
                    name: "構成A",
                    version: validVersion,
                    parts: [{slotKey: "frame", partId: 1}],
                }).success,
            ).toBe(true)
            expect(
                parseRenameSavedBuildPayload({
                    name: "構成A",
                    version: validVersion,
                }).success,
            ).toBe(true)
            expect(parseDeleteSavedBuildPayload({version: validVersion}).success).toBe(true)
        }
    })

    // partIdの0・負数・小数・文字列・安全整数超過を拒否し正の安全整数のみ許可
    it("partIdは正の安全な整数のみ許可し0・負数・小数・文字列・安全整数超過を拒否", () => {
        const invalidPartIds: unknown[] = [
            0,
            -1,
            1.5,
            "1",
            Number.MAX_SAFE_INTEGER + 1,
            Number.NaN,
            null,
        ]

        for (const partId of invalidPartIds) {
            expect(
                parseCreateSavedBuildPayload({
                    name: "構成A",
                    parts: [{slotKey: "frame", partId}],
                }).success,
            ).toBe(false)
            expect(
                parseUpdateSavedBuildPayload({
                    name: "構成A",
                    version: 1,
                    parts: [{slotKey: "frame", partId}],
                }).success,
            ).toBe(false)
        }

        for (const validPartId of [1, Number.MAX_SAFE_INTEGER]) {
            expect(
                parseCreateSavedBuildPayload({
                    name: "構成A",
                    parts: [{slotKey: "frame", partId: validPartId}],
                }).success,
            ).toBe(true)
        }
    })

    // slotKeyの長さ境界（100文字/101文字）と許可外文字種（大文字・空白・制御文字）を検証
    it("slotKeyの100文字境界と大文字・空白・制御文字の拒否を検証", () => {
        const valid100 = `a${"b".repeat(99)}` // ちょうど100文字のslotKey
        const invalid101 = `a${"b".repeat(100)}` // 上限を1文字超過したslotKey
        const valid100WithSuffix = `${"a".repeat(94)}:front` // 接尾辞込みで100文字のslotKey
        const invalid101WithSuffix = `${"a".repeat(95)}:front` // 接尾辞込みで101文字のslotKey

        expect(
            parseCreateSavedBuildPayload({
                name: "構成A",
                parts: [{slotKey: valid100, partId: 1}],
            }).success,
        ).toBe(true)
        expect(
            parseCreateSavedBuildPayload({
                name: "構成A",
                parts: [{slotKey: valid100WithSuffix, partId: 1}],
            }).success,
        ).toBe(true)

        const invalidSlotKeys = [
            invalid101,
            invalid101WithSuffix,
            "Frame",
            "frame key",
            "frame\u0000",
            "frame\nkey",
            "frame\tkey",
            "1frame",
            "tire:left",
            "",
        ]

        for (const slotKey of invalidSlotKeys) {
            expect(
                parseCreateSavedBuildPayload({
                    name: "構成A",
                    parts: [{slotKey, partId: 1}],
                }).success,
            ).toBe(false)
        }
    })

    // nameの非文字列・制御文字・結合文字・絵文字のコードポイント境界（50/51）を検証
    it("nameの非文字列を拒否し制御文字・結合文字・絵文字の50/51文字境界を固定", () => {
        for (const invalidName of [123, null, {}, [], true, undefined, "\n", "\t\r "]) {
            expect(
                parseCreateSavedBuildPayload({
                    name: invalidName,
                    parts: [],
                }).success,
            ).toBe(false)
        }

        // NULや改行を含む非空文字列は現行スキーマの文字数判定で例外なく受理されることを固定
        expect(
            parseCreateSavedBuildPayload({
                name: "\u0000",
                parts: [],
            }).success,
        ).toBe(true)
        expect(
            parseCreateSavedBuildPayload({
                name: "構成\n名",
                parts: [],
            }).success,
        ).toBe(true)

        // 結合文字（基底文字+結合アクセント=2コードポイント）はArray.from基準で50/51境界を判定
        const combining50 = "e\u0301".repeat(25)
        const combining51 = `${combining50}a`
        expect(
            parseCreateSavedBuildPayload({name: combining50, parts: []}).success,
        ).toBe(true)
        expect(
            parseCreateSavedBuildPayload({name: combining51, parts: []}).success,
        ).toBe(false)

        // 絵文字（サロゲートペア=1コードポイント）は50文字まで許可し51文字を拒否
        const emoji50 = "🚴".repeat(50)
        const emoji51 = "🚴".repeat(51)
        expect(
            parseCreateSavedBuildPayload({name: emoji50, parts: []}).success,
        ).toBe(true)
        expect(
            parseCreateSavedBuildPayload({name: emoji51, parts: []}).success,
        ).toBe(false)
    })
})

// 表示名正規化と並び順・パーツクエリスキーマの境界・異常値を検証
describe("display-name, config-order, and parts schema edge cases", () => {
    // 表示名の非文字列・空白のみ・絵文字と結合文字の100/101コードポイント境界を検証
    it("normalizeDisplayNameは非文字列・空文字・101文字超をnullにし境界文字数を守る", () => {
        for (const invalidName of [123, null, {}, [], true, undefined, "\n", " \t\r "]) {
            expect(normalizeDisplayName(invalidName)).toBeNull()
        }

        // NULや途中改行を含む非空文字列はトリム後に例外なく返却されることを固定
        expect(normalizeDisplayName("\u0000")).toBe("\u0000")
        expect(normalizeDisplayName("表示\n名")).toBe("表示\n名")

        // 結合文字は100コードポイントまで許可し101コードポイントをnullにする
        const combining100 = "e\u0301".repeat(50)
        expect(normalizeDisplayName(combining100)).toBe(combining100)
        expect(normalizeDisplayName(`${combining100}a`)).toBeNull()

        // 絵文字は100コードポイントまで許可し101コードポイントをnullにする
        const emoji100 = "🚴".repeat(100)
        expect(normalizeDisplayName(emoji100)).toBe(emoji100)
        expect(normalizeDisplayName("🚴".repeat(101))).toBeNull()
    })

    // 並び順スキーマの件数境界（1〜20）・文字数境界（200/201）・トリム後重複を検証
    it("parseConfigOrderPayloadは件数・文字数境界とトリム後重複・非文字列要素を検証", () => {
        expect(parseConfigOrderPayload({items: []}).success).toBe(false)
        expect(
            parseConfigOrderPayload({
                items: Array.from({length: 20}, (_, index) => `config:${index + 1}`),
            }).success,
        ).toBe(true)
        expect(
            parseConfigOrderPayload({
                items: Array.from({length: 21}, (_, index) => `config:${index + 1}`),
            }).success,
        ).toBe(false)
        expect(
            parseConfigOrderPayload({items: ["a".repeat(200)]}).success,
        ).toBe(true)
        expect(
            parseConfigOrderPayload({items: ["a".repeat(201)]}).success,
        ).toBe(false)
        expect(
            parseConfigOrderPayload({items: ["config:1", " config:1 "]}).success,
        ).toBe(false)
        expect(parseConfigOrderPayload({items: [123]}).success).toBe(false)
    })

    // パーツクエリの安全整数超過・先頭ゼロ・制御文字を拒否
    it("parseCategoryとparsePartIdsは制御文字・先頭ゼロ・安全整数超過を拒否", () => {
        expect(parseCategory("frame\u0000").success).toBe(false)
        expect(parseCategory("Frame").success).toBe(false)
        expect(parsePartIds(["01"]).success).toBe(false)
        expect(parsePartIds(["0"]).success).toBe(false)
        expect(parsePartIds(["9007199254740992"]).success).toBe(false)
        expect(parsePartIds(["9007199254740991"]).success).toBe(true)
    })
})

// 固定シードのランダムJSON入力に対する全APIスキーマの不変条件（例外非送出）を検証
describe("deterministic random JSON fuzzing invariant", () => {
    // 600件の任意JSON相当値で全APIスキーマのsafeParse・正規化が未捕捉例外を投げないことを保証
    it("固定シードの600件の任意JSON入力で全APIスキーマが未捕捉例外を投げない", () => {
        const nextRandom = createSeededRandom(0x5eed1234)
        const totalSamples = 600 // ファズ検証の試行回数

        for (let index = 0; index < totalSamples; index += 1) {
            const sample = generateRandomJsonValue(nextRandom)

            expect(typeof parseCreateSavedBuildPayload(sample).success).toBe("boolean")
            expect(typeof parseUpdateSavedBuildPayload(sample).success).toBe("boolean")
            expect(typeof parseRenameSavedBuildPayload(sample).success).toBe("boolean")
            expect(typeof parseDeleteSavedBuildPayload(sample).success).toBe("boolean")
            expect(typeof parseConfigOrderPayload(sample).success).toBe("boolean")
            expect(
                typeof parseSavedBuildId(sample as unknown as string).success,
            ).toBe("boolean")
            expect(
                typeof parseCategory(sample as unknown as string | undefined).success,
            ).toBe("boolean")
            expect(
                typeof parsePartIds(sample as unknown as string[] | undefined).success,
            ).toBe("boolean")

            const normalizedDisplayName = normalizeDisplayName(sample)
            expect(
                normalizedDisplayName === null ||
                    typeof normalizedDisplayName === "string",
            ).toBe(true)
        }
    })
})
