// @vitest-environment jsdom

import {act, cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react"
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import {AuthProvider} from "@/features/auth/AuthProvider"
import {useAuth} from "@/features/auth/useAuth"
import {createQueryWrapper} from "../../helpers/queryWrapper"

// 認証APIを差し替え、セッション取得・ログアウト・表示名変更・削除を検証
const {
    deleteAccountApi,
    fetchAuthSessionApi,
    logoutApi,
    updateDisplayNameApi,
} = vi.hoisted(() => ({
    deleteAccountApi: vi.fn(),
    fetchAuthSessionApi: vi.fn(),
    logoutApi: vi.fn(),
    updateDisplayNameApi: vi.fn(),
}))

// 各テストで使うAPIの最小限の実装
vi.mock("@/features/auth/authApi", () => ({
    deleteAccount: deleteAccountApi,
    fetchAuthSession: fetchAuthSessionApi,
    getCurrentCallbackUrl: vi.fn(() => "/"),
    login: vi.fn(),
    logout: logoutApi,
    startGoogleLogin: vi.fn(),
    updateDisplayName: updateDisplayNameApi,
}))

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
            expect(screen.getByText("error:認証サーバー障害")).toBeTruthy()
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
})
