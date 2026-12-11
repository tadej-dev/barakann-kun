import {useCallback, useEffect, useRef} from "react"

// アンマウントまたはスコープキー変更後に古い非同期応答を弾くガードフック
export function useAsyncScopeGuard(scopeKey: unknown): () => () => boolean {
    const isMountedRef = useRef(true) // コンポーネントがマウント中か
    const generationRef = useRef(0) // スコープ切替・破棄ごとに増やす世代番号

    // マウント状態と世代番号をスコープキーのライフサイクルに同期
    useEffect(() => {
        isMountedRef.current = true

        return () => {
            isMountedRef.current = false
            generationRef.current += 1
        }
    }, [scopeKey])

    // 呼び出し時点の世代を閉じ込め、有効なままかを返す判定関数を生成
    return useCallback(() => {
        // 開始時点のスコープ世代番号
        const generation = generationRef.current

        return () => isMountedRef.current && generationRef.current === generation
    }, [])
}
