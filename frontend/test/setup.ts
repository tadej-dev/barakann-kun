import {afterEach} from "vitest"

import {clearCsrfTokenCache} from "@/features/auth/authApi"

// 各テスト終了後に描画済みDOMとCSRFトークンキャッシュを清掃し、テスト間の状態漏れを防ぐ
afterEach(async () => {
    clearCsrfTokenCache()

    // Node環境テストではDOMが存在しないためjsdom環境のみRTLを読み込んで清掃
    if (typeof document !== "undefined") {
        const {cleanup} = await import("@testing-library/react")
        cleanup()
    }
})
