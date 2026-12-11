import {useEffect, useRef} from "react"

import type {SavedBuild} from "@/api/savedBuilds"

// 未読込の選択中構成を自動復元するフックの引数
type UseAutoLoadActiveConfigOptions = {
    activeConfig: SavedBuild | undefined // 選択中の保存済み構成（未選択はundefined）
    isConfigListReady: boolean // 構成一覧の読み込みが完了しているか
    isActiveConfigLoaded: boolean // 選択中構成のパーツを読み込み済みか
    selectConfig: (config: SavedBuild) => Promise<void> // 保存済み構成を読み込む関数
}

// 選択中の保存構成が未読込の場合に一度だけ自動でパーツを復元
export function useAutoLoadActiveConfig({
    activeConfig,
    isConfigListReady,
    isActiveConfigLoaded,
    selectConfig,
}: UseAutoLoadActiveConfigOptions) {
    // 自動復元を試行済みの構成ID（失敗時の無限リトライ防止）
    const attemptedLoadConfigIdRef = useRef<string | null>(null)

    // 一覧準備完了後に未読込の選択構成を自動復元
    useEffect(() => {
        // 読み込み完了または構成未選択になったら試行記録をリセット
        if (isActiveConfigLoaded || !activeConfig) {
            attemptedLoadConfigIdRef.current = null
            return
        }

        // 一覧準備前または対象構成の自動復元を試行済みなら再実行しない
        if (
            !isConfigListReady ||
            attemptedLoadConfigIdRef.current === activeConfig.id
        ) {
            return
        }

        attemptedLoadConfigIdRef.current = activeConfig.id
        void selectConfig(activeConfig)
    }, [
        activeConfig,
        isActiveConfigLoaded,
        isConfigListReady,
        selectConfig,
    ])
}
