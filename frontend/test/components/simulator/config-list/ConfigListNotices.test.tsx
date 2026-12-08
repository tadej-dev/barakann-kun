// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {ConfigListNotices} from "@/components/simulator/config-list/ConfigListNotices"

// テスト後にDOMを初期化
afterEach(cleanup)

// 構成一覧下部のエラー通知と再読み込みボタンの挙動を検証
describe("ConfigListNotices", () => {
    // エラーが無い場合は何も描画しないことを検証
    it("エラーメッセージが空のときは通知を表示しない", () => {
        const {container} = render(
            <ConfigListNotices
                configsErrorMessage=""
                configErrorMessage=""
                configOrderErrorMessage=""
                onReloadConfigs={vi.fn()}
                onReloadConfigOrder={vi.fn()}
            />,
        )

        expect(container.innerHTML).toBe("")
    })

    // 構成読み込みエラーのみの場合は再読み込みボタンを出さないことを検証
    it("構成読み込みエラーのみのときは警告のみ表示し再読み込みボタンを出さない", () => {
        render(
            <ConfigListNotices
                configsErrorMessage=""
                configErrorMessage="構成の読み込みに失敗しました"
                configOrderErrorMessage=""
                onReloadConfigs={vi.fn()}
                onReloadConfigOrder={vi.fn()}
            />,
        )

        expect(screen.getByRole("alert").textContent).toContain(
            "構成の読み込みに失敗しました",
        )
        expect(screen.queryByRole("button", {name: "再読み込み"})).toBeNull()
    })

    // 一覧と表示順の両方にエラーがある場合に先頭メッセージを表示し両方を再取得することを検証
    it("一覧と表示順のエラー時に再読み込みボタンで該当する再取得関数を呼ぶ", () => {
        const onReloadConfigs = vi.fn()
        const onReloadConfigOrder = vi.fn()

        render(
            <ConfigListNotices
                configsErrorMessage="一覧の取得に失敗しました"
                configErrorMessage="個別構成エラー"
                configOrderErrorMessage="表示順の取得に失敗しました"
                onReloadConfigs={onReloadConfigs}
                onReloadConfigOrder={onReloadConfigOrder}
            />,
        )

        expect(screen.getByRole("alert").textContent).toContain(
            "一覧の取得に失敗しました",
        )
        fireEvent.click(screen.getByRole("button", {name: "再読み込み"}))

        expect(onReloadConfigs).toHaveBeenCalledTimes(1)
        expect(onReloadConfigOrder).toHaveBeenCalledTimes(1)
    })
})
