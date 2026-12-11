import {useEffect, useState} from "react"

// 初回表示時に指定クエリパラメータを一度だけ読み取り、一致時は表示後にURLから除去
export function useConsumeUrlSearchParam(
    paramName: string,
    expectedValue?: string,
): string | null {
    // 初回描画時のクエリパラメータ値（再読み込みで消える前に1回だけ保持）
    const [initialValue] = useState<string | null>(() => {
        // ブラウザ外ではURLを参照できないためnullを返す
        if (typeof window === "undefined") {
            return null
        }

        // 現在ページのURLオブジェクト
        const url = new URL(window.location.href)

        return url.searchParams.get(paramName)
    })

    // 除去対象のクエリが存在していた場合は履歴を置換してURLから該当パラメータだけ除去
    useEffect(() => {
        // 対象クエリが無い、または期待値指定時に一致しなければURLを書き換えない
        if (
            initialValue === null ||
            (expectedValue !== undefined && initialValue !== expectedValue)
        ) {
            return
        }

        // ブラウザ更新で同じ通知を繰り返さないよう表示後にクエリを消去
        const url = new URL(window.location.href)

        // StrictModeの2回目等で既に除去済みなら不要なreplaceStateを避ける
        if (!url.searchParams.has(paramName)) {
            return
        }

        url.searchParams.delete(paramName)
        window.history.replaceState(
            null,
            "",
            `${url.pathname}${url.search}${url.hash}`,
        )
    }, [expectedValue, initialValue, paramName])

    return initialValue
}
