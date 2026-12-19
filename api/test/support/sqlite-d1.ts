import Database from "better-sqlite3"
import {readdirSync, readFileSync} from "node:fs"
import path from "node:path"
import {fileURLToPath} from "node:url"

// D1の prepare / bind / all / first / run に合わせた最小の実装
class SqliteStatement {
    // SQLとパラメーターを保持する文を用意
    constructor(
        private readonly database: Database.Database,
        private readonly sql: string,
        private readonly parameters: unknown[] = [],
    ) {}

    // パラメーターを差し替えた新しい文を返す
    bind(...parameters: unknown[]) {
        return new SqliteStatement(this.database, this.sql, parameters)
    }

    // 全行を取得してD1の応答形式で返す
    async all<T>() {
        const results = this.database
            .prepare(this.sql)
            .all(...this.parameters) as T[]

        return {results, success: true, meta: {}}
    }

    // 先頭1行を取得し、無ければnullを返す
    async first<T>() {
        const row = this.database
            .prepare(this.sql)
            .get(...this.parameters) as T | undefined

        return row ?? null
    }

    // 書き込みを非同期APIとして実行
    async run() {
        return this.runSync()
    }

    // バッチ内で同期的に実行（RETURNING句がある場合は結果行も返す）
    runSync() {
        const statement = this.database.prepare(this.sql) // 実行対象のプリペアドステートメント

        // SELECT系とRETURNING句付き更新系を区別してD1のbatch応答形式へ合わせる
        if (statement.reader) {
            const results = statement.all(...this.parameters)
            const isReturningMutation =
                /^\s*(INSERT|UPDATE|DELETE)\b/i.test(this.sql) &&
                /\bRETURNING\b/i.test(this.sql)

            return {
                results,
                success: true,
                meta: {changes: isReturningMutation ? results.length : 0},
            }
        }

        const result = statement.run(...this.parameters)

        return {results: [], success: true, meta: {changes: result.changes}}
    }
}

// 既存SQLiteインスタンスへD1互換ラッパーを付与
function wrapSqliteD1(sqlite: Database.Database) {
    // D1と同じく外部キーを有効にする
    sqlite.pragma("foreign_keys = ON")

    const database = {
        // SQLを受け取り、SQLiteの文を用意
        prepare(sql: string) {
            return new SqliteStatement(sqlite, sql)
        },
        // D1と同じく、バッチは1つのトランザクションとして順に実行
        async batch(statements: SqliteStatement[]) {
            // 複数の文をまとめて実行するトランザクション関数
            const apply = sqlite.transaction(() =>
                statements.map((statement) => statement.runSync()))

            return apply()
        },
        // SQLをまとめて実行
        exec(sql: string) {
            sqlite.exec(sql)
        },
        // SQLiteの設定を取得・変更
        pragma(pragma: string) {
            return sqlite.pragma(pragma)
        },
    }

    return {database: database as unknown as D1Database, sqlite}
}

// D1と同じ形でSQLiteを操作できるデータベースを作る
export function createSqliteD1() {
    const sqlite = new Database(":memory:")

    return wrapSqliteD1(sqlite)
}

// 適用対象マイグレーションの範囲指定（ファイル名の先頭プレフィックスで絞り込み）
export type ApplyMigrationsOptions = {
    from?: string // 適用を開始するファイル名のプレフィックス（指定値以上を含める）
    upTo?: string // 適用を終了するファイル名のプレフィックス（指定値以下を含める）
}

// キャッシュ済みのマイグレーションファイル1件分
type MigrationEntry = {
    file: string // マイグレーションSQLのファイル名
    sql: string // マイグレーションSQL本文
}

let cachedMigrations: MigrationEntry[] | null = null // プロセス内で再利用するマイグレーション一覧
let cachedMigratedSnapshot: Buffer | null = null // 全マイグレーション適用済みSQLiteのスナップショット

// マイグレーションSQL一覧と本文を1回だけ読み込んでキャッシュ
function loadMigrationEntries(): MigrationEntry[] {
    // 読み込み済みならディスクI/Oを省いて再利用
    if (cachedMigrations) {
        return cachedMigrations
    }

    const currentDir = path.dirname(fileURLToPath(import.meta.url)) // 補助モジュールの配置先
    const migrationsDir = path.resolve(currentDir, "../../migrations") // マイグレーション配置先
    const files = readdirSync(migrationsDir)
        .filter((file) => file.endsWith(".sql"))
        .sort() // 適用順を固定する昇順ファイル一覧

    cachedMigrations = files.map((file) => ({
        file,
        sql: readFileSync(path.join(migrationsDir, file), "utf8"),
    }))

    return cachedMigrations
}

// 全マイグレーション適用済みのSQLiteスナップショットを1回だけ構築してキャッシュ
function getMigratedSnapshotBuffer(): Buffer {
    // 構築済みのスナップショットがあれば複製元として返す
    if (cachedMigratedSnapshot) {
        return cachedMigratedSnapshot
    }

    const base = new Database(":memory:")

    try {
        base.pragma("foreign_keys = ON")
        applyMigrations(base)
        cachedMigratedSnapshot = base.serialize()
    } finally {
        base.close()
    }

    return cachedMigratedSnapshot
}

// 全マイグレーション適用済みスナップショットから独立したSQLiteとD1互換DBを複製
export function createMigratedSqliteD1() {
    const sqlite = new Database(getMigratedSnapshotBuffer())

    return wrapSqliteD1(sqlite)
}

// マイグレーションを名前順に適用（範囲指定がある場合は一致範囲だけ実行）
export function applyMigrations(
    sqlite: Database.Database,
    options?: ApplyMigrationsOptions,
) {
    const entries = loadMigrationEntries().filter(({file}) => {
        // 開始プレフィックスが指定されている場合は指定値未満のファイルを除外
        if (options?.from && file.slice(0, options.from.length) < options.from) {
            return false
        }

        // 終了プレフィックスが指定されている場合は指定値超のファイルを除外
        if (options?.upTo && file.slice(0, options.upTo.length) > options.upTo) {
            return false
        }

        return true
    })

    for (const entry of entries) {
        sqlite.exec(entry.sql)
    }

    return entries.map((entry) => entry.file)
}
