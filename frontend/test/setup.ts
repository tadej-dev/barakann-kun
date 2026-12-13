import {cleanup} from "@testing-library/react"
import {afterEach} from "vitest"

import {clearCsrfTokenCache} from "@/features/auth/authApi"

// 各テスト終了後に描画済みDOMとCSRFトークンキャッシュを清掃し、テスト間の状態漏れを防ぐ
afterEach(() => {
    clearCsrfTokenCache()

    // Node環境テストではDOMが存在しないためjsdom環境のみ実行
    if (typeof document !== "undefined") {
        cleanup()
    }
})
