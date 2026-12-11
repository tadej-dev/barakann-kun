import {useCallback, useEffect, useRef} from "react"

// 開始した中断可能タスクの制御ハンドル
type AbortableTaskHandle = {
    signal: AbortSignal // fetch等へ渡す中断シグナル
    isCurrent: () => boolean // 再実行・中断されていない最新タスクか判定
}

// 中断可能な非同期タスク管理フックの戻り値
type UseAbortableTaskResult = {
    startTask: () => AbortableTaskHandle // 既存タスクを中断して新しいタスクを開始
    abortTask: () => void // 進行中タスクを中断し実行番号を進める
}

// 1件ずつ実行する中断可能な非同期タスクを管理し、アンマウント時に自動中断
export function useAbortableTask(): UseAbortableTaskResult {
    const runIdRef = useRef(0) // タスクの実行番号（古い応答の破棄用）
    const controllerRef = useRef<AbortController | null>(null) // 進行中タスクのAbortController

    // 進行中タスクを中断し、実行番号を進めて以降の反映を抑止
    const abortTask = useCallback(() => {
        runIdRef.current += 1
        controllerRef.current?.abort()
        controllerRef.current = null
    }, [])

    // 既存タスクを中断してから新しいAbortControllerと最新判定関数を発行
    const startTask = useCallback((): AbortableTaskHandle => {
        controllerRef.current?.abort()

        const controller = new AbortController() // 新規タスクの中断制御
        const runId = ++runIdRef.current // 新規タスクの実行番号

        controllerRef.current = controller

        return {
            signal: controller.signal,
            // 中断・再実行されていない最新タスクかを判定
            isCurrent: () =>
                runIdRef.current === runId && !controller.signal.aborted,
        }
    }, [])

    // 画面破棄時に進行中の非同期タスクを中断
    useEffect(() => () => {
        runIdRef.current += 1
        controllerRef.current?.abort()
        controllerRef.current = null
    }, [])

    return {
        startTask,
        abortTask,
    }
}
