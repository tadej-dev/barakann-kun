// @vitest-environment jsdom
import {act, cleanup, renderHook as rtlRenderHook, waitFor} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import * as configOrderApi from "@/api/configOrder"
import {useConfigOrder} from "@/features/simulator/useConfigOrder"
import {QueryClientProvider} from "@tanstack/react-query"
import {createElement, type ReactNode} from "react"

import {createAppQueryClient} from "@/lib/queryClient"
import {createQueryWrapper} from "../../helpers/queryWrapper"

// 各テストに独立したQueryClientProviderを付けてフックを描画
function renderHook<TResult, TProps>(
    callback: (initialProps: TProps) => TResult,
    options?: Parameters<typeof rtlRenderHook<TResult, TProps>>[1],
) {
    return rtlRenderHook(callback, {
        wrapper: createQueryWrapper(),
        ...options,
    })
}

// 各テスト後にDOMとスパイを復元
afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
})

// ログイン時の構成表示順フックの読み込み・保存・失敗時リカバリを検証
describe("useConfigOrder", () => {
    // 未ログイン時はAPIを呼ばず空の表示順を返すことを検証
    it("enabledがfalseのときはAPIを呼ばず空配列を返す", () => {
        const fetchSpy = vi.spyOn(configOrderApi, "fetchConfigOrder")
        const {result} = renderHook(() =>
            useConfigOrder({
                enabled: false,
                userId: null,
                reloadKey: 0,
            }),
        )

        expect(fetchSpy).not.toHaveBeenCalled()
        expect(result.current.order).toEqual([])
        expect(result.current.isLoading).toBe(false)
        expect(result.current.hasLoaded).toBe(false)
    })

    // ログイン時の初期取得と保存成功時の状態更新を検証
    it("ログイン時に表示順を取得しsaveで最新順を保存", async () => {
        vi.spyOn(configOrderApi, "fetchConfigOrder").mockResolvedValue([
            "config:1",
            "config:2",
        ])
        const saveSpy = vi
            .spyOn(configOrderApi, "saveConfigOrder")
            .mockResolvedValue(["config:2", "config:1"])

        const {result} = renderHook(() =>
            useConfigOrder({
                enabled: true,
                userId: "user-1",
                reloadKey: 1,
            }),
        )

        await waitFor(() => {
            expect(result.current.hasLoaded).toBe(true)
        })
        expect(result.current.order).toEqual(["config:1", "config:2"])

        let saved: string[] | undefined = []
        await act(async () => {
            saved = await result.current.save(["config:2", "config:1"])
        })

        expect(saveSpy).toHaveBeenCalledWith(["config:2", "config:1"])
        expect(saved).toEqual(["config:2", "config:1"])
        expect(result.current.order).toEqual(["config:2", "config:1"])
    })

    // 保存失敗時にエラーメッセージが保持され再取得で復元されることを検証
    it("保存失敗時にエラーを保持したままサーバー状態を再取得", async () => {
        const fetchSpy = vi
            .spyOn(configOrderApi, "fetchConfigOrder")
            .mockResolvedValue(["config:1", "config:2"])
        vi.spyOn(configOrderApi, "saveConfigOrder").mockRejectedValue(
            new Error("保存に失敗しました"),
        )

        const {result} = renderHook(() =>
            useConfigOrder({
                enabled: true,
                userId: "user-1",
                reloadKey: 1,
            }),
        )

        await waitFor(() => {
            expect(result.current.hasLoaded).toBe(true)
        })

        await act(async () => {
            await expect(
                result.current.save(["config:2", "config:1"]),
            ).rejects.toThrow("保存に失敗しました")
        })

        expect(result.current.errorMessage).toBe("保存に失敗しました")
        // 失敗後にサーバーの最新順序を再取得して整合を保つ
        expect(fetchSpy).toHaveBeenCalledTimes(2)
        expect(result.current.order).toEqual(["config:1", "config:2"])
    })

    // 初期取得失敗時にerrorMessageへ失敗理由が設定されることを検証
    it("初期取得失敗時にerrorMessageへ失敗理由を設定", async () => {
        vi.spyOn(configOrderApi, "fetchConfigOrder").mockRejectedValue(
            new Error("表示順の取得に失敗しました"),
        )

        const {result} = renderHook(() =>
            useConfigOrder({
                enabled: true,
                userId: "user-1",
                reloadKey: 1,
            }),
        )

        await waitFor(() => {
            expect(result.current.errorMessage).toBe("表示順の取得に失敗しました")
        })
        expect(result.current.order).toEqual([])
    })

    // 連続保存キューの途中でユーザーが変わった場合、後続の保留保存を送らないことを検証
    it("保存キュー処理中にユーザーが変わると保留中の次保存を中断する", async () => {
        vi.spyOn(configOrderApi, "fetchConfigOrder").mockResolvedValue([
            "config:1",
            "config:2",
        ])
        let resolveFirstSave!: (order: string[]) => void // 1回目の保存応答を解決する関数
        const saveSpy = vi
            .spyOn(configOrderApi, "saveConfigOrder")
            .mockImplementationOnce(
                () => new Promise((resolve) => {
                    resolveFirstSave = resolve
                }),
            )
            .mockResolvedValue(["config:1", "config:2"])

        const {result, rerender} = renderHook(
            ({userId}: {userId: string}) =>
                useConfigOrder({
                    enabled: true,
                    userId,
                    reloadKey: 1,
                }),
            {initialProps: {userId: "user-1"}},
        )

        await waitFor(() => {
            expect(result.current.hasLoaded).toBe(true)
        })

        // 1回目の保存を開始し、完了前に2回目の保存をキューへ積む
        let queuePromise!: Promise<string[]>
        act(() => {
            queuePromise = result.current.save(["config:2", "config:1"])
            void result.current.save(["config:1", "config:2"])
        })

        // 1回目の完了前に別ユーザーへ切り替え
        rerender({userId: "user-2"})
        await waitFor(() => {
            expect(result.current.hasLoaded).toBe(true)
        })

        // 1回目の保存応答を解決
        await act(async () => {
            resolveFirstSave(["config:2", "config:1"])
            await queuePromise
        })

        // ユーザー切替後に保留中だった2回目の保存は送信されない
        expect(saveSpy).toHaveBeenCalledTimes(1)
    })

    // 前ユーザーの保存通信中に別ユーザーが保存しても、新ユーザーの保存が取りこぼされないことを検証
    it("前ユーザーの保存中に別ユーザーがsaveを呼んでも新ユーザーの並び順を保存する", async () => {
        vi.spyOn(configOrderApi, "fetchConfigOrder").mockResolvedValue([
            "config:1",
            "config:2",
        ])
        let resolveUser1Save!: (order: string[]) => void // ユーザー1の保存応答を解決する関数
        const saveSpy = vi
            .spyOn(configOrderApi, "saveConfigOrder")
            .mockImplementationOnce(
                () => new Promise((resolve) => {
                    resolveUser1Save = resolve
                }),
            )
            .mockResolvedValueOnce(["config:2", "config:1"])

        const {result, rerender} = renderHook(
            ({userId}: {userId: string}) =>
                useConfigOrder({
                    enabled: true,
                    userId,
                    reloadKey: 1,
                }),
            {initialProps: {userId: "user-1"}},
        )

        await waitFor(() => {
            expect(result.current.hasLoaded).toBe(true)
        })

        // ユーザー1の保存を開始（完了前に保留）
        let user1Promise!: Promise<string[]>
        act(() => {
            user1Promise = result.current.save(["config:1", "config:2"])
        })

        // ユーザー2へ切り替えて読み込み完了後に保存を実行
        rerender({userId: "user-2"})
        await waitFor(() => {
            expect(result.current.hasLoaded).toBe(true)
        })

        let user2Saved: string[] | undefined
        await act(async () => {
            user2Saved = await result.current.save(["config:2", "config:1"])
        })

        // ユーザー2の保存が独立したキューで実行・反映される
        expect(saveSpy).toHaveBeenCalledTimes(2)
        expect(user2Saved).toEqual(["config:2", "config:1"])
        expect(result.current.order).toEqual(["config:2", "config:1"])

        await act(async () => {
            resolveUser1Save(["config:1", "config:2"])
            await user1Promise
        })
    })

    // 画面遷移後の再マウントでは有効期限内のキャッシュを使い、表示順を再取得しない
    it("有効期限内の再マウントでは表示順を再取得しない", async () => {
        const fetchSpy = vi
            .spyOn(configOrderApi, "fetchConfigOrder")
            .mockResolvedValue(["config:2", "config:1"])
        // 本番相当のgcTimeを持つ共有QueryClient
        const sharedClient = createAppQueryClient()
        // 2回のマウントで共有するラッパー
        const wrapper = ({children}: {children: ReactNode}) =>
            createElement(QueryClientProvider, {client: sharedClient}, children)

        const firstMount = rtlRenderHook(
            () => useConfigOrder({enabled: true, userId: "user-1", reloadKey: 0}),
            {wrapper},
        )

        await waitFor(() => {
            expect(firstMount.result.current.hasLoaded).toBe(true)
        })
        firstMount.unmount()

        // 画面遷移で戻った再マウントを再現
        const secondMount = rtlRenderHook(
            () => useConfigOrder({enabled: true, userId: "user-1", reloadKey: 0}),
            {wrapper},
        )

        await waitFor(() => {
            expect(secondMount.result.current.order).toEqual(["config:2", "config:1"])
        })
        expect(fetchSpy).toHaveBeenCalledTimes(1)
    })
})
