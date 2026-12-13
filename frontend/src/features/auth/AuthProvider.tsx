import {useQuery, useQueryClient} from "@tanstack/react-query"
import {
    useCallback,
    useMemo,
    useState,
    type ReactNode,
} from "react"

import {
    deleteAccount as deleteAuthAccount,
    fetchAuthSession,
    getCurrentCallbackUrl,
    isSafeLoginRedirectUrl,
    logout as logoutAuthSession,
    startGoogleLogin,
    updateDisplayName as updateAuthDisplayName,
    type AuthSession,
} from "@/features/auth/authApi"
import {
    AuthContext,
    type AuthContextValue,
    type AuthState,
} from "@/features/auth/authContext"

// AuthProviderが受け取るプロパティ
type AuthProviderProps = {
    children: ReactNode // 認証状態を利用する画面
}

// 認証操作の失敗メッセージと画面全体のエラー昇格フラグ
type AuthActionError = {
    message: string // 画面へ表示するエラー理由
    isFatal: boolean // 認証状態自体をerrorへ切り替えるか
}

// 認証セッション取得用のクエリキー
const AUTH_SESSION_QUERY_KEY = ["auth", "session"] as const
// ログアウト・アカウント削除時に破棄するユーザー専用キャッシュの先頭キー一覧
const USER_SCOPED_QUERY_KEY_PREFIXES = [
    ["saved-builds"],
    ["config-order"],
] as const

// エラー型に依存しない画面表示用メッセージ
function getErrorMessage(error: unknown, fallback: string): string {
    return error instanceof Error && error.message
        ? error.message
        : fallback
}

// 認証状態をアプリケーション全体へ提供
export function AuthProvider({children}: AuthProviderProps) {
    const queryClient = useQueryClient() // セッションキャッシュ更新・中断用のクライアント
    const [actionError, setActionError] = useState<AuthActionError | null>(null) // 操作失敗時のエラー状態
    const [isDeletingAccount, setIsDeletingAccount] = useState(false) // アカウント削除の実行中フラグ
    const [isLoggingOut, setIsLoggingOut] = useState(false) // ログアウトの実行中フラグ
    // 初回表示時のセッション取得とアンマウント中断をTanStack Queryで管理
    const sessionQuery = useQuery({
        queryKey: AUTH_SESSION_QUERY_KEY,
        queryFn: ({signal}) => fetchAuthSession(signal),
    })

    // セッションAPIの再取得
    const refreshSession = useCallback(async () => {
        setActionError(null)
        await queryClient.refetchQueries({
            queryKey: AUTH_SESSION_QUERY_KEY,
            exact: true,
        })
    }, [queryClient])

    // CSRF検証後にAuth.jsから返されたGoogleの認証URLへ遷移
    const login = useCallback(async () => {
        try {
            // サーバーが発行したGoogle認証URL
            const loginUrl = await startGoogleLogin(getCurrentCallbackUrl())

            // 危険なスキーム（javascript:等）やHTTPS環境でのHTTPダウングレードを遷移前に遮断
            if (!isSafeLoginRedirectUrl(loginUrl)) {
                throw new Error("Googleログインの開始に失敗しました")
            }

            // 検証済みURLのみへ遷移し、戻り先はAPIが発行した値を使う
            window.location.assign(loginUrl)
        } catch (error) {
            setActionError({
                message: getErrorMessage(
                    error,
                    "Googleログインの開始に失敗しました",
                ),
                isFatal: true,
            })
        }
    }, [])

    // CSRFトークン取得後のログアウト
    const logout = useCallback(async () => {
        setIsLoggingOut(true)

        try {
            await logoutAuthSession()
            // ユーザー固有の保存構成・表示順キャッシュを破棄し、再ログイン時の旧データ混入を防ぐ
            for (const queryKey of USER_SCOPED_QUERY_KEY_PREFIXES) {
                queryClient.removeQueries({queryKey})
            }
            // Cookie削除後のサーバー状態を再取得し、全画面の表示を同じ状態へ揃える
            await refreshSession()

            return true
        } catch (error) {
            setActionError({
                message: getErrorMessage(
                    error,
                    "ログアウトに失敗しました",
                ),
                isFatal: false,
            })

            return false
        } finally {
            setIsLoggingOut(false)
        }
    }, [queryClient, refreshSession])

    // アカウント削除成功後は削除済みセッションを画面へ残さない
    const deleteAccount = useCallback(async () => {
        setIsDeletingAccount(true)

        try {
            await deleteAuthAccount()
            // 削除前に開始されたセッション取得が削除済み状態を上書きしないよう中断
            await queryClient.cancelQueries({
                queryKey: AUTH_SESSION_QUERY_KEY,
                exact: true,
            })
            // 削除済みアカウントの保存構成・表示順キャッシュをメモリから破棄
            for (const queryKey of USER_SCOPED_QUERY_KEY_PREFIXES) {
                queryClient.removeQueries({queryKey})
            }
            queryClient.setQueryData<AuthSession>(AUTH_SESSION_QUERY_KEY, {
                authenticated: false,
                user: null,
            })
            setActionError(null)
        } catch (error) {
            setActionError({
                message: getErrorMessage(
                    error,
                    "アカウントの削除に失敗しました",
                ),
                isFatal: false,
            })
            throw error
        } finally {
            setIsDeletingAccount(false)
        }
    }, [queryClient])

    // 表示名の変更（再取得で画面全体を読み込み中に戻さず保存済みの名前だけ差し替える）
    const updateDisplayName = useCallback(async (displayName: string) => {
        // サーバーが返した保存済みの表示名
        const savedDisplayName = await updateAuthDisplayName(displayName)

        queryClient.setQueryData<AuthSession>(
            AUTH_SESSION_QUERY_KEY,
            (current) => (
                current?.authenticated
                    ? {
                        authenticated: true,
                        user: {
                            ...current.user,
                            displayName: savedDisplayName,
                        },
                    }
                    : current
            ),
        )
    }, [queryClient])

    // クエリ結果と操作エラーから現在の認証状態を導出
    const authState = useMemo<AuthState>(() => {
        // ログイン開始の失敗時は認証状態全体をエラーにする
        if (actionError?.isFatal) {
            return {
                status: "error",
                user: null,
                errorMessage: actionError.message,
            }
        }

        // 初回セッション取得中または再取得中は読み込み中として扱う
        if (sessionQuery.isPending || sessionQuery.isFetching) {
            return {
                status: "loading",
                user: null,
                errorMessage: null,
            }
        }

        // セッション取得に失敗した場合はエラー状態にする
        if (sessionQuery.isError) {
            return {
                status: "error",
                user: null,
                errorMessage: getErrorMessage(
                    sessionQuery.error,
                    "ログイン状態を確認できませんでした",
                ),
            }
        }

        // 認証済みの応答だけユーザー情報を保持して返す
        if (sessionQuery.data.authenticated) {
            return {
                status: "authenticated",
                user: sessionQuery.data.user,
                errorMessage: actionError?.message ?? null,
            }
        }

        return {
            status: "unauthenticated",
            user: null,
            errorMessage: actionError?.message ?? null,
        }
    }, [
        actionError,
        sessionQuery.data,
        sessionQuery.error,
        sessionQuery.isError,
        sessionQuery.isFetching,
        sessionQuery.isPending,
    ])

    // 認証状態と認証操作をまとめたContextの値
    const contextValue = useMemo<AuthContextValue>(() => ({
        ...authState,
        isDeletingAccount,
        isLoggingOut,
        deleteAccount,
        login,
        logout,
        refreshSession,
        updateDisplayName,
    }), [
        authState,
        deleteAccount,
        isDeletingAccount,
        isLoggingOut,
        login,
        logout,
        refreshSession,
        updateDisplayName,
    ])

    return (
        <AuthContext.Provider value={contextValue}>
            {children}
        </AuthContext.Provider>
    )
}
