import {readdirSync, statSync} from "node:fs"
import path from "node:path"

import Database from "better-sqlite3"

const DEFAULT_PERSIST_TO = ".wrangler/state" // 通常のローカルD1永続化ディレクトリ
const D1_OBJECT_SUBDIR = path.join("v3", "d1", "miniflare-D1DatabaseObject") // miniflareのSQLite配置先

// ローカルD1ディレクトリから最新の本体SQLiteファイルパスを特定
export function findLocalDatabase(apiDir, persistTo = DEFAULT_PERSIST_TO) {
    const dir = path.resolve(apiDir, persistTo, D1_OBJECT_SUBDIR) // 探索対象のD1ディレクトリ

    // D1ディレクトリが未作成ならマイグレーション案内付きで停止
    if (!statSync(dir, {throwIfNoEntry: false})) {
        throw new Error(`ローカルD1が見つかりません: ${dir}`)
    }

    const files = readdirSync(dir)
        .filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite")
        .map((name) => path.join(dir, name)) // metadata.sqliteを除いた本体SQLite一覧

    // 本体SQLiteが1件も無ければマイグレーション未適用として停止
    if (files.length === 0) {
        throw new Error(`ローカルD1のSQLiteファイルが見つかりません: ${dir}`)
    }

    // 更新が最も新しいファイルを現行ローカルDBとして採用
    return files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
}

// ローカルD1の本体SQLiteをbetter-sqlite3で開く
export function openLocalDatabase(
    apiDir,
    {persistTo = DEFAULT_PERSIST_TO, readonly = true} = {},
) {
    const dbPath = findLocalDatabase(apiDir, persistTo) // 接続先のSQLiteファイルパス
    const db = new Database(dbPath, {readonly})

    // wrangler dev稼働中の短時間ロック競合を避けて読み書き両方で待機時間を設定
    db.pragma("busy_timeout = 5000")

    // 書き込みモード時は外部キー制約も有効化
    if (!readonly) {
        db.pragma("foreign_keys = ON")
    }

    return db
}
