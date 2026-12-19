import { defineConfig, devices } from "@playwright/test"

const BASE_URL = "http://localhost:5174" // E2EフロントエンドURL（開発用5173と分離）
const API_URL = "http://localhost:8797" // E2E API URL（開発用8787と分離）
const API_HEALTH_URL = `${API_URL}/api/health` // APIの起動確認用ヘルスチェックURL
const E2E_PERSIST_TO = ".wrangler/e2e" // E2E専用D1の永続化先（apiディレクトリ基準）
const E2E_ENV_FILE = "../frontend/test/e2e/wrangler.env" // E2E専用API環境変数ファイル
const API_START_TIMEOUT_MS = 180_000 // E2E DB初期化とマイグレーションの時間上限
const FRONTEND_START_TIMEOUT_MS = 120_000 // Vite開発サーバー起動待機の上限

// API起動前にE2E専用DBを準備（キャッシュ複製またはマイグレーション）しwrangler devを起動
const API_START_COMMAND = [
    // 前回のE2E DBを初期化し、キャッシュ一致時は複製・不一致時はマイグレーションを実行
    "node ../frontend/test/e2e/scripts/prepare-db.mjs",
    // モックGoogleとE2E専用の認証設定を渡してAPIを起動
    `npx wrangler dev --local --port 8797 --persist-to ${E2E_PERSIST_TO} --env-file ${E2E_ENV_FILE}`,
].join(" && ")

// PlaywrightのE2E設定
export default defineConfig({
    // E2Eテストの配置先
    testDir: "./test/e2e",
    // 本番配信スモークは専用設定（playwright.prod.config.ts）で実行
    testIgnore: ["**/prod/**"],
    // 認証用モックの起動とDBの初期化をテスト前に実行
    globalSetup: "./test/e2e/global-setup.ts",
    // DBを共有するため、テストを1プロセスで直列実行
    workers: 1,
    // CIでは.onlyの残存を失敗にし、手元では再試行しない
    forbidOnly: Boolean(process.env.CI),
    // CIでは一時的な失敗を再試行
    retries: process.env.CI ? 2 : 0,
    // 初回のVite変換を待てるよう1テストの上限を延ばす
    timeout: 60_000,
    // 画面更新を待つ共通の上限
    expect: { timeout: 10_000 },
    // 失敗時だけtrace・スクリーンショット・動画を残す
    use: {
        baseURL: BASE_URL,
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
        video: "retain-on-failure",
    },
    // ローカルでは一覧表示とHTMLレポートを出す
    reporter: [["list"], ["html", { open: "never" }]],
    // デスクトップとスマホ幅の両方で確認
    projects: [
        {
            name: "chromium",
            use: { ...devices["Desktop Chrome"] },
        },
        {
            name: "mobile",
            use: { ...devices["Pixel 7"] },
        },
    ],
    // API起動前のDB準備と、/apiを8797へ転送するVite設定（開発用5173・8787と非競合）
    webServer: [
        {
            name: "api",
            command: API_START_COMMAND,
            cwd: "../api",
            url: API_HEALTH_URL,
            // 開発用APIを流用するとE2E用の環境変数とDBが使われない
            reuseExistingServer: false,
            timeout: API_START_TIMEOUT_MS,
            stdout: "pipe",
        },
        {
            name: "frontend",
            command: "npm run dev",
            cwd: ".",
            url: BASE_URL,
            // 既存Viteの再利用で別APIへ接続しないよう、毎回起動する
            reuseExistingServer: false,
            env: {
                ...process.env,
                VITE_PORT: "5174",
                API_PROXY_TARGET: API_URL,
            },
            timeout: FRONTEND_START_TIMEOUT_MS,
        },
    ],
})
