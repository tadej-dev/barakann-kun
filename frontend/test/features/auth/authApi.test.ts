import {afterEach, describe, expect, it, vi} from "vitest"

import {
    clearCsrfTokenCache,
    deleteAccount,
    executeWithCsrfToken,
    fetchAuthSession,
    fetchCsrfToken,
    logout,
    startGoogleLogin,
    updateDisplayName,
} from "@/features/auth/authApi"

// セッション取得とCSRF付きのログイン・ログアウト・アカウント削除を確認
describe("authApi", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    // セッションなしはエラーではなく、認証済みfalseとしてUIへ渡す
    it("未ログイン状態を取得する", async () => {
        // 未ログインのセッションを返すモック
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({
            authenticated: false,
            user: null,
        }), {
            headers: {"content-type": "application/json"},
        }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(fetchAuthSession()).resolves.toEqual({
            authenticated: false,
            user: null,
        })
    })

    // セッションからはIDと表示名だけを保持し、メールアドレスや画像は受け取っても残さない
    it("ログイン済みユーザーを取得する", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
            authenticated: true,
            user: {
                id: "user-1",
                displayName: "Test User",
                email: "test@example.com",
                image: null,
            },
        }), {
            headers: {"content-type": "application/json"},
        })))

        await expect(fetchAuthSession()).resolves.toEqual({
            authenticated: true,
            user: {
                id: "user-1",
                displayName: "Test User",
            },
        })
    })

    // Auth.jsの設定不足は、スタックトレースではなく利用者向けメッセージに変換
    it("APIの認証設定エラーを画面表示用メッセージへ変換する", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
            error: {
                code: "AUTH_NOT_CONFIGURED",
                message:
                    "認証設定が未完了です。api/.dev.varsにAUTH_SECRETを設定してください。",
            },
        }), {
            status: 503,
            headers: {"content-type": "application/json"},
        })))

        await expect(fetchAuthSession()).rejects.toThrow(
            "認証設定が未完了です。api/.dev.varsにAUTH_SECRETを設定してください。",
        )
    })

    // Googleログイン開始前にCSRFを取得し、Auth.jsへ安全な戻り先を渡す
    it("CSRFトークン付きPOSTでGoogleログインURLを取得する", async () => {
        // CSRF取得とログインURL取得の応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-token",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                url: "https://accounts.google.com/o/oauth2/v2/auth?...",
            }), {
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(startGoogleLogin("/simulator")).resolves.toBe(
            "https://accounts.google.com/o/oauth2/v2/auth?...",
        )

        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            "/api/auth/signin/google",
            expect.objectContaining({
                method: "POST",
                credentials: "same-origin",
                headers: expect.objectContaining({
                    "X-Auth-Return-Redirect": "1",
                }),
                body: "csrfToken=csrf-token&callbackUrl=%2Fsimulator",
            }),
        )
    })

    // ログアウトもGETではなくCSRF付きPOSTでセッションを終了
    it("CSRFトークンを使ってログアウトする", async () => {
        // CSRF取得とログアウトの応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-token",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(null, {status: 204}))
        vi.stubGlobal("fetch", fetchMock)

        await expect(logout()).resolves.toBeUndefined()

        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            "/api/auth/logout",
            expect.objectContaining({
                method: "POST",
                body: "csrfToken=csrf-token&callbackUrl=%2Fapi%2Fauth%2Fsession",
            }),
        )
    })

    // アカウント削除は確認ダイアログから呼ばれる破壊的操作としてCSRFを要求
    it("CSRFトークンを使ってアカウントを削除する", async () => {
        // CSRF取得とアカウント削除の応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-token",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(null, {status: 204}))
        vi.stubGlobal("fetch", fetchMock)

        await expect(deleteAccount()).resolves.toBeUndefined()

        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            "/api/account",
            expect.objectContaining({
                method: "DELETE",
                body: JSON.stringify({csrfToken: "csrf-token"}),
            }),
        )
    })

    // 表示名の変更は、CSRFトークンを付けて送り、サーバーが保存した値を返す
    it("CSRFトークンを使って表示名を変更する", async () => {
        // CSRF取得と表示名変更の応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-token",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                displayName: "サイクリスト",
            }), {
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(updateDisplayName("サイクリスト")).resolves.toBe("サイクリスト")

        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            "/api/account",
            expect.objectContaining({
                method: "PATCH",
                body: JSON.stringify({
                    csrfToken: "csrf-token",
                    displayName: "サイクリスト",
                }),
            }),
        )
    })

    // 入力エラーは、サーバーのメッセージを加工せずダイアログに出せる形で返す
    it("表示名の入力エラーをメッセージとして返す", async () => {
        // CSRF取得と入力エラーの応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-token",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                error: {
                    code: "INVALID_DISPLAY_NAME",
                    message: "表示名は1〜100文字で入力してください",
                },
            }), {
                status: 400,
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(updateDisplayName("")).rejects.toThrow(
            "表示名は1〜100文字で入力してください",
        )
    })

    // 連続したCSRFトークン取得ではキャッシュを再利用し、同時呼び出しも1回にまとめる
    it("CSRFトークンをキャッシュし同時取得も1回にまとめる", async () => {
        // CSRF取得APIの応答モック
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({
            csrfToken: "cached-csrf",
        }), {
            headers: {"content-type": "application/json"},
        }))
        vi.stubGlobal("fetch", fetchMock)

        const [first, second] = await Promise.all([
            fetchCsrfToken(),
            fetchCsrfToken(),
        ])
        const third = await fetchCsrfToken()

        expect(first).toBe("cached-csrf")
        expect(second).toBe("cached-csrf")
        expect(third).toBe("cached-csrf")
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    // CSRF取得が失敗したときは失敗Promiseを残さず、次回呼び出しで再取得できる
    it("CSRF取得失敗後はキャッシュを残さず次回再取得できる", async () => {
        // 1回目は500失敗、2回目は成功を返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(null, {status: 500}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "recovered-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(fetchCsrfToken()).rejects.toThrow("変更操作の準備に失敗しました")
        await expect(fetchCsrfToken()).resolves.toBe("recovered-csrf")
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    // キャッシュ済みトークンが403 INVALID_CSRF_TOKENになった場合は再取得して1回だけ再試行
    it("キャッシュ済みCSRFが403不一致のときは再取得して1回再試行する", async () => {
        // 初回CSRF取得・403応答・CSRF再取得・再試行成功のモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "stale-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                error: {
                    code: "INVALID_CSRF_TOKEN",
                    message: "不正なリクエストです",
                },
            }), {
                status: 403,
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "fresh-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                displayName: "更新後",
            }), {
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        // 先にキャッシュへ古いトークンを格納
        expect(await fetchCsrfToken()).toBe("stale-csrf")
        await expect(updateDisplayName("更新後")).resolves.toBe("更新後")
        expect(fetchMock).toHaveBeenCalledTimes(4)
        expect(fetchMock).toHaveBeenNthCalledWith(
            4,
            "/api/account",
            expect.objectContaining({
                method: "PATCH",
                body: JSON.stringify({
                    csrfToken: "fresh-csrf",
                    displayName: "更新後",
                }),
            }),
        )
    })

    // 再試行後も403 INVALID_CSRF_TOKENが返る場合は無限ループせずエラーを投げる
    it("再試行でも403 CSRF不一致ならエラーを投げて終了する", async () => {
        // 403 CSRF不一致レスポンスを生成
        const invalidCsrfResponse = () => new Response(JSON.stringify({
            error: {
                code: "INVALID_CSRF_TOKEN",
                message: "不正なリクエストです",
            },
        }), {
            status: 403,
            headers: {"content-type": "application/json"},
        })
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "stale-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(invalidCsrfResponse())
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "fresh-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(invalidCsrfResponse())
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "after-failed-retry-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await fetchCsrfToken()
        await expect(updateDisplayName("更新後")).rejects.toThrow(
            "不正なリクエストです",
        )
        expect(fetchMock).toHaveBeenCalledTimes(4)
        // 再試行失敗に使ったfresh-csrfも破棄されているため、次回取得はサーバーへ問い合わせる
        await expect(fetchCsrfToken()).resolves.toBe("after-failed-retry-csrf")
        expect(fetchMock).toHaveBeenCalledTimes(5)
    })

    // ログアウト実行時はキャッシュを破棄し、次回CSRF取得でサーバーへ問い合わせる
    it("ログアウト実行後にCSRFトークンキャッシュを破棄する", async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "first-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "logout-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(null, {status: 204}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "after-logout-csrf",
            }), {
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        expect(await fetchCsrfToken()).toBe("first-csrf")
        await logout()
        expect(await fetchCsrfToken()).toBe("after-logout-csrf")
        expect(fetchMock).toHaveBeenCalledTimes(4)
    })

    // 並行する2つの変更APIが同時に403 CSRF不一致を受けた場合、CSRF再取得は1回に共有し両方成功
    it("同時403 CSRF不一致時にCSRF再取得を1回へ共有して両方再試行成功する", async () => {
        let csrfCallCount = 0 // CSRF取得APIの呼び出し回数
        let resolveFreshCsrf!: (response: Response) => void // 2回目のCSRF取得を解決する関数
        const fetchMock = vi.fn((url: string, init?: RequestInit) => {
            // CSRF取得エンドポイントの応答
            if (url === "/api/auth/csrf") {
                csrfCallCount += 1
                // 初回は失効予定のトークンを即座に返す
                if (csrfCallCount === 1) {
                    return Promise.resolve(new Response(JSON.stringify({
                        csrfToken: "stale-csrf",
                    }), {headers: {"content-type": "application/json"}}))
                }
                // 2回目は両方の403処理が合流できるよう遅延解決
                return new Promise<Response>((resolve) => {
                    resolveFreshCsrf = resolve
                })
            }

            const parsed = JSON.parse(String(init?.body)) as {csrfToken: string; displayName: string}
            // 古いトークンには403 CSRF不一致を返す
            if (parsed.csrfToken === "stale-csrf") {
                return Promise.resolve(new Response(JSON.stringify({
                    error: {code: "INVALID_CSRF_TOKEN", message: "不正なリクエストです"},
                }), {status: 403, headers: {"content-type": "application/json"}}))
            }

            return Promise.resolve(new Response(JSON.stringify({
                displayName: parsed.displayName,
            }), {headers: {"content-type": "application/json"}}))
        })
        vi.stubGlobal("fetch", fetchMock)

        // 先にキャッシュへ古いトークンを格納
        expect(await fetchCsrfToken()).toBe("stale-csrf")

        // 2つの変更APIを並行実行し、両方403から再取得待機へ入るのを待つ
        const firstPromise = updateDisplayName("名前A")
        const secondPromise = updateDisplayName("名前B")
        await vi.waitFor(() => {
            expect(csrfCallCount).toBe(2)
            expect(resolveFreshCsrf).toBeTypeOf("function")
        })

        resolveFreshCsrf(new Response(JSON.stringify({
            csrfToken: "fresh-csrf",
        }), {headers: {"content-type": "application/json"}}))

        await expect(firstPromise).resolves.toBe("名前A")
        await expect(secondPromise).resolves.toBe("名前B")
        // CSRF取得は初回1回＋共有再取得1回の計2回のみ
        expect(csrfCallCount).toBe(2)
    })

    // 403でもINVALID_CSRF_TOKEN以外のコードや非JSONでは再試行せず、キャッシュも維持
    it("CSRF不一致以外の403では再試行せずエラーメッセージを返す", async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "valid-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                error: {code: "FORBIDDEN", message: "権限がありません"},
            }), {status: 403, headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                displayName: "次の更新",
            }), {headers: {"content-type": "application/json"}}))
        vi.stubGlobal("fetch", fetchMock)

        await fetchCsrfToken()
        await expect(updateDisplayName("権限外")).rejects.toThrow("権限がありません")
        // キャッシュが維持されているため次の更新でもCSRF再取得しない
        await expect(updateDisplayName("次の更新")).resolves.toBe("次の更新")
        expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    // 非JSON本文の403応答ではCSRF不一致とみなさず再試行しない
    it("非JSON本文の403応答では再試行しない", async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "valid-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response("Forbidden", {
                status: 403,
                headers: {"content-type": "text/plain"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await fetchCsrfToken()
        await expect(updateDisplayName("非JSON403")).rejects.toThrow(
            "表示名の変更に失敗しました",
        )
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    // キャッシュ経由でない初回取得直後の403では再試行せず、失敗トークンを破棄
    it("キャッシュ未使用の初回403では再試行せずキャッシュを破棄する", async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "initial-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                error: {code: "INVALID_CSRF_TOKEN", message: "不正なリクエストです"},
            }), {status: 403, headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "next-csrf",
            }), {headers: {"content-type": "application/json"}}))
        vi.stubGlobal("fetch", fetchMock)

        await expect(updateDisplayName("初回失敗")).rejects.toThrow("不正なリクエストです")
        expect(fetchMock).toHaveBeenCalledTimes(2)
        // 失敗トークンは破棄されているため次回のCSRF取得はサーバーへ問い合わせる
        expect(await fetchCsrfToken()).toBe("next-csrf")
        expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    // CSRF取得進行中にclearCsrfTokenCacheが呼ばれたら、完了後の古いトークンをキャッシュへ残さない
    it("CSRF取得中にキャッシュ破棄された場合は古い結果を書き戻さない", async () => {
        let resolveFirst!: (response: Response) => void // 初回CSRF取得を解決する関数
        const fetchMock = vi.fn()
            .mockImplementationOnce(() => new Promise<Response>((resolve) => {
                resolveFirst = resolve
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "new-generation-csrf",
            }), {headers: {"content-type": "application/json"}}))
        vi.stubGlobal("fetch", fetchMock)

        const firstRequest = fetchCsrfToken()
        clearCsrfTokenCache()
        resolveFirst(new Response(JSON.stringify({
            csrfToken: "old-generation-csrf",
        }), {headers: {"content-type": "application/json"}}))

        await expect(firstRequest).resolves.toBe("old-generation-csrf")
        // 古い世代の結果は書き戻さず、次回は再取得
        await expect(fetchCsrfToken()).resolves.toBe("new-generation-csrf")
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    // 中断済みAbortSignalが渡された場合はCSRF取得を実行せず即座に中断エラーを投げる
    it("中断済みAbortSignalではCSRF取得を行わず中断エラーを投げる", async () => {
        const fetchMock = vi.fn()
        vi.stubGlobal("fetch", fetchMock)
        const controller = new AbortController()
        controller.abort()

        await expect(
            executeWithCsrfToken(() => fetch("/api/builds"), {signal: controller.signal}),
        ).rejects.toThrow()
        expect(fetchMock).not.toHaveBeenCalled()
    })

    // ログアウト通信例外時も事前キャッシュ・通信中の並行取得ともに破棄し残留させない
    it("ログアウトの通信例外後もCSRFキャッシュを残さない", async () => {
        let rejectLogout!: (error: Error) => void // ログアウト通信を失敗させる関数
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "before-logout-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "logout-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockImplementationOnce(() => new Promise<Response>((_, reject) => {
                rejectLogout = reject
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "concurrent-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "fresh-after-error",
            }), {headers: {"content-type": "application/json"}}))
        vi.stubGlobal("fetch", fetchMock)

        // 事前にキャッシュを作成してからログアウトを開始
        expect(await fetchCsrfToken()).toBe("before-logout-csrf")
        const logoutPromise = logout()
        await vi.waitFor(() => {
            expect(rejectLogout).toBeTypeOf("function")
        })

        // ログアウト通信中に別処理でキャッシュが入っても、finallyの破棄で消えることを確認
        expect(await fetchCsrfToken()).toBe("concurrent-csrf")
        rejectLogout(new Error("network down"))
        await expect(logoutPromise).rejects.toThrow("network down")
        await expect(fetchCsrfToken()).resolves.toBe("fresh-after-error")
        expect(fetchMock).toHaveBeenCalledTimes(5)
    })

    // アカウント削除が通信例外で失敗しても事前キャッシュを破棄して残留させない
    it("アカウント削除の通信例外後もCSRFキャッシュを残さない", async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "before-delete-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "delete-csrf",
            }), {headers: {"content-type": "application/json"}}))
            .mockRejectedValueOnce(new Error("network down"))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "fresh-after-delete-error",
            }), {headers: {"content-type": "application/json"}}))
        vi.stubGlobal("fetch", fetchMock)

        expect(await fetchCsrfToken()).toBe("before-delete-csrf")
        await expect(deleteAccount()).rejects.toThrow("network down")
        await expect(fetchCsrfToken()).resolves.toBe("fresh-after-delete-error")
        expect(fetchMock).toHaveBeenCalledTimes(4)
    })
})
