// @vitest-environment jsdom
import {act, cleanup, renderHook as rtlRenderHook, waitFor} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import * as savedBuildsApi from "@/api/savedBuilds"
import {useSavedBuilds} from "@/features/saved-builds/useSavedBuilds"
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

// テスト用の保存構成データを作成
function createBuild(id: string, name: string, version = 1): savedBuildsApi.SavedBuild {
    return {
        id,
        name,
        version,
        parts: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
    }
}

// 各テスト後にDOMとスパイを復元
afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
})

// ログイン時の保存構成一覧・CRUD操作・エラー管理フックを検証
describe("useSavedBuilds", () => {
    // 未ログイン時はAPIを呼ばず空一覧を返すことを検証
    it("enabledがfalseのときはAPIを呼ばず空一覧を返す", () => {
        const fetchSpy = vi.spyOn(savedBuildsApi, "fetchSavedBuilds")
        const {result} = renderHook(() =>
            useSavedBuilds({enabled: false, userId: null}),
        )

        expect(fetchSpy).not.toHaveBeenCalled()
        expect(result.current.builds).toEqual([])
        expect(result.current.isLoading).toBe(false)
    })

    // 初期取得から作成・名前変更・更新・削除までの状態遷移を検証
    it("create・rename・update・removeで保存構成一覧が正しく更新される", async () => {
        const build1 = createBuild("11111111-1111-4111-8111-111111111111", "初期構成")
        const build2 = createBuild("22222222-2222-4222-8222-222222222222", "レース用")
        const renamedBuild2 = createBuild(build2.id, "決戦用", 2)
        const updatedBuild2 = {
            ...renamedBuild2,
            version: 3,
        }

        vi.spyOn(savedBuildsApi, "fetchSavedBuilds").mockResolvedValue([build1])
        vi.spyOn(savedBuildsApi, "createSavedBuild").mockResolvedValue(build2)
        vi.spyOn(savedBuildsApi, "renameSavedBuild").mockResolvedValue(renamedBuild2)
        vi.spyOn(savedBuildsApi, "updateSavedBuild").mockResolvedValue(updatedBuild2)
        vi.spyOn(savedBuildsApi, "deleteSavedBuild").mockResolvedValue(undefined)

        const {result} = renderHook(() =>
            useSavedBuilds({enabled: true, userId: "user-1"}),
        )

        await waitFor(() => {
            expect(result.current.builds).toEqual([build1])
        })

        // 作成
        await act(async () => {
            await result.current.create("レース用", [])
        })
        expect(result.current.builds.map((item) => item.id)).toEqual([
            build2.id,
            build1.id,
        ])

        // 名前変更
        await act(async () => {
            await result.current.rename(build2, "決戦用")
        })
        expect(result.current.builds[0]?.name).toBe("決戦用")

        // 更新
        await act(async () => {
            await result.current.update(renamedBuild2, [])
        })
        expect(result.current.builds[0]?.version).toBe(3)

        // 削除
        await act(async () => {
            await result.current.remove(updatedBuild2)
        })
        expect(result.current.builds.map((item) => item.id)).toEqual([build1.id])
    })

    // API失敗時にエラーメッセージが設定され一覧が壊れないことを検証
    it("削除失敗時にerrorMessageへ失敗理由を反映し一覧を保持", async () => {
        const build1 = createBuild("11111111-1111-4111-8111-111111111111", "初期構成")
        vi.spyOn(savedBuildsApi, "fetchSavedBuilds").mockResolvedValue([build1])
        vi.spyOn(savedBuildsApi, "deleteSavedBuild").mockRejectedValue(
            new Error("競合が発生しました"),
        )

        const {result} = renderHook(() =>
            useSavedBuilds({enabled: true, userId: "user-1"}),
        )

        await waitFor(() => {
            expect(result.current.builds).toEqual([build1])
        })

        await act(async () => {
            await expect(result.current.remove(build1)).rejects.toThrow(
                "競合が発生しました",
            )
        })

        expect(result.current.errorMessage).toBe("競合が発生しました")
        // 削除失敗時は対象構成を一覧に残す
        expect(result.current.builds).toEqual([build1])
    })

    // 初期取得失敗時にerrorMessageへ失敗理由が設定されることを検証
    it("初期取得失敗時にerrorMessageへ失敗理由を設定", async () => {
        vi.spyOn(savedBuildsApi, "fetchSavedBuilds").mockRejectedValue(
            new Error("一覧の取得に失敗しました"),
        )

        const {result} = renderHook(() =>
            useSavedBuilds({enabled: true, userId: "user-1"}),
        )

        await waitFor(() => {
            expect(result.current.errorMessage).toBe("一覧の取得に失敗しました")
        })
        expect(result.current.builds).toEqual([])
    })

    // 作成通信中に別ユーザーへ切り替わっても、前ユーザーの作成結果が混入しないことを検証
    it("create通信中にユーザーが変わっても別ユーザーの一覧を汚染しない", async () => {
        const user1Build = createBuild("11111111-1111-4111-8111-111111111111", "ユーザー1構成")
        const user2Build = createBuild("22222222-2222-4222-8222-222222222222", "ユーザー2構成")
        const lateCreated = createBuild("33333333-3333-4333-8333-333333333333", "遅延作成構成")
        let fetchCount = 0 // ユーザー切替ごとの一覧取得回数
        let resolveCreate!: (build: savedBuildsApi.SavedBuild) => void // 作成応答の解決関数

        vi.spyOn(savedBuildsApi, "fetchSavedBuilds").mockImplementation(async () => {
            fetchCount += 1

            return fetchCount === 1 ? [user1Build] : [user2Build]
        })
        vi.spyOn(savedBuildsApi, "createSavedBuild").mockImplementation(
            () => new Promise((resolve) => {
                resolveCreate = resolve
            }),
        )

        const {result, rerender} = renderHook(
            ({userId}: {userId: string}) =>
                useSavedBuilds({enabled: true, userId}),
            {initialProps: {userId: "user-1"}},
        )

        await waitFor(() => {
            expect(result.current.builds).toEqual([user1Build])
        })

        // ユーザー1で作成を開始（未完了のまま保留）
        let createPromise!: Promise<savedBuildsApi.SavedBuild>
        act(() => {
            createPromise = result.current.create("遅延作成構成", [])
        })

        // 作成完了前にユーザー2へ切り替え
        rerender({userId: "user-2"})
        await waitFor(() => {
            expect(result.current.builds).toEqual([user2Build])
        })

        // ユーザー1の作成応答が遅延到着
        await act(async () => {
            resolveCreate(lateCreated)
            await createPromise
        })

        // ユーザー2の一覧にはユーザー1の作成結果が混入しない
        expect(result.current.builds).toEqual([user2Build])
    })

    // 画面遷移後の再マウントでは有効期限内のキャッシュを使い、APIを再取得しない
    it("有効期限内の再マウントでは保存構成一覧を再取得しない", async () => {
        const build = createBuild("11111111-1111-4111-8111-111111111111", "通勤用")
        const fetchSpy = vi
            .spyOn(savedBuildsApi, "fetchSavedBuilds")
            .mockResolvedValue([build])
        // 本番相当のgcTimeを持つ共有QueryClient
        const sharedClient = createAppQueryClient()
        // 2回のマウントで共有するラッパー
        const wrapper = ({children}: {children: ReactNode}) =>
            createElement(QueryClientProvider, {client: sharedClient}, children)

        const firstMount = rtlRenderHook(
            () => useSavedBuilds({enabled: true, userId: "user-1"}),
            {wrapper},
        )

        await waitFor(() => {
            expect(firstMount.result.current.builds).toEqual([build])
        })
        firstMount.unmount()

        // 画面遷移で戻った再マウントを再現
        const secondMount = rtlRenderHook(
            () => useSavedBuilds({enabled: true, userId: "user-1"}),
            {wrapper},
        )

        await waitFor(() => {
            expect(secondMount.result.current.builds).toEqual([build])
        })
        expect(fetchSpy).toHaveBeenCalledTimes(1)
    })
})
