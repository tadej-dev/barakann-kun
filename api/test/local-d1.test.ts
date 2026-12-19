import {mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import path from "node:path"

import Database from "better-sqlite3"
import {afterEach, describe, expect, it} from "vitest"

// @ts-expect-error ローカルD1補助スクリプト(.mjs)は型定義ファイルを持たないため
import {findLocalDatabase, openLocalDatabase} from "../scripts/local-d1.mjs"
import {createMigratedSqliteD1} from "./support/sqlite-d1"

// 探索対象の相対パス
const D1_SUBDIR = path.join(".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject")

// テスト中に作成した一時ディレクトリ一覧
const tempDirs: string[] = []

// 一時apiディレクトリを生成して終了時清掃リストへ登録
function createTempApiDir() {
    const dir = mkdtempSync(path.join(tmpdir(), "local-d1-test-")) // テスト専用の一時ディレクトリ

    tempDirs.push(dir)

    return dir
}

// 各テスト後に一時ディレクトリを削除
afterEach(() => {
    while (tempDirs.length > 0) {
        const target = tempDirs.pop()

        // 念のため空文字や未定義はスキップ
        if (target) {
            rmSync(target, {recursive: true, force: true})
        }
    }
})

// ローカルD1ファイル探索とオープン処理を検証
describe("local-d1", () => {
    // metadata.sqliteを除外し更新時刻が最新のSQLiteを選ぶ
    it("metadata.sqliteを除外し更新が最新の本体SQLiteを返す", () => {
        const apiDir = createTempApiDir()
        const d1Dir = path.join(apiDir, D1_SUBDIR)
        mkdirSync(d1Dir, {recursive: true})

        const olderPath = path.join(d1Dir, "old.sqlite") // 古い本体SQLite
        const newerPath = path.join(d1Dir, "new.sqlite") // 新しい本体SQLite
        const metadataPath = path.join(d1Dir, "metadata.sqlite") // 除外対象のメタDB

        const oldDb = new Database(olderPath)
        oldDb.exec("CREATE TABLE marker (name TEXT); INSERT INTO marker VALUES ('old');")
        oldDb.close()
        const newDb = new Database(newerPath)
        newDb.exec("CREATE TABLE marker (name TEXT); INSERT INTO marker VALUES ('new');")
        newDb.close()
        writeFileSync(metadataPath, "")

        utimesSync(olderPath, new Date("2026-01-01T00:00:00Z"), new Date("2026-01-01T00:00:00Z"))
        utimesSync(newerPath, new Date("2026-01-02T00:00:00Z"), new Date("2026-01-02T00:00:00Z"))
        utimesSync(metadataPath, new Date("2026-01-03T00:00:00Z"), new Date("2026-01-03T00:00:00Z"))

        expect(findLocalDatabase(apiDir)).toBe(newerPath)

        const opened = openLocalDatabase(apiDir, {readonly: true})

        try {
            const row = opened.prepare("SELECT name FROM marker").get() as {name: string}
            expect(row.name).toBe("new")
        } finally {
            opened.close()
        }
    })

    // ディレクトリ未作成時は明示的なエラーで停止
    it("D1ディレクトリが存在しない場合は例外を投げる", () => {
        const apiDir = createTempApiDir()

        expect(() => findLocalDatabase(apiDir)).toThrow("ローカルD1が見つかりません")
    })

    // metadata.sqliteしか無い場合は本体SQLite不在エラーで停止
    it("本体SQLiteが存在しない場合は例外を投げる", () => {
        const apiDir = createTempApiDir()
        const d1Dir = path.join(apiDir, D1_SUBDIR)
        mkdirSync(d1Dir, {recursive: true})
        writeFileSync(path.join(d1Dir, "metadata.sqlite"), "")

        expect(() => findLocalDatabase(apiDir)).toThrow("ローカルD1のSQLiteファイルが見つかりません")
    })
})

// スナップショット複製DBの分離性とRETURNING対応を検証
describe("createMigratedSqliteD1", () => {
    // 複製DB同士で書き込みが漏れないことと外部キー有効を確認
    it("独立したDBを複製し外部キー制約を有効にする", () => {
        const first = createMigratedSqliteD1()
        const second = createMigratedSqliteD1()

        try {
            first.sqlite.prepare(
                `INSERT INTO users (id, display_name, created_at, updated_at)
                 VALUES (?, ?, ?, ?)`,
            ).run(
                "isolated-user",
                "分離確認",
                "2026-01-01T00:00:00.000Z",
                "2026-01-01T00:00:00.000Z",
            )

            const secondRow = second.sqlite
                .prepare("SELECT id FROM users WHERE id = ?")
                .get("isolated-user")
            expect(secondRow).toBeUndefined()

            const fkRows = second.sqlite.pragma("foreign_keys") as {foreign_keys: number}[]
            expect(fkRows[0]?.foreign_keys).toBe(1)
        } finally {
            first.sqlite.close()
            second.sqlite.close()
        }
    })

    // batch内のRETURNING句付きUPDATEが行データを返すことを確認
    it("batch内のRETURNING句で行配列と件数を返す", async () => {
        const {database, sqlite} = createMigratedSqliteD1()

        try {
            sqlite.prepare(
                `INSERT INTO users (id, display_name, created_at, updated_at)
                 VALUES (?, ?, ?, ?)`,
            ).run(
                "returning-user",
                "更新前",
                "2026-01-01T00:00:00.000Z",
                "2026-01-01T00:00:00.000Z",
            )

            const results = await database.batch([
                database
                    .prepare(
                        `UPDATE users SET display_name = ?
                         WHERE id = ?
                         RETURNING id, display_name`,
                    )
                    .bind("更新後", "returning-user"),
            ])

            expect(results[0]?.meta.changes).toBe(1)
            expect(results[0]?.results).toEqual([
                {id: "returning-user", display_name: "更新後"},
            ])
        } finally {
            sqlite.close()
        }
    })
})
