// @vitest-environment jsdom

import {act, cleanup, renderHook, waitFor} from "@testing-library/react"
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import {
    AUTH_LOGOUT_FLUSH_EVENT,
    type LogoutFlushDetail,
} from "@/features/auth/authEvents"
import {useLogoutWithSave} from "@/features/auth/useLogoutWithSave"
import {loadLocalOrigin} from "@/lib/local-config-sync"
import {loadLocalConfigCollection} from "@/lib/simulator-storage"

// useAuthを差し替え、ログアウトが呼ばれたかだけを見る
const {logoutMock} = vi.hoisted(() => ({logoutMock: vi.fn()}))

vi.mock("@/features/auth/useAuth", () => ({
    useAuth: () => ({
        user: {id: "user-1", displayName: "テスト"},
        logout: logoutMock,
    }),
}))

// テスト途中で残ったフラッシュ監視を解除するためのAbortController一覧
const flushListenerControllers: AbortController[] = []

// 自動保存の確定依頼に指定した結果で応答し、呼び出し回数を記録
function respondToFlush(ok: boolean) {
    const controller = new AbortController() // afterEachで確実に解除するための制御子
    const handler = vi.fn((event: Event) => {
        // 自動保存の確定依頼の内容
        const detail = (event as CustomEvent<LogoutFlushDetail>).detail

        detail.handled = true
        detail.respond(ok)
    }) // 確定依頼の受信記録
    flushListenerControllers.push(controller)
    window.addEventListener(AUTH_LOGOUT_FLUSH_EVENT, handler, {
        once: true,
        signal: controller.signal,
    })

    return handler
}

// ログアウト保存で取得するAPIを空データで返す
function stubFetch() {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
        // 取得先のURL
        const url = String(input)

        // 構成表示順の取得では保存済みの順序を返す
        if (url.includes("/api/config-order")) {
            return new Response(JSON.stringify({items: ["config:1"]}), {
                status: 200,
                headers: {"content-type": "application/json"},
            })
        }

        // 構成一覧の取得では保存済みの構成を返す
        if (url.includes("/api/builds")) {
            return new Response(JSON.stringify([{
                id: "c1",
                name: "保存済み",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [],
            }]), {
                status: 200,
                headers: {"content-type": "application/json"},
            })
        }

        return new Response(JSON.stringify([]), {
            status: 200,
            headers: {"content-type": "application/json"},
        })
    }))
}

// ログアウト時の自動保存確定とログアウト結果の扱いを保証
describe("useLogoutWithSave", () => {
    beforeEach(() => {
        // ログアウトは既定で成功とし、保存先も初期化
        logoutMock.mockReset()
        logoutMock.mockResolvedValue(true)
        window.localStorage.clear()
    })

    afterEach(() => {
        // 発火せずに残ったフラッシュイベント監視をすべて解除
        for (const controller of flushListenerControllers.splice(0)) {
            controller.abort()
        }
        cleanup()
        vi.unstubAllGlobals()
    })

    // 自動保存を確定できなければ、ログアウトしない
    it("自動保存を確定できないときはログアウトしない", async () => {
        respondToFlush(false)
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(result.current.status).toBe("failed")
        })
        expect(result.current.errorMessage)
            .toContain("自動保存を確定できませんでした")
        expect(logoutMock).not.toHaveBeenCalled()
    })

    // 保存できたらログアウト
    it("保存できたらログアウトする", async () => {
        stubFetch()
        respondToFlush(true)
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(logoutMock).toHaveBeenCalledTimes(1)
        })
        // 成功メッセージを閉じるまで残す
        expect(result.current.status).toBe("succeeded")
        // 構成と由来がブラウザへ保存されている
        expect(loadLocalConfigCollection().configs[0]?.name).toBe("保存済み")
        expect(loadLocalOrigin()).toBe("user-1")
    })

    // 自動保存がマウントされていない画面では、保留が無いものとして進む
    it("自動保存が無い画面でもログアウトできる", async () => {
        stubFetch()
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(logoutMock).toHaveBeenCalledTimes(1)
        })
        expect(result.current.status).toBe("succeeded")
    })

    // ログアウトに失敗した場合は、完了扱いにせずエラーを出す
    it("ログアウト失敗時はエラーを表示する", async () => {
        stubFetch()
        logoutMock.mockResolvedValueOnce(false)
        respondToFlush(true)
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(result.current.status).toBe("failed")
        })
        expect(result.current.errorMessage).toContain("ログアウトに失敗しました")
        expect(logoutMock).toHaveBeenCalledTimes(1)
    })

    // 自動保存を確定できない場合の再試行は、保存からやり直す
    it("確定失敗の再試行は保存からやり直す", async () => {
        const firstFlush = respondToFlush(false)
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(result.current.status).toBe("failed")
        })
        expect(firstFlush).toHaveBeenCalledTimes(1)
        expect(result.current.failureKind).toBe("save")

        const retryFlush = respondToFlush(false)
        await act(async () => {
            await result.current.retry()
        })

        expect(retryFlush).toHaveBeenCalledTimes(1)
        expect(logoutMock).not.toHaveBeenCalled()
    })

    // 保存済み後のログアウト再試行が成功したらダイアログを閉じ、二重実行を防ぐことを確認
    it("ログアウト再試行の成功で待機状態へ戻り二重実行しない", async () => {
        stubFetch()
        respondToFlush(true)
        logoutMock.mockResolvedValueOnce(false)
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(result.current.status).toBe("failed")
        })
        expect(result.current.failureKind).toBe("logout")

        let resolveLogout: ((ok: boolean) => void) | undefined
        logoutMock.mockImplementationOnce(
            () => new Promise<boolean>((resolve) => {
                resolveLogout = resolve
            }),
        )

        act(() => {
            void result.current.retry()
            void result.current.retry()
        })

        expect(logoutMock).toHaveBeenCalledTimes(2)
        expect(result.current.status).toBe("saving")

        await act(async () => {
            resolveLogout?.(true)
            await Promise.resolve()
        })

        expect(result.current.status).toBe("idle")
    })

    // ログアウトだけの再試行で再び失敗しても、保存済みの表示を保つ
    it("ログアウト再試行の失敗では保存済みの状態を保つ", async () => {
        stubFetch()
        respondToFlush(true)
        logoutMock.mockResolvedValue(false)
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(result.current.failureKind).toBe("logout")
        })

        await act(async () => {
            await result.current.retry()
        })

        expect(result.current.failureKind).toBe("logout")
        expect(result.current.errorMessage).toContain("ログアウトに失敗しました")
        expect(logoutMock).toHaveBeenCalledTimes(2)
    })

    // 保存せずログアウトする場合も、失敗すればエラーを出す
    it("保存せずログアウトが失敗したらエラーを出す", async () => {
        logoutMock.mockResolvedValueOnce(false)
        const {result} = renderHook(() => useLogoutWithSave())

        await act(async () => {
            await result.current.skipSaveAndLogout()
        })

        expect(result.current.status).toBe("failed")
        expect(result.current.errorMessage).toContain("ログアウトに失敗しました")
    })

    // ログアウト中にキャンセルした場合は、失敗しても再表示しない
    it("ログアウト中のキャンセル後は再表示しない", async () => {
        stubFetch()
        respondToFlush(true)
        // ログアウト完了を後から制御するためのresolve関数
        let resolveLogout: (value: boolean) => void = () => {}
        logoutMock.mockImplementationOnce(() => new Promise<boolean>((resolve) => {
            resolveLogout = resolve
        }))
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })
        await waitFor(() => {
            expect(logoutMock).toHaveBeenCalled()
        })

        act(() => {
            result.current.cancel()
        })
        await act(async () => {
            resolveLogout(false)
            await Promise.resolve()
        })

        expect(result.current.status).toBe("idle")
    })

    // キャンセルした後は、完了イベントが来てもログアウトしない
    it("キャンセル後はログアウトしない", async () => {
        stubFetch()
        respondToFlush(true)
        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })
        act(() => {
            result.current.cancel()
        })

        await act(async () => {
            await Promise.resolve()
        })

        expect(logoutMock).not.toHaveBeenCalled()
        expect(result.current.status).toBe("idle")
    })

    // 自動保存の確定応答が3秒間返らない場合にタイムアウト失敗となることを検証
    it("自動保存の確定が3秒応答しない場合は保存失敗になりログアウトしない", async () => {
        vi.useFakeTimers()

        try {
            stubFetch()
            const controller = new AbortController() // afterEachで解除するための制御子
            flushListenerControllers.push(controller)
            window.addEventListener(
                AUTH_LOGOUT_FLUSH_EVENT,
                (event: Event) => {
                    // 応答を返さずに処理中状態のまま待機させる
                    const detail = (event as CustomEvent<LogoutFlushDetail>).detail

                    detail.handled = true
                },
                {once: true, signal: controller.signal},
            )

            const {result} = renderHook(() => useLogoutWithSave())

            act(() => {
                void result.current.saveAndLogout()
            })

            // 2999ms経過時点ではまだ保存中のまま待機
            await act(async () => {
                await vi.advanceTimersByTimeAsync(2999)
            })
            expect(result.current.status).toBe("saving")

            // 3000ms到達でタイムアウト失敗へ遷移しログアウトしない
            await act(async () => {
                await vi.advanceTimersByTimeAsync(1)
            })
            expect(result.current.status).toBe("failed")
            expect(result.current.failureKind).toBe("save")
            expect(result.current.errorMessage).toContain("自動保存を確定できませんでした")
            expect(logoutMock).not.toHaveBeenCalled()
        } finally {
            vi.useRealTimers()
        }
    })

    // ログアウト保存時にサーバーの構成並び順スナップショットをローカルへ保存することを検証
    it("ログアウト保存時に構成の並び順スナップショットをローカルへ保存", async () => {
        vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
            // 取得先のURL
            const url = String(input)

            // 構成表示順の取得では逆順の並び順を返す
            if (url.includes("/api/config-order")) {
                return new Response(
                    JSON.stringify({items: ["config:c2", "config:c1"]}),
                    {
                        status: 200,
                        headers: {"content-type": "application/json"},
                    },
                )
            }

            // 構成一覧の取得では2件の構成を返す
            if (url.includes("/api/builds")) {
                return new Response(
                    JSON.stringify([
                        {
                            id: "c1",
                            name: "構成1",
                            version: 1,
                            createdAt: "2026-01-01T00:00:00.000Z",
                            updatedAt: "2026-01-01T00:00:00.000Z",
                            parts: [],
                        },
                        {
                            id: "c2",
                            name: "構成2",
                            version: 1,
                            createdAt: "2026-01-02T00:00:00.000Z",
                            updatedAt: "2026-01-02T00:00:00.000Z",
                            parts: [],
                        },
                    ]),
                    {
                        status: 200,
                        headers: {"content-type": "application/json"},
                    },
                )
            }

            return new Response(JSON.stringify([]), {
                status: 200,
                headers: {"content-type": "application/json"},
            })
        }))
        respondToFlush(true)

        const {result} = renderHook(() => useLogoutWithSave())

        act(() => {
            void result.current.saveAndLogout()
        })

        await waitFor(() => {
            expect(result.current.status).toBe("succeeded")
        })

        // ローカルへ保存された構成一覧と並び順
        const savedCollection = loadLocalConfigCollection()

        expect(savedCollection.order).toEqual(["config:c2", "config:c1"])
        expect(savedCollection.configs.map((config) => config.id)).toEqual(["c1", "c2"])
        expect(loadLocalOrigin()).toBe("user-1")
    })
})
