#!/usr/bin/env node
// 未確認の件数を実装と同じ判定エンジンで集計する
// 実装前は --sql で計画中のSQLを当てた複製DBを測り、実装後は同じ条件で測る
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import path from "node:path"
import {pathToFileURL} from "node:url"

import Database from "better-sqlite3"

import {buildCompatReport} from "./compat-report-core.ts"
import {findLocalDatabase} from "./local-d1.mjs"

// 期待値スナップショットの保存先（作業ディレクトリに依存しないようスクリプト基準で解決）
const EXPECTED_PATH = path.resolve(import.meta.dirname, "../test/compat-report.expected.json")

// 引数から値を取り出す
function readOption(name) {
    // --name value の形式で指定された値
    const index = process.argv.indexOf(name)
    // 指定が無ければundefined
    if (index === -1) return undefined
    return process.argv[index + 1]
}

// 計画中のSQLを当てた複製DBを作る
// WALに残った変更も含めるため、ファイル複製ではなくSQLiteのバックアップを使う
async function prepareDatabase(sourcePath, sqlPath) {
    // 複製先の一時ディレクトリ
    const dir = mkdtempSync(path.join(tmpdir(), "compat-report-"))
    // 複製したDBのパス
    const target = path.join(dir, "report.sqlite")
    // 読み取り専用で開き、稼働中wrangler devとの短時間ロック競合に備えて待機時間を設定
    const source = new Database(sourcePath, {readonly: true})
    source.pragma("busy_timeout = 5000")

    try {
        await source.backup(target)
    } finally {
        source.close()
    }

    // 計画中のSQLを当てる
    const db = new Database(target)

    try {
        db.exec(readFileSync(sqlPath, "utf8"))
    } finally {
        db.close()
    }

    return {dir, target}
}

// DBから集計に必要な行を読み込む
function loadRows(dbPath) {
    // 読み込み専用で開き、稼働中wrangler devとの短時間ロック競合に備えて待機時間を設定
    const db = new Database(dbPath, {readonly: true})
    db.pragma("busy_timeout = 5000")

    try {
        // パーツ・規格・占有カテゴリー
        const parts = db.prepare(
            "SELECT p.id, c.key AS category_key FROM parts p " +
                "JOIN categories c ON c.id = p.category_id ORDER BY p.id",
        ).all()
        // 規格
        const specifications = db.prepare(
            "SELECT part_id, spec_key, spec_value FROM part_specifications ORDER BY id",
        ).all()
        // 占有カテゴリー
        const blockedCategories = db.prepare(
            "SELECT bc.part_id, c.key AS category_key FROM part_blocked_categories bc " +
                "JOIN categories c ON c.id = bc.category_id",
        ).all()

        return {parts, specifications, blockedCategories}
    } finally {
        db.close()
    }
}

// 集計結果を表示する
function printReport(report) {
    console.log(`未確認 ${report.total}組（推奨外 ${report.advisory}組は別枠）`)
    for (const pair of report.byPair) {
        console.log(
            `  ${pair.pair}: 未登録${pair.missing} 推奨外${pair.advisory}`,
        )
    }
}

// メイン処理
async function main() {
    // 対象のDB（指定が無ければローカルD1）
    const sourcePath = readOption("--db") ?? findLocalDatabase(process.cwd())
    // 計画中のSQL
    const sqlPath = readOption("--sql")
    // SQL未指定時はバックアップ複製を省き、元DBを読み取り専用で直接集計
    const prepared = sqlPath ? await prepareDatabase(sourcePath, sqlPath) : null
    const targetPath = prepared ? prepared.target : sourcePath

    try {
        // 集計結果
        const report = buildCompatReport(loadRows(targetPath))
        // --write指定時は期待値ファイルを上書き更新
        if (process.argv.includes("--write")) {
            writeFileSync(EXPECTED_PATH, `${JSON.stringify(report, null, 4)}\n`)
            console.log(`期待値ファイルを更新しました: ${EXPECTED_PATH}`)
            return
        }
        // JSONで出力するか
        if (process.argv.includes("--json")) {
            console.log(JSON.stringify(report, null, 2))
        } else {
            printReport(report)
        }
    } finally {
        // 一時複製を作成した場合だけ片付ける
        if (prepared) {
            rmSync(prepared.dir, {recursive: true, force: true})
        }
    }
}

// 直接実行された場合だけ動かす
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    await main()
}
