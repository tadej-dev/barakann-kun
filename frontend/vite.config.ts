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
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },

  build: {
    // 初期チャンク肥大化を抑え、長期immutableキャッシュの再利用効率を高める
    rollupOptions: {
      output: {
        // ライブラリ単位でベンダーチャンクを分割
        manualChunks(id) {
          // node_modules外のアプリコードはViteの自動分割へ任せる
          if (!id.includes("node_modules")) {
            return undefined
          }

          // UIプリミティブをreact本体より先に判定して独立チャンクへ分離
          if (id.includes("/@base-ui/")) {
            return "vendor-base-ui"
          }

          // ドラッグ並び替えと数値アニメーションをreact本体より先に判定して独立チャンクへ分離
          if (id.includes("/@dnd-kit/") || id.includes("/@number-flow/")) {
            return "vendor-interactions"
          }

          // React本体・ルーター・Queryを共通ベンダーへ集約
          if (
            id.includes("/node_modules/react/") ||
            id.includes("/node_modules/react-dom/") ||
            id.includes("/node_modules/react-router/") ||
            id.includes("/node_modules/@tanstack/react-query/")
          ) {
            return "vendor-react"
          }

          return "vendor"
        },
      },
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
