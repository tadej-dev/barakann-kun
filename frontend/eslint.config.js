import js from "@eslint/js"
import globals from "globals"
import reactHooks from "eslint-plugin-react-hooks"
import reactRefresh from "eslint-plugin-react-refresh"
import tseslint from "typescript-eslint"
import {
  defineConfig,
  globalIgnores,
} from "eslint/config"

export default defineConfig([
  // ビルド結果とE2E生成物の除外設定
  globalIgnores([
    "dist", // Viteのビルド結果
    "coverage", // Vitestのカバレッジ出力
    "playwright-report", // PlaywrightのHTMLレポート
    "test-results", // Playwrightの失敗時成果物
  ]),

  // TypeScript・React用の基本設定
  {
    files: [
      "**/*.{ts,tsx}", // TypeScriptファイル
    ],
    extends: [
      js.configs.recommended, // JavaScript推奨ルール
      tseslint.configs.recommended, // TypeScript推奨ルール
      reactHooks.configs.flat.recommended, // React Hooksルール
      reactRefresh.configs.vite, // Vite Fast Refreshルール
    ],
    languageOptions: {
      globals: globals.browser, // ブラウザ用のグローバル変数
    },
  },

  // Playwrightの設定とE2Eテスト用の設定
  {
    files: [
      "playwright.config.ts", // Playwrightの設定
      "playwright.prod.config.ts", // 本番配信スモーク用Playwrightの設定
      "test/e2e/**/*.ts", // E2Eのテスト・fixture・Page Object
    ],
    languageOptions: {
      // E2EはNode上で動くため、Nodeのグローバル変数も許可
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      // Playwrightのfixture関数はuse引数を取るため、React Hooksの判定を外す
      "react-hooks/rules-of-hooks": "off",
    },
  },

  // E2Eの補助スクリプトとNodeスクリプトテスト用の設定
  {
    files: [
      "test/e2e/**/*.mjs", // E2Eの補助スクリプト
      "test/scripts/**/*.mjs", // Node補助スクリプトの単体テスト
    ],
    extends: [
      js.configs.recommended, // JavaScript推奨ルール
    ],
    languageOptions: {
      globals: globals.node, // Nodeのグローバル変数
    },
  },

  // shadcn・ReUI生成ファイル用の例外設定
  {
    files: [
      "src/components/ui/**/*.{ts,tsx}", // shadcnのUIファイル
      "src/components/reui/**/*.{ts,tsx}", // ReUIのUIファイル
    ],
    rules: {
      "react-refresh/only-export-components": "off", // 定数との同時exportを許可
    },
  },

  // プロダクトコードでのuseEffect直接利用を原則禁止（許可リスト方式）
  {
    files: [
      "src/**/*.{ts,tsx}", // フロントエンドのソースコード全体
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "ImportDeclaration[source.value='react'] ImportSpecifier[imported.name='useEffect']",
          message:
            "useEffectの直接使用は禁止です。許可済みフックを使うか、レンダー計算・イベントハンドラ・useSyncExternalStoreで実装してください。",
        },
        {
          selector: "MemberExpression[property.name='useEffect']",
          message:
            "useEffectの直接使用は禁止です。許可済みフックを使うか、レンダー計算・イベントハンドラ・useSyncExternalStoreで実装してください。",
        },
      ],
    },
  },

  // useEffectの使用を許可する用途限定の専用フックのみ列挙
  {
    files: [
      // 汎用外部同期フック
      "src/hooks/useAbortableTask.ts", // 中断可能な非同期タスク制御
      "src/hooks/useAsyncScopeGuard.ts", // アンマウント・スコープ切替ガード
      "src/hooks/useAutoClearNotice.ts", // 自動消去通知タイマー
      "src/hooks/useConsumeUrlSearchParam.ts", // URLクエリの1回消費
      "src/hooks/useModalDialogFocus.ts", // モーダルダイアログのフォーカス管理
      // シミュレーター固有の外部同期フック
      "src/features/simulator/useConfigAutoSave.ts", // 自動保存・ログアウト時フラッシュ
      "src/features/simulator/hooks/useAutoLoadActiveConfig.ts", // 未読込構成の自動復元
      "src/features/simulator/hooks/usePersistSimulatorState.ts", // localStorageへの状態永続化
    ],
    rules: {
      "no-restricted-syntax": "off", // 許可対象のみuseEffectの使用を許可
    },
  },
])