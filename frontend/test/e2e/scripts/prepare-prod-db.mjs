import { existsSync, rmSync } from "node:fs"
import path from "node:path"

const API_DIR = process.cwd() // コマンドを実行したapiディレクトリ
const E2E_PROD_PERSIST_TO = ".wrangler/e2e-prod" // 本番配信スモーク専用D1の永続化先
const FRONTEND_INDEX_HTML = "../frontend/dist/index.html" // ビルド済みSPAのエントリーHTML

// api以外から実行された場合は、誤った場所を削除しないよう停止
if (!API_DIR.endsWith(`${path.sep}api`)) {
    throw new Error(
        `本番配信スモーク用DBの初期化はapiディレクトリから実行してください: ${API_DIR}`,
    )
}

// 削除対象の本番配信スモーク専用D1ディレクトリ
const persistDir = path.resolve(API_DIR, E2E_PROD_PERSIST_TO)
// api直下の本番配信スモーク専用ディレクトリと一致するか確認
const expectedPersistDir = path.resolve(API_DIR, ".wrangler", "e2e-prod")

// 削除対象が本番配信スモーク専用ディレクトリ以外なら停止
if (persistDir !== expectedPersistDir) {
    throw new Error(
        `本番配信スモーク用DBの削除先が想定と異なります: ${persistDir}`,
    )
}

// ビルド済みフロントエンド資産のエントリーHTMLパス
const indexHtmlPath = path.resolve(API_DIR, FRONTEND_INDEX_HTML)

// frontend/distが未ビルドのままwrangler devを起動すると空配信になるため停止
if (!existsSync(indexHtmlPath)) {
    throw new Error(
        `ビルド済みのfrontend/distが見つかりません。先にfrontendでnpm run buildを実行してください: ${indexHtmlPath}`,
    )
}

rmSync(persistDir, { recursive: true, force: true })

console.log(`[E2E-PROD] D1の永続化先を初期化: ${persistDir}`)
