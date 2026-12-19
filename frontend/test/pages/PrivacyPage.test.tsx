// @vitest-environment jsdom

import {cleanup, render, screen} from "@testing-library/react"
import {afterEach, describe, it} from "vitest"

import {PrivacyPage} from "@/pages/PrivacyPage"

// テストごとに描画したDOMを破棄
afterEach(cleanup)

// プライバシーポリシーページの見出しと補助見出しの表示を保証
describe("PrivacyPage", () => {
    // ページ見出しと英語の補助見出しを表示
    it("見出しと補助見出しを表示する", () => {
        render(<PrivacyPage />)

        screen.getByRole("heading", {
            name: "プライバシーポリシー",
            level: 1,
        })
        screen.getByText("Privacy Policy")
    })
})
