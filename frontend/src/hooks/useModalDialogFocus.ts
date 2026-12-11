import {useEffect, useRef, type KeyboardEvent, type RefObject} from "react"

// Tab移動の対象にする要素のセレクタ（無効な操作と装飾用要素を除く）
const FOCUSABLE_SELECTOR = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    '[tabindex]:not([tabindex="-1"])',
].join(",")

// ダイアログ内のフォーカス可能な要素をDOM順に取得
function getFocusableElements(dialog: HTMLElement | null): HTMLElement[] {
    // ダイアログ未描画ならフォーカス対象なし
    if (!dialog) {
        return []
    }

    return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter((element) => element.getAttribute("aria-hidden") !== "true")
}

// ダイアログを閉じた後にフォーカスを戻す要素を取得
function findFocusReturnTarget(
    previousFocus: HTMLElement | null,
): HTMLElement | null {
    // 開く前に操作していた要素がDOMに残っていれば戻り先にする
    if (previousFocus?.isConnected) {
        return previousFocus
    }

    // メニュー項目が閉じて消えた場合はメニューを開いたボタンを探す
    const menuId = previousFocus?.closest('[role="menu"]')?.id
    // メニュー由来の要素でなければ戻す先を決められない
    if (!menuId) {
        return null
    }

    // aria-controlsでメニューIDと対応する開閉ボタン
    const trigger = Array.from(
        document.querySelectorAll<HTMLElement>("[aria-controls]"),
    ).find((element) => element.getAttribute("aria-controls") === menuId)

    return trigger?.isConnected ? trigger : null
}

// モーダルダイアログのフォーカス管理が受け取る設定
type UseModalDialogFocusOptions = {
    open: boolean // ダイアログの表示状態
    canDismissOnEscape?: boolean // Escapeキーで閉じられるか
    onDismiss: () => void // Escapeキーで閉じるときの通知
}

// モーダルダイアログのフォーカス管理が返す値
type UseModalDialogFocusResult = {
    dialogRef: RefObject<HTMLDivElement | null> // ダイアログ本体へ渡すref
    handleDialogKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void // Tab循環とEscape処理
}

// モーダルダイアログのフォーカス閉じ込め・復帰・キーボード操作を管理
export function useModalDialogFocus({
    open,
    canDismissOnEscape = true,
    onDismiss,
}: UseModalDialogFocusOptions): UseModalDialogFocusResult {
    // フォーカスを閉じ込めるダイアログ要素
    const dialogRef = useRef<HTMLDivElement>(null)
    // 開く前に操作していた要素（閉じた後の戻り先）
    const returnFocusRef = useRef<HTMLElement | null>(null)

    // 閉鎖中のフォーカス記録と、表示中のフォーカス閉じ込め・復帰を同期
    useEffect(() => {
        // 閉じている間は最後にフォーカスしていた要素を戻り先として記憶
        if (!open) {
            // フォーカス移動のたびに戻り先候補を更新
            function rememberFocus(event: FocusEvent) {
                // フォーカスを受けた要素
                const target = event.target
                // HTML要素以外またはbody要素は戻り先に使わない
                if (!(target instanceof HTMLElement) || target === document.body) {
                    return
                }

                // メニュー内の項目ならメニューを開いたボタンを戻り先にする
                const menu = target.closest('[role="menu"]')
                // メニュー外の要素はそのまま戻り先にする
                if (!menu) {
                    returnFocusRef.current = target
                    return
                }

                // メニューIDが無い場合はメニュー項目自体を戻り先候補にする
                if (!menu.id) {
                    returnFocusRef.current = target
                    return
                }

                // メニュー表示中にメニューIDを指す開閉ボタン
                const trigger = Array.from(
                    document.querySelectorAll<HTMLElement>("[aria-controls]"),
                ).find((element) => element.getAttribute("aria-controls") === menu.id)
                returnFocusRef.current = trigger ?? target
            }

            document.addEventListener("focusin", rememberFocus)

            return () => {
                document.removeEventListener("focusin", rememberFocus)
            }
        }

        // ダイアログ本体へフォーカスを移し、読み上げの起点にする
        const dialog = dialogRef.current
        dialog?.focus()

        // 表示中にダイアログ外へフォーカスが移ったらダイアログ本体へ戻す
        function keepFocusInside(event: FocusEvent) {
            // ダイアログ内への移動はそのまま許可
            if (event.target instanceof Node && dialog?.contains(event.target)) {
                return
            }

            dialog?.focus()
        }

        document.addEventListener("focusin", keepFocusInside)

        return () => {
            // 閉じ込め監視を解除してから開く前の要素へフォーカスを戻す
            document.removeEventListener("focusin", keepFocusInside)
            findFocusReturnTarget(returnFocusRef.current)?.focus()
        }
    }, [open])

    // Tabキーの循環とEscapeキーでの閉じる操作を処理
    function handleDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        // Escapeキー押下時は許可されている場合のみ閉じる
        if (event.key === "Escape") {
            // 処理中など閉じるのを禁止している間は無視
            if (canDismissOnEscape) {
                event.preventDefault()
                onDismiss()
            }

            return
        }

        // Tabキー以外はブラウザ標準の操作に任せる
        if (event.key !== "Tab") {
            return
        }

        // ダイアログ内のフォーカス可能な要素一覧
        const focusables = getFocusableElements(dialogRef.current)
        // 操作できる要素が無ければダイアログ本体へフォーカスを留める
        if (focusables.length === 0) {
            event.preventDefault()
            dialogRef.current?.focus()
            return
        }

        const currentIndex = focusables.indexOf( // 現在のフォーカス位置（本体なら-1）
            document.activeElement as HTMLElement,
        )
        const first = focusables[0] // ダイアログ内の先頭フォーカス要素
        const last = focusables[focusables.length - 1] // ダイアログ内の末尾フォーカス要素

        // Shift+Tabは先頭またはダイアログ本体から末尾へ折り返す
        if (event.shiftKey) {
            // 先頭より前へは移動させず末尾へ移す
            if (currentIndex <= 0) {
                event.preventDefault()
                last?.focus()
            }

            return
        }

        // Tabは末尾またはダイアログ本体から先頭へ折り返す
        if (currentIndex === -1 || currentIndex === focusables.length - 1) {
            event.preventDefault()
            first?.focus()
        }
    }

    return {
        dialogRef,
        handleDialogKeyDown,
    }
}
