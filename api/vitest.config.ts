import {defineConfig} from "vitest/config"

// APIテストのカバレッジ計測設定
export default defineConfig({
    test: {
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
            // APIのソースだけを対象にし、型定義ファイルとエントリーポイントは除く
            include: ["src/**/*.ts"],
            exclude: [
                "src/**/*.d.ts",
                "src/app-env.ts",
                "src/types.ts",
                "src/index.ts",
            ],
        },
    },
})
