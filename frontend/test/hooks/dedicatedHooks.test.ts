// @vitest-environment jsdom
import {act, cleanup, renderHook} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {useAutoLoadActiveConfig} from "@/features/simulator/hooks/useAutoLoadActiveConfig"
import {useAbortableTask} from "@/hooks/useAbortableTask"
import {useAsyncScopeGuard} from "@/hooks/useAsyncScopeGuard"
import {useAutoClearNotice} from "@/hooks/useAutoClearNotice"
import {useConsumeUrlSearchParam} from "@/hooks/useConsumeUrlSearchParam"

// 各テスト後にDOM・タイマー・URL状態を復元
afterEach(() => {
    cleanup()
    vi.useRealTimers()
    window.history.replaceState(null, "", "/")
})

// 自動消去通知フックの表示・再設定・手動消去・アンマウント解放を保証
describe("useAutoClearNotice", () => {
    // 指定時間経過で消去され、連続表示でタイマーが延長されることを検証
    it("指定時間後に自動消去し、連続表示でタイマーを延長する", () => {
        vi.useFakeTimers()
        const {result} = renderHook(() => useAutoClearNotice(5000))

        act(() => {
            result.current.showNotice("1件目")
        })
        expect(result.current.notice).toBe("1件目")

        // 4秒経過後に差し替えると残り時間が延長される
        act(() => {
            vi.advanceTimersByTime(4000)
            result.current.showNotice("2件目")
        })
        act(() => {
            vi.advanceTimersByTime(2000)
        })
        expect(result.current.notice).toBe("2件目")

        act(() => {
            vi.advanceTimersByTime(3000)
        })
        expect(result.current.notice).toBeNull()
    })

    // clearNoticeで即座に消去でき、アンマウント時も未完了タイマーが発火しないことを検証
    it("clearNoticeで即座に消去しアンマウント時にタイマーを解放する", () => {
        vi.useFakeTimers()
        const {result, unmount} = renderHook(() => useAutoClearNotice(5000))

        act(() => {
            result.current.showNotice("表示中")
        })
        act(() => {
            result.current.clearNotice()
        })
        expect(result.current.notice).toBeNull()

        act(() => {
            result.current.showNotice("破棄前")
        })
        unmount()
        expect(vi.getTimerCount()).toBe(0)
    })
})

// 中断可能な非同期タスクフックの再実行・明示中断・アンマウント中断を保証
describe("useAbortableTask", () => {
    // 再実行で旧タスクが中断され、アンマウントでも進行中タスクが中断されることを検証
    it("再実行・abortTask・アンマウントで進行中タスクを中断する", () => {
        const {result, unmount} = renderHook(() => useAbortableTask())
        const first = result.current.startTask() // 1回目のタスクハンドル

        expect(first.isCurrent()).toBe(true)
        expect(first.signal.aborted).toBe(false)

        // 2回目開始で1回目が自動中断される
        const second = result.current.startTask()
        expect(first.signal.aborted).toBe(true)
        expect(first.isCurrent()).toBe(false)
        expect(second.isCurrent()).toBe(true)

        // abortTaskで2回目が中断される
        result.current.abortTask()
        expect(second.signal.aborted).toBe(true)
        expect(second.isCurrent()).toBe(false)

        // アンマウントで3回目が自動中断される
        const third = result.current.startTask()
        unmount()
        expect(third.signal.aborted).toBe(true)
        expect(third.isCurrent()).toBe(false)
    })
})

// URLクエリ1回消費フックの読み取り・除去・不一致時保持を保証
describe("useConsumeUrlSearchParam", () => {
    // 期待値と一致したクエリだけを読み取ってURLから除去し、他クエリとハッシュを保持
    it("一致したクエリだけを読み取ってURLから除去する", () => {
        window.history.replaceState(
            null,
            "",
            "/?authError=google-cancelled&keep=1#section",
        )

        const {result} = renderHook(() =>
            useConsumeUrlSearchParam("authError", "google-cancelled"),
        )

        expect(result.current).toBe("google-cancelled")
        expect(window.location.search).toBe("?keep=1")
        expect(window.location.hash).toBe("#section")
    })

    // 期待値と一致しないクエリはURLを書き換えずに残すことを検証
    it("期待値と一致しないクエリはURLから除去しない", () => {
        window.history.replaceState(null, "", "/?authError=other-error")

        const {result} = renderHook(() =>
            useConsumeUrlSearchParam("authError", "google-cancelled"),
        )

        expect(result.current).toBe("other-error")
        expect(window.location.search).toBe("?authError=other-error")
    })
})

// 非同期スコープガードのスコープ切替・アンマウント無効化を保証
describe("useAsyncScopeGuard", () => {
    // スコープ切替前とアンマウント前に取得した判定関数が無効化されることを検証
    it("スコープキー変更とアンマウントで旧世代の判定関数をfalseにする", () => {
        const {result, rerender, unmount} = renderHook(
            ({scope}: {scope: string | null}) => useAsyncScopeGuard(scope),
            {initialProps: {scope: "user-1" as string | null}},
        )
        const guard1 = result.current() // user-1時点の有効判定関数

        expect(guard1()).toBe(true)

        // スコープ切替で旧判定は無効、新判定は有効
        rerender({scope: "user-2"})
        const guard2 = result.current() // user-2時点の有効判定関数
        expect(guard1()).toBe(false)
        expect(guard2()).toBe(true)

        // アンマウントで最新判定も無効になる
        unmount()
        expect(guard2()).toBe(false)
    })
})

// 未読込構成の自動復元フックが一覧準備後に1回だけ復元し無限リトライしないことを保証
describe("useAutoLoadActiveConfig", () => {
    // 一覧準備前は呼ばず、準備完了後に1回だけselectConfigを呼び、再描画で重複しないことを検証
    it("一覧準備後に未読込構成を1回だけ自動復元し、重複実行しない", () => {
        const selectConfig = vi.fn(async () => {}) // 構成読み込みモック
        const config = {
            id: "cfg-1",
            name: "構成1",
            version: 1,
            parts: [],
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
        }
        const {rerender} = renderHook(
            ({
                isConfigListReady,
                isActiveConfigLoaded,
            }: {
                isConfigListReady: boolean // 一覧準備完了フラグ
                isActiveConfigLoaded: boolean // 読込完了フラグ
            }) =>
                useAutoLoadActiveConfig({
                    activeConfig: config,
                    isConfigListReady,
                    isActiveConfigLoaded,
                    selectConfig,
                }),
            {
                initialProps: {
                    isConfigListReady: false,
                    isActiveConfigLoaded: false,
                },
            },
        )

        // 一覧準備前は自動復元しない
        expect(selectConfig).not.toHaveBeenCalled()

        // 一覧準備完了で1回だけ自動復元
        rerender({isConfigListReady: true, isActiveConfigLoaded: false})
        expect(selectConfig).toHaveBeenCalledTimes(1)
        expect(selectConfig).toHaveBeenCalledWith(config)

        // 同一構成IDのまま再描画しても無限リトライしない
        rerender({isConfigListReady: true, isActiveConfigLoaded: false})
        expect(selectConfig).toHaveBeenCalledTimes(1)

        // 読込完了後に再度未読込へ戻った場合は再び復元できる
        rerender({isConfigListReady: true, isActiveConfigLoaded: true})
        rerender({isConfigListReady: true, isActiveConfigLoaded: false})
        expect(selectConfig).toHaveBeenCalledTimes(2)
    })
})
