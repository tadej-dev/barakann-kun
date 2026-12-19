import {createHash} from "node:crypto"
import path from "node:path"
import {fileURLToPath} from "node:url"

import {openLocalDatabase} from "./local-d1.mjs"

const E2E_PERSIST_TO = ".wrangler/e2e" // E2E専用D1の永続化先（api基準）
const API_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..") // apiディレクトリ絶対パス

// CLI引数から操作名と対象IDを取り出して安全にE2E D1を更新
function run() {
    const [, , command, value] = process.argv // コマンド名とパラメータ

    // パラメータ未指定は誤操作防止のため拒否
    if (!command || !value) {
        throw new Error("使い方: node scripts/exec-e2e-d1.mjs <delete-user|delete-session> <値>")
    }

    const db = openLocalDatabase(API_DIR, {
        persistTo: E2E_PERSIST_TO,
        readonly: false,
    })

    try {
        // 指定ユーザーの関連行だけを6テーブルから一括削除
        if (command === "delete-user") {
            const deleteUser = db.transaction((userId) => {
                db.prepare(
                    `DELETE FROM saved_build_parts
                     WHERE saved_build_id IN (
                         SELECT id FROM saved_builds WHERE user_id = ?
                     )`,
                ).run(userId)
                db.prepare("DELETE FROM saved_build_orders WHERE user_id = ?").run(userId)
                db.prepare("DELETE FROM saved_builds WHERE user_id = ?").run(userId)
                db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId)
                db.prepare("DELETE FROM auth_accounts WHERE user_id = ?").run(userId)
                db.prepare("DELETE FROM users WHERE id = ?").run(userId)
            })
            deleteUser(value)
            return
        }

        // 指定セッショントークンのハッシュに一致する行だけを削除
        if (command === "delete-session") {
            const tokenHash = createHash("sha256").update(value).digest("hex")
            db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash)
            return
        }

        throw new Error(`未対応のE2E D1操作です: ${command}`)
    } finally {
        db.close()
    }
}

run()
