// @vitest-environment jsdom

import {cleanup, fireEvent, render, screen} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {AccountDeleteDialog} from "@/features/auth/AccountDeleteDialog"

// アカウント削除ダイアログの表示・操作・フォーカス管理を保証
describe("AccountDeleteDialog", () => {
    afterEach(() => {
        // 描画したダイアログを片付ける
        cleanup()
    })

    // 削除の影響と取り消し・実行の操作を表示
    it("削除の影響と操作を表示する", () => {
        // 削除通知のモック
        const onConfirm = vi.fn()

        render(
            <AccountDeleteDialog
                open
                isDeleting={false}
                errorMessage={null}
                onConfirm={onConfirm}
                onDismiss={vi.fn()}
            />,
        )

        screen.getByRole("alertdialog", {
            name: "アカウントを削除しますか？",
        })
        screen.getByText(
            /Googleログイン情報、ログインセッション、保存した構成/,
        )

        fireEvent.click(screen.getByRole("button", {name: "アカウントを削除"}))
        expect(onConfirm).toHaveBeenCalledTimes(1)
    })

    // キャンセルで削除を取り消す
    it("キャンセルで削除を取り消す", () => {
        // 取り消し通知のモック
        const onDismiss = vi.fn()

        render(
            <AccountDeleteDialog
                open
                isDeleting={false}
                errorMessage={null}
                onConfirm={vi.fn()}
                onDismiss={onDismiss}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: "キャンセル"}))
        expect(onDismiss).toHaveBeenCalledTimes(1)
    })

    // 削除に失敗した理由を表示する
    it("削除に失敗した理由を表示する", () => {
        render(
            <AccountDeleteDialog
                open
                isDeleting={false}
                errorMessage="アカウントの削除に失敗しました"
                onConfirm={vi.fn()}
                onDismiss={vi.fn()}
            />,
        )

        screen.getByRole("alert")
        screen.getByText("アカウントの削除に失敗しました")
    })

    // 削除中は操作を無効にし、二重実行を防ぐ
    it("削除中は操作を無効にする", () => {
        render(
            <AccountDeleteDialog
                open
                isDeleting
                errorMessage={null}
                onConfirm={vi.fn()}
                onDismiss={vi.fn()}
            />,
        )

        // 削除中の表示と無効化された操作
        const cancelButton = screen.getByRole("button", {
            name: "キャンセル",
        }) as HTMLButtonElement
        const deleteButton = screen.getByRole("button", {
            name: "削除中…",
        }) as HTMLButtonElement

        expect(screen.queryByRole("button", {
            name: "アカウント削除ダイアログを閉じる",
        })).toBeNull()
        expect(cancelButton.disabled).toBe(true)
        expect(deleteButton.disabled).toBe(true)
    })

    // 削除中はEscapeキーでも閉じず、結果の確認を妨げない
    it("削除中はEscapeキーで閉じない", () => {
        // 取り消し通知のモック
        const onDismiss = vi.fn()

        render(
            <AccountDeleteDialog
                open
                isDeleting
                errorMessage={null}
                onConfirm={vi.fn()}
                onDismiss={onDismiss}
            />,
        )
        fireEvent.keyDown(screen.getByRole("alertdialog"), {key: "Escape"})

        expect(onDismiss).not.toHaveBeenCalled()
    })

    // Escapeキーで削除を取り消して閉じる
    it("Escapeキーで閉じる", () => {
        // 取り消し通知のモック
        const onDismiss = vi.fn()

        render(
            <AccountDeleteDialog
                open
                isDeleting={false}
                errorMessage={null}
                onConfirm={vi.fn()}
                onDismiss={onDismiss}
            />,
        )
        fireEvent.keyDown(screen.getByRole("alertdialog"), {key: "Escape"})

        expect(onDismiss).toHaveBeenCalledTimes(1)
    })
})
