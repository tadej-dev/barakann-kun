import {useCallback, useEffect, useRef, useState} from "react"

// 一定時間後に自動消去する一時通知フックの戻り値
type UseAutoClearNoticeResult = {
    notice: string | null // 表示中の通知メッセージ（非表示はnull）
    showNotice: (message: string) => void // 通知を表示し自動消去タイマーを開始
    clearNotice: () => void // 通知を即座に消去しタイマーを解除
}

// 一時通知を表示し、指定ミリ秒後またはアンマウント時にタイマーを片付けるフック
export function useAutoClearNotice(
    durationMs: number,
): UseAutoClearNoticeResult {
    const [notice, setNotice] = useState<string | null>(null) // 表示中の通知メッセージ
    const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined) // 自動消去用タイマーID

    // 通知を即座に消し、進行中のタイマーがあれば解除
    const clearNotice = useCallback(() => {
        // 待機中のタイマーが残っていれば先に停止
        if (timerRef.current !== undefined) {
            clearTimeout(timerRef.current)
            timerRef.current = undefined
        }

        setNotice(null)
    }, [])

    // 通知を表示し、連続呼び出し時は前回のタイマーを差し替える
    const showNotice = useCallback((message: string) => {
        // 前回の自動消去タイマーが残っていれば解除
        if (timerRef.current !== undefined) {
            clearTimeout(timerRef.current)
        }

        setNotice(message)
        timerRef.current = setTimeout(() => {
            setNotice(null)
            timerRef.current = undefined
        }, durationMs)
    }, [durationMs])

    // 画面破棄時に保留中の自動消去タイマーを解放
    useEffect(() => () => {
        // 未完了タイマーが残っていれば破棄
        if (timerRef.current !== undefined) {
            clearTimeout(timerRef.current)
            timerRef.current = undefined
        }
    }, [])

    return {
        notice,
        showNotice,
        clearNotice,
    }
}
