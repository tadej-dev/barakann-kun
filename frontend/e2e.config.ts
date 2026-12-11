import {web} from "@e2e-dev/web"
import {defineConfig} from "e2e"

// e2e.com（@e2e-dev/web）の試験導入用設定
export default defineConfig({
    // Playwrightの既存E2E（test/e2e）と分離した配置先
    tests: "test/e2e-com/**/*.e2e.ts",
    // Webブラウザ（Chromium）を駆動するターゲット定義
    targets: [
        {
            name: "web",
            engine: web({
                browser: "chromium",
            }),
            app: {
                url: process.env.E2E_BASE_URL ?? "http://localhost:5173",
            },
        },
    ],
})
