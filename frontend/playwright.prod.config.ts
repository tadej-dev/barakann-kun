import { defineConfig, devices } from "@playwright/test"

const PROD_SMOKE_URL = "http://localhost:8789" // 本番配信経路確認用のwrangler dev URL
const PROD_HEALTH_URL = `${PROD_SMOKE_URL}/api/health` // 起動確認に使うヘルスチェックURL
const E2E_PROD_PERSIST_TO = ".wrangler/e2e-prod" // 本番配信スモーク専用D1の永続化先
const E2E_ENV_FILE = "../frontend/test/e2e/wrangler.env" // E2E用のAPI環境変数ファイル
const SERVER_START_TIMEOUT_MS = 180_000 // D1初期化とwrangler dev起動を待つ時間の上限

// ビルド済みfrontend/distをwrangler devから直接配信するための起動コマンド
const PROD_SERVER_COMMAND = [
    // 専用D1を初期化し、frontend/dist/index.htmlの存在を確認
    "node ../frontend/test/e2e/scripts/prepare-prod-db.mjs",
    // 非対話で専用D1へマイグレーションを適用
    `CI=1 npm run db:migrate:local -- --persist-to ${E2E_PROD_PERSIST_TO}`,
    // Viteを経由せずwrangler devだけで静的資産とAPIを同一オリジン配信
    `npx wrangler dev --local --port 8789 --persist-to ${E2E_PROD_PERSIST_TO} --env-file ${E2E_ENV_FILE}`,
].join(" && ")

// 本番の静的アセット配信・SPAフォールバック・API優先ルーティングを検証するPlaywright設定
export default defineConfig({
    // 本番配信スモークテストの配置先
    testDir: "./test/e2e/prod",
    // DBを共有するため直列実行
    workers: 1,
    // CIでは.onlyの残存を失敗にする
    forbidOnly: Boolean(process.env.CI),
    // CIでは一時的な失敗を再試行
    retries: process.env.CI ? 2 : 0,
    // 1テストのタイムアウト上限
    timeout: 60_000,
    // 画面更新を待つ共通の上限
    expect: { timeout: 10_000 },
    // 失敗時だけtraceとスクリーンショットを残す
    use: {
        baseURL: PROD_SMOKE_URL,
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
    },
    // 一覧表示とHTMLレポートを出力
    reporter: [["list"], ["html", { open: "never" }]],
    // 本番配信経路の疎通はDesktop Chromeで確認
    projects: [
        {
            name: "chromium",
            use: { ...devices["Desktop Chrome"] },
        },
    ],
    // wrangler dev単体でfrontend/distと/apiを配信
    webServer: {
        name: "wrangler-prod",
        command: PROD_SERVER_COMMAND,
        cwd: "../api",
        url: PROD_HEALTH_URL,
        // 既存の別ポート・別設定サーバーを流用しない
        reuseExistingServer: false,
        timeout: SERVER_START_TIMEOUT_MS,
        stdout: "pipe",
    },
})
