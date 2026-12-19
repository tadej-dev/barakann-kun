import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"

import {
    computeE2eMigrationHash,
    hasSqliteFile,
    prepareE2eDatabase,
} from "../e2e/scripts/prepare-db.mjs"

// テスト中に作成した一時ディレクトリの後始末一覧
const tempDirs = []

// テスト用の一時ディレクトリを作成し後始末対象へ登録
function createTempDir() {
    const dir = mkdtempSync(path.join(os.tmpdir(), "barakann-e2e-cache-"))
    tempDirs.push(dir)
    return dir
}

// テスト用のダミーapiディレクトリ構造を作成
function createDummyApiDir(rootDir) {
    const apiDir = path.join(rootDir, "api") // 末尾が/apiの検証用ディレクトリ
    const migrationsDir = path.join(apiDir, "migrations") // ダミーSQL配置先
    mkdirSync(migrationsDir, { recursive: true })
    writeFileSync(
        path.join(migrationsDir, "0001_init.sql"),
        "CREATE TABLE sample (id INTEGER PRIMARY KEY);\n",
        "utf8",
    )
    writeFileSync(
        path.join(apiDir, "wrangler.jsonc"),
        '{"name":"barakann-kun","d1_databases":[{"database_id":"11111111-1111-1111-1111-111111111111"}]}\n',
        "utf8",
    )
    return { apiDir, migrationsDir }
}

// 各テスト終了時に作成した一時ディレクトリを削除
afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true })
    }
})

// E2E DB初期化キャッシュのハッシュ算出と安全ガードを検証
describe("prepare-db", () => {
    // 同じ内容なら同じ16文字ハッシュになり、変更があればハッシュが変わる
    it("マイグレーションと設定の内容から決定的なハッシュを算出", () => {
        const rootDir = createTempDir()
        const { apiDir, migrationsDir } = createDummyApiDir(rootDir)
        const initialHash = computeE2eMigrationHash(apiDir) // 変更前の基準ハッシュ

        expect(initialHash).toMatch(/^[0-9a-f]{16}$/)
        expect(computeE2eMigrationHash(apiDir)).toBe(initialHash)

        // SQL追加でハッシュが変化
        writeFileSync(
            path.join(migrationsDir, "0002_add.sql"),
            "CREATE TABLE extra (id INTEGER PRIMARY KEY);\n",
            "utf8",
        )
        const addedHash = computeE2eMigrationHash(apiDir) // SQL追加後のハッシュ
        expect(addedHash).not.toBe(initialHash)

        // SQL本文変更でハッシュが変化
        writeFileSync(
            path.join(migrationsDir, "0002_add.sql"),
            "CREATE TABLE extra (id INTEGER PRIMARY KEY, name TEXT);\n",
            "utf8",
        )
        const editedSqlHash = computeE2eMigrationHash(apiDir) // SQL編集後のハッシュ
        expect(editedSqlHash).not.toBe(addedHash)

        // SQL削除でハッシュが追加前の値に戻る
        rmSync(path.join(migrationsDir, "0002_add.sql"))
        expect(computeE2eMigrationHash(apiDir)).toBe(initialHash)

        // wrangler.jsonc変更でハッシュが変化
        writeFileSync(
            path.join(apiDir, "wrangler.jsonc"),
            '{"name":"barakann-kun","d1_databases":[{"database_id":"22222222-2222-2222-2222-222222222222"}]}\n',
            "utf8",
        )
        expect(computeE2eMigrationHash(apiDir)).not.toBe(initialHash)
    })

    // api以外のディレクトリでは誤削除を防ぐため例外で停止
    it("api以外の実行ディレクトリを安全ガードで拒否", () => {
        const rootDir = createTempDir()
        const wrongDir = path.join(rootDir, "not-api") // 末尾が/apiでない不正ディレクトリ
        mkdirSync(wrongDir, { recursive: true })

        expect(() => prepareE2eDatabase(wrongDir)).toThrow(
            "apiディレクトリから実行してください",
        )
    })

    // .sqliteファイルの有無をサブディレクトリ込みで判定
    it("サブディレクトリ内のsqliteファイルの有無を判定", () => {
        const rootDir = createTempDir()
        const nestedDir = path.join(rootDir, "v3", "d1", "obj") // D1想定のネスト構造
        mkdirSync(nestedDir, { recursive: true })

        expect(hasSqliteFile(path.join(rootDir, "missing"))).toBe(false)
        expect(hasSqliteFile(rootDir)).toBe(false)

        writeFileSync(path.join(nestedDir, "db.sqlite-wal"), "", "utf8")
        expect(hasSqliteFile(rootDir)).toBe(false)

        writeFileSync(path.join(nestedDir, "db.sqlite"), "", "utf8")
        expect(hasSqliteFile(rootDir)).toBe(true)
    })

    // キャッシュヒット時はマイグレーションを呼ばずにSQLiteを複製
    it("有効なキャッシュが存在するとき複製のみで初期化を完了", () => {
        const rootDir = createTempDir()
        const { apiDir } = createDummyApiDir(rootDir)
        const hash = computeE2eMigrationHash(apiDir) // ダミーapiのキャッシュキー
        const cacheDbDir = path.join(
            apiDir,
            ".wrangler",
            "e2e-cache",
            hash,
            "v3",
            "d1",
            "obj",
        ) // 複製元のダミーキャッシュDBディレクトリ
        mkdirSync(cacheDbDir, { recursive: true })
        writeFileSync(path.join(cacheDbDir, "db.sqlite"), "dummy-db", "utf8")

        const staleDir = path.join(apiDir, ".wrangler", "e2e") // 前回実行の残留想定先
        mkdirSync(staleDir, { recursive: true })
        writeFileSync(path.join(staleDir, "stale.txt"), "old", "utf8")

        const result = prepareE2eDatabase(apiDir) // キャッシュ複製結果
        const copiedDbPath = path.join(
            apiDir,
            ".wrangler",
            "e2e",
            "v3",
            "d1",
            "obj",
            "db.sqlite",
        ) // 複製後のDBファイルパス
        expect(result).toEqual({ cacheHit: true, hash })
        expect(hasSqliteFile(staleDir)).toBe(true)
        expect(readFileSync(copiedDbPath, "utf8")).toBe("dummy-db")
        expect(() => readFileSync(path.join(staleDir, "stale.txt"), "utf8"))
            .toThrow()
    })

    // 本番スモーク用でも同じD1キャッシュを共有し、空distを作らないことを確認
    it("e2e-prod指定時も同じキャッシュから複製し空distを作らない", () => {
        const rootDir = createTempDir()
        const { apiDir } = createDummyApiDir(rootDir)
        const hash = computeE2eMigrationHash(apiDir)
        const cacheDbDir = path.join(
            apiDir,
            ".wrangler",
            "e2e-cache",
            hash,
            "v3",
            "d1",
            "obj",
        )
        mkdirSync(cacheDbDir, { recursive: true })
        writeFileSync(path.join(cacheDbDir, "db.sqlite"), "prod-cached-db", "utf8")

        const result = prepareE2eDatabase(apiDir, {
            persistTo: ".wrangler/e2e-prod",
            ensureEmptyDist: false,
        })
        const copiedDbPath = path.join(
            apiDir,
            ".wrangler",
            "e2e-prod",
            "v3",
            "d1",
            "obj",
            "db.sqlite",
        )
        const emptyFrontendDist = path.join(rootDir, "frontend", "dist")

        expect(result).toEqual({ cacheHit: true, hash })
        expect(readFileSync(copiedDbPath, "utf8")).toBe("prod-cached-db")
        expect(existsSync(emptyFrontendDist)).toBe(false)
    })

    // 許可リスト外の永続化先は誤削除防止のため拒否
    it("許可リスト外のpersistToを安全ガードで拒否", () => {
        const rootDir = createTempDir()
        const { apiDir } = createDummyApiDir(rootDir)

        expect(() => prepareE2eDatabase(apiDir, {
            persistTo: ".wrangler/state",
        })).toThrow("許可されていないE2E用DBの永続化先です")
    })
})
