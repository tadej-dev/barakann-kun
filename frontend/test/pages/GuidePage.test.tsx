// @vitest-environment jsdom

import {cleanup, render, screen} from "@testing-library/react"
import {afterEach, describe, it} from "vitest"

import {AUTO_SAVE_DELAY_MS} from "@/features/simulator/useConfigAutoSave"
import {GuidePage} from "@/pages/GuidePage"

// テストごとに描画したDOMを破棄
afterEach(cleanup)

// 使い方ページの見出し・保存先・引き継ぎ説明の表示を保証
describe("GuidePage", () => {
    // 利用者向けの見出しと保存先を表示
    it("見出しと保存先を表示する", () => {
        render(<GuidePage />)

        screen.getByRole("heading", {name: "使い方"})
        screen.getByText(/1台の端末を1人で使う前提/)
        screen.getByText("ブラウザ（localStorage）")
        screen.getByText("アカウント（サーバー）")
    })

    // 引き継ぎとログアウト時の保存を説明
    it("引き継ぎとログアウト保存を説明する", () => {
        render(<GuidePage />)

        screen.getByRole("heading", {name: /ログインすると/})
        screen.getByRole("heading", {name: /ログアウトすると/})
        screen.getByText(/最大20件/)
        // 自動保存の待ち時間表示が実装定数と一致することを保証
        screen.getByText(new RegExp(`約${AUTO_SAVE_DELAY_MS / 1000}秒後`))
        screen.getByText(/新規の構成（残り枠に収まる構成）が選ばれています/)
        screen.getByText(/アカウントの構成で置き換えます/)
        // 引き継ぎに失敗した構成はブラウザへ残す
        screen.getByText(/引き継ぎに失敗した構成が残っている場合/)
        screen.getByText(/自動で再試行されます/)
    })
})
