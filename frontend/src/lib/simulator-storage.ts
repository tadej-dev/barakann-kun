import {
    type ConfigId,
    type ConfigStates,
} from "@/features/simulator/simulatorTypes"
import {migrateLegacyPartSlotSelections} from "@/features/simulator/partSlots"
import {
    configItemKey,
    normalizeConfigOrder,
    normalizeConfigs,
    type LocalConfigCollection,
    type StoredConfig,
} from "@/features/saved-builds/configRules"

// 保存・移行処理で使う構成一覧の型を再公開
export type {LocalConfigCollection, StoredConfig}

// 構成の選択(選択中の構成と、構成ごとのパーツ)を保存するキー
const STORAGE_KEY = "barakann-simulator-configs-v4"

// 構成の一覧(名前・既定・パーツ)と並び順を保存するキー
const COLLECTION_STORAGE_KEY = "barakann-config-collection-v2"

// 以前の保存形式。読み込みのときだけ使う
const LEGACY_STORAGE_KEYS = [
    "barakann-simulator-configs-v3",
    "barakann-simulator-configs-v2",
    "barakann-simulator-configs-v1",
] as const
// 統合前の追加構成一覧を保存していたキー
const LEGACY_COLLECTION_KEY = "barakann-config-collection-v1"

// フリーボディ統合で削除した旧パーツIDと、残したIDの対応
const PART_ID_ALIASES: Record<number, number> = {
    442: 441,
    444: 443,
    446: 445,
    448: 447,
    450: 449,
    452: 451,
}

// スロットキーからパーツIDへの対応
type StoredSelections = Record<string, number>
// 構成IDごとのパーツ選択
type StoredConfigStates = Record<ConfigId, StoredSelections>

// localStorageへ保存するシミュレーター状態
export type StoredSimulatorState = {
    activeConfigId: ConfigId // 選択中の構成ID
    configs: StoredConfigStates // 構成IDごとのパーツ選択
}

// 保存前のシミュレーター状態
type SimulatorStorageSource = {
    activeConfigId: ConfigId // 選択中の構成ID
    configs: ConfigStates // 構成IDごとの選択パーツ
}

// 追加構成が無いときの既定値
function emptyCollection(): LocalConfigCollection {
    return {configs: [], order: []}
}

// 配列とnullを除いたオブジェクトか判定
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

// 1文字以上の構成IDか判定
function isConfigId(value: unknown): value is ConfigId {
    return typeof value === "string" && value.length > 0
}

// プライベートブラウズや容量超過でStorageが使えない場合も画面を壊さない
function getLocalStorage(): Storage | null {
    try {
        return typeof window === "undefined" ? null : window.localStorage
    } catch {
        return null
    }
}

// Storageの読み取りは失敗しても例外を画面へ伝播させない
function readItem(storage: Storage, key: string): string | null {
    try {
        return storage.getItem(key)
    } catch {
        return null
    }
}

// 保存された値から正のパーツIDを取り出す
function getStoredPartId(value: unknown) {
    // 現行形式の数値ID
    if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
        return value
    }

    // 旧形式のパーツオブジェクトからIDを取り出す
    if (
        isRecord(value) &&
        typeof value.id === "number" &&
        Number.isSafeInteger(value.id) &&
        value.id > 0
    ) {
        return value.id
    }

    return null
}

// 保存済みJSONをシミュレーター状態へ復元
function parseStoredState(value: string): StoredSimulatorState | null {
    try {
        const storedState: unknown = JSON.parse(value)

        // 必須項目が無い、または型が違う場合は復元しない
        if (
            !isRecord(storedState) ||
            !isConfigId(storedState.activeConfigId) ||
            !isRecord(storedState.configs)
        ) {
            return null
        }

        // 復元した構成IDごとのパーツ選択
        const configs = Object.fromEntries(
            Object.entries(storedState.configs).flatMap(([configId, rawSelections]) => {
                // 不正な構成ID・選択内容は読み飛ばす
                if (!isConfigId(configId) || !isRecord(rawSelections)) {
                    return []
                }

                // 旧形式・欠損した構成は空として扱い、他の構成の復元を継続
                const migratedSelections = migrateLegacyPartSlotSelections(
                    rawSelections,
                )
                // スロットキーごとのパーツID
                const selections = Object.fromEntries(
                    Object.entries(migratedSelections).flatMap(
                        ([slotKey, storedPart]) => {
                            // 旧形式ではパーツ全体が保存されるため、IDだけを抽出して現行形式へ揃える
                            const partId = getStoredPartId(storedPart)

                            return partId === null
                                ? []
                                : [[slotKey, PART_ID_ALIASES[partId] ?? partId]]
                        },
                    ),
                ) as StoredSelections

                return [[configId, selections]]
            }),
        ) as StoredConfigStates

        return {
            activeConfigId: storedState.activeConfigId,
            configs,
        }
    } catch {
        return null
    }
}

// 現行キーまたは旧キーからシミュレーター状態を復元
export function loadSimulatorState(): StoredSimulatorState | null {
    const storage = getLocalStorage()

    // localStorageが使えない環境では復元しない
    if (!storage) {
        return null
    }

    for (const storageKey of [STORAGE_KEY, ...LEGACY_STORAGE_KEYS]) {
        const value = readItem(storage, storageKey)

        // 未保存のキーは次の候補へ進む
        if (!value) {
            continue
        }

        const storedState = parseStoredState(value)

        // 復元できた状態があれば返す
        if (storedState) {
            return storedState
        }
    }

    return null
}

// 構成の選択を保存する。保存できたかを返し、失敗時は画面側で知らせられるようにする
export function saveSimulatorState(state: SimulatorStorageSource): boolean {
    const storage = getLocalStorage()

    // localStorageが使えない環境では保存失敗として返す
    if (!storage) {
        return false
    }

    // パーツオブジェクトをIDだけに変換した保存用の構成
    const configs = Object.fromEntries(
        Object.entries(state.configs).map(([configId, selectedParts]) => [
            configId,
            Object.fromEntries(
                Object.entries(selectedParts).map(
                    ([slotKey, part]) => [slotKey, part.id],
                ),
            ),
        ]),
    ) as StoredConfigStates

    try {
        storage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                activeConfigId: state.activeConfigId,
                configs,
            } satisfies StoredSimulatorState),
        )

        return true
    } catch {
        // Storageへ書き込めない環境では、メモリ上の状態だけを維持
        return false
    }
}

// 保存された構成一覧と並び順を取り出す
function parseCollection(value: string): LocalConfigCollection | null {
    try {
        const storedState: unknown = JSON.parse(value)

        // オブジェクト以外は構成一覧として復元しない
        if (!isRecord(storedState)) {
            return null
        }

        // configsとorderの両方が配列でない場合は復元しない
        if (!Array.isArray(storedState.configs) && !Array.isArray(storedState.order)) {
            return null
        }

        return {
            configs: normalizeConfigs(storedState.configs),
            order: normalizeConfigOrder(storedState.order),
        }
    } catch {
        return null
    }
}

// 旧形式(固定枠の選択状態と追加構成が別々)から、1系統の構成一覧を組み立てる
function migrateLegacyConfigs(storage: Storage): LocalConfigCollection | null {
    // 旧キーに残る選択状態（v3からv1の順で最初に解釈できた値）
    let legacySelection: string | null = null
    let legacyState: StoredSimulatorState | null = null
    for (const key of LEGACY_STORAGE_KEYS) {
        const raw = readItem(storage, key)

        // 空のキーは読み飛ばす
        if (!raw) {
            continue
        }

        const parsedState = parseStoredState(raw)

        // 破損していない最初の旧データを採用
        if (parsedState) {
            legacySelection = raw
            legacyState = parsedState
            break
        }
    }
    // 統合前の追加構成一覧
    const legacyCollection = readItem(storage, LEGACY_COLLECTION_KEY)

    // 移行して作る構成の一覧
    const configs: StoredConfig[] = []

    // 旧形式の固定枠は、キーの文字列を構成IDとして引き継ぐ
    if (legacyState) {
        for (const [configId, selections] of Object.entries(legacyState.configs)) {
            configs.push({
                id: configId,
                name: `構成${configId}`,
                // 選択状態にはパーツIDしか無いため、パーツの内訳は空から始める
                parts: Object.entries(selections).map(([slotKey, partId]) => ({
                    slotKey,
                    partId,
                    price: 0,
                    weight: 0,
                })),
            })
        }
    }

    // 移行して作る表示順
    let order: string[] = []

    // キー分割前は選択状態と同じキーに追加構成が入っていたため、追加構成も引き継ぐ
    const embeddedCollection = legacySelection
        ? (() => {
            try {
                const parsed: unknown = JSON.parse(legacySelection)

                return isRecord(parsed) &&
                    (Array.isArray(parsed.savedBuilds) || Array.isArray(parsed.order))
                    ? JSON.stringify(parsed)
                    : null
            } catch {
                return null
            }
        })()
        : null

    // 旧形式の追加構成は、構成として引き継ぐ
    if (legacyCollection || embeddedCollection) {
        try {
            // 旧形式の追加構成一覧を解析した値
            const parsed: unknown = JSON.parse(
                legacyCollection ?? embeddedCollection ?? "{}",
            )

            // savedBuilds配列がある場合は構成として追加
            if (isRecord(parsed) && Array.isArray(parsed.savedBuilds)) {
                // 既定は最後にまとめて決めるため、ここでは false のまま追加
                configs.push(...parsed.savedBuilds.map((build) => {
                    // 追加構成のパーツ一覧（旧パーツIDと旧前後スロットキーを現行形式へ変換）
                    const rawParts = isRecord(build) && Array.isArray(build.parts)
                        ? build.parts.map((part) =>
                            isRecord(part) && typeof part.partId === "number"
                                ? {
                                    ...part,
                                    partId: PART_ID_ALIASES[part.partId] ??
                                        part.partId,
                                }
                                : part)
                        : []
                    const keyedParts: Record<string, Record<string, unknown>> = {}
                    const unkeyedParts: unknown[] = []
                    for (const part of rawParts) {
                        // slotKey文字列を持つパーツだけ前後スロット移行の対象にする
                        if (isRecord(part) && typeof part.slotKey === "string") {
                            keyedParts[part.slotKey] = part
                        } else {
                            unkeyedParts.push(part)
                        }
                    }
                    const migratedBySlot = migrateLegacyPartSlotSelections(keyedParts)
                    const parts = [
                        ...Object.entries(migratedBySlot).map(([slotKey, part]) => ({
                            ...part,
                            slotKey,
                        })),
                        ...unkeyedParts,
                    ] as StoredConfig["parts"]

                    return {
                        id: isRecord(build) && typeof build.id === "string"
                            ? build.id
                            : "",
                        name: isRecord(build) && typeof build.name === "string"
                            ? build.name
                            : "",
                        parts,
                    }
                }))
            }

            // order配列がある場合は表示順として引き継ぐ
            if (isRecord(parsed) && Array.isArray(parsed.order)) {
                order = parsed.order.flatMap((key): string[] => {
                    // 文字列以外の表示順は読み飛ばす
                    if (typeof key !== "string") {
                        return []
                    }

                    // build:<id> は config:<id> と同じ扱いにする
                    if (key.startsWith("build:")) {
                        return [configItemKey(key.slice("build:".length))]
                    }

                    return [key]
                })
            }
        } catch {
            // 壊れた旧データは無視
        }
    }

    // 移行できる構成が無い場合は移行なしとして扱う
    if (configs.length === 0) {
        return null
    }

    // 既定は先頭の1件だけにする
    return {
        configs: normalizeConfigs(configs),
        order: normalizeConfigOrder(order),
    }
}

// 構成一覧と並び順を読み込む。壊れた項目は読み飛ばす
export function loadLocalConfigCollection(): LocalConfigCollection {
    const storage = getLocalStorage()

    // localStorageが使えない環境では空の一覧を返す
    if (!storage) {
        return emptyCollection()
    }

    const value = readItem(storage, COLLECTION_STORAGE_KEY)

    // 現行キーに保存データがある場合は読み込む（破損時は古いv1を復活させず空へ戻す）
    if (value) {
        const collection = parseCollection(value)

        return collection ?? emptyCollection()
    }

    // 旧形式が残っていれば新しいキーへ引き継ぐ
    const migrated = migrateLegacyConfigs(storage)

    // 旧形式データを移行できた場合は新しいキーへ保存して返す
    if (migrated) {
        writeLocalConfigCollection(migrated.configs, migrated.order, false)

        return migrated
    }

    return emptyCollection()
}

// 同一タブ内のローカル構成購読者一覧
const localConfigStoreListeners = new Set<() => void>()

// useSyncExternalStore向けに参照安定性を保つキャッシュ
type LocalConfigSnapshotCache = {
    storage: Storage | null // 参照したlocalStorageインスタンス
    raw: string | null // キャッシュ生成時の保存文字列
    value: LocalConfigCollection // 返す構成一覧スナップショット
}

// 直近のローカル構成スナップショットキャッシュ
let localConfigSnapshotCache: LocalConfigSnapshotCache | null = null

// 同一タブ内のローカル構成購読者へ更新を通知
export function notifyLocalConfigStore() {
    for (const listener of localConfigStoreListeners) {
        listener()
    }
}

// 構成一覧と並び順をlocalStorageへ書き込み、必要時のみ購読者へ通知
function writeLocalConfigCollection(
    configs: StoredConfig[],
    order: string[],
    notify: boolean,
): boolean {
    const storage = getLocalStorage()

    // localStorageが使えない環境では保存失敗として返す
    if (!storage) {
        return false
    }

    // 正規化した構成一覧と表示順
    const collection: LocalConfigCollection = {
        configs: normalizeConfigs(configs),
        order: normalizeConfigOrder(order),
    }

    try {
        storage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify(collection))
        // 保存直後にスナップショット参照を最新へ更新
        localConfigSnapshotCache = {
            storage,
            raw: readItem(storage, COLLECTION_STORAGE_KEY),
            value: collection,
        }

        // レンダー外の明示保存時のみ購読者へ変更を通知
        if (notify) {
            notifyLocalConfigStore()
        }

        return true
    } catch {
        // 容量超過などで書き込めない場合は、メモリ上の状態だけを維持
        return false
    }
}

// 構成一覧と並び順を保存し、保存できたかを返す
export function saveLocalConfigCollection(
    configs: StoredConfig[],
    order: string[],
): boolean {
    return writeLocalConfigCollection(configs, order, true)
}

// 同一タブの保存と別タブのstorageイベントをまとめて購読
export function subscribeLocalConfigStore(listener: () => void): () => void {
    localConfigStoreListeners.add(listener)

    // ブラウザ外では同一タブ購読の解除だけを返す
    if (typeof window === "undefined") {
        return () => {
            localConfigStoreListeners.delete(listener)
        }
    }

    // 別タブの保存や全消去で変更通知を転送
    const handleStorage = (event: StorageEvent) => {
        // 構成一覧の更新とStorage全体のclearのときだけ通知
        if (event.key !== null && event.key !== COLLECTION_STORAGE_KEY) {
            return
        }

        listener()
    }

    window.addEventListener("storage", handleStorage)

    return () => {
        localConfigStoreListeners.delete(listener)
        window.removeEventListener("storage", handleStorage)
    }
}

// useSyncExternalStore用に参照安定したローカル構成スナップショットを返す
export function getLocalConfigStoreSnapshot(): LocalConfigCollection {
    const storage = getLocalStorage() // 現在のlocalStorageインスタンス
    const raw = storage ? readItem(storage, COLLECTION_STORAGE_KEY) : null // 保存済みJSON文字列

    // 保存内容とStorage参照が前回と同一ならキャッシュ済みの参照を返す
    if (
        localConfigSnapshotCache &&
        localConfigSnapshotCache.storage === storage &&
        localConfigSnapshotCache.raw === raw
    ) {
        return localConfigSnapshotCache.value
    }

    // 現行キーに保存データがある場合は空配列も含めてそのまま読み込む
    if (raw !== null) {
        // 現行キーから読み込んだ構成一覧
        const loaded = loadLocalConfigCollection()
        // 空文字からの旧形式移行で書き換わった場合も含めた最新の保存文字列
        const nextRaw = storage ? readItem(storage, COLLECTION_STORAGE_KEY) : null

        localConfigSnapshotCache = {storage, raw: nextRaw, value: loaded}

        return loaded
    }

    // 未初期化時は旧形式からの移行を試し、無ければ既定の「構成1」を用意
    const migrated = loadLocalConfigCollection()

    // 旧形式から移行できた場合は移行結果をキャッシュして返す
    if (migrated.configs.length > 0) {
        // 移行書き込み後の保存文字列
        const nextRaw = storage ? readItem(storage, COLLECTION_STORAGE_KEY) : null

        localConfigSnapshotCache = {storage, raw: nextRaw, value: migrated}

        return migrated
    }

    // 初回表示用の既定構成
    const initialConfig: StoredConfig = {
        id: crypto.randomUUID(),
        name: "構成1",
        parts: [],
    }
    // 既定構成1件だけの初期一覧
    const initialCollection: LocalConfigCollection = {
        configs: [initialConfig],
        order: [configItemKey(initialConfig.id)],
    }

    writeLocalConfigCollection(
        initialCollection.configs,
        initialCollection.order,
        false,
    )

    // 書き込み失敗時も同一Storage・同一rawなら再生成しないようキャッシュ
    const nextRaw = storage ? readItem(storage, COLLECTION_STORAGE_KEY) : null

    localConfigSnapshotCache = {
        storage,
        raw: nextRaw,
        value: initialCollection,
    }

    return initialCollection
}

// 別タブでの保存を検知し、呼び出し側の状態を最新へ追従させる
export function subscribeToLocalConfigChanges(
    listener: (collection: LocalConfigCollection) => void,
): () => void {
    // サーバー側ではイベントを購読できないため何もしない
    if (typeof window === "undefined") {
        return () => {}
    }

    // storageイベントを構成一覧の再読み込みへ変換する処理
    const handleStorage = (event: StorageEvent) => {
        // 構成一覧の更新と、Storage全体のclearのときだけ取り直す
        if (event.key !== null && event.key !== COLLECTION_STORAGE_KEY) {
            return
        }

        listener(loadLocalConfigCollection())
    }

    window.addEventListener("storage", handleStorage)

    return () => window.removeEventListener("storage", handleStorage)
}

// シミュレーター状態と構成一覧をlocalStorageから削除
export function clearSimulatorState() {
    const storage = getLocalStorage()

    // localStorageが使えない環境では削除するものが無いため終了
    if (!storage) {
        return
    }

    try {
        storage.removeItem(STORAGE_KEY)
        storage.removeItem(COLLECTION_STORAGE_KEY)
        storage.removeItem(LEGACY_COLLECTION_KEY)
        for (const storageKey of LEGACY_STORAGE_KEYS) {
            storage.removeItem(storageKey)
        }
        localConfigSnapshotCache = null
        notifyLocalConfigStore()
    } catch {
        // Storageへアクセスできない場合も、画面上のクリア処理は継続
    }
}
