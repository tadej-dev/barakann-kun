// @vitest-environment jsdom
import {
    act,
    cleanup,
    renderHook as rtlRenderHook,
    waitFor,
} from "@testing-library/react"
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import * as configOrderApi from "@/api/configOrder"
import * as savedBuildsApi from "@/api/savedBuilds"
import type {SavedBuild} from "@/api/savedBuilds"
import type {AuthContextValue} from "@/features/auth/authContext"
import {useConfigCollection} from "@/features/simulator/useConfigCollection"
import {
    notifyLocalConfigStore,
    saveLocalConfigCollection,
} from "@/lib/simulator-storage"
import {createQueryWrapper} from "../../helpers/queryWrapper"

// 認証フックを差し替えて未ログイン・読み込み中・ログイン済みを切り替える
const {useAuthMock} = vi.hoisted(() => ({
    useAuthMock: vi.fn<() => AuthContextValue>(),
}))

vi.mock("@/features/auth/useAuth", () => ({
    useAuth: useAuthMock,
}))

// テスト用の認証Contextを生成
function createAuthValue(
    overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
    return {
        status: "unauthenticated",
        user: null,
        errorMessage: null,
        isDeletingAccount: false,
        isLoggingOut: false,
        deleteAccount: vi.fn().mockResolvedValue(undefined),
        login: vi.fn().mockResolvedValue(undefined),
        logout: vi.fn().mockResolvedValue(true),
        refreshSession: vi.fn().mockResolvedValue(undefined),
        updateDisplayName: vi.fn().mockResolvedValue(undefined),
        ...overrides,
    }
}

// テスト用のサーバー保存構成を生成
function createServerBuild(
    id: string,
    name: string,
    version = 1,
): SavedBuild {
    return {
        id,
        name,
        version,
        createdAt: "2026-08-10T00:00:00.000Z",
        updatedAt: "2026-08-10T00:00:00.000Z",
        parts: [],
    }
}

// 独立したQueryClientProvider付きでフックを描画
function renderCollectionHook<TResult, TProps>(
    callback: (initialProps: TProps) => TResult,
    options?: Parameters<typeof rtlRenderHook<TResult, TProps>>[1],
) {
    return rtlRenderHook(callback, {
        wrapper: createQueryWrapper(),
        ...options,
    })
}

// 構成コレクションフックの未ログイン・ログイン切替・表示順・エラー・変更操作を保証
describe("useConfigCollection", () => {
    beforeEach(() => {
        window.localStorage.clear()
        notifyLocalConfigStore()
        useAuthMock.mockReset()
        useAuthMock.mockReturnValue(createAuthValue())
    })

    afterEach(() => {
        cleanup()
        window.localStorage.clear()
        notifyLocalConfigStore()
        vi.restoreAllMocks()
    })

    // 認証確認中はAPIもローカル一覧も表示せず未準備状態にする
    it("認証確認中は未準備状態になりAPIを呼ばない", () => {
        useAuthMock.mockReturnValue(createAuthValue({status: "loading"}))
        saveLocalConfigCollection(
            [{id: "local-1", name: "ローカル構成", parts: []}],
            ["config:local-1"],
        )
        const fetchBuildsSpy = vi.spyOn(savedBuildsApi, "fetchSavedBuilds")
        const fetchOrderSpy = vi.spyOn(configOrderApi, "fetchConfigOrder")

        const {result} = renderCollectionHook(() =>
            useConfigCollection({
                savedBuildsReloadKey: 0,
                activeConfigId: "local-1",
            }),
        )

        expect(result.current.isAuthLoading).toBe(true)
        expect(result.current.isAuthenticated).toBe(false)
        expect(result.current.isConfigListReady).toBe(false)
        expect(result.current.configs).toEqual([])
        expect(result.current.activeConfigName).toBe("構成")
        expect(fetchBuildsSpy).not.toHaveBeenCalled()
        expect(fetchOrderSpy).not.toHaveBeenCalled()
    })

    // 未ログイン時のlocalStorage構成・表示順参照と選択構成名・既定名の算出
    it("未ログイン時はlocalStorageから構成と表示順を読み込み操作できる", async () => {
        saveLocalConfigCollection(
            [
                {id: "local-1", name: "通勤用", parts: []},
                {id: "local-2", name: "レース用", parts: []},
                {id: "local-3", name: "予備", parts: []},
            ],
            ["config:local-2", "config:missing"],
        )
        const fetchBuildsSpy = vi.spyOn(savedBuildsApi, "fetchSavedBuilds")
        const fetchOrderSpy = vi.spyOn(configOrderApi, "fetchConfigOrder")

        const {result, rerender} = renderCollectionHook(
            ({activeConfigId}: {activeConfigId: string}) =>
                useConfigCollection({
                    savedBuildsReloadKey: 0,
                    activeConfigId,
                }),
            {initialProps: {activeConfigId: "local-2"}},
        )

        expect(result.current.isAuthenticated).toBe(false)
        expect(result.current.isConfigListReady).toBe(true)
        expect(result.current.orderedConfigs.map((config) => config.id))
            .toEqual(["local-2", "local-1", "local-3"])
        expect(result.current.orderedConfigKeys)
            .toEqual(["config:local-2", "config:local-1", "config:local-3"])
        expect(result.current.activeConfigName).toBe("レース用")
        expect(fetchBuildsSpy).not.toHaveBeenCalled()
        expect(fetchOrderSpy).not.toHaveBeenCalled()

        // 存在しない構成IDでは既定名「構成」へ戻す
        rerender({activeConfigId: "unknown-id"})
        expect(result.current.activeConfigName).toBe("構成")

        // 未ログインの変更操作はサーバーAPIを呼ばずlocalStorageへ反映
        let createdId = ""
        await act(async () => {
            const created = await result.current.createConfig("新規ローカル", [])
            createdId = created.id
        })
        expect(result.current.configs.some((config) => config.id === createdId))
            .toBe(true)

        // 作成した構成の名前変更・更新・削除・表示順保存を検証
        const targetBuild = result.current.configs.find(
            (config) => config.id === createdId,
        )
        expect(targetBuild).toBeDefined()

        await act(async () => {
            // 型絞り込みのため作成済み構成の存在を確認
            if (!targetBuild) {
                return
            }

            const renamed = await result.current.renameConfig(
                targetBuild,
                "変更後ローカル",
            )
            await result.current.updateConfig(renamed, [
                {slotKey: "frame", partId: 10, price: 1000, weight: 900},
            ])
            await result.current.saveConfigOrder([
                `config:${createdId}`,
                "config:local-1",
            ])
        })

        expect(result.current.orderedConfigs[0]?.name).toBe("変更後ローカル")
        expect(result.current.orderedConfigs[0]?.parts).toHaveLength(1)

        await act(async () => {
            const latestTarget = result.current.configs.find(
                (config) => config.id === createdId,
            )

            // 削除対象が存在するときだけ削除を実行
            if (latestTarget) {
                await result.current.removeConfig(latestTarget)
            }
        })

        expect(result.current.configs.some((config) => config.id === createdId))
            .toBe(false)
    })

    // ログイン時はサーバーAPIから一覧・表示順を取得し、変更操作をAPIへ委譲
    it("ログイン時はサーバーから取得し表示順適用と変更API委譲を行う", async () => {
        useAuthMock.mockReturnValue(createAuthValue({
            status: "authenticated",
            user: {
                id: "user-1",
                displayName: "テストユーザー",
            },
        }))

        const serverA = createServerBuild("srv-1", "ヒルクライム")
        const serverB = createServerBuild("srv-2", "ロングライド")
        const createdBuild = createServerBuild("srv-3", "追加構成")
        const renamedBuild = {...createdBuild, name: "変更後", version: 2}
        const updatedBuild = {
            ...renamedBuild,
            version: 3,
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 800}],
        }

        // 初回取得の完了タイミングを制御するためのPromise
        let resolveBuilds!: (value: SavedBuild[]) => void
        const buildsPromise = new Promise<SavedBuild[]>((resolve) => {
            resolveBuilds = resolve
        })

        vi.spyOn(savedBuildsApi, "fetchSavedBuilds")
            .mockReturnValueOnce(buildsPromise)
            .mockResolvedValue([serverA, serverB])
        vi.spyOn(configOrderApi, "fetchConfigOrder")
            .mockResolvedValue(["config:srv-2"])
        const createSpy = vi.spyOn(savedBuildsApi, "createSavedBuild")
            .mockResolvedValue(createdBuild)
        const renameSpy = vi.spyOn(savedBuildsApi, "renameSavedBuild")
            .mockResolvedValue(renamedBuild)
        const updateSpy = vi.spyOn(savedBuildsApi, "updateSavedBuild")
            .mockResolvedValue(updatedBuild)
        const deleteSpy = vi.spyOn(savedBuildsApi, "deleteSavedBuild")
            .mockResolvedValue(undefined)
        const saveOrderSpy = vi.spyOn(configOrderApi, "saveConfigOrder")
            .mockResolvedValue(["config:srv-1", "config:srv-2"])

        const {result, rerender} = renderCollectionHook(
            ({reloadKey}: {reloadKey: number}) =>
                useConfigCollection({
                    savedBuildsReloadKey: reloadKey,
                    activeConfigId: "srv-2",
                }),
            {initialProps: {reloadKey: 0}},
        )

        // 初回取得の完了前は一覧未準備
        expect(result.current.isAuthenticated).toBe(true)
        expect(result.current.isConfigListReady).toBe(false)

        await act(async () => {
            resolveBuilds([serverA, serverB])
        })

        await waitFor(() => {
            expect(result.current.isConfigListReady).toBe(true)
        })

        // サーバー表示順に従い、順序未登録の構成は末尾へ補う
        expect(result.current.orderedConfigs.map((config) => config.id))
            .toEqual(["srv-2", "srv-1"])
        expect(result.current.activeConfigName).toBe("ロングライド")

        await act(async () => {
            await result.current.createConfig("追加構成", [])
            await result.current.renameConfig(createdBuild, "変更後")
            await result.current.updateConfig(renamedBuild, [
                {slotKey: "frame", partId: 1, price: 100, weight: 800},
            ])
            await result.current.removeConfig(updatedBuild)
            await result.current.saveConfigOrder(["config:srv-1", "config:srv-2"])
        })

        // 一度準備できた後は再取得キーが増えてもisConfigListReadyを維持
        rerender({reloadKey: 1})
        expect(result.current.isConfigListReady).toBe(true)

        expect(createSpy).toHaveBeenCalledWith("追加構成", [])
        expect(renameSpy).toHaveBeenCalledWith("srv-3", 1, "変更後")
        expect(updateSpy).toHaveBeenCalledWith(
            "srv-3",
            2,
            "変更後",
            [{slotKey: "frame", partId: 1}],
        )
        expect(deleteSpy).toHaveBeenCalledWith("srv-3", 3)
        expect(saveOrderSpy).toHaveBeenCalledWith([
            "config:srv-1",
            "config:srv-2",
        ])
    })

    // 未ログインからログイン、さらに未ログインへ戻すと参照元が切り替わる
    it("認証状態の切替に応じてlocalStorageとサーバー一覧を切り替える", async () => {
        saveLocalConfigCollection(
            [{id: "local-1", name: "ローカル構成", parts: []}],
            ["config:local-1"],
        )
        vi.spyOn(savedBuildsApi, "fetchSavedBuilds").mockResolvedValue([
            createServerBuild("srv-1", "サーバー構成"),
        ])
        vi.spyOn(configOrderApi, "fetchConfigOrder").mockResolvedValue([
            "config:srv-1",
        ])

        const {result, rerender} = renderCollectionHook(() =>
            useConfigCollection({
                savedBuildsReloadKey: 0,
                activeConfigId: "srv-1",
            }),
        )

        expect(result.current.configs.map((config) => config.name))
            .toEqual(["ローカル構成"])

        // ログイン状態へ切り替え
        useAuthMock.mockReturnValue(createAuthValue({
            status: "authenticated",
            user: {
                id: "user-1",
                displayName: "テストユーザー",
            },
        }))
        rerender()

        await waitFor(() => {
            expect(result.current.configs.map((config) => config.name))
                .toEqual(["サーバー構成"])
        })
        expect(result.current.activeConfigName).toBe("サーバー構成")

        // 未ログインへ戻すとローカル構成へ切り替わる
        useAuthMock.mockReturnValue(createAuthValue({
            status: "unauthenticated",
        }))
        rerender()

        expect(result.current.configs.map((config) => config.name))
            .toEqual(["ローカル構成"])
    })

    // サーバーの一覧取得・表示順取得が失敗してもエラーを公開して準備完了にする
    it("サーバー取得失敗時はエラーメッセージを返し一覧を準備完了にする", async () => {
        useAuthMock.mockReturnValue(createAuthValue({
            status: "authenticated",
            user: {
                id: "user-1",
                displayName: "テストユーザー",
            },
        }))
        vi.spyOn(savedBuildsApi, "fetchSavedBuilds")
            .mockRejectedValue(new Error("一覧取得失敗"))
        vi.spyOn(configOrderApi, "fetchConfigOrder")
            .mockRejectedValue(new Error("表示順取得失敗"))

        const {result} = renderCollectionHook(() =>
            useConfigCollection({
                savedBuildsReloadKey: 0,
                activeConfigId: "",
            }),
        )

        await waitFor(() => {
            expect(result.current.isConfigListReady).toBe(true)
        })

        expect(result.current.configsErrorMessage).toBe("一覧取得失敗")
        expect(result.current.configOrderErrorMessage).toBe("表示順取得失敗")
    })
})
