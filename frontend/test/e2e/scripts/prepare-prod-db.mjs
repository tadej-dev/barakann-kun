import { existsSync } from "node:fs"
import path from "node:path"

import { prepareE2eDatabase } from "./prepare-db.mjs"

const API_DIR = process.cwd() // コマンドを実行したapiディレクトリ
const E2E_PROD_PERSIST_TO = ".wrangler/e2e-prod" // 本番配信スモーク専用D1の永続化先
const FRONTEND_INDEX_HTML = "../frontend/dist/index.html" // ビルド済みSPAのエントリーHTML

// ビルド済みフロントエンド資産のエントリーHTMLパス
const indexHtmlPath = path.resolve(API_DIR, FRONTEND_INDEX_HTML)

// frontend/distが未ビルドのままwrangler devを起動すると空配信になるため停止
if (!existsSync(indexHtmlPath)) {
    throw new Error(
        `ビルド済みのfrontend/distが見つかりません。先にfrontendでnpm run buildを実行してください: ${indexHtmlPath}`,
    )
}

// 通常E2Eと同じD1キャッシュを共有してマイグレーション時間を短縮
prepareE2eDatabase(API_DIR, {
    persistTo: E2E_PROD_PERSIST_TO,
    ensureEmptyDist: false,
})
