import {readFileSync, writeFileSync} from "node:fs"
import path from "node:path"

// 期待値を置くファイル
const EXPECTED_PATH = path.resolve("test/compat-report.expected.json")

// 集計結果の型
type CompatReport = {
    total: number // 未確認の合計
    compatible: number // 適合の件数
    incompatible: number // 非互換の件数
    missing: number // 未登録の件数
    advisory: number // 注意表示の件数
    byPair: {pair: string; missing: number; advisory: number}[] // 組み合わせごとの内訳
}

// 期待値を読み込む
export function readCompatExpectation(): CompatReport {
    return JSON.parse(readFileSync(EXPECTED_PATH, "utf8")) as CompatReport
}

// 集計結果を期待値として保存する
export function buildCompatExpectation(report: CompatReport): void {
    writeFileSync(EXPECTED_PATH, `${JSON.stringify(report, null, 4)}\n`)
}
