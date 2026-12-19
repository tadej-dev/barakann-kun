// @vitest-environment jsdom

import {QueryClient, QueryClientProvider} from "@tanstack/react-query"
import {act, cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react"
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import {isSafeLoginRedirectUrl} from "@/features/auth/authApi"
import {AuthProvider} from "@/features/auth/AuthProvider"
import {useAuth} from "@/features/auth/useAuth"
import {createQueryWrapper} from "../../helpers/queryWrapper"

// 認証APIを差し替え、セッション取得・ログアウト・表示名変更・削除を検証
const {
    deleteAccountApi,
    fetchAuthSessionApi,
    logoutApi,
    startGoogleLoginApi,
    updateDisplayNameApi,
} = vi.hoisted(() => ({
    deleteAccountApi: vi.fn(),
    fetchAuthSessionApi: vi.fn(),
    logoutApi: vi.fn(),
    startGoogleLoginApi: vi.fn(),
    updateDisplayNameApi: vi.fn(),
}))

// 各テストで使うAPIの最小限の実装（URL検証ヘルパーは実実装をそのまま使う）
vi.mock("@/features/auth/authApi", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/auth/authApi")>()

    return {
        ...actual,
        deleteAccount: deleteAccountApi,
        fetchAuthSession: fetchAuthSessionApi,
        getCurrentCallbackUrl: vi.fn(() => "/"),
        login: vi.fn(),
        logout: logoutApi,
        startGoogleLogin: startGoogleLoginApi,
        updateDisplayName: updateDisplayNameApi,
    }
})

// ログアウトの戻り値を画面に出すだけの確認用コンポーネント
function Probe() {
    const {logout} = useAuth()

    return (
        <button
            type="button"
            onClick={() => {
                void logout().then((ok) => {
                    document.title = ok ? "ok" : "failed"
                })
            }}
        >
            ログアウト
        </button>
    )
}

// ログアウトの成否が呼び出し元へ返ることを保証
describe("AuthProvider", () => {
    beforeEach(() => {
        // 前のテストの呼び出し履歴とモック実装を初期化
        deleteAccountApi.mockReset()
        fetchAuthSessionApi.mockReset()
        fetchAuthSessionApi.mockResolvedValue({
            authenticated: false,
            user: null,
        })
        logoutApi.mockReset()
        startGoogleLoginApi.mockReset()
        updateDisplayNameApi.mockReset()
    })

    afterEach(() => {
        cleanup()
        document.title = ""
    })

    // 成功したときはtrueを返す
    it("ログアウト成功時はtrueを返す", async () => {
        logoutApi.mockResolvedValue(undefined)
        render(<AuthProvider><Probe /></AuthProvider>, {wrapper: createQueryWrapper()})

        await act(async () => {
            fireEvent.click(screen.getByRole("button", {name: "ログアウト"}))
        })

        expect(document.title).toBe("ok")
    })

    // 失敗したときはfalseを返す
    it("ログアウト失敗時はfalseを返す", async () => {
        logoutApi.mockRejectedValue(new Error("failed"))
        render(<AuthProvider><Probe /></AuthProvider>, {wrapper: createQueryWrapper()})

        await act(async () => {
            fireEvent.click(screen.getByRole("button", {name: "ログアウト"}))
        })

        expect(document.title).toBe("failed")
    })

    // 初回セッション取得が失敗した場合はerror状態と理由を返す
    it("セッション取得失敗時はerror状態になる", async () => {
        fetchAuthSessionApi.mockRejectedValue(new Error("認証サーバー障害"))

        // 認証状態とエラー理由を表示する確認用コンポーネント
        function StatusProbe() {
            const {status, errorMessage} = useAuth()

            return <div>{status}:{errorMessage}</div>
        }

        render(<AuthProvider><StatusProbe /></AuthProvider>, {
            wrapper: createQueryWrapper(),
        })

        await waitFor(() => {
            screen.getByText("error:認証サーバー障害")
        })
    })

    // 表示名変更でキャッシュを即時差し替え、アカウント削除で未認証へ戻る
    it("表示名変更とアカウント削除がキャッシュへ即時反映される", async () => {
        fetchAuthSessionApi.mockResolvedValue({
            authenticated: true,
            user: {
                id: "user-1",
                displayName: "初期名",
                email: "user@example.com",
            },
        })
        updateDisplayNameApi.mockResolvedValue("更新名")
        deleteAccountApi.mockResolvedValue(undefined)

        // 認証状態の表示と操作を行う確認用コンポーネント
        function AccountProbe() {
            const {status, user, updateDisplayName, deleteAccount} = useAuth()

            return (
                <div>
                    <span data-testid="state">
                        {status}:{user?.displayName ?? "none"}
                    </span>
                    <button
                        type="button"
                        onClick={() => void updateDisplayName("更新名")}
                    >
                        名前変更
                    </button>
                    <button
                        type="button"
                        onClick={() => void deleteAccount()}
                    >
                        削除
                    </button>
                </div>
            )
        }

        render(<AuthProvider><AccountProbe /></AuthProvider>, {
            wrapper: createQueryWrapper(),
        })

        await waitFor(() => {
            expect(screen.getByTestId("state").textContent)
                .toBe("authenticated:初期名")
        })

        await act(async () => {
            fireEvent.click(screen.getByRole("button", {name: "名前変更"}))
        })
        await waitFor(() => {
            expect(screen.getByTestId("state").textContent)
                .toBe("authenticated:更新名")
        })
        // 表示名変更ではセッションAPIを再取得しない
        expect(fetchAuthSessionApi).toHaveBeenCalledTimes(1)

        await act(async () => {
            fireEvent.click(screen.getByRole("button", {name: "削除"}))
        })
        await waitFor(() => {
            expect(screen.getByTestId("state").textContent)
                .toBe("unauthenticated:none")
        })
    })

    // 危険なスキームの遷移先URLが返った場合はwindow.location.assignを呼ばずエラー状態にする
    it("危険なスキームのログイン遷移先URLを拒否しエラー状態にする", async () => {
        // window.location.assignの呼び出し有無を監視するモック
        const assignSpy = vi.fn()
        vi.stubGlobal("location", {
            ...window.location,
            assign: assignSpy,
        })
        startGoogleLoginApi.mockResolvedValue("javascript:alert(1)")

        // ログイン開始とエラー表示を確認するコンポーネント
        function LoginProbe() {
            const {errorMessage, login, status} = useAuth()

            return (
                <div>
                    <div data-testid="login-state">{status}:{errorMessage}</div>
                    <button type="button" onClick={() => void login()}>
                        ログイン開始
                    </button>
                </div>
            )
        }

        try {
            render(<AuthProvider><LoginProbe /></AuthProvider>, {
                wrapper: createQueryWrapper(),
            })

            await waitFor(() => {
                expect(screen.getByTestId("login-state").textContent)
                    .toBe("unauthenticated:")
            })

            await act(async () => {
                fireEvent.click(screen.getByRole("button", {name: "ログイン開始"}))
            })

            await waitFor(() => {
                expect(screen.getByTestId("login-state").textContent)
                    .toBe("error:Googleログインの開始に失敗しました")
            })
            expect(assignSpy).not.toHaveBeenCalled()
        } finally {
            vi.unstubAllGlobals()
        }
    })

    // 安全なログイン遷移先URLが返った場合はwindow.location.assignで遷移
    it("安全なログイン遷移先URLならwindow.location.assignを呼ぶ", async () => {
        // window.location.assignの呼び出し引数を監視するモック
        const assignSpy = vi.fn()
        // 検証を通過するGoogle認証URL
        const safeLoginUrl = "https://accounts.google.com/o/oauth2/v2/auth"
        vi.stubGlobal("location", {
            ...window.location,
            assign: assignSpy,
        })
        startGoogleLoginApi.mockResolvedValue(safeLoginUrl)

        // ログイン開始と認証状態を表示する確認用コンポーネント
        function SafeLoginProbe() {
            const {errorMessage, login, status} = useAuth()

            return (
                <div>
                    <div data-testid="safe-login-state">
                        {status}:{errorMessage ?? ""}
                    </div>
                    <button type="button" onClick={() => void login()}>
                        ログイン開始
                    </button>
                </div>
            )
        }

        try {
            render(<AuthProvider><SafeLoginProbe /></AuthProvider>, {
                wrapper: createQueryWrapper(),
            })

            await waitFor(() => {
                expect(screen.getByTestId("safe-login-state").textContent)
                    .toBe("unauthenticated:")
            })

            await act(async () => {
                fireEvent.click(screen.getByRole("button", {name: "ログイン開始"}))
            })

            expect(assignSpy).toHaveBeenCalledTimes(1)
            expect(assignSpy).toHaveBeenCalledWith(safeLoginUrl)
            expect(screen.getByTestId("safe-login-state").textContent)
                .toBe("unauthenticated:")
        } finally {
            vi.unstubAllGlobals()
        }
    })

    // アカウント削除失敗時は呼び出し元へ例外を再送出し、エラー状態を保持
    it("アカウント削除失敗時は例外を再送出しエラー状態を保持する", async () => {
        fetchAuthSessionApi.mockResolvedValue({
            authenticated: true,
            user: {
                id: "user-1",
                displayName: "初期名",
                email: "user@example.com",
            },
        })
        deleteAccountApi.mockRejectedValue(new Error("アカウント削除エラー"))

        // 呼び出し元へ返されるdeleteAccountのPromiseを受け取る参照
        let deletePromise: Promise<void> | null = null

        // アカウント削除と認証状態を確認するコンポーネント
        function DeleteFailureProbe() {
            const {
                deleteAccount,
                errorMessage,
                isDeletingAccount,
                status,
            } = useAuth()

            return (
                <div>
                    <div data-testid="delete-failure-state">
                        {status}:{errorMessage ?? ""}:{String(isDeletingAccount)}
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            deletePromise = deleteAccount()
                        }}
                    >
                        削除
                    </button>
                </div>
            )
        }

        render(<AuthProvider><DeleteFailureProbe /></AuthProvider>, {
            wrapper: createQueryWrapper(),
        })

        await waitFor(() => {
            expect(screen.getByTestId("delete-failure-state").textContent)
                .toBe("authenticated::false")
        })

        // rejectが未処理エラーにならないようact内でawaitして検証
        await act(async () => {
            fireEvent.click(screen.getByRole("button", {name: "削除"}))
            await expect(deletePromise).rejects.toThrow("アカウント削除エラー")
        })

        await waitFor(() => {
            expect(screen.getByTestId("delete-failure-state").textContent)
                .toBe("authenticated:アカウント削除エラー:false")
        })
    })

    // ログアウト成功時はユーザー固有キャッシュを破棄し、共通キャッシュは残す
    it("ログアウト成功時にユーザー固有の保存構成と表示順キャッシュを破棄する", async () => {
        // 未購読クエリが自動回収されないQueryClientでキャッシュ破棄を直接確認
        const queryClient = new QueryClient({
            defaultOptions: {queries: {retry: false, gcTime: Infinity}},
        })
        queryClient.setQueryData(["saved-builds", "user-1", 0], [{id: "b-1"}])
        queryClient.setQueryData(["config-order", "user-1", 0], ["config:b-1"])
        queryClient.setQueryData(["catalog", "parts"], [{id: 1}])

        fetchAuthSessionApi
            .mockResolvedValueOnce({
                authenticated: true,
                user: {
                    id: "user-1",
                    displayName: "初期名",
                    email: "user@example.com",
                },
            })
            .mockResolvedValueOnce({
                authenticated: false,
                user: null,
            })
        logoutApi.mockResolvedValue(undefined)

        render(
            <QueryClientProvider client={queryClient}>
                <AuthProvider><Probe /></AuthProvider>
            </QueryClientProvider>,
        )

        await act(async () => {
            fireEvent.click(screen.getByRole("button", {name: "ログアウト"}))
        })

        expect(document.title).toBe("ok")
        expect(queryClient.getQueryData(["saved-builds", "user-1", 0]))
            .toBeUndefined()
        expect(queryClient.getQueryData(["config-order", "user-1", 0]))
            .toBeUndefined()
        expect(queryClient.getQueryData(["catalog", "parts"])).toEqual([{id: 1}])
    })

    // アカウント削除成功時はユーザー固有キャッシュを破棄し、共通キャッシュは残す
    it("アカウント削除成功時にユーザー固有の保存構成と表示順キャッシュを破棄する", async () => {
        // 未購読クエリが自動回収されないQueryClientでキャッシュ破棄を直接確認
        const queryClient = new QueryClient({
            defaultOptions: {queries: {retry: false, gcTime: Infinity}},
        })
        queryClient.setQueryData(["saved-builds", "user-1", 0], [{id: "b-1"}])
        queryClient.setQueryData(["config-order", "user-1", 0], ["config:b-1"])
        queryClient.setQueryData(["catalog", "parts"], [{id: 1}])

        fetchAuthSessionApi.mockResolvedValue({
            authenticated: true,
            user: {
                id: "user-1",
                displayName: "初期名",
                email: "user@example.com",
            },
        })
        deleteAccountApi.mockResolvedValue(undefined)

        // アカウント削除だけを実行する確認用コンポーネント
        function DeleteCacheProbe() {
            const {deleteAccount, status} = useAuth()

            return (
                <div>
                    <span data-testid="delete-cache-status">{status}</span>
                    <button type="button" onClick={() => void deleteAccount()}>
                        アカウント削除
                    </button>
                </div>
            )
        }

        render(
            <QueryClientProvider client={queryClient}>
                <AuthProvider><DeleteCacheProbe /></AuthProvider>
            </QueryClientProvider>,
        )

        await waitFor(() => {
            expect(screen.getByTestId("delete-cache-status").textContent)
                .toBe("authenticated")
        })

        await act(async () => {
            fireEvent.click(screen.getByRole("button", {name: "アカウント削除"}))
        })

        await waitFor(() => {
            expect(screen.getByTestId("delete-cache-status").textContent)
                .toBe("unauthenticated")
        })
        expect(queryClient.getQueryData(["saved-builds", "user-1", 0]))
            .toBeUndefined()
        expect(queryClient.getQueryData(["config-order", "user-1", 0]))
            .toBeUndefined()
        expect(queryClient.getQueryData(["catalog", "parts"])).toEqual([{id: 1}])
    })
})

// ログイン遷移先URLのスキーム検証を正常系・異常系で確認
describe("isSafeLoginRedirectUrl", () => {
    const prodLocation = { // 本番HTTPS環境を模したLocation
        protocol: "https:",
        hostname: "barakann-kun.example",
        origin: "https://barakann-kun.example",
    }
    const localLocation = { // ローカル開発HTTP環境を模したLocation
        protocol: "http:",
        hostname: "localhost",
        origin: "http://localhost:5173",
    }

    // HTTPS・同一オリジン相対パス・ローカルHTTP環境でのHTTPを許可
    it("安全なHTTPS・同一オリジン相対パス・ローカルHTTP遷移を許可", () => {
        expect(isSafeLoginRedirectUrl(
            "https://accounts.google.com/o/oauth2/v2/auth",
            prodLocation,
        )).toBe(true)
        expect(isSafeLoginRedirectUrl("/api/auth/signin", prodLocation)).toBe(true)
        expect(isSafeLoginRedirectUrl(
            "http://127.0.0.1:8788/authorize",
            localLocation,
        )).toBe(true)
    })

    // 危険なスキーム・プロトコル相対・HTTPS環境からのHTTPダウングレードを拒否
    it("危険なスキームやHTTPS環境でのHTTPダウングレードを拒否", () => {
        expect(isSafeLoginRedirectUrl("javascript:alert(1)", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("JAVASCRIPT:alert(1)", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("data:text/html,<script>", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("//evil.example/login", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("/\\evil.example/login", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("http://accounts.google.com/auth", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("http://evil.example/login", localLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("https://accounts.google.com/auth\r\nfoo", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("/api/auth\t/signin", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("/api/auth\u0000/signin", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl("", prodLocation)).toBe(false)
        expect(isSafeLoginRedirectUrl(" https://accounts.google.com", prodLocation)).toBe(false)
    })
})
