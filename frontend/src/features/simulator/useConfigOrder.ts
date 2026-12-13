import {useQuery, useQueryClient, type QueryClient} from "@tanstack/react-query"
import {useCallback, useMemo, useRef, useState} from "react"

import {fetchConfigOrder, saveConfigOrder} from "@/api/configOrder"

// useConfigOrderが受け取るオプション
type UseConfigOrderOptions = {
    enabled: boolean // ログイン時のみ有効化
    userId: string | null // 対象の認証ユーザーID
    reloadKey: number // 再取得を促す更新キー
}

// 保存待ちの並び順と対象スコープ
type PendingOrderEntry = {
    userId: string // 保存対象を操作したユーザーID
    reloadKey: number // 保存対象の再取得キー
    order: string[] // 保存待ちの表示順配列
}

// 実行中の保存キューと対象スコープ
type ActiveSaveQueue = {
    userId: string // キューを実行中のユーザーID
    reloadKey: number // キューを実行中の再取得キー
    promise: Promise<string[]> // 進行中の保存処理Promise
}

// 保存失敗時のエラー情報（ユーザー・再取得キー単位で分離）
type SaveErrorState = {
    message: string // 画面へ表示するエラー理由
    userId: string | null // エラー発生時のユーザーID
    reloadKey: number // エラー発生時の再取得キー
}

// 未取得・未ログイン時に返す空の表示順配列（参照安定用）
const EMPTY_ORDER: string[] = []

// 対象クエリキーが現在も有効に購読されているか判定（ユーザー切替・無効化・破棄を検知）
function isQueryKeyActive(
    client: QueryClient,
    targetKey: readonly unknown[],
): boolean {
    // 対象キーに対応するクエリキャッシュ
    const query = client.getQueryCache().find({
        queryKey: targetKey,
        exact: true,
    })

    return Boolean(
        query?.observers.some((observer) => observer.options.enabled !== false),
    )
}

// 構成表示順キャッシュの有効時間（5分）
const CONFIG_ORDER_STALE_TIME_MS = 5 * 60 * 1000

// 構成の表示順を管理
export function useConfigOrder({
    enabled,
    userId,
    reloadKey,
}: UseConfigOrderOptions) {
    const queryClient = useQueryClient() // キャッシュ更新・再取得用のQueryClient
    const isQueryEnabled = enabled && Boolean(userId) // 表示順取得を有効にする条件
    // ユーザーIDと再取得キーでキャッシュ・エラーを分離するクエリキー
    const queryKey = useMemo(
        () => ["config-order", userId, reloadKey] as const,
        [userId, reloadKey],
    )
    const [savingUserId, setSavingUserId] = useState<string | null>(null) // 保存中のユーザーID
    const [saveError, setSaveError] = useState<SaveErrorState | null>(null) // 保存失敗時のエラー状態
    const saveRequestIdRef = useRef(0) // 表示順の保存実行番号（古い応答の破棄用）
    const pendingOrderRef = useRef<PendingOrderEntry | null>(null) // 次に保存する表示順（保留中はnull）
    const saveQueueRef = useRef<ActiveSaveQueue | null>(null) // 実行中の保存キュー

    // ログイン後・構成追加後にD1の表示順をTanStack Queryで取得
    const orderQuery = useQuery({
        queryKey,
        queryFn: ({signal}) => fetchConfigOrder(signal),
        enabled: isQueryEnabled,
        staleTime: CONFIG_ORDER_STALE_TIME_MS,
    })

    // 表示順を再取得し、認証ユーザーの結果だけを反映
    const reload = useCallback(async (
        options?: {preserveError?: boolean},
    ) => {
        // 保存失敗直後の復元ではエラー表示を消さずに最新順だけ取り直す
        if (!options?.preserveError) {
            setSaveError(null)
        }

        // 未ログイン時は取得処理を行わない
        if (!isQueryEnabled) {
            return
        }

        await queryClient.refetchQueries({
            queryKey,
            exact: true,
        })
    }, [isQueryEnabled, queryClient, queryKey])

    // ドラッグ並び替えを直列化して保存し、最新順だけをサーバーへ送る
    const save = useCallback(async (nextOrder: string[]) => {
        const requestUserId = userId // 保存対象のユーザーID
        const requestReloadKey = reloadKey // 保存開始時の再取得キー
        const requestQueryKey = queryKey // 保存開始時のクエリキー

        // 未ログインまたは初期取得完了前の表示順は保存しない
        if (!isQueryEnabled || !requestUserId || !orderQuery.isSuccess) {
            return nextOrder
        }

        // 保存中は最新のドラッグ結果だけを保留し、古い途中順は上書きして間引く
        pendingOrderRef.current = {
            userId: requestUserId,
            reloadKey: requestReloadKey,
            order: nextOrder,
        }

        // 同一ユーザー・同一再取得キーのキューが進行中なら既存チェーンへ合流
        if (
            saveQueueRef.current &&
            saveQueueRef.current.userId === requestUserId &&
            saveQueueRef.current.reloadKey === requestReloadKey
        ) {
            return saveQueueRef.current.promise
        }

        // 保留中の表示順を1件ずつ順に保存
        const processQueue = async () => {
            // 最後に保存できた表示順
            let lastSavedOrder = nextOrder

            while (
                pendingOrderRef.current &&
                pendingOrderRef.current.userId === requestUserId &&
                pendingOrderRef.current.reloadKey === requestReloadKey &&
                isQueryKeyActive(queryClient, requestQueryKey)
            ) {
                // 連続ドラッグではAPIへ送る直前の最新順を1件ずつ処理
                const orderToSave = pendingOrderRef.current.order
                pendingOrderRef.current = null
                // 保存の実行番号
                const requestId = ++saveRequestIdRef.current

                setSavingUserId(requestUserId)
                setSaveError(null)

                try {
                    const savedOrder = await saveConfigOrder(orderToSave)

                    // 後から開始した保存やユーザー切り替えで古い応答を戻さない
                    if (
                        saveRequestIdRef.current === requestId &&
                        isQueryKeyActive(queryClient, requestQueryKey)
                    ) {
                        queryClient.setQueryData<string[]>(
                            requestQueryKey,
                            savedOrder,
                        )
                        lastSavedOrder = savedOrder
                    }
                } catch (error) {
                    // await中に別ユーザーの保存が積まれる場合があるため最新参照を読み直す
                    const latestPending =
                        pendingOrderRef.current as PendingOrderEntry | null

                    // 同一スコープの待機中順序だけ破棄し、別ユーザーの保留保存は消さない
                    if (
                        latestPending?.userId === requestUserId &&
                        latestPending?.reloadKey === requestReloadKey
                    ) {
                        pendingOrderRef.current = null
                    }

                    // 最後に開始した保存ならエラーを表示して表示順を取り直す
                    if (
                        saveRequestIdRef.current === requestId &&
                        isQueryKeyActive(queryClient, requestQueryKey)
                    ) {
                        setSaveError({
                            message: error instanceof Error
                                ? error.message
                                : "構成の並び順の保存に失敗しました",
                            userId: requestUserId,
                            reloadKey: requestReloadKey,
                        })
                        await reload({preserveError: true})
                    }

                    throw error
                } finally {
                    // 最後に開始した保存なら保存中表示を解除
                    if (saveRequestIdRef.current === requestId) {
                        setSavingUserId(null)
                    }
                }
            }

            return lastSavedOrder
        }

        // 同一スコープの連続ドラッグ操作が合流できるようキュー情報を保持
        const queuePromise = processQueue()
        const queueEntry: ActiveSaveQueue = {
            userId: requestUserId,
            reloadKey: requestReloadKey,
            promise: queuePromise,
        }
        saveQueueRef.current = queueEntry

        void queuePromise.then(
            () => {
                // 保存キューが完了したら参照を消す
                if (saveQueueRef.current === queueEntry) {
                    saveQueueRef.current = null
                }
            },
            () => {
                // 保存キューが失敗しても参照を消す
                if (saveQueueRef.current === queueEntry) {
                    saveQueueRef.current = null
                }
            },
        )

        return queuePromise
    }, [isQueryEnabled, orderQuery.isSuccess, queryClient, queryKey, reload, reloadKey, userId])

    // 現在のユーザー・再取得キーで発生した保存エラーか
    const hasCurrentSaveError = Boolean(saveError) &&
        saveError?.userId === userId &&
        saveError?.reloadKey === reloadKey
    // 画面へ表示する保存エラーまたは取得エラー（再取得中は古い取得エラーを隠す）
    const errorMessage = hasCurrentSaveError
        ? saveError!.message
        : isQueryEnabled && !orderQuery.isFetching && orderQuery.isError
            ? orderQuery.error instanceof Error
                ? orderQuery.error.message
                : "構成の並び順の取得に失敗しました"
            : ""

    return {
        errorMessage,
        hasLoaded: isQueryEnabled && orderQuery.isSuccess,
        isLoading: isQueryEnabled && (
            orderQuery.isFetching ||
            (!orderQuery.isSuccess && !orderQuery.isError)
        ),
        isSaving: isQueryEnabled && orderQuery.isSuccess && savingUserId === userId,
        order: isQueryEnabled ? (orderQuery.data ?? EMPTY_ORDER) : EMPTY_ORDER,
        reload,
        save,
    }
}
