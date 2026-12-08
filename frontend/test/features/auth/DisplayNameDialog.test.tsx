// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {
    DisplayNameDialog,
    MAX_DISPLAY_NAME_LENGTH,
} from "@/features/auth/DisplayNameDialog"

// テスト後にDOMを初期化
afterEach(cleanup)

// 表示名変更ダイアログの入力検証・送信・エラー表示・二重送信防止を検証
describe("DisplayNameDialog", () => {
    // 初期値表示・絵文字文字数カウント・空文字および上限超過時の送信不可を検証
    it("絵文字を1文字として数え、空文字と101文字以上で保存ボタンを無効化", () => {
        render(
            <DisplayNameDialog
                open={true}
                currentName="初期ユーザー"
                onSubmit={vi.fn().mockResolvedValue(undefined)}
                onDismiss={vi.fn()}
            />,
        )

        const input = screen.getByRole("textbox") as HTMLInputElement
        const saveButton = screen.getByRole("button", {name: "変更する"}) as HTMLButtonElement

        expect(input.value).toBe("初期ユーザー")
        expect(saveButton.disabled).toBe(false)

        // 空白のみは保存不可
        fireEvent.change(input, {target: {value: "   "}})
        expect(saveButton.disabled).toBe(true)

        // 絵文字100文字は有効
        fireEvent.change(input, {
            target: {value: "🚲".repeat(MAX_DISPLAY_NAME_LENGTH)},
        })
        expect(saveButton.disabled).toBe(false)
        expect(screen.getByText("100 / 100文字")).toBeTruthy()

        // 絵文字101文字は無効
        fireEvent.change(input, {
            target: {value: "🚲".repeat(MAX_DISPLAY_NAME_LENGTH + 1)},
        })
        expect(saveButton.disabled).toBe(true)
    })

    // 二重送信防止・保存失敗時のエラー表示・キャンセル動作を検証
    it("送信中の二重実行を防ぎ、失敗時にエラーメッセージを表示してダイアログを残す", async () => {
        let rejectSubmit: (reason?: unknown) => void = () => {}
        const onSubmit = vi.fn(
            () =>
                new Promise<void>((_resolve, reject) => {
                    rejectSubmit = reject
                }),
        )
        const onDismiss = vi.fn()

        render(
            <DisplayNameDialog
                open={true}
                currentName="  新しい名前  "
                onSubmit={onSubmit}
                onDismiss={onDismiss}
            />,
        )

        const saveButton = screen.getByRole("button", {name: "変更する"})
        fireEvent.click(saveButton)
        fireEvent.click(saveButton)

        // 保存中の連続押下でも1回しか送信しない
        expect(onSubmit).toHaveBeenCalledTimes(1)
        expect(onSubmit).toHaveBeenCalledWith("新しい名前")

        rejectSubmit(new Error("表示名の保存に失敗しました"))

        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toContain(
                "表示名の保存に失敗しました",
            )
        })
        expect(onDismiss).not.toHaveBeenCalled()

        // キャンセル押下で閉じるコールバックを呼ぶ
        fireEvent.click(screen.getByRole("button", {name: "キャンセル"}))
        expect(onDismiss).toHaveBeenCalledTimes(1)
    })

    // 保存成功時にエラーを出さずトリム済みの表示名でonSubmitを呼ぶことを検証
    it("保存成功時にエラーを表示せずトリム済みの名前を送信", async () => {
        const onSubmit = vi.fn().mockResolvedValue(undefined)

        render(
            <DisplayNameDialog
                open={true}
                currentName="  成功ユーザー  "
                onSubmit={onSubmit}
                onDismiss={vi.fn()}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: "変更する"}))

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledWith("成功ユーザー")
        })
        expect(screen.queryByRole("alert")).toBeNull()
    })
})
