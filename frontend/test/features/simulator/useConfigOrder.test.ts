// @vitest-environment jsdom
import {act, cleanup, renderHook, waitFor} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import * as configOrderApi from "@/api/configOrder"
import {useConfigOrder} from "@/features/simulator/useConfigOrder"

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
})
