import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import {
    clearSimulatorState,
    loadLocalConfigCollection,
    loadSimulatorState,
    saveLocalConfigCollection,
    saveSimulatorState,
    subscribeToLocalConfigChanges,
} from "@/lib/simulator-storage"
import type {ConfigStates} from "@/features/simulator/simulatorTypes"
import type {StoredConfig} from "@/features/saved-builds/configRules"
import type {Part} from "@/types/part"

const STORAGE_KEY = "barakann-simulator-configs-v4" // 選択状態の保存キー
const COLLECTION_STORAGE_KEY = "barakann-config-collection-v2" // 構成一覧と並び順の保存キー
const LEGACY_V3_KEY = "barakann-simulator-configs-v3" // 旧形式の選択状態の保存キー
const LEGACY_COLLECTION_KEY = "barakann-config-collection-v1" // 旧形式の構成一覧の保存キー

// テスト用のlocalStorage代替
function createLocalStorage() {
    // 保存キーと値の対応
    const values = new Map<string, string>()

    return {
        clear: () => values.clear(),
        getItem: (key: string) => values.get(key) ?? null,
        key: (index: number) => Array.from(values.keys())[index] ?? null,
        // 保存済みキーの件数
        get length() {
            return values.size
        },
        removeItem: (key: string) => values.delete(key),
        setItem: (key: string, value: string) => values.set(key, value),
    } satisfies Storage
}

// Storageイベントを監視するテスト用のwindow
function createWindowStub(localStorage: Storage) {
    // Storageイベントの配送先
    const target = new EventTarget()

    return {
        localStorage,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
        dispatchEvent: (event: Event) => target.dispatchEvent(event),
    }
}

// storageイベントをwindowへ配送
function dispatchStorageEvent(key: string | null) {
    // 保存キーを持つstorageイベント
    const event = new Event("storage") as Event & {key: string | null}
    event.key = key
    window.dispatchEvent(event)
}

// 保存テスト用のパーツを生成
function createPart(id: number): Part {
    return {
        id,
        name: `Part ${id}`,
        brandName: "Test Brand",
        weight: 100,
        price: 1000,
        blockedCategoryKeys: [],
    }
}

// 構成1件分の保存データ
function createConfig(id: string, name = `構成${id}`): StoredConfig {
    return {
        id,
        name,
        parts: [{slotKey: "frame", partId: 10, price: 1000, weight: 100}],
    }
}

// 構成の保存・復元・旧形式移行・変更通知・失敗時を保証
describe("simulator-storage", () => {
    beforeEach(() => {
        Object.defineProperty(globalThis, "window", {
            configurable: true,
            value: createWindowStub(createLocalStorage()),
        })
    })

    afterEach(() => {
        Reflect.deleteProperty(globalThis, "window")
    })

    // 構成の選択をIDごとに保存し、復元できる
    it("構成ごとの選択を保存して復元する", () => {
        // 保存するパーツ
        const part = createPart(20)
        // 構成IDごとの選択状態
        const configs: ConfigStates = {
            "config-a": {frame: part},
            "config-b": {},
        }

        expect(saveSimulatorState({activeConfigId: "config-a", configs})).toBe(true)

        expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "")).toEqual({
            activeConfigId: "config-a",
            configs: {"config-a": {frame: 20}, "config-b": {}},
        })
        expect(loadSimulatorState()).toEqual({
            activeConfigId: "config-a",
            configs: {"config-a": {frame: 20}, "config-b": {}},
        })
    })

    // 構成一覧と並び順を保存して復元
    it("構成一覧と並び順を保存して復元する", () => {
        expect(saveLocalConfigCollection(
            [createConfig("config-a", "通勤用")],
            ["config:config-a"],
        )).toBe(true)

        expect(loadLocalConfigCollection()).toMatchObject({
            configs: [{id: "config-a", name: "通勤用", parts: [
                {slotKey: "frame", partId: 10, price: 1000, weight: 100},
            ]}],
            order: ["config:config-a"],
        })
    })

    // 壊れた構成は読み飛ばす
    it("壊れた構成は読み飛ばす", () => {
        window.localStorage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify({
            configs: [
                createConfig("a"),
                {id: "", name: "壊れている"},
                {id: "c", name: "   "},
            ],
            order: ["config:a"],
        }))

        expect(loadLocalConfigCollection().configs.map((config) => config.id))
            .toEqual(["a"])
    })

    // 旧形式(固定枠と追加構成)から1系統へ引き継ぐ
    it("旧形式の構成を1系統へ引き継ぐ", () => {
        window.localStorage.setItem(LEGACY_V3_KEY, JSON.stringify({
            activeConfigId: "1",
            configs: {"1": {frame: 10}, "2": {}},
        }))
        window.localStorage.setItem(LEGACY_COLLECTION_KEY, JSON.stringify({
            savedBuilds: [{
                id: "old-build",
                name: "旧追加",
                parts: [{slotKey: "frame", partId: 10, price: 100, weight: 1}],
            }],
            order: ["config:1", "build:old-build"],
        }))

        // 読み込んだ構成一覧
        const collection = loadLocalConfigCollection()

        expect(collection.configs.map((config) => config.id)).toEqual([
            "1",
            "2",
            "old-build",
        ])
        expect(collection.order).toEqual(["config:1", "config:old-build"])
    })

    // キー分割前のv3に埋め込まれた追加構成も引き継ぎ、旧パーツIDを読み替える
    it("v3内蔵の追加構成を引き継ぎ、旧パーツIDを読み替える", () => {
        window.localStorage.setItem(LEGACY_V3_KEY, JSON.stringify({
            activeConfigId: "1",
            configs: {"1": {frame: 10}},
            savedBuilds: [{
                id: "old-build",
                name: "旧追加",
                parts: [{slotKey: "wheel", partId: 442, price: 100, weight: 1}],
            }],
            order: ["config:1", "build:old-build"],
        }))

        // 読み込んだ構成一覧
        const collection = loadLocalConfigCollection()
        // 引き継いだ追加構成
        const migrated = collection.configs.find((config) =>
            config.id === "old-build")

        expect(migrated?.parts[0]?.partId).toBe(441)
        expect(collection.order).toContain("config:old-build")
    })

    // 保存に失敗したときはfalseを返す
    it("保存に失敗したときはfalseを返す", () => {
        Object.defineProperty(window, "localStorage", {
            configurable: true,
            value: {
                ...createLocalStorage(),
                setItem: () => {
                    throw new Error("QuotaExceededError")
                },
                getItem: () => null,
                removeItem: () => {},
            },
        })

        expect(saveSimulatorState({
            activeConfigId: "a",
            configs: {"a": {}},
        })).toBe(false)
        expect(saveLocalConfigCollection([createConfig("a")], [])).toBe(false)
    })

    // 別タブの保存を検知して通知
    it("別タブの保存を検知して通知する", () => {
        // 変更通知の購読関数
        const listener = vi.fn()
        // 購読の解除関数
        const unsubscribe = subscribeToLocalConfigChanges(listener)

        window.localStorage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify({
            configs: [createConfig("a")],
            order: ["config:a"],
        }))
        dispatchStorageEvent(COLLECTION_STORAGE_KEY)

        expect(listener).toHaveBeenCalledTimes(1)

        unsubscribe()
        dispatchStorageEvent(COLLECTION_STORAGE_KEY)
        expect(listener).toHaveBeenCalledTimes(1)
    })

    // 関係ないキーの更新では通知しない
    it("関係ないキーの更新では通知しない", () => {
        // 変更通知の購読関数
        const listener = vi.fn()
        subscribeToLocalConfigChanges(listener)

        dispatchStorageEvent("other")

        expect(listener).not.toHaveBeenCalled()
    })

    // 全消去で、構成一覧も選択状態も消える
    it("全消去で保存内容を消す", () => {
        saveSimulatorState({activeConfigId: "a", configs: {"a": {}}})
        saveLocalConfigCollection([createConfig("a")], ["config:a"])

        clearSimulatorState()

        expect(loadSimulatorState()).toBeNull()
        expect(loadLocalConfigCollection()).toEqual({configs: [], order: []})
    })

    // Storageへアクセスできない環境でも例外を画面へ伝播しない
    it("Storageへアクセスできない環境でも例外を画面へ伝播しない", () => {
        Object.defineProperty(window, "localStorage", {
            configurable: true,
            get: () => {
                throw new Error("Storage is unavailable")
            },
        })

        expect(loadSimulatorState()).toBeNull()
        expect(loadLocalConfigCollection()).toEqual({configs: [], order: []})
        expect(saveSimulatorState({
            activeConfigId: "a",
            configs: {"a": {}},
        })).toBe(false)
        expect(saveLocalConfigCollection([], [])).toBe(false)
    })

    // 現行v2キーが破損していても古いv1キーを復活させず空を返すことを確認
    it("現行v2キーが破損している場合は古いv1データを復活させない", () => {
        window.localStorage.setItem(
            "barakann-simulator-configs-v1",
            JSON.stringify({configs: {1: {frame: 10}}}),
        )
        window.localStorage.setItem("barakann-config-collection-v2", "{broken")

        expect(loadLocalConfigCollection()).toEqual({configs: [], order: []})
    })

    // 破損したv3キーがあってもv2キーへフォールバックして移行できることを確認
    it("破損したv3キーがあってもv2キーから移行できる", () => {
        window.localStorage.setItem("barakann-simulator-configs-v3", "{broken")
        window.localStorage.setItem(
            "barakann-simulator-configs-v2",
            JSON.stringify({activeConfigId: "1", configs: {1: {frame: 42}}}),
        )

        const collection = loadLocalConfigCollection()

        expect(collection.configs).toHaveLength(1)
        expect(collection.configs[0]?.parts[0]?.partId).toBe(42)
    })

    // 旧savedBuildsの位置なしスロットキーを現行の前後スロットキーへ移行できることを確認
    it("旧savedBuildsの位置なしスロットキーをfrontへ移行する", () => {
        window.localStorage.setItem(
            "barakann-config-collection-v1",
            JSON.stringify({
                savedBuilds: [{
                    id: "legacy-1",
                    name: "旧追加構成",
                    parts: [{slotKey: "tire", partId: 77, price: 8000, weight: 250}],
                }],
            }),
        )

        const collection = loadLocalConfigCollection()

        expect(collection.configs[0]?.parts[0]?.slotKey).toBe("tire:front")
    })

    // 破損JSON・NaN値・制御文字および結合文字を含む名前を安全に処理することを検証
    it("破損JSONとNaN値を安全に処理し制御文字・結合文字の名前をコードポイント上限で判定", () => {
        // 破損JSONでは例外を投げず空またはnullを返す
        window.localStorage.setItem(STORAGE_KEY, "{broken-json")
        expect(loadSimulatorState()).toBeNull()

        window.localStorage.setItem(COLLECTION_STORAGE_KEY, "{broken-json")
        expect(loadLocalConfigCollection()).toEqual({configs: [], order: []})

        // JSON構文として不正な生のNaNリテラルでも空を返す
        window.localStorage.setItem(
            COLLECTION_STORAGE_KEY,
            '{"configs":[{"id":"cfg-nan","name":"構成1","parts":[{"slotKey":"frame","partId":NaN,"price":0,"weight":0}]}],"order":[]}',
        )
        expect(loadLocalConfigCollection()).toEqual({configs: [], order: []})

        // 保存時にNaNを含むパーツは読み込み時に除外され正常パーツだけ残る
        const nanConfig: StoredConfig = {
            id: "11111111-1111-4111-8111-111111111111",
            name: "構成NaN",
            parts: [
                {slotKey: "frame", partId: Number.NaN, price: 1000, weight: 800},
                {slotKey: "fork", partId: 2, price: Number.NaN, weight: 400},
                {slotKey: "stem", partId: 3, price: 5000, weight: Number.NaN},
                {slotKey: "saddle", partId: 4, price: 8000, weight: 200},
            ],
        }
        saveLocalConfigCollection([nanConfig], ["config:11111111-1111-4111-8111-111111111111"])
        const loadedNan = loadLocalConfigCollection()
        expect(loadedNan.configs[0]?.parts).toEqual([
            {slotKey: "saddle", partId: 4, price: 8000, weight: 200},
        ])

        // NUL・改行・結合文字を含む構成名はコードポイント上限内のみ保持
        const controlAndCombiningConfigs: StoredConfig[] = [
            {
                id: "22222222-2222-4222-8222-222222222222",
                name: "構成\u0000A",
                parts: [],
            },
            {
                id: "33333333-3333-4333-8333-333333333333",
                name: "構成\nB",
                parts: [],
            },
            {
                // 基底文字+結合濁点(2コードポイント)×25 = 50コードポイント
                id: "44444444-4444-4444-8444-444444444444",
                name: "か\u3099".repeat(25),
                parts: [],
            },
            {
                // 基底文字+結合濁点(2コードポイント)×26 = 52コードポイント（上限超過）
                id: "55555555-5555-4555-8555-555555555555",
                name: "か\u3099".repeat(26),
                parts: [],
            },
        ]
        saveLocalConfigCollection(controlAndCombiningConfigs, [])
        const loadedNames = loadLocalConfigCollection().configs.map(
            (config) => config.name,
        )
        expect(loadedNames).toEqual([
            "構成\u0000A",
            "構成\nB",
            "か\u3099".repeat(25),
        ])
    })
})
