import {cleanup} from "@testing-library/react"
import {afterEach} from "vitest"

// jsdom環境の各テスト終了後に描画済みDOMを自動清掃し、テスト間の状態漏れを防ぐ
afterEach(() => {
    // Node環境テストではDOMが存在しないためjsdom環境のみ実行
    if (typeof document !== "undefined") {
        cleanup()
    }
})
