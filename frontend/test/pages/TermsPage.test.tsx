// @vitest-environment jsdom

import {cleanup, render, screen} from "@testing-library/react"
import {afterEach, describe, it} from "vitest"

import {TermsPage} from "@/pages/TermsPage"

// テストごとに描画したDOMを破棄
afterEach(cleanup)

// 利用規約ページの見出しと補助見出しの表示を保証
describe("TermsPage", () => {
    // ページ見出しと英語の補助見出しを表示
    it("見出しと補助見出しを表示する", () => {
        render(<TermsPage />)

        screen.getByRole("heading", {name: "利用規約", level: 1})
        screen.getByText("Terms of Service")
    })
})
