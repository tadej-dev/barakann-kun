// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import type {SavedBuild} from "@/api/savedBuilds"
import {
    MAX_CONFIGS,
    normalizeBuildParts,
    normalizeConfigOrder,
    normalizeConfigs,
    type StoredConfig,
} from "@/features/saved-builds/configRules"
import {
    buildMigrationPlan,
    canMigrateForAccount,
    intersectSelectableIds,
    selectMigrationTargets,
    createConfigMatchKey,
    loadLocalOrigin,
    saveLocalOrigin,
    saveServerSnapshotToLocal,
    hasIncompleteLocalMigration,
    markLocalMigrationIncomplete,
} from "@/lib/local-config-sync"
import {saveLocalConfigCollection} from "@/lib/simulator-storage"
import {loadLocalConfigCollection} from "@/lib/simulator-storage"

// テスト用のローカル構成
function createLocalConfig(
    id: string,
    name: string,
    parts: StoredConfig["parts"] = [],
): StoredConfig {
    return {id, name, parts}
}

// テスト用のサーバー構成
function createServerConfig(
    id: string,
    name: string,
    parts: SavedBuild["parts"] = [],
): SavedBuild {
    return {
        id,
        name,
        version: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        parts,
    }
}

// ローカル構成の移行判定・選択・由来記録・保存失敗を保証
describe("ローカル構成の移行と保存", () => {
    beforeEach(() => {
        window.localStorage.clear()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    // 名前とパーツ構成が同じものは重複として扱う(パーツの順序は問わない)
    it("名前とパーツ構成が同じ構成を重複とする", () => {
        // サーバーと同じ名前・パーツのローカル構成
        const local = [
            createLocalConfig("local-1", "通勤用", [
                {slotKey: "frame", partId: 1, price: 1, weight: 1},
                {slotKey: "wheel", partId: 2, price: 1, weight: 1},
            ]),
        ]
        // 同じ構成を持つサーバーの保存構成
        const server = [
            createServerConfig("server-1", "通勤用", [
                {slotKey: "wheel", partId: 2, price: 9, weight: 9},
                {slotKey: "frame", partId: 1, price: 9, weight: 9},
            ]),
        ]

        // 移行計画
        const plan = buildMigrationPlan(local, server, 20)

        expect(plan.candidates[0]?.status).toBe("duplicate")
        expect(plan.defaultSelectedIds).toEqual([])
    })

    // 上限を超える構成は over-limit として既定選択から外す
    it("上限を超える構成は既定で選択しない", () => {
        // 上限を超える3件のローカル構成
        const local = [
            createLocalConfig("local-1", "1件目", [
                {slotKey: "frame", partId: 1, price: 1, weight: 1},
            ]),
            createLocalConfig("local-2", "2件目", [
                {slotKey: "frame", partId: 2, price: 1, weight: 1},
            ]),
            createLocalConfig("local-3", "3件目", [
                {slotKey: "frame", partId: 3, price: 1, weight: 1},
            ]),
        ]
        // 保存済みの2件のサーバー構成
        const server = [
            createServerConfig("server-1", "既存1"),
            createServerConfig("server-2", "既存2"),
        ]

        // 残り枠2件の移行計画
        const plan = buildMigrationPlan(local, server, 4)

        expect(plan.remainingSlots).toBe(2)
        expect(plan.candidates.map((candidate) => candidate.status)).toEqual([
            "new",
            "new",
            "over-limit",
        ])
        expect(plan.defaultSelectedIds).toEqual(["local-1", "local-2"])
    })

    // 選択した構成のうち、重複でないものを移行対象にする
    it("選択した構成を移行対象にする", () => {
        // 選択対象の2件のローカル構成
        const local = [
            createLocalConfig("local-1", "A", [
                {slotKey: "frame", partId: 1, price: 1, weight: 1},
            ]),
            createLocalConfig("local-2", "B", [
                {slotKey: "frame", partId: 2, price: 1, weight: 1},
            ]),
        ]
        // 上限を1件にして、2件目が上限超過になる計画を作る
        const plan = buildMigrationPlan(local, [], 1)

        // 上限超過も、選択されていれば移行対象に含める
        expect(selectMigrationTargets(plan, ["local-1", "local-2"])
            .map((config) => config.id)).toEqual(["local-1", "local-2"])
        expect(intersectSelectableIds(plan, ["local-1", "missing"]))
            .toEqual(["local-1"])
    })

    // パーツが空の構成は移行候補にしないことを保証
    it("空の構成は移行候補にしない", () => {
        // パーツが空のローカル構成
        const local = [createLocalConfig("local-1", "構成1")]
        // 同じ名前のサーバー構成
        const server = [createServerConfig("server-1", "構成1")]

        // 移行計画
        const plan = buildMigrationPlan(local, server, 20)

        expect(plan.candidates).toEqual([])
        expect(plan.defaultSelectedIds).toEqual([])
    })

    // ログイン直後の空の構成1は、移行する構成で置き換える
    it("空の構成1がある場合は置き換え対象にする", () => {
        // 構成1を含む2件のローカル構成
        const local = [
            createLocalConfig("local-1", "構成1", [
                {slotKey: "frame", partId: 1, price: 1, weight: 1},
            ]),
            createLocalConfig("local-2", "構成2", [
                {slotKey: "frame", partId: 2, price: 1, weight: 1},
            ]),
        ]
        // 構成1だけを持つサーバー構成
        const server = [createServerConfig("server-1", "構成1")]

        // 置き換え対象を含む移行計画
        const plan = buildMigrationPlan(local, server, 20)

        expect(plan.replaceInitialConfig)
            .toEqual({id: "server-1", version: 1})
        expect(plan.remainingSlots).toBe(20)
        expect(plan.candidates.map((candidate) => candidate.status))
            .toEqual(["new", "new"])
    })

    // パーツが入った構成1は初期構成とみなさず置き換え対象にしない
    it("パーツが入った構成1は置き換え対象にしない", () => {
        // 構成1と同名だが別パーツを持つローカル構成
        const local = [
            createLocalConfig("local-1", "構成1", [
                {slotKey: "frame", partId: 1, price: 1, weight: 1},
            ]),
            createLocalConfig("local-2", "構成2", [
                {slotKey: "frame", partId: 2, price: 1, weight: 1},
            ]),
        ]
        // すでにパーツが選択されているサーバーの構成1
        const server = [
            createServerConfig("server-1", "構成1", [
                {slotKey: "frame", partId: 10, price: 100, weight: 1000},
            ]),
        ]

        // 置き換え対象を含まない移行計画
        const plan = buildMigrationPlan(local, server, 20)

        expect(plan.replaceInitialConfig).toBeNull()
        expect(plan.remainingSlots).toBe(19)
        expect(plan.candidates.map((candidate) => candidate.status))
            .toEqual(["new", "new"])
    })

    // サーバーの構成1にパーツが入っておりローカル構成と一致する場合は重複扱い
    it("パーツが入った構成1と一致するローカル構成は置き換えず重複にする", () => {
        // サーバーの構成1と同じパーツを持つローカル構成
        const local = [
            createLocalConfig("local-1", "構成1", [
                {slotKey: "frame", partId: 10, price: 100, weight: 1000},
            ]),
        ]
        // パーツ入りのサーバー構成1
        const server = [
            createServerConfig("server-1", "構成1", [
                {slotKey: "frame", partId: 10, price: 100, weight: 1000},
            ]),
        ]

        // 移行計画
        const plan = buildMigrationPlan(local, server, 20)

        expect(plan.replaceInitialConfig).toBeNull()
        expect(plan.remainingSlots).toBe(19)
        expect(plan.candidates.map((candidate) => candidate.status))
            .toEqual(["duplicate"])
        expect(plan.defaultSelectedIds).toEqual([])
    })

    // ローカル同士で同じ構成が2件あるときは、2件目を重複にする
    it("ローカル同士の重複は2件目を選ばない", () => {
        // 2件で共有するパーツ構成
        const parts = [{slotKey: "frame", partId: 1, price: 1, weight: 1}]
        // 同じ内容の2件のローカル構成
        const local = [
            createLocalConfig("local-1", "通勤用", parts),
            createLocalConfig("local-2", "通勤用", parts),
        ]

        // 移行計画
        const plan = buildMigrationPlan(local, [], 20)

        expect(plan.candidates.map((candidate) => candidate.status))
            .toEqual(["new", "duplicate"])
        expect(plan.defaultSelectedIds).toEqual(["local-1"])
    })

    // 一致判定用キーは名前とパーツで決まり、パーツの並び順に依存しない
    it("一致判定用キーはパーツの順序に依存しない", () => {
        // パーツの並び順が異なる構成
        const first = createLocalConfig("a", "通勤用", [
            {slotKey: "frame", partId: 1, price: 1, weight: 1},
            {slotKey: "wheel", partId: 2, price: 1, weight: 1},
        ])
        // 比較対象となる別の並び順の構成
        const second = createLocalConfig("b", "通勤用", [
            {slotKey: "wheel", partId: 2, price: 5, weight: 5},
            {slotKey: "frame", partId: 1, price: 5, weight: 5},
        ])

        expect(createConfigMatchKey(first))
            .toBe(createConfigMatchKey(second))
    })

    // 由来アカウントの保存・読み取り・消去
    it("由来アカウントを保存して読み取れる", () => {
        expect(loadLocalOrigin()).toBeNull()

        saveLocalOrigin("user-1")

        expect(loadLocalOrigin()).toBe("user-1")

        saveLocalOrigin(null)

        expect(loadLocalOrigin()).toBeNull()
    })

    // 由来が無い、または同じアカウントのときだけ移行
    it("由来が無いか同じアカウントのときだけ移行する", () => {
        expect(canMigrateForAccount(null, "user-1")).toBe(true)
        expect(canMigrateForAccount("user-1", "user-1")).toBe(true)
        expect(canMigrateForAccount("user-2", "user-1")).toBe(false)
    })

    // ログアウト時はアカウントの構成をローカルへ上書き保存
    it("アカウントの構成をローカルへ保存し由来を記録する", () => {
        // ログアウト時に保存するサーバー構成のスナップショット
        const snapshot = {
            configs: [createLocalConfig("server-1", "通勤用", [
                {slotKey: "frame", partId: 1, price: 100, weight: 1000},
            ])],
            order: ["config:server-1"],
        }

        expect(saveServerSnapshotToLocal("user-1", snapshot)).toBe(true)

        // 保存されたローカル構成
        const saved = loadLocalConfigCollection()

        expect(saved.configs).toHaveLength(1)
        expect(saved.configs[0]?.name).toBe("通勤用")
        expect(saved.order).toEqual(["config:server-1"])
        expect(loadLocalOrigin()).toBe("user-1")
    })

    // 構成の保存に失敗しても、以前の由来を消さない
    it("保存に失敗しても以前の由来を残す", () => {
        saveLocalOrigin("user-B")
        saveLocalConfigCollection(
            [createLocalConfig("b-1", "Bの構成")],
            ["config:b-1"],
        )

        // 元の保存処理
        const originalSetItem = Storage.prototype.setItem
        // 構成一覧の書き込みだけを失敗させる保存処理
        const setItem = vi.spyOn(Storage.prototype, "setItem")
            .mockImplementation((key: string, value: string) => {
                // 構成一覧の書き込みだけを失敗させる
                if (key === "barakann-config-collection-v2") {
                    throw new Error("quota exceeded")
                }

                originalSetItem.call(window.localStorage, key, value)
            })

        // スナップショット保存の成否
        const saved = saveServerSnapshotToLocal("user-A", {
            configs: [createLocalConfig("a-1", "Aの構成")],
            order: ["config:a-1"],
        })

        expect(saved).toBe(false)
        expect(loadLocalOrigin()).toBe("user-B")

        setItem.mockRestore()
    })

    // 保存に失敗した場合はfalseを返し、由来を記録しない
    it("保存に失敗したときは由来を記録しない", () => {
        // すべての書き込みを失敗させる保存処理
        const setItem = vi.spyOn(Storage.prototype, "setItem")
            .mockImplementation(() => {
                throw new Error("quota exceeded")
            })

        // 保存するサーバー構成のスナップショット
        const snapshot = {
            configs: [createLocalConfig("server-1", "通勤用")],
            order: ["config:server-1"],
        }

        expect(saveServerSnapshotToLocal("user-1", snapshot)).toBe(false)
        expect(loadLocalOrigin()).toBeNull()

        setItem.mockRestore()
    })

    // 移行に失敗したローカル構成を、ログアウト時の上書きで失わない
    it("移行未完了ならサーバーに無いローカル構成を残して保存する", () => {
        saveLocalOrigin("user-1")
        markLocalMigrationIncomplete("user-1")
        saveLocalConfigCollection(
            [
                // サーバーへ移行済みの構成
                createLocalConfig("local-dup", "通勤用", [
                    {slotKey: "frame", partId: 1, price: 100, weight: 1000},
                ]),
                // 移行に失敗して残った構成
                createLocalConfig("local-only", "未移行の構成", [
                    {slotKey: "frame", partId: 2, price: 100, weight: 1000},
                ]),
            ],
            ["config:local-dup", "config:local-only"],
        )

        // サーバーに保存済みの構成（ローカルの通勤用と同内容）
        const snapshot = {
            configs: [createServerConfig("server-1", "通勤用", [
                {slotKey: "frame", partId: 1, price: 100, weight: 1000},
            ])],
            order: ["config:server-1"],
        }

        expect(saveServerSnapshotToLocal("user-1", snapshot)).toBe(true)

        // 保存されたローカル構成
        const saved = loadLocalConfigCollection()

        // サーバー構成に加え、未移行のローカル構成が残る
        expect(saved.configs.map((config) => config.name)).toEqual([
            "通勤用",
            "未移行の構成",
        ])
        expect(saved.order).toEqual(["config:server-1", "config:local-only"])
        expect(loadLocalOrigin()).toBe("user-1")
    })

    // 移行が完了していれば、サーバー構成でローカルを上書きする
    it("移行完了後はサーバー構成で上書きする", () => {
        saveLocalOrigin("user-1")
        saveLocalConfigCollection(
            [createLocalConfig("local-only", "未移行の構成", [
                {slotKey: "frame", partId: 9, price: 100, weight: 1000},
            ])],
            ["config:local-only"],
        )

        // サーバーに保存済みの構成
        const snapshot = {
            configs: [createServerConfig("server-1", "通勤用")],
            order: ["config:server-1"],
        }

        expect(saveServerSnapshotToLocal("user-1", snapshot)).toBe(true)

        const saved = loadLocalConfigCollection()

        expect(saved.configs.map((config) => config.name)).toEqual(["通勤用"])
        expect(saved.order).toEqual(["config:server-1"])
    })

    // 別アカウント由来のローカル構成は、現在のアカウントへ統合しない
    it("別アカウント由来のローカル構成は統合しない", () => {
        // 移行未完了でも、別アカウントの構成は現在のアカウントへ移さない
        markLocalMigrationIncomplete("user-A")
        saveLocalOrigin("user-2")
        saveLocalConfigCollection(
            [createLocalConfig("local-b", "Bの構成", [
                {slotKey: "frame", partId: 9, price: 100, weight: 1000},
            ])],
            ["config:local-b"],
        )

        // アカウントAの構成
        const snapshot = {
            configs: [createServerConfig("server-a", "Aの構成", [
                {slotKey: "frame", partId: 1, price: 100, weight: 1000},
            ])],
            order: ["config:server-a"],
        }

        expect(saveServerSnapshotToLocal("user-A", snapshot)).toBe(true)

        // アカウントAの構成だけが残る
        expect(loadLocalConfigCollection().configs.map((config) =>
            config.name)).toEqual(["Aの構成"])
        expect(loadLocalOrigin()).toBe("user-A")
    })

    // 保存上限を超えるときも、未移行のローカル構成を優先して残す
    it("上限超過時はサーバー構成より未移行のローカル構成を残す", () => {
        saveLocalOrigin("user-1")
        markLocalMigrationIncomplete("user-1")
        saveLocalConfigCollection(
            [createLocalConfig("local-only", "未移行の構成", [
                {slotKey: "frame", partId: 9, price: 100, weight: 1000},
            ])],
            ["config:local-only"],
        )

        // 上限に達する20件のサーバー構成
        const snapshot = {
            configs: Array.from({length: 20}, (_, index) =>
                createServerConfig(`server-${index}`, `サーバー構成${index}`)),
            order: Array.from({length: 20}, (_, index) =>
                `config:server-${index}`),
        }

        expect(saveServerSnapshotToLocal("user-1", snapshot)).toBe(true)

        // 保存されたローカル構成
        const saved = loadLocalConfigCollection()

        expect(saved.configs).toHaveLength(20)
        // 最後の1枠を、移行できていないローカル構成に使う
        expect(saved.configs[19]?.name).toBe("未移行の構成")
        expect(saved.configs.some((config) => config.name === "サーバー構成19"))
            .toBe(false)
    })
    // 別アカウントの未移行記録では、現在のアカウントのローカル構成を残さない
    it("別アカウントの未移行記録では統合しない", () => {
        saveLocalOrigin("user-1")
        // 現在のアカウントの移行は完了しており、別アカウントだけが未完了
        markLocalMigrationIncomplete("user-2")
        saveLocalConfigCollection(
            [createLocalConfig("local-only", "未移行の構成", [
                {slotKey: "frame", partId: 9, price: 100, weight: 1000},
            ])],
            ["config:local-only"],
        )

        const snapshot = {
            configs: [createServerConfig("server-1", "通勤用")],
            order: ["config:server-1"],
        }

        expect(saveServerSnapshotToLocal("user-1", snapshot)).toBe(true)

        // 移行完了扱いのため、サーバー構成で上書きする
        expect(loadLocalConfigCollection().configs.map((config) =>
            config.name)).toEqual(["通勤用"])
        // 他アカウントの未移行記録も消さない
        expect(hasIncompleteLocalMigration("user-2")).toBe(true)
    })

    // 固定シードの疑似乱数で正規化の冪等性と移行計画の非重複・上限不変条件を検証
    it("ランダム入力で正規化の冪等性と移行計画の非重複・上限不変条件を満たす", () => {
        // 決定的な疑似乱数生成器（固定シードの線形合同法）
        function createRng(seed: number) {
            // 現在の乱数内部状態
            let state = seed >>> 0

            // 0以上1未満の疑似乱数を返す
            return () => {
                state = (Math.imul(state, 1664525) + 1013904223) >>> 0
                return state / 0x100000000
            }
        }

        // 0以上max未満の整数乱数を生成
        function nextInt(rng: () => number, max: number): number {
            return Math.floor(rng() * max)
        }

        const rng = createRng(20261218) // 再現可能な固定シード乱数
        const slotPool = ["frame", "fork", "tire:front", "tire:rear", "chain", "INVALID"] // 候補スロット群
        const namePool = ["構成A", "構成B", "  構成C  ", "   ", "🚲".repeat(50), "🚲".repeat(51)] // 候補名群

        // 30試行で正規化の冪等性を検証
        for (let trial = 0; trial < 30; trial++) {
            // 不正値・重複を含むランダムなパーツ配列
            const rawParts: unknown[] = Array.from({length: nextInt(rng, 25)}, () => ({
                slotKey: slotPool[nextInt(rng, slotPool.length)],
                partId: nextInt(rng, 5) - 1,
                price: nextInt(rng, 4) - 1,
                weight: nextInt(rng, 4) - 1,
            }))
            const onceParts = normalizeBuildParts(rawParts)
            expect(normalizeBuildParts(onceParts)).toEqual(onceParts)

            // 不正値・重複を含むランダムな構成配列
            const rawConfigs: unknown[] = Array.from({length: nextInt(rng, 28)}, () => ({
                id: `cfg-${nextInt(rng, 10)}`,
                name: namePool[nextInt(rng, namePool.length)],
                parts: onceParts,
            }))
            const onceConfigs = normalizeConfigs(rawConfigs)
            expect(normalizeConfigs(onceConfigs)).toEqual(onceConfigs)
            expect(onceConfigs.length).toBeLessThanOrEqual(MAX_CONFIGS)

            // 不正値・重複を含むランダムな表示順配列
            const rawOrder: unknown[] = Array.from({length: nextInt(rng, 28)}, () => {
                // 乱数インデックスで不正要素またはキー文字列を選択
                const kind = nextInt(rng, 4)

                // kindが0なら数値の不正要素を混ぜる
                if (kind === 0) {
                    return 42
                }

                // kindが1なら空白のみを混ぜる
                if (kind === 1) {
                    return "   "
                }

                return `config:cfg-${nextInt(rng, 10)}`
            })
            const onceOrder = normalizeConfigOrder(rawOrder)
            expect(normalizeConfigOrder(onceOrder)).toEqual(onceOrder)
            expect(onceOrder.length).toBeLessThanOrEqual(MAX_CONFIGS)
        }

        // 30試行で移行計画の非重複・上限・空構成除外の不変条件を検証
        for (let trial = 0; trial < 30; trial++) {
            // ランダムなサーバー構成数（0〜20件）
            const serverCount = nextInt(rng, MAX_CONFIGS + 1)
            const serverConfigs: SavedBuild[] = Array.from(
                {length: serverCount},
                (_, index) => {
                    // 先頭は確率で空の既定構成にする
                    const isEmptyDefault = index === 0 && rng() < 0.4
                    const parts = isEmptyDefault
                        ? []
                        : [{
                            slotKey: "frame",
                            partId: nextInt(rng, 4) + 1,
                            price: 100000,
                            weight: 900,
                        }]

                    return createServerConfig(
                        `server-${index}`,
                        isEmptyDefault ? "構成1" : `名前${nextInt(rng, 4)}`,
                        parts,
                    )
                },
            )

            // ランダムなローカル構成数（0〜12件）
            const localCount = nextInt(rng, 13)
            const localConfigs: StoredConfig[] = Array.from(
                {length: localCount},
                (_, index) => {
                    // 確率で空構成・1パーツ構成・2パーツ構成を生成
                    const partKind = nextInt(rng, 3)
                    const parts = partKind === 0
                        ? []
                        : partKind === 1
                            ? [{
                                slotKey: "frame",
                                partId: nextInt(rng, 4) + 1,
                                price: 100000,
                                weight: 900,
                            }]
                            : [
                                {
                                    slotKey: "frame",
                                    partId: nextInt(rng, 4) + 1,
                                    price: 100000,
                                    weight: 900,
                                },
                                {
                                    slotKey: "wheel",
                                    partId: nextInt(rng, 4) + 10,
                                    price: 80000,
                                    weight: 1400,
                                },
                            ]

                    return createLocalConfig(
                        `local-${index}`,
                        `名前${nextInt(rng, 4)}`,
                        parts,
                    )
                },
            )

            const plan = buildMigrationPlan(localConfigs, serverConfigs, MAX_CONFIGS)
            const targets = selectMigrationTargets(plan, plan.defaultSelectedIds)

            // 空のローカル構成は候補に含まれない
            expect(plan.candidates.every((candidate) =>
                candidate.config.parts.length > 0)).toBe(true)

            // 既定選択数は残り枠以内で重複IDを持たない
            expect(plan.defaultSelectedIds.length).toBeLessThanOrEqual(plan.remainingSlots)
            expect(new Set(plan.defaultSelectedIds).size).toBe(
                plan.defaultSelectedIds.length,
            )

            // 置き換え後の合計構成数は上限20件を超えない
            const replacedCount = plan.replaceInitialConfig ? 1 : 0
            expect(serverConfigs.length - replacedCount + targets.length)
                .toBeLessThanOrEqual(MAX_CONFIGS)

            // サーバーの非空構成と移行対象を合わせても一致キーが重複しない
            const serverNonEmptyKeys = serverConfigs
                .filter((config) => config.parts.length > 0)
                .map((config) => createConfigMatchKey(config))
            const targetKeys = targets.map((config) =>
                createConfigMatchKey(config),
            )
            const serverKeySet = new Set(serverNonEmptyKeys)
            expect(new Set(targetKeys).size).toBe(targetKeys.length)
            for (const key of targetKeys) {
                expect(serverKeySet.has(key)).toBe(false)
            }
        }
    })
})
