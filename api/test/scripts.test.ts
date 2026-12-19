import {describe, expect, it} from "vitest"

// @ts-expect-error 本番設定チェックスクリプト(.mjs)は型定義ファイルを持たないため
import {stripJsoncComments, validateProductionConfigText} from "../scripts/check-production-config.mjs"
// @ts-expect-error マスターデータ出力スクリプト(.mjs)は型定義ファイルを持たないため
import {filterOrphanRows, sqlValue} from "../scripts/export-master-data.mjs"
import {parseArgs, targetArgs} from "../scripts/hash-account-ids.mjs"

// アカウントIDハッシュ化スクリプトの引数解析と対象判定を検証
describe("hash-account-ids.mjs", () => {
    // 正常なオプション指定とwrangler向け引数の変換を検証
    it("有効なオプションを解析しwrangler引数を組み立てる", () => {
        expect(parseArgs([])).toEqual({
            remote: false,
            dryRun: false,
            persistTo: null,
        })
        expect(parseArgs(["--remote", "--dry-run"])).toEqual({
            remote: true,
            dryRun: true,
            persistTo: null,
        })
        expect(parseArgs(["--persist-to", "/tmp/test-d1"])).toEqual({
            remote: false,
            dryRun: false,
            persistTo: "/tmp/test-d1",
        })

        expect(targetArgs({remote: false, dryRun: false, persistTo: null})).toEqual([
            "--local",
        ])
        expect(targetArgs({remote: true, dryRun: false, persistTo: null})).toEqual([
            "--remote",
        ])
        expect(
            targetArgs({remote: false, dryRun: false, persistTo: "/tmp/test-d1"}),
        ).toEqual(["--local", "--persist-to", "/tmp/test-d1"])
    })

    // --persist-toの値欠落で既定ローカルDBを誤って対象にしないことを検証
    it("--persist-toの値欠落・別オプション誤指定・同時指定・不明引数を拒否", () => {
        expect(() => parseArgs(["--persist-to"])).toThrow(
            "--persist-to にはディレクトリパスを指定してください。",
        )
        expect(() => parseArgs(["--persist-to", ""])).toThrow(
            "--persist-to にはディレクトリパスを指定してください。",
        )
        expect(() => parseArgs(["--persist-to", "--dry-run"])).toThrow(
            "--persist-to にはディレクトリパスを指定してください。",
        )
        expect(() =>
            parseArgs(["--remote", "--persist-to", "/tmp/test-d1"]),
        ).toThrow("--remote と --persist-to は同時に指定できません。")
        expect(() => parseArgs(["--unknown"])).toThrow("不明な引数です: --unknown")
    })
})

// 本番D1設定チェックスクリプトのJSONCコメント除去とUUID検証を確認
describe("check-production-config.mjs", () => {
    // 文字列リテラル内のURLは残しつつ行コメント・ブロックコメントを除去することを検証
    it("文字列リテラル内のスラッシュを壊さずJSONCコメントを除去", () => {
        const input = [
            "{",
            '  // "database_id": "11111111-1111-4111-8111-111111111111"',
            '  "url": "https://example.com/path/*keep*/",',
            '  /* "database_id": "22222222-2222-4222-8222-222222222222" */',
            '  "database_id": "00000000-0000-0000-0000-000000000000"',
            "}",
        ].join("\n")

        const stripped = stripJsoncComments(input)
        expect(stripped).toContain('"https://example.com/path/*keep*/"')
        expect(stripped).not.toContain("11111111-1111-4111-8111-111111111111")
        expect(stripped).not.toContain("22222222-2222-4222-8222-222222222222")
    })

    // コメント内のUUIDに騙されずプレースホルダ・不正UUID・有効UUIDを正しく判定することを検証
    it("コメント内UUIDを無視し有効な本番UUIDだけを通過させる", () => {
        const commentedValid = [
            "{",
            '  "d1_databases": [',
            "    {",
            '      // "database_id": "11111111-1111-4111-8111-111111111111"',
            '      "database_id": "00000000-0000-0000-0000-000000000000"',
            "    }",
            "  ]",
            "}",
        ].join("\n")
        expect(validateProductionConfigText(commentedValid).ok).toBe(false)

        const invalidUuid = JSON.stringify({
            d1_databases: [{database_id: "not-a-valid-uuid"}],
        })
        expect(validateProductionConfigText(invalidUuid).ok).toBe(false)

        const validConfig = JSON.stringify({
            d1_databases: [{database_id: "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab"}],
        })
        expect(validateProductionConfigText(validConfig)).toEqual({
            ok: true,
            databaseId: "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab",
            message: "本番D1設定を確認しました。",
        })
    })

    // 非JSON文字列や複数d1_databasesの2件目不正、有効なJSONC（コメント・末尾カンマ付き）を検証
    it("非JSON文字列と2件目以降の不正database_idを拒否し有効なJSONCを通過させる", () => {
        // UUIDを含んでいてもJSONとして解釈できない文字列は拒否
        const nonJsonWithUuid =
            'broken text "database_id": "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab"'
        expect(validateProductionConfigText(nonJsonWithUuid).ok).toBe(false)

        // d1_databasesが存在しないまたは空配列のJSONは拒否
        expect(
            validateProductionConfigText(
                '{"database_id": "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab"}',
            ).ok,
        ).toBe(false)
        expect(validateProductionConfigText('{"d1_databases": []}').ok).toBe(false)

        // 2件目のd1_databasesがプレースホルダUUIDの場合は拒否
        const secondPlaceholder = JSON.stringify({
            d1_databases: [
                {database_id: "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab"},
                {database_id: "00000000-0000-0000-0000-000000000000"},
            ],
        })
        expect(validateProductionConfigText(secondPlaceholder)).toMatchObject({
            ok: false,
            databaseId: "00000000-0000-0000-0000-000000000000",
        })

        // 2件目のd1_databasesがUUID形式不正の場合は拒否
        const secondInvalidUuid = JSON.stringify({
            d1_databases: [
                {database_id: "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab"},
                {database_id: "invalid-second-id"},
            ],
        })
        expect(validateProductionConfigText(secondInvalidUuid)).toMatchObject({
            ok: false,
            databaseId: "invalid-second-id",
        })

        // コメントと末尾カンマを含む有効なJSONC（複数D1・文字列内のカンマ閉じ括弧含む）を通過させる
        const validJsonc = [
            "{",
            '  // 文字列リテラル内の ",}" や URL は保持する',
            '  "note": "keep,},]",',
            '  "d1_databases": [',
            "    {",
            '      "binding": "DB",',
            '      "database_id": "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab",',
            "    },",
            "    {",
            '      "binding": "DB_REPLICA",',
            '      "database_id": "b2c3d4e5-f6a7-4b8c-9d0e-123456789abc",',
            "    },",
            "  ],",
            "}",
        ].join("\n")
        expect(validateProductionConfigText(validJsonc)).toEqual({
            ok: true,
            databaseId: "a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab",
            message: "本番D1設定を確認しました。",
        })
    })
})

// マスターデータ出力スクリプトのSQLリテラル変換と孤立行除外を検証
describe("export-master-data.mjs", () => {
    // NULL・有限数値・文字列エスケープとNaN/Infinity拒否を検証
    it("sqlValueが正常値をSQLリテラルへ変換しNaN・Infinityを拒否", () => {
        expect(sqlValue(null)).toBe("NULL")
        expect(sqlValue(undefined)).toBe("NULL")
        expect(sqlValue(0)).toBe("0")
        expect(sqlValue(123.5)).toBe("123.5")
        expect(sqlValue("O'Connor")).toBe("'O''Connor'")

        expect(() => sqlValue(Number.NaN)).toThrow("SQLリテラルに変換できない数値です")
        expect(() => sqlValue(Number.POSITIVE_INFINITY)).toThrow(
            "SQLリテラルに変換できない数値です",
        )
        expect(() => sqlValue(Number.NEGATIVE_INFINITY)).toThrow(
            "SQLリテラルに変換できない数値です",
        )
    })

    // 存在しないカテゴリー・ブランドを参照する孤立パーツと孤立パーツに紐づく子行の除外を検証
    it("filterOrphanRowsが孤立partsと連鎖する子テーブル行を除外", () => {
        const rawData = {
            categories: [{id: 1}],
            brands: [{id: 10}],
            parts: [
                {id: 100, category_id: 1, brand_id: 10},
                {id: 101, category_id: 999, brand_id: 10},
                {id: 102, category_id: 1, brand_id: 999},
            ],
            part_specifications: [
                {id: 1, part_id: 100},
                {id: 2, part_id: 101},
            ],
            part_included_items: [
                {id: 1, part_id: 100, included_category_id: 1},
                {id: 2, part_id: 100, included_category_id: 999},
                {id: 3, part_id: 102, included_category_id: null},
            ],
            part_blocked_categories: [
                {id: 1, part_id: 100, category_id: 1},
                {id: 2, part_id: 100, category_id: 999},
                {id: 3, part_id: 101, category_id: 1},
            ],
        }

        const {data, orphans} = filterOrphanRows(rawData)

        expect(data.parts).toEqual([{id: 100, category_id: 1, brand_id: 10}])
        expect(orphans.parts.map((row: {id: number}) => row.id)).toEqual([101, 102])
        expect(data.part_specifications).toEqual([{id: 1, part_id: 100}])
        expect(data.part_included_items).toEqual([
            {id: 1, part_id: 100, included_category_id: 1},
        ])
        expect(data.part_blocked_categories).toEqual([
            {id: 1, part_id: 100, category_id: 1},
        ])
    })
})
