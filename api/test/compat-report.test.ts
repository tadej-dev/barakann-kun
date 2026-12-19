import {describe, expect, it} from "vitest"

import {buildCompatReport} from "../scripts/compat-report-core"
import {readCompatExpectation} from "./support/compat-report-expectation"

import {applyMigrations, createSqliteD1} from "./support/sqlite-d1"

// 未確認の件数を固定し、データやルールの変更で数字が動いたら気づけるようにする
// 予測と実装後の確認は scripts/compat-report.mjs と同じ集計処理を使う
describe("未確認の集計", () => {
    // 集計結果が期待値ファイルと常に一致することを検証
    it("未確認の件数は既知の値のまま", () => {
        const {sqlite} = createSqliteD1()
        try {
            applyMigrations(sqlite)
            // パーツ・規格・占有カテゴリー
            type PartRow = {id: number; category_key: string}
            type SpecificationRow = {part_id: number; spec_key: string; spec_value: string}
            type BlockedCategoryRow = {part_id: number; category_key: string}
            const parts = sqlite.prepare(
                "SELECT p.id, c.key AS category_key FROM parts p " +
                    "JOIN categories c ON c.id = p.category_id ORDER BY p.id",
            ).all() as PartRow[]
            const specifications = sqlite.prepare(
                "SELECT part_id, spec_key, spec_value FROM part_specifications ORDER BY id",
            ).all() as SpecificationRow[]
            const blockedCategories = sqlite.prepare(
                "SELECT bc.part_id, c.key AS category_key FROM part_blocked_categories bc " +
                    "JOIN categories c ON c.id = bc.category_id",
            ).all() as BlockedCategoryRow[]

            const report = buildCompatReport({parts, specifications, blockedCategories})

            expect(report).toEqual(readCompatExpectation())
        } finally {
            sqlite.close()
        }
    })
})
