import {useEffect} from "react"

import type {ConfigId, ConfigStates} from "@/features/simulator/simulatorTypes"
import {saveSimulatorState} from "@/lib/simulator-storage"

// シミュレーター状態の永続化フックが受け取る引数
type UsePersistSimulatorStateOptions = {
    enabled: boolean // localStorage復元完了後に保存を有効化するか
    activeConfigId: ConfigId // 選択中の構成ID
    configs: ConfigStates // 構成別の選択済みパーツ
}

// 復元完了後のシミュレーター状態をlocalStorageへ永続化
export function usePersistSimulatorState({
    enabled,
    activeConfigId,
    configs,
}: UsePersistSimulatorStateOptions) {
    // 状態変化をブラウザのlocalStorageへ同期
    useEffect(() => {
        // localStorageからの初回復元が終わる前は上書き保存しない
        if (!enabled) {
            return
        }

        saveSimulatorState({
            activeConfigId,
            configs,
        })
    }, [activeConfigId, configs, enabled])
}
