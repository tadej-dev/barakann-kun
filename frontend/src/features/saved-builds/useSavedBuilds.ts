import {useQuery, useQueryClient} from "@tanstack/react-query"
import {useCallback, useMemo, useRef, useState} from "react"

import {
    createSavedBuild,
    deleteSavedBuild,
    fetchSavedBuilds,
    renameSavedBuild,
    updateSavedBuild,
    type SavedBuild,
    type SavedBuildPart,
} from "@/api/savedBuilds"

// 保存構成の変更操作（作成・名前変更・更新・削除）
type SavedBuildOperation = "create" | "rename" | "update" | "delete"

// 変更操作の実行中状態（ユーザー単位で分離）
type OperationState = {
    operation: SavedBuildOperation // 実行中の変更操作種別
    userId: string | null // 操作を開始したユーザーID
}

// 変更操作の失敗エラー（ユーザー・再取得キー単位で分離）
type MutationErrorState = {
    message: string // 画面へ表示するエラー理由
    userId: string | null // エラー発生時のユーザーID
    reloadKey: number // エラー発生時の再取得キー
}

// 未取得・未ログイン時に返す空の保存構成一覧（参照安定用）
const EMPTY_BUILDS: SavedBuild[] = []

// APIへはスロット名とパーツIDだけを送り、価格・重量はサーバーが確定
function toPartInputs(parts: SavedBuildPart[]) {
    return parts.map(({slotKey, partId}) => ({slotKey, partId}))
}

// useSavedBuildsが受け取るオプション
type UseSavedBuildsOptions = {
    enabled: boolean // ログイン時のみ有効化
    userId: string | null // 対象の認証ユーザーID
    reloadKey?: number // 一覧再取得を促す更新キー
}

// 保存構成一覧キャッシュの有効時間（5分）
export const SAVED_BUILDS_STALE_TIME_MS = 5 * 60 * 1000

// 保存構成一覧と移行判定で共有するクエリキーを生成
export function getSavedBuildsQueryKey(
    userId: string | null,
    reloadKey: number,
) {
    return ["saved-builds", userId, reloadKey] as const
}

// 保存構成一覧と変更系APIの状態をシミュレーターUIから分離
export function useSavedBuilds({
    enabled,
    userId,
    reloadKey = 0,
}: UseSavedBuildsOptions) {
    const queryClient = useQueryClient() // キャッシュ更新用のQueryClient
    const isQueryEnabled = enabled && Boolean(userId) // 一覧取得を有効にする条件
    // ユーザーIDと再取得キーでキャッシュ・エラーを分離するクエリキー
    const queryKey = useMemo(
        () => getSavedBuildsQueryKey(userId, reloadKey),
        [userId, reloadKey],
    )
    const [operationState, setOperationState] = useState<OperationState | null>(null) // 実行中の変更操作
    const [mutationError, setMutationError] = useState<MutationErrorState | null>(null) // 変更操作のエラー
    const operationRequestIdRef = useRef(0) // 変更操作の実行番号（古い応答の破棄用）

    // 認証ユーザーの保存構成一覧をTanStack Queryで取得・キャッシュ
    const buildsQuery = useQuery({
        queryKey,
        queryFn: ({signal}) => fetchSavedBuilds(signal),
        enabled: isQueryEnabled,
        staleTime: SAVED_BUILDS_STALE_TIME_MS,
    })

    // 再取得関数の参照を取り出してreloadの依存を安定化
    const refetchBuilds = buildsQuery.refetch

    // 保存構成一覧を再取得し、取得結果を返す
    const reload = useCallback(async () => {
        setMutationError(null)

        // 未ログイン時はAPIを呼ばず空一覧を返す
        if (!isQueryEnabled) {
            return []
        }

        // サーバーから取り直した最新の一覧結果
        const result = await refetchBuilds()

        // 再取得失敗時は古いキャッシュ配列ではなくundefinedを返す
        return result.isError ? undefined : result.data
    }, [isQueryEnabled, refetchBuilds])

    // 変更操作の共通処理（実行番号・操作表示・エラー表示を管理）
    const runOperation = useCallback(async <T,>(
        nextOperation: SavedBuildOperation,
        request: () => Promise<T>,
    ): Promise<T> => {
        const requestUserId = userId // 操作を開始したユーザーID
        const requestReloadKey = reloadKey // 操作を開始した再取得キー
        const requestId = ++operationRequestIdRef.current // 今回の操作を識別する実行番号

        // 同時操作が発生した場合、最後に開始した操作だけがエラー表示を確定
        setOperationState({operation: nextOperation, userId: requestUserId})
        setMutationError(null)

        try {
            // create/rename/update/deleteのAPI呼び出しを共通化し、操作表示とエラー状態を揃える
            return await request()
        } catch (error) {
            // 最後に開始した操作だけがエラー表示を確定
            if (operationRequestIdRef.current === requestId) {
                setMutationError({
                    message: error instanceof Error
                        ? error.message
                        : "保存構成の操作に失敗しました",
                    userId: requestUserId,
                    reloadKey: requestReloadKey,
                })
            }

            throw error
        } finally {
            // 最後に開始した操作だけが操作中表示を解除
            if (operationRequestIdRef.current === requestId) {
                setOperationState(null)
            }
        }
    }, [reloadKey, userId])

    // 構成を1件作成し、作成結果を一覧キャッシュへ反映
    const create = useCallback(async (
        name: string,
        parts: SavedBuildPart[],
    ) => {
        // 作成開始時のクエリキー（ユーザー切替時も別ユーザーの一覧へ混入しない）
        const requestQueryKey = queryKey

        return runOperation("create", async () => {
            // 新規作成は一覧の先頭へ追加し、同じIDが既にあれば重複を除く
            const build = await createSavedBuild(name, toPartInputs(parts))

            queryClient.setQueryData<SavedBuild[]>(
                requestQueryKey,
                (current = []) => [
                    build,
                    ...current.filter((candidate) => candidate.id !== build.id),
                ],
            )

            return build
        })
    }, [queryClient, queryKey, runOperation])

    // 構成名を変更し、変更結果を一覧キャッシュへ反映
    const rename = useCallback(async (build: SavedBuild, name: string) => {
        // 変更開始時のクエリキー
        const requestQueryKey = queryKey

        return runOperation("rename", async () => {
            // versionを含むPATCHの結果を同一IDの一覧要素と置き換える
            const renamed = await renameSavedBuild(
                build.id,
                build.version,
                name,
            )

            queryClient.setQueryData<SavedBuild[]>(
                requestQueryKey,
                (current = []) => [
                    renamed,
                    ...current.filter((candidate) => candidate.id !== renamed.id),
                ],
            )

            return renamed
        })
    }, [queryClient, queryKey, runOperation])

    // 構成のパーツを更新し、更新結果を一覧キャッシュへ反映
    const update = useCallback(async (
        build: SavedBuild,
        parts: SavedBuildPart[],
    ) => {
        // 更新開始時のクエリキー
        const requestQueryKey = queryKey

        return runOperation("update", async () => {
            // 現在の構成パーツでPUTし、次回操作に新しいversionを利用
            const updated = await updateSavedBuild(
                build.id,
                build.version,
                build.name,
                toPartInputs(parts),
            )

            queryClient.setQueryData<SavedBuild[]>(
                requestQueryKey,
                (current = []) => [
                    updated,
                    ...current.filter((candidate) => candidate.id !== updated.id),
                ],
            )

            return updated
        })
    }, [queryClient, queryKey, runOperation])

    // 構成を1件削除し、一覧キャッシュからも除外
    const remove = useCallback(async (build: SavedBuild) => {
        // 削除開始時のクエリキー
        const requestQueryKey = queryKey

        return runOperation("delete", async () => {
            // 削除APIが成功してから一覧から除外し、失敗時の再試行対象を保持
            await deleteSavedBuild(build.id, build.version)

            queryClient.setQueryData<SavedBuild[]>(
                requestQueryKey,
                (current = []) => current.filter(
                    (candidate) => candidate.id !== build.id,
                ),
            )
        })
    }, [queryClient, queryKey, runOperation])

    // 現在のユーザー・再取得キーで発生した変更エラーか
    const hasCurrentMutationError = Boolean(mutationError) &&
        mutationError?.userId === userId &&
        mutationError?.reloadKey === reloadKey
    // 画面へ表示する取得エラーまたは変更エラー（再取得中は古い取得エラーを隠す）
    const errorMessage = hasCurrentMutationError
        ? mutationError!.message
        : isQueryEnabled && !buildsQuery.isFetching && buildsQuery.isError
            ? buildsQuery.error instanceof Error
                ? buildsQuery.error.message
                : "保存構成一覧の取得に失敗しました"
            : ""

    return {
        builds: isQueryEnabled ? (buildsQuery.data ?? EMPTY_BUILDS) : EMPTY_BUILDS,
        create,
        errorMessage,
        isLoading: isQueryEnabled && (
            buildsQuery.isFetching ||
            (!buildsQuery.isSuccess && !buildsQuery.isError)
        ),
        operation: isQueryEnabled &&
            buildsQuery.isSuccess &&
            operationState?.userId === userId
            ? operationState.operation
            : null,
        reload,
        remove,
        rename,
        update,
    }
}
