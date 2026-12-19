// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {useModalDialogFocus} from "@/hooks/useModalDialogFocus"

// テストごとに描画したDOMを破棄し、フォーカス状態を次のテストへ持ち越さない
afterEach(cleanup)

// テスト用ダイアログが受け取るprops
type TestModalDialogProps = {
    open: boolean // ダイアログの表示状態
    canDismissOnEscape?: boolean // Escapeキーで閉じられるか
    hasFocusableChildren?: boolean // ダイアログ内に操作可能な要素を置くか
    onDismiss: () => void // Escapeキーで閉じるときの通知
}

// useModalDialogFocusの挙動を検証する最小限のテスト用ダイアログ
function TestModalDialog({
    open,
    canDismissOnEscape = true,
    hasFocusableChildren = true,
    onDismiss,
}: TestModalDialogProps) {
    // テスト対象のフォーカス管理フック
    const {dialogRef, handleDialogKeyDown} = useModalDialogFocus({
        open,
        canDismissOnEscape,
        onDismiss,
    })

    // 非表示時はダイアログを描画しない
    if (!open) {
        return null
    }

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            onKeyDown={handleDialogKeyDown}
        >
            {/* 操作可能な要素を置く場合のみ2つのボタンと非活性ボタンを描画 */}
            {hasFocusableChildren && (
                <>
                    <button type="button">先頭ボタン</button>
                    <button type="button" disabled>
                        無効ボタン
                    </button>
                    <button type="button">末尾ボタン</button>
                </>
            )}
        </div>
    )
}

// モーダルダイアログのフォーカス管理フックを検証
describe("useModalDialogFocus", () => {
    // 表示開始時にダイアログ本体へフォーカスを移すことを保証
    it("開いた直後にダイアログ本体へフォーカスを移す", () => {
        render(<TestModalDialog open onDismiss={vi.fn()} />)

        expect(screen.getByRole("dialog")).toBe(document.activeElement)
    })

    // TabとShift+Tabで無効要素を飛ばしつつ先頭と末尾を循環することを保証
    it("TabキーとShift+Tabキーでダイアログ内の操作要素を循環する", () => {
        render(<TestModalDialog open onDismiss={vi.fn()} />)

        const dialog = screen.getByRole("dialog") // ダイアログ本体
        const firstButton = screen.getByRole("button", {name: "先頭ボタン"}) // 先頭操作
        const lastButton = screen.getByRole("button", {name: "末尾ボタン"}) // 末尾操作

        // ダイアログ本体からTabで先頭操作へ移る
        fireEvent.keyDown(dialog, {key: "Tab"})
        expect(firstButton).toBe(document.activeElement)

        // 先頭操作からShift+Tabで末尾操作へ折り返す
        fireEvent.keyDown(firstButton, {key: "Tab", shiftKey: true})
        expect(lastButton).toBe(document.activeElement)

        // 末尾操作からTabで先頭操作へ折り返す
        fireEvent.keyDown(lastButton, {key: "Tab"})
        expect(firstButton).toBe(document.activeElement)
    })

    // 操作可能な要素が無いときはTabを押してもダイアログ本体へ留めることを保証
    it("操作要素が無いときはTabキーでダイアログ本体にフォーカスを留める", () => {
        render(
            <TestModalDialog
                open
                hasFocusableChildren={false}
                onDismiss={vi.fn()}
            />,
        )

        // ダイアログ本体
        const dialog = screen.getByRole("dialog")
        fireEvent.keyDown(dialog, {key: "Tab"})

        expect(dialog).toBe(document.activeElement)
    })

    // canDismissOnEscapeの値に応じてEscapeキー通知を切り替えることを保証
    it("canDismissOnEscapeがtrueならEscapeで閉じ、falseなら無視する", () => {
        // Escape通知のモック
        const onDismiss = vi.fn()

        const {rerender} = render(
            <TestModalDialog open canDismissOnEscape onDismiss={onDismiss} />,
        )
        fireEvent.keyDown(screen.getByRole("dialog"), {key: "Escape"})
        expect(onDismiss).toHaveBeenCalledTimes(1)

        // 閉じる操作を禁止している間はEscapeを無視
        rerender(
            <TestModalDialog
                open
                canDismissOnEscape={false}
                onDismiss={onDismiss}
            />,
        )
        fireEvent.keyDown(screen.getByRole("dialog"), {key: "Escape"})
        expect(onDismiss).toHaveBeenCalledTimes(1)
    })

    // ダイアログを閉じた後に開く前の要素へフォーカスを戻すことを保証
    it("閉じると開く前にフォーカスしていた要素へフォーカスを戻す", () => {
        // ダイアログを開く操作元となるボタン
        const trigger = document.createElement("button")
        trigger.textContent = "ダイアログを開く"
        document.body.append(trigger)

        try {
            // 閉じた状態から開始して戻り先候補を記録
            const {rerender} = render(
                <TestModalDialog open={false} onDismiss={vi.fn()} />,
            )
            trigger.focus()

            // 開くとダイアログ本体へ移る
            rerender(<TestModalDialog open onDismiss={vi.fn()} />)
            expect(screen.getByRole("dialog")).toBe(document.activeElement)

            // 閉じると操作元ボタンへ戻る
            rerender(<TestModalDialog open={false} onDismiss={vi.fn()} />)
            expect(trigger).toBe(document.activeElement)
        } finally {
            // 後続のテストへ余分な要素を残さない
            trigger.remove()
        }
    })

    // メニュー項目から開いてメニューが消えた場合は開閉ボタンへ戻すことを保証
    it("メニュー項目から開いた場合はメニューを開いたボタンへフォーカスを戻す", () => {
        // メニューを開くボタン（aria-controlsでメニューIDを参照）
        const trigger = document.createElement("button")
        trigger.setAttribute("aria-haspopup", "menu")
        trigger.setAttribute("aria-controls", "test-focus-menu")
        // ポップアップメニュー要素
        const menu = document.createElement("div")
        menu.id = "test-focus-menu"
        menu.setAttribute("role", "menu")
        // フォーカス対象となるメニュー項目
        const item = document.createElement("div")
        item.setAttribute("role", "menuitem")
        item.tabIndex = 0
        menu.append(item)
        document.body.append(trigger, menu)

        try {
            // 閉じた状態でメニュー項目へフォーカスして戻り先を記録
            const {rerender} = render(
                <TestModalDialog open={false} onDismiss={vi.fn()} />,
            )
            item.focus()
            // メニューが閉じてDOMから消える状態を再現
            trigger.removeAttribute("aria-controls")
            menu.remove()

            // ダイアログを開いて閉じる
            rerender(<TestModalDialog open onDismiss={vi.fn()} />)
            rerender(<TestModalDialog open={false} onDismiss={vi.fn()} />)

            expect(trigger).toBe(document.activeElement)
        } finally {
            // 後続のテストへ余分な要素を残さない
            trigger.remove()
            menu.remove()
        }
    })

    // 表示中にダイアログ外へフォーカスが移った場合はダイアログ本体へ引き戻すことを保証
    it("表示中にダイアログ外へフォーカスが移ってもダイアログ本体へ戻す", () => {
        render(<TestModalDialog open onDismiss={vi.fn()} />)

        // ダイアログ外のボタン
        const outsideButton = document.createElement("button")
        document.body.append(outsideButton)

        try {
            outsideButton.focus()

            expect(screen.getByRole("dialog")).toBe(document.activeElement)
        } finally {
            // 後続のテストへ余分な要素を残さない
            outsideButton.remove()
        }
    })
})
