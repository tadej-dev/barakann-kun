import {useQuery, useQueryClient} from "@tanstack/react-query"
import {lazy, Suspense, useMemo, useState} from "react"

import {fetchCategories} from "@/api/categories"
import {
    MAX_SAVED_BUILDS,
    createSavedBuild,
    deleteSavedBuild,
    fetchSavedBuilds,
    type SavedBuild,
} from "@/api/savedBuilds"
import {ChunkErrorBoundary} from "@/components/common/ChunkErrorBoundary"
import {Simulator} from "@/components/simulator/Simulator"
import {Button} from "@/components/ui/button"
import {GoogleIcon} from "@/features/auth/GoogleIcon"
import {useAuth} from "@/features/auth/useAuth"
import {
    SAVED_BUILDS_STALE_TIME_MS,
    getSavedBuildsQueryKey,
} from "@/features/saved-builds/useSavedBuilds"
import {useAsyncScopeGuard} from "@/hooks/useAsyncScopeGuard"
import {useConsumeUrlSearchParam} from "@/hooks/useConsumeUrlSearchParam"
import {
    buildMigrationPlan,
    canMigrateForAccount,
    clearLocalMigrationIncomplete,
    intersectSelectableIds,
    loadLocalOrigin,
    markLocalMigrationIncomplete,
    saveLocalOrigin,
    selectMigrationTargets,
} from "@/lib/local-config-sync"
import {loadLocalConfigCollection} from "@/lib/simulator-storage"
import type {Category} from "@/types/category"

const EMPTY_CATEGORIES: Category[] = [] // カテゴリー未取得時に使う空配列（参照安定用）
const EMPTY_SELECTED_IDS: string[] = [] // 移行対象未選択時に使う空配列（参照安定用）
const EMPTY_SERVER_CONFIGS: SavedBuild[] = [] // サーバー構成未取得時に使う空配列（参照安定用）

// 移行ダイアログはログイン後に移行確認が必要なときだけ遅延読み込み
const SavedBuildMigrationDialog = lazy(() =>
    import("@/components/simulator/SavedBuildMigrationDialog").then((module) => ({
        default: module.SavedBuildMigrationDialog,
    })))

// シミュレーター画面
export function SimulatorPage() {
    const {
        errorMessage: authErrorMessage,
        login,
        status: authStatus,
        user,
    } = useAuth()

    // Googleの同意画面でキャンセルされた通知クエリを一度だけ読み取りURLから除去
    const authErrorParam = useConsumeUrlSearchParam("authError", "google-cancelled")
    const isGoogleLoginCancelled = authErrorParam === "google-cancelled" // Google同意キャンセル通知の表示フラグ

    const queryClient = useQueryClient() // 移行・削除時に旧reloadKeyキャッシュを破棄するクライアント

    // ローカル構成の引き継ぎ
    const [localCollection] = useState(loadLocalConfigCollection) // 起動時にブラウザ保存の構成を1回だけ読み込む
    const [localOrigin] = useState(loadLocalOrigin) // 起動時にブラウザ保存の由来を1回だけ読み込む（構成との食い違いを防ぐ）
    const [initialServerConfigs, setInitialServerConfigs] =
        useState<SavedBuild[] | null>(null) // 初回の移行判定に使うサーバー構成のスナップショット
    const [serverConfigsOverride, setServerConfigsOverride] =
        useState<SavedBuild[] | null>(null) // 移行失敗・削除後に最新化したアカウント構成
    const [userSelectedConfigIds, setUserSelectedConfigIds] =
        useState<string[] | null>(null) // 利用者が明示選択した移行構成ID（未編集はnull）
    // 移行ダイアログを閉じたユーザーID
    const [dismissedMigrationUserId, setDismissedMigrationUserId] =
        useState<string | null>(null)
    const [isMigrating, setIsMigrating] = useState(false) // 移行の保存処理中か
    const [isDeletingServerConfig, setIsDeletingServerConfig] = useState(false) // アカウント構成の削除処理中か
    const [migrationErrorMessage, setMigrationErrorMessage] = useState("") // 移行時のエラーメッセージ
    const [savedBuildsReloadKey, setSavedBuildsReloadKey] = useState(0) // 構成一覧を再取得するための更新キー
    const authUserId = authStatus === "authenticated" // ログイン中のユーザーID(未ログインならnull)
        ? user?.id ?? null
        : null
    const [prevAuthUserId, setPrevAuthUserId] = useState(authUserId) // 直前の認証ユーザーID
    const isAuthUserTransition = prevAuthUserId !== authUserId // 認証ユーザー切替中の過渡レンダーか
    const captureAsyncScope = useAsyncScopeGuard(authUserId) // 破棄・認証切替後に古い移行・削除応答を弾くガード

    // ログアウト・アカウント切替時に移行状態を初期化し、次回ログインで再判定できるようにする
    if (isAuthUserTransition) {
        // ログイン済み状態からの切替・ログアウト時は一覧再取得キーも進め旧キャッシュと分離
        if (prevAuthUserId !== null) {
            setSavedBuildsReloadKey((current) => current + 1)
        }
        setPrevAuthUserId(authUserId)
        setDismissedMigrationUserId(null)
        setInitialServerConfigs(null)
        setServerConfigsOverride(null)
        setUserSelectedConfigIds(null)
        setIsMigrating(false)
        setIsDeletingServerConfig(false)
        setMigrationErrorMessage("")
    }

    // カテゴリー一覧をTanStack Queryで取得（候補取得の入口なので完了まで画面本体を待つ）
    const categoriesQuery = useQuery({
        queryKey: ["categories"],
        queryFn: ({signal}) => fetchCategories(signal),
        staleTime: Infinity,
    })

    const categories = categoriesQuery.data ?? EMPTY_CATEGORIES // 取得済みのカテゴリー一覧
    const isLoading = categoriesQuery.isPending // カテゴリー一覧の初回読み込み中か
    const categoryErrorMessage = categoriesQuery.error // カテゴリー取得時のエラーメッセージ
        ? categoriesQuery.error instanceof Error
            ? categoriesQuery.error.message
            : "エラーが発生しました"
        : ""

    // ログイン後にローカル構成の移行判定を行う条件
    const shouldCheckMigration =
        authUserId !== null &&
        dismissedMigrationUserId !== authUserId &&
        localCollection.configs.length > 0 &&
        canMigrateForAccount(localOrigin, authUserId)

    // ユーザー切替が確定し、初回の移行判定スナップショットが未確定の間だけ保存構成一覧を購読
    const shouldFetchMigrationBuilds =
        !isAuthUserTransition &&
        shouldCheckMigration &&
        initialServerConfigs === null &&
        serverConfigsOverride === null

    // 移行判定とシミュレーター本体の構成一覧で同じクエリキーを共有し、GET /api/buildsの二重発行を防ぐ
    const migrationBuildsQuery = useQuery({
        queryKey: getSavedBuildsQueryKey(authUserId, savedBuildsReloadKey),
        queryFn: ({signal}) => fetchSavedBuilds(signal),
        enabled: shouldFetchMigrationBuilds,
        staleTime: SAVED_BUILDS_STALE_TIME_MS,
    })

    // 初回取得完了時点でスナップショットを固定し、以降の通常編集で移行ダイアログが再発火しないようにする
    if (shouldFetchMigrationBuilds && migrationBuildsQuery.data) {
        setInitialServerConfigs(migrationBuildsQuery.data)
    }

    // 移行判定に使うアカウント構成一覧（操作後の再取得結果、次いで初回スナップショットを使用）
    const resolvedServerConfigs =
        serverConfigsOverride ??
        initialServerConfigs ??
        (shouldFetchMigrationBuilds ? migrationBuildsQuery.data ?? null : null)
    // 移行ダイアログへ渡すアカウント構成一覧
    const serverConfigs = resolvedServerConfigs ?? EMPTY_SERVER_CONFIGS

    // ローカル構成とアカウント構成の比較結果（全件一致の初回判定時はダイアログを出さない）
    const migrationPlan = useMemo(() => {
        // 判定対象外またはアカウント構成の取得前は計画を作らない
        if (!shouldCheckMigration || !resolvedServerConfigs) {
            return null
        }

        // 移行候補の判定結果
        const plan = buildMigrationPlan(
            localCollection.configs,
            resolvedServerConfigs,
            MAX_SAVED_BUILDS,
        )

        // 初回自動判定ですべて完全一致ならダイアログを出さない
        if (
            serverConfigsOverride === null &&
            plan.candidates.every((candidate) => candidate.status === "duplicate")
        ) {
            return null
        }

        return plan
    }, [
        localCollection.configs,
        resolvedServerConfigs,
        serverConfigsOverride,
        shouldCheckMigration,
    ])

    // 移行ダイアログで選択中の構成ID（未編集時は既定の移行対象）
    const selectedConfigIds =
        userSelectedConfigIds ??
        migrationPlan?.defaultSelectedIds ??
        EMPTY_SELECTED_IDS

    // ダイアログ表示
    const isMigrationDialogOpen = Boolean(
        authStatus === "authenticated" && user && migrationPlan)

    // 選択した構成をアカウントへ保存する
    async function migrateSelectedConfigs() {
        // 未ログイン・移行計画なし・移行中は保存しない
        if (!authUserId || !migrationPlan || isMigrating) {
            return
        }

        // 選択IDから実際に保存する移行候補を決める
        const targets = selectMigrationTargets(
            migrationPlan,
            selectedConfigIds,
        )

        // 保存対象が無い場合はエラーを表示
        if (targets.length === 0) {
            setMigrationErrorMessage("保存する構成を選んでください。")
            return
        }

        // 選択件数が残り枠を超えている場合は保存しない
        if (targets.length > migrationPlan.remainingSlots) {
            setMigrationErrorMessage(
                "残り枠を超えています。選択を減らしてください。",
            )
            return
        }

        setIsMigrating(true)
        setMigrationErrorMessage("")
        const isCurrent = captureAsyncScope() // 画面表示中かつ同じ認証スコープかを判定
        let created = 0 // 保存できた構成の件数
        let failed = 0 // 保存に失敗した構成の件数

        // ログイン直後に自動作成された空の構成1は、選択した構成で置き換える
        if (migrationPlan.replaceInitialConfig) {
            try {
                await deleteSavedBuild(
                    migrationPlan.replaceInitialConfig.id,
                    migrationPlan.replaceInitialConfig.version,
                )
            } catch {
                // 認証切替・破棄後でなければエラーを表示して移行中状態を解除
                if (isCurrent()) {
                    setIsMigrating(false)
                    setMigrationErrorMessage(
                        "ログイン時に作成された構成を置き換えられませんでした。",
                    )
                }
                return
            }

            // 置き換え後に画面を離れていたら処理を止める
            if (!isCurrent()) {
                return
            }
        }

        for (const config of targets) {
            try {
                await createSavedBuild(
                    config.name,
                    config.parts.map((part) => ({
                        slotKey: part.slotKey,
                        partId: part.partId,
                    })),
                )
                created += 1
            } catch {
                failed += 1

                // 保存失敗後に画面を離れていたら処理を止める
                if (!isCurrent()) {
                    return
                }
            }
        }

        // 保存後に画面を離れていたら以降の更新を止める
        if (!isCurrent()) {
            return
        }

        // 失敗が無ければ保存中表示を解除し、移行未完了の記録も消す
        if (failed === 0) {
            clearLocalMigrationIncomplete(authUserId)
            setIsMigrating(false)
        }

        // 保存できた構成があれば由来を記録
        if (created > 0) {
            saveLocalOrigin(authUserId)
        }

        // 構成を作成したか初期構成を削除済みなら、旧reloadKeyキャッシュを破棄して一覧を再取得
        if (created > 0 || Boolean(migrationPlan.replaceInitialConfig)) {
            queryClient.removeQueries({queryKey: ["saved-builds", authUserId]})
            queryClient.removeQueries({queryKey: ["config-order", authUserId]})
            setSavedBuildsReloadKey((current) => current + 1)
        }

        // 失敗が残る場合は、移行未完了として記録しログアウト時の上書きから守る
        if (failed > 0) {
            markLocalMigrationIncomplete(authUserId)
            try {
                // 取得し直したアカウント構成
                const refreshed = await fetchSavedBuilds()

                // 最新の状態を取得できた場合だけ画面へ反映
                if (isCurrent()) {
                    // 再取得後の移行候補
                    const plan = buildMigrationPlan(
                        localCollection.configs,
                        refreshed,
                        MAX_SAVED_BUILDS,
                    )

                    setServerConfigsOverride(refreshed)
                    // 移行済み・上限外になった構成を選択から外す
                    setUserSelectedConfigIds(
                        intersectSelectableIds(plan, selectedConfigIds))
                    setMigrationErrorMessage(
                        `${failed}件の構成を保存できませんでした。もう一度お試しください。`,
                    )
                }
            } catch {
                // 再取得結果を画面へ反映できる場合だけ続ける
                if (isCurrent()) {
                    // 状態を確認できないため、選択を空にして二重作成を防ぐ
                    setUserSelectedConfigIds([])
                    setMigrationErrorMessage(
                        `${failed}件の構成を保存できませんでした。`,
                    )
                }
            }

            // 認証切替・破棄後でなければ保存中表示を解除
            if (isCurrent()) {
                setIsMigrating(false)
            }

            return
        }

        // 全件成功したときだけダイアログを閉じる
        setServerConfigsOverride(null)
        setUserSelectedConfigIds(null)
        setDismissedMigrationUserId(authUserId)
    }

    // アカウントの構成を削除し、残り枠と上限超過を再計算する
    async function deleteServerConfig(configId: string) {
        const target = serverConfigs.find((config) => config.id === configId)

        // 削除中は別の削除や移行を始めない
        if (!target || isMigrating || isDeletingServerConfig) {
            return
        }

        setIsDeletingServerConfig(true)
        // 画面表示中かつ同じ認証スコープかを判定
        const isCurrent = captureAsyncScope()

        try {
            await deleteSavedBuild(target.id, target.version)
        } catch {
            // 競合した場合に備えて最新の構成を取り直し、再試行できるようにする
            try {
                // 取得し直したアカウント構成
                const refreshed = await fetchSavedBuilds()

                // 最新の状態を取得できた場合だけ画面へ反映
                if (isCurrent()) {
                    // 再取得後の移行候補
                    const plan = buildMigrationPlan(
                        localCollection.configs,
                        refreshed,
                        MAX_SAVED_BUILDS,
                    )

                    setServerConfigsOverride(refreshed)
                    // 選択の絞り込み
                    setUserSelectedConfigIds(
                        intersectSelectableIds(plan, selectedConfigIds))
                }
            } catch {
                // 再取得にも失敗した場合は、元のエラーだけを表示する
            }

            // 削除結果を画面へ反映できる場合だけエラーを表示
            if (isCurrent()) {
                setMigrationErrorMessage("構成を削除できませんでした。")
                setIsDeletingServerConfig(false)
            }

            return
        }

        // 画面を離れていたら以降の更新を止める
        if (!isCurrent()) {
            return
        }

        // 旧reloadKeyキャッシュを破棄し、サイドバーの一覧も削除を反映して取り直す
        queryClient.removeQueries({queryKey: ["saved-builds", authUserId]})
        queryClient.removeQueries({queryKey: ["config-order", authUserId]})
        setSavedBuildsReloadKey((current) => current + 1)
        setIsDeletingServerConfig(false)

        // 削除後のアカウント構成
        const rest = serverConfigs.filter((config) => config.id !== configId)

        setServerConfigsOverride(rest)
        // 削除後の移行候補
        const plan = buildMigrationPlan(
            localCollection.configs,
            rest,
            MAX_SAVED_BUILDS,
        )

        // 削除で状況が変わったため、選択も移行可能なものへ絞る
        setUserSelectedConfigIds(
            intersectSelectableIds(plan, selectedConfigIds))
    }

    // ダイアログを閉じたユーザーを記録し、同じ画面で繰り返し表示しない
    function dismissMigrationDialog() {
        setServerConfigsOverride(null)
        setUserSelectedConfigIds(null)
        setDismissedMigrationUserId(user?.id ?? null)
    }

    // カテゴリー読み込み中の表示
    if (isLoading) {
        return (
            <div className="min-h-screen bg-zinc-950 p-8 text-white">
                読み込み中...
            </div>
        )
    }

    // カテゴリー取得失敗時の表示
    if (categoryErrorMessage) {
        return (
            <div className="min-h-screen bg-zinc-950 p-8 text-red-400">
                {categoryErrorMessage}
            </div>
        )
    }

    // シミュレーター画面
    return (
        <>
            {isGoogleLoginCancelled && (
                <div
                    className="border-b border-amber-300 bg-amber-50 px-4 py-4 text-amber-950"
                    role="alert"
                >
                    <div className="mx-auto flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <p className="text-sm font-semibold">
                                Googleログインがキャンセルされました。
                            </p>
                            <p className="mt-1 text-sm text-amber-900/80">
                                再度ログインする場合は、ボタンを押してください。
                            </p>
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            className="w-full border-amber-400 bg-white text-amber-950 hover:bg-amber-100 hover:text-amber-950 sm:w-auto"
                            onClick={() => void login()}
                        >
                            <GoogleIcon className="size-4" />
                            もう一度Googleでログイン
                        </Button>
                    </div>
                </div>
            )}

            {authStatus === "error" && authErrorMessage && (
                <div
                    className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm text-amber-900"
                    role="alert"
                >
                    {authErrorMessage}
                </div>
            )}

            <Simulator
                categories={categories}
                savedBuildsReloadKey={savedBuildsReloadKey}
                autoSaveEnabled={!isMigrationDialogOpen}
            />

            {isMigrationDialogOpen && (
                <ChunkErrorBoundary>
                    <Suspense fallback={null}>
                        <SavedBuildMigrationDialog
                            open={isMigrationDialogOpen}
                            candidates={migrationPlan?.candidates ?? []}
                            remainingSlots={migrationPlan?.remainingSlots ?? 0}
                            replacesInitialConfig={Boolean(migrationPlan?.replaceInitialConfig)}
                            counts={migrationPlan?.counts ?? {duplicate: 0, new: 0, overLimit: 0}}
                            serverConfigs={serverConfigs.map((config) => ({
                                id: config.id,
                                name: config.name,
                                parts: config.parts.length,
                            }))}
                            onDeleteServerConfig={(configId) => void deleteServerConfig(configId)}
                            selectedIds={selectedConfigIds}
                            isSubmitting={isMigrating || isDeletingServerConfig}
                            errorMessage={migrationErrorMessage}
                            onToggle={(configId, checked) => setUserSelectedConfigIds(
                                (current) => {
                                    // 未編集なら既定の移行対象をベースに増減
                                    const base = current ?? migrationPlan?.defaultSelectedIds ?? []

                                    return checked
                                        ? [...base, configId]
                                        : base.filter((id) => id !== configId)
                                },
                            )}
                            onConfirm={() => void migrateSelectedConfigs()}
                            onDismiss={dismissMigrationDialog}
                        />
                    </Suspense>
                </ChunkErrorBoundary>
            )}
        </>
    )
}
