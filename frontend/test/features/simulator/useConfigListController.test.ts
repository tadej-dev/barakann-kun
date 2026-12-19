// @vitest-environment jsdom
import {act, cleanup, renderHook} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import type {SavedBuild} from "@/api/savedBuilds"
import type {ConfigCollection} from "@/features/simulator/useConfigCollection"
import {
    MAX_CONFIG_NAME_LENGTH,
    useConfigListController,
} from "@/features/simulator/useConfigListController"

// テスト後にDOMを初期化
afterEach(cleanup)

// テスト用の保存構成を作成
function createConfig(id: string, name: string): SavedBuild {
    return {
        id,
        name,
        version: 1,
        parts: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
    }
}

// テスト用の構成コレクションを作成
function createCollection(
    configs: SavedBuild[],
    overrides: Partial<ConfigCollection> = {},
): ConfigCollection {
    return {
        isAuthenticated: true,
        isAuthLoading: false,
        authUserId: "user-1",
        configs,
        configsOperation: null,
        configsErrorMessage: "",
        isConfigsLoading: false,
        createConfig: vi.fn(),
        updateConfig: vi.fn(),
        renameConfig: vi.fn(),
        removeConfig: vi.fn(),
        reloadConfigs: vi.fn(),
        configOrderErrorMessage: "",
        isLoadingConfigOrder: false,
        isSavingConfigOrder: false,
        hasLoadedConfigOrder: true,
        saveConfigOrder: vi.fn(),
        reloadConfigOrder: vi.fn(),
        orderedConfigs: configs,
        orderedConfigKeys: configs.map((config) => `config:${config.id}`),
        totalSavedCount: configs.length,
        maxConfigs: 20,
        isConfigListReady: true,
        activeConfigName: configs[0]?.name ?? "構成1",
        ...overrides,
    }
}

// 構成一覧のダイアログ・追加・名前変更・一括削除・上限判定を検証
describe("useConfigListController", () => {
    // 作成ダイアログの名前バリデーションと作成確定後の表示順更新を検証
    it("新規作成ダイアログで文字数検証と作成・表示順更新を実行", async () => {
        const config1 = createConfig("11111111-1111-4111-8111-111111111111", "構成1")
        const created = createConfig("22222222-2222-4222-8222-222222222222", "新規構成")
        const createConfigMock = vi.fn().mockResolvedValue(created)
        const saveOrderMock = vi.fn().mockResolvedValue([])
        const collection = createCollection([config1], {
            createConfig: createConfigMock,
            saveConfigOrder: saveOrderMock,
        })

        const {result} = renderHook(() =>
            useConfigListController({
                collection,
                activeConfigId: config1.id,
                selectedParts: {},
                isConfigLoading: false,
                onConfigChange: vi.fn(),
                onClearConfig: vi.fn(),
            }),
        )

        // 1件以上あるため削除可能・上限未満のため作成可能
        expect(result.current.canCreate).toBe(true)
        expect(result.current.canDelete).toBe(true)

        act(() => {
            result.current.openCreateDialog()
        })
        expect(result.current.dialog?.type).toBe("create")

        // 空文字と51文字は不正、50文字以下は有効
        act(() => {
            result.current.changeDialogName("   ")
        })
        expect(result.current.isNameValid).toBe(false)

        act(() => {
            result.current.changeDialogName("あ".repeat(MAX_CONFIG_NAME_LENGTH))
        })
        expect(result.current.isNameValid).toBe(true)

        act(() => {
            result.current.changeDialogName("あ".repeat(MAX_CONFIG_NAME_LENGTH + 1))
        })
        expect(result.current.isNameValid).toBe(false)

        // 絵文字もコードポイント単位で50文字は有効・51文字は無効
        act(() => {
            result.current.changeDialogName("🚲".repeat(MAX_CONFIG_NAME_LENGTH))
        })
        expect(result.current.isNameValid).toBe(true)

        act(() => {
            result.current.changeDialogName("🚲".repeat(MAX_CONFIG_NAME_LENGTH + 1))
        })
        expect(result.current.isNameValid).toBe(false)

        act(() => {
            result.current.changeDialogName("新規構成")
        })
        expect(result.current.isNameValid).toBe(true)

        await act(async () => {
            await result.current.submitDialog()
        })

        expect(createConfigMock).toHaveBeenCalledWith("新規構成", [])
        expect(saveOrderMock).toHaveBeenCalledWith([
            `config:${config1.id}`,
            `config:${created.id}`,
        ])
        expect(result.current.dialog).toBeNull()
    })

    // 一括削除の選択トグルと確定時の削除・表示順更新を検証
    it("複数選択による一括削除で選択済み構成を削除し表示順を更新", async () => {
        const config1 = createConfig("11111111-1111-4111-8111-111111111111", "構成1")
        const config2 = createConfig("22222222-2222-4222-8222-222222222222", "構成2")
        const config3 = createConfig("33333333-3333-4333-8333-333333333333", "構成3")
        const removeConfigMock = vi.fn().mockResolvedValue(undefined)
        const saveOrderMock = vi.fn().mockResolvedValue([`config:${config1.id}`])
        const collection = createCollection([config1, config2, config3], {
            removeConfig: removeConfigMock,
            saveConfigOrder: saveOrderMock,
        })

        const {result} = renderHook(() =>
            useConfigListController({
                collection,
                activeConfigId: config1.id,
                selectedParts: {},
                isConfigLoading: false,
                onConfigChange: vi.fn(),
                onClearConfig: vi.fn(),
            }),
        )

        act(() => {
            result.current.toggleConfigSelection(config2.id, true)
        })
        act(() => {
            result.current.toggleConfigSelection(config3.id, true)
        })
        expect(result.current.selectedDeletableConfigs.map((item) => item.id)).toEqual([
            config2.id,
            config3.id,
        ])

        act(() => {
            result.current.openDeleteSelectedDialog()
        })
        expect(result.current.dialog?.type).toBe("delete-many")

        await act(async () => {
            await result.current.submitDialog()
        })

        expect(removeConfigMock).toHaveBeenCalledTimes(2)
        expect(removeConfigMock).toHaveBeenCalledWith(config2)
        expect(removeConfigMock).toHaveBeenCalledWith(config3)
        expect(saveOrderMock).toHaveBeenCalledWith([`config:${config1.id}`])
    })

    // 名前変更・クリアダイアログの実行とキャンセル動作を検証
    it("名前変更とクリア操作のダイアログ確定・キャンセルを正しく処理", async () => {
        const config1 = createConfig("11111111-1111-4111-8111-111111111111", "構成1")
        const renameConfigMock = vi.fn().mockResolvedValue({
            ...config1,
            name: "変更後",
            version: 2,
        })
        const onClearConfig = vi.fn()
        const collection = createCollection([config1], {
            renameConfig: renameConfigMock,
        })

        const {result} = renderHook(() =>
            useConfigListController({
                collection,
                activeConfigId: config1.id,
                selectedParts: {},
                isConfigLoading: false,
                onConfigChange: vi.fn(),
                onClearConfig,
            }),
        )

        // 名前変更ダイアログを開いて確定
        act(() => {
            result.current.openRenameDialog(config1)
        })
        act(() => {
            result.current.changeDialogName("変更後")
        })
        await act(async () => {
            await result.current.submitDialog()
        })
        expect(renameConfigMock).toHaveBeenCalledWith(config1, "変更後")

        // クリアダイアログを開いてキャンセル→再度開いて確定
        act(() => {
            result.current.openClearDialog(config1)
        })
        act(() => {
            result.current.closeDialog()
        })
        expect(result.current.dialog).toBeNull()

        act(() => {
            result.current.openClearDialog(config1)
        })
        await act(async () => {
            await result.current.submitDialog()
        })
        expect(onClearConfig).toHaveBeenCalledWith(config1.id)
    })

    // 保存件数が上限に達しているときは新規作成不可でダイアログを開かないことを検証
    it("構成数が上限に達しているときはcanCreateがfalseになり作成ダイアログを開かない", () => {
        const config1 = createConfig("11111111-1111-4111-8111-111111111111", "構成1")
        const collection = createCollection([config1], {
            totalSavedCount: 20,
            maxConfigs: 20,
        })

        const {result} = renderHook(() =>
            useConfigListController({
                collection,
                activeConfigId: config1.id,
                selectedParts: {},
                isConfigLoading: false,
                onConfigChange: vi.fn(),
                onClearConfig: vi.fn(),
            }),
        )

        expect(result.current.canCreate).toBe(false)
        act(() => {
            result.current.openCreateDialog()
        })
        expect(result.current.dialog).toBeNull()
    })

    // 認証ユーザー切替時に選択中の削除候補とダイアログを即座に破棄することを検証
    it("認証ユーザーが変わると一括削除の選択とダイアログを初期化する", () => {
        const config1 = createConfig("11111111-1111-4111-8111-111111111111", "構成1")
        const config2 = createConfig("22222222-2222-4222-8222-222222222222", "構成2")
        const {result, rerender} = renderHook(
            ({authUserId}: {authUserId: string | null}) =>
                useConfigListController({
                    collection: createCollection([config1, config2], {authUserId}),
                    activeConfigId: config1.id,
                    selectedParts: {},
                    isConfigLoading: false,
                    onConfigChange: vi.fn(),
                    onClearConfig: vi.fn(),
                }),
            {initialProps: {authUserId: "user-1" as string | null}},
        )

        act(() => {
            result.current.toggleConfigSelection(config1.id, true)
            result.current.openCreateDialog()
        })
        expect(result.current.selectedConfigIds).toEqual([config1.id])
        expect(result.current.dialog?.type).toBe("create")

        rerender({authUserId: "user-2"})

        expect(result.current.selectedConfigIds).toEqual([])
        expect(result.current.dialog).toBeNull()
    })

    // 編集中の構成を削除したときに残存する先頭構成へ切り替わることを検証
    it("編集中の構成を削除すると残りの先頭構成へ切り替え並び順を更新", async () => {
        const config1 = createConfig("11111111-1111-4111-8111-111111111111", "構成1") // 編集中かつ削除対象の構成
        const config2 = createConfig("22222222-2222-4222-8222-222222222222", "構成2") // 切替先になる先頭の残存構成
        const config3 = createConfig("33333333-3333-4333-8333-333333333333", "構成3") // 2番目の残存構成
        const removeConfig = vi.fn().mockResolvedValue(undefined) // 構成削除モック
        const saveConfigOrder = vi.fn().mockResolvedValue(undefined) // 並び順保存モック
        const onConfigChange = vi.fn() // 編集中構成の切替コールバック
        const collection = createCollection([config1, config2, config3], {
            removeConfig,
            saveConfigOrder,
        })

        const {result} = renderHook(() =>
            useConfigListController({
                collection,
                activeConfigId: config1.id,
                selectedParts: {},
                isConfigLoading: false,
                onConfigChange,
                onClearConfig: vi.fn(),
            }),
        )

        act(() => {
            result.current.openDeleteDialog(config1)
        })
        await act(async () => {
            await result.current.submitDialog()
        })

        expect(removeConfig).toHaveBeenCalledWith(config1)
        expect(onConfigChange).toHaveBeenCalledWith(config2.id)
        expect(saveConfigOrder).toHaveBeenCalledWith([
            `config:${config2.id}`,
            `config:${config3.id}`,
        ])
        expect(result.current.dialog).toBeNull()
    })

    // 一括削除の途中で失敗したときに未削除分だけを再確認ダイアログと選択状態へ残すことを検証
    it("一括削除の2件目で失敗すると未削除の構成を再確認ダイアログへ残す", async () => {
        const config1 = createConfig("11111111-1111-4111-8111-111111111111", "構成1") // 1件目で削除成功する構成
        const config2 = createConfig("22222222-2222-4222-8222-222222222222", "構成2") // 2件目で削除失敗する構成
        const config3 = createConfig("33333333-3333-4333-8333-333333333333", "構成3") // 未選択の構成
        const removeConfig = vi.fn()
            .mockResolvedValueOnce(undefined)
            .mockRejectedValueOnce(new Error("削除に失敗しました")) // 2件目だけ失敗する削除モック
        const saveConfigOrder = vi.fn().mockResolvedValue(undefined) // 並び順保存モック
        const onConfigChange = vi.fn() // 編集中構成の切替コールバック
        const collection = createCollection([config1, config2, config3], {
            removeConfig,
            saveConfigOrder,
        })

        const {result} = renderHook(() =>
            useConfigListController({
                collection,
                activeConfigId: config3.id,
                selectedParts: {},
                isConfigLoading: false,
                onConfigChange,
                onClearConfig: vi.fn(),
            }),
        )

        act(() => {
            result.current.toggleConfigSelection(config1.id, true)
            result.current.toggleConfigSelection(config2.id, true)
        })
        act(() => {
            result.current.openDeleteSelectedDialog()
        })
        await act(async () => {
            await result.current.submitDialog()
        })

        expect(removeConfig).toHaveBeenCalledTimes(2)
        expect(removeConfig).toHaveBeenNthCalledWith(1, config1)
        expect(removeConfig).toHaveBeenNthCalledWith(2, config2)
        expect(result.current.dialog).toEqual({
            type: "delete-many",
            configs: [config2],
        })
        expect(result.current.selectedConfigIds).toEqual([config2.id])
        expect(saveConfigOrder).toHaveBeenCalledWith([
            `config:${config2.id}`,
            `config:${config3.id}`,
        ])
        expect(onConfigChange).not.toHaveBeenCalled()
    })
})
