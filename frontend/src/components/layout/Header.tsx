import {
    Bike,
    BookOpen,
    ChevronDown,
    FileText,
    Menu,
    LogOut,
    Pencil,
    ShieldCheck,
    Trash2,
    X,
} from "lucide-react"
import {NavLink, useNavigate} from "react-router"
import {lazy, Suspense, useRef, useState} from "react"

import {ChunkErrorBoundary} from "@/components/common/ChunkErrorBoundary"
import {
    Avatar,
    AvatarFallback,
} from "@/components/ui/avatar"
import {Button} from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuGroupLabel,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {GoogleIcon} from "@/features/auth/GoogleIcon"
import {useAuth} from "@/features/auth/useAuth"
import {cn} from "@/lib/utils"
import {useLogoutWithSave} from "@/features/auth/useLogoutWithSave"

// ヘッダー内ダイアログは表示条件を満たしたときだけ遅延読み込み
const AccountDeleteDialog = lazy(() =>
    import("@/features/auth/AccountDeleteDialog").then((module) => ({
        default: module.AccountDeleteDialog,
    })))
const LogoutSaveDialog = lazy(() =>
    import("@/features/auth/LogoutSaveDialog").then((module) => ({
        default: module.LogoutSaveDialog,
    })))
const DisplayNameDialog = lazy(() =>
    import("@/features/auth/DisplayNameDialog").then((module) => ({
        default: module.DisplayNameDialog,
    })))

// ユーザー名からアバター用の頭文字を作成
function getUserInitials(displayName: string): string {
    const initials = displayName
        .trim()
        .split(/\s+/)
        .map((part) => part[0])
        .join("")

    return initials.slice(0, 2).toUpperCase() || "U"
}

// ヘッダーから開けるサイト内ページ
const siteLinks = [
    {label: "使い方", to: "/guide", icon: BookOpen},
    {label: "利用規約", to: "/terms", icon: FileText},
    {label: "プライバシーポリシー", to: "/privacy", icon: ShieldCheck},
]

// ヘッダー
export function Header() {
    const {
        deleteAccount,
        errorMessage,
        isDeletingAccount,
        isLoggingOut,
        login,
        status,
        updateDisplayName,
        user,
    } = useAuth()
    const navigate = useNavigate()
    // サイト内メニューを開いているか
    const [isSiteMenuOpen, setIsSiteMenuOpen] = useState(false)
    const {
        status: logoutSaveStatus,
        failureKind: logoutSaveFailureKind,
        errorMessage: logoutSaveError,
        saveAndLogout,
        retry,
        skipSaveAndLogout,
        cancel,
    } = useLogoutWithSave()
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false) // アカウント削除の確認ダイアログを開いているか
    const [isNameDialogOpen, setIsNameDialogOpen] = useState(false) // 表示名変更ダイアログを開いているか
    const [nameDialogKey, setNameDialogKey] = useState(0) // 開くたびに値を変え、ダイアログの入力内容を現在の表示名から始め直す
    const accountMenuTriggerRef = useRef<HTMLButtonElement>(null) // 閉鎖後の復帰先（アカウントメニューボタン）

    // 表示名の変更ダイアログを開く
    function openNameDialog() {
        setNameDialogKey((current) => current + 1)
        setIsNameDialogOpen(true)
    }

    // 削除成功時だけダイアログを閉じ、失敗時はエラーを確認できるように残す
    async function handleDeleteAccount() {
        try {
            await deleteAccount()
            setIsDeleteDialogOpen(false)
        } catch {
            // AuthProviderが保持したエラーを確認ダイアログへ表示する
        }
    }

    // 認証状態に応じて、確認中・ユーザーメニュー・ログイン導線のいずれかを表示する。
    return (
        <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#0b0f12] text-white">
            <div className="mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-8">
                <div className="flex min-w-0 items-center gap-4">
                    <Button
                        render={<NavLink to="/" aria-label="barakann-kun シミュレーターへ戻る" />}
                        nativeButton={false}
                        type="button"
                        variant="ghost"
                        className="-ml-2 h-10 min-w-0 gap-3 px-2 text-base font-semibold text-white hover:bg-slate-800 hover:text-white"
                    >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-sky-300 shadow-xs">
                            <Bike className="size-4" />
                        </span>

                        <span className="truncate">
                            barakann-kun
                        </span>
                    </Button>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                    {status === "loading" && (
                        <span
                            className="text-xs text-slate-400"
                            aria-live="polite"
                        >
                            認証状態を確認中…
                        </span>
                    )}

                    {status === "authenticated" && user && (
                        <>
                            {errorMessage && (
                                <span
                                    className="hidden max-w-56 truncate text-xs text-amber-300 md:inline"
                                    title={errorMessage}
                                    role="alert"
                                >
                                    {errorMessage}
                                </span>
                            )}

                            <DropdownMenu>
                                <DropdownMenuTrigger
                                    ref={accountMenuTriggerRef}
                                    type="button"
                                    className="group flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900 p-1 pr-2 text-left text-white shadow-xs transition-colors hover:border-slate-600 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sky-400/40"
                                >
                                    {/* プロフィール画像は保存していないため、表示名の頭文字を出す */}
                                    <Avatar className="size-8">
                                        <AvatarFallback className="bg-sky-100 text-sky-800">
                                            {getUserInitials(user.displayName)}
                                        </AvatarFallback>
                                    </Avatar>

                                    <span className="hidden max-w-40 truncate text-sm sm:inline">
                                        {user.displayName}
                                    </span>

                                    <span className="sr-only">
                                        アカウントメニューを開く
                                    </span>

                                    <ChevronDown
                                        className="size-4 text-slate-400 transition-transform group-aria-expanded:rotate-180"
                                        aria-hidden="true"
                                    />
                                </DropdownMenuTrigger>

                                <DropdownMenuContent>
                                    <div className="px-2.5 py-2">
                                        <p className="truncate text-sm font-semibold text-foreground">
                                            {user.displayName}
                                        </p>
                                    </div>

                                    <div className="my-1 h-px bg-border" />

                                    <DropdownMenuItem
                                        disabled={isLoggingOut || isDeletingAccount}
                                        onClick={openNameDialog}
                                    >
                                        <Pencil className="size-4" />
                                        表示名を変更
                                    </DropdownMenuItem>

                                    {/* ログアウト後のセッション再取得はAuthProviderへ集約する。 */}
                                    <DropdownMenuItem
                                        disabled={isLoggingOut || logoutSaveStatus === "saving"}
                                        onClick={() => void saveAndLogout()}
                                    >
                                        <LogOut className="size-4" />
                                        {isLoggingOut
                                            ? "ログアウト中…"
                                            : "ログアウト"}
                                    </DropdownMenuItem>

                                    {/* 削除処理は確認ダイアログで明示的に承認してから実行する。 */}
                                    <DropdownMenuItem
                                        disabled={isLoggingOut || isDeletingAccount}
                                        onClick={() => setIsDeleteDialogOpen(true)}
                                    >
                                        <Trash2 className="size-4" />
                                        アカウントを削除
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </>
                    )}

                    {(status === "unauthenticated" || status === "error") && (
                        <>
                            {/* 未ログインと認証エラーでは、再試行できるログインボタンを残す。 */}
                            {status === "error" && errorMessage && (
                                <span
                                    className="hidden max-w-56 truncate text-xs text-amber-300 md:inline"
                                    title={errorMessage}
                                    role="alert"
                                >
                                    {errorMessage}
                                </span>
                            )}

                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 gap-2 rounded-lg border-slate-600 bg-white px-3 text-sm font-medium text-slate-900 shadow-none hover:border-slate-400 hover:bg-slate-100 hover:text-slate-950 sm:px-4"
                                onClick={() => void login()}
                            >
                                <GoogleIcon className="size-4" />
                                <span className="hidden sm:inline">
                                    Googleでログイン
                                </span>
                                <span className="sm:hidden">
                                    ログイン
                                </span>
                            </Button>
                        </>
                    )}

                    {/* ログイン状態にかかわらず、三本線メニューからサイト内ページを開ける */}
                    <DropdownMenu
                        open={isSiteMenuOpen}
                        onOpenChange={setIsSiteMenuOpen}
                    >
                        <DropdownMenuTrigger
                            render={
                                <Button
                                    variant="outline"
                                    size="icon"
                                    className="border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white aria-expanded:bg-slate-800 aria-expanded:text-white"
                                    aria-label={isSiteMenuOpen
                                        ? "サイト内メニューを閉じる"
                                        : "サイト内メニューを開く"}
                                    aria-expanded={isSiteMenuOpen}
                                />
                            }
                        >
                            <span className="relative flex size-4 items-center justify-center">
                                <Menu
                                    aria-hidden="true"
                                    className={cn(
                                        "absolute size-4 transition-all duration-200",
                                        isSiteMenuOpen
                                            ? "scale-75 rotate-90 opacity-0"
                                            : "scale-100 rotate-0 opacity-100",
                                    )}
                                />
                                <X
                                    aria-hidden="true"
                                    className={cn(
                                        "absolute size-4 transition-all duration-200",
                                        isSiteMenuOpen
                                            ? "scale-100 rotate-0 opacity-100"
                                            : "scale-75 -rotate-90 opacity-0",
                                    )}
                                />
                            </span>
                        </DropdownMenuTrigger>

                        <DropdownMenuContent className="w-48" align="end">
                            <DropdownMenuGroup>
                                <DropdownMenuGroupLabel>
                                    サイト情報
                                </DropdownMenuGroupLabel>

                                {siteLinks.map((link) => {
                                    const Icon = link.icon

                                    return (
                                        <DropdownMenuItem
                                            key={link.to}
                                            onClick={() => navigate(link.to)}
                                        >
                                            <Icon
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            {link.label}
                                        </DropdownMenuItem>
                                    )
                                })}
                            </DropdownMenuGroup>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {isNameDialogOpen && status === "authenticated" && (
                <ChunkErrorBoundary>
                    <Suspense fallback={null}>
                        <DisplayNameDialog
                            key={nameDialogKey}
                            open
                            currentName={user?.displayName ?? ""}
                            onSubmit={updateDisplayName}
                            onDismiss={() => setIsNameDialogOpen(false)}
                        />
                    </Suspense>
                </ChunkErrorBoundary>
            )}

            {logoutSaveStatus !== "idle" && (
                <ChunkErrorBoundary>
                    <Suspense fallback={null}>
                        <LogoutSaveDialog
                            status={logoutSaveStatus}
                            failureKind={logoutSaveFailureKind}
                            errorMessage={logoutSaveError}
                            onRetry={() => void retry()}
                            onSkip={() => void skipSaveAndLogout()}
                            onCancel={cancel}
                            returnFocusRef={accountMenuTriggerRef}
                        />
                    </Suspense>
                </ChunkErrorBoundary>
            )}

            {isDeleteDialogOpen && status === "authenticated" && (
                <ChunkErrorBoundary>
                    <Suspense fallback={null}>
                        <AccountDeleteDialog
                            open
                            isDeleting={isDeletingAccount}
                            errorMessage={errorMessage}
                            onConfirm={() => void handleDeleteAccount()}
                            onDismiss={() => setIsDeleteDialogOpen(false)}
                            returnFocusRef={accountMenuTriggerRef}
                        />
                    </Suspense>
                </ChunkErrorBoundary>
            )}
        </header>
    )
}
