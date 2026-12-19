import path from "path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { configDefaults, defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],

  // テストのカバレッジ計測設定。画面のロジックがどこまで検証されているかを見る。
  test: {
    // jsdomテスト終了後のDOM自動清掃を全テストへ適用
    setupFiles: ["./test/setup.ts"],
    // Playwrightが実行するE2EテストをVitestの対象から外す
    exclude: [...configDefaults.exclude, "test/e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary"],
      // カバレッジ劣化をCIで検知するための最低ライン
      thresholds: {
        statements: 80,
        branches: 72,
        functions: 80,
        lines: 80,
      },
      // アプリのソースだけを対象にし、テストと生成物は除く
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.*",
        "src/**/*.d.ts",
        // レジストリ由来のUI部品と、型定義だけのファイルは分母から除く
        "src/components/ui/**",
        "src/components/reui/**",
        "src/types/**",
        "src/main.tsx",
      ],
    },
  },

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },

  server: {
    // Google OAuthのコールバック先と一致させ、E2EではVITE_PORTで別ポートを指定できるようにする
    port: Number(process.env.VITE_PORT) || 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET ?? "http://localhost:8787",
        changeOrigin: true,
      },
    },
  },
})
