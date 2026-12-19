// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {ConfigListDialogs} from "@/components/simulator/config-list/ConfigListDialogs"
import type {ConfigListController} from "@/features/simulator/useConfigListController"

// テスト後にDOMを初期化
afterEach(cleanup)

// テスト用のConfigListControllerモックを作成
function createController(
    overrides: Partial<ConfigListController> = {},
): ConfigListController {
    return {
        activeConfigId: "1",
        canCreate: true,
        canDelete: true,
        changeConfigOrder: vi.fn(),
        changeDialogName: vi.fn(),
        closeDialog: vi.fn(),
        configs: [],
        dialog: {type: "create", name: "新規構成"},
        dialogContent: {
            title: "構成を追加",
            description: "新しい構成の名前を入力してください。",
            confirmLabel: "追加",
            destructive: false,
            needsName: true,
        },
        dialogName: "新規構成",
        isNameValid: true,
        isOperating: false,
        openClearDialog: vi.fn(),
        openCreateDialog: vi.fn(),
        openDeleteDialog: vi.fn(),
        openDeleteSelectedDialog: vi.fn(),
        openRenameDialog: vi.fn(),
        selectedConfigIds: [],
        selectedDeletableConfigs: [],
        submitDialog: vi.fn().mockResolvedValue(undefined),
        toggleConfigSelection: vi.fn(),
        ...overrides,
    }
}

// 構成一覧の追加・削除ダイアログの表示と操作を検証
describe("ConfigListDialogs", () => {
    // 名前入力付きダイアログの入力変更・送信・バリデーション無効化を検証
    it("追加ダイアログで名前入力と確定操作を受け付け、不正時は確定ボタンを無効化", () => {
        const changeDialogName = vi.fn()
        const submitDialog = vi.fn().mockResolvedValue(undefined)
        const {rerender} = render(
            <ConfigListDialogs
                controller={createController({
                    changeDialogName,
                    submitDialog,
                })}
            />,
        )

        screen.getByText("構成を追加")
        const input = screen.getByRole("textbox")
        fireEvent.change(input, {target: {value: "通勤用"}})
        expect(changeDialogName).toHaveBeenCalledWith("通勤用")

        fireEvent.click(screen.getByRole("button", {name: "追加"}))
        expect(submitDialog).toHaveBeenCalledTimes(1)

        // 名前不正時は確定ボタンを無効化
        rerender(
            <ConfigListDialogs
                controller={createController({
                    isNameValid: false,
                    dialogName: "",
                })}
            />,
        )
        const disabledButton = screen.getByRole("button", {
            name: "追加",
        }) as HTMLButtonElement
        expect(disabledButton.disabled).toBe(true)
    })

    // 削除確認ダイアログでは入力欄を出さず削除ボタンを表示することを検証
    it("削除確認ダイアログで入力欄を非表示にし削除・キャンセル操作を処理", () => {
        const closeDialog = vi.fn()
        const submitDialog = vi.fn().mockResolvedValue(undefined)

        render(
            <ConfigListDialogs
                controller={createController({
                    dialog: {
                        type: "delete",
                        config: {
                            id: "1",
                            name: "削除対象",
                            version: 1,
                            parts: [],
                            createdAt: "2026-01-01T00:00:00.000Z",
                            updatedAt: "2026-01-01T00:00:00.000Z",
                        },
                    },
                    dialogContent: {
                        title: "構成を削除",
                        description: "「削除対象」を削除します。",
                        confirmLabel: "削除",
                        destructive: true,
                        needsName: false,
                    },
                    closeDialog,
                    submitDialog,
                })}
            />,
        )

        expect(screen.queryByRole("textbox")).toBeNull()
        fireEvent.click(screen.getByRole("button", {name: "キャンセル"}))
        expect(closeDialog).toHaveBeenCalledTimes(1)

        fireEvent.click(screen.getByRole("button", {name: "削除"}))
        expect(submitDialog).toHaveBeenCalledTimes(1)
    })

    // 操作進行中はキャンセル・閉じるボタン・Escapeキーのいずれでも閉じないことを検証
    it("操作中はキャンセルや閉じる操作およびEscapeキーでダイアログを閉じない", () => {
        const closeDialog = vi.fn() // 閉じるコールバック
        const {rerender} = render(
            <ConfigListDialogs
                controller={createController({
                    isOperating: true,
                    closeDialog,
                })}
            />,
        )

        const cancelButton = screen.getByRole("button", {
            name: "キャンセル",
        }) as HTMLButtonElement
        expect(cancelButton.disabled).toBe(true)

        // 操作中はキャンセル・閉じるボタン・Escapeキーで閉じない
        fireEvent.click(cancelButton)
        fireEvent.click(screen.getByRole("button", {name: "ダイアログを閉じる"}))
        fireEvent.keyDown(screen.getByRole("dialog"), {key: "Escape"})
        expect(closeDialog).not.toHaveBeenCalled()

        // 操作完了後は閉じるボタンでダイアログを閉じられる
        rerender(
            <ConfigListDialogs
                controller={createController({
                    isOperating: false,
                    closeDialog,
                })}
            />,
        )
        fireEvent.click(screen.getByRole("button", {name: "ダイアログを閉じる"}))
        expect(closeDialog).toHaveBeenCalledTimes(1)
    })

    // 構成名入力欄でIME変換中のEnterキーを無視することを検証
    it("構成名入力欄でIME変換中のEnterキーでは確定しない", () => {
        const submitDialog = vi.fn().mockResolvedValue(undefined) // 確定コールバック

        render(
            <ConfigListDialogs
                controller={createController({submitDialog})}
            />,
        )

        const input = screen.getByRole("textbox")

        fireEvent.keyDown(input, {key: "Enter", isComposing: true})
        expect(submitDialog).not.toHaveBeenCalled()

        fireEvent.keyDown(input, {key: "Enter", isComposing: false})
        expect(submitDialog).toHaveBeenCalledTimes(1)
    })

    // 絵文字を1文字として数えUTF-16基準のmaxLength属性で切り詰めないことを検証
    it("構成名入力欄にUTF-16のmaxLengthを付けず絵文字を1文字で数える", () => {
        // 絵文字50文字の構成名
        const emojiName = "🚲".repeat(50)

        render(
            <ConfigListDialogs
                controller={createController({
                    dialogName: emojiName,
                    isNameValid: true,
                })}
            />,
        )

        const input = screen.getByRole("textbox")
        expect(input.getAttribute("maxlength")).toBeNull()
        screen.getByText("50 / 50文字")
    })
})
