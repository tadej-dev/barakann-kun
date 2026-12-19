// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"
import {act, cleanup, renderHook} from "@testing-library/react"
import {useCallback, useState} from "react"

import type {SavedBuild, SavedBuildPart} from "@/api/savedBuilds"
import {
    AUTH_LOGOUT_FLUSH_EVENT,
    type LogoutFlushDetail,
} from "@/features/auth/authEvents"
import type {Part} from "@/types/part"
import {useLocalConfigCollection} from "@/features/saved-builds/useLocalConfigCollection"
import type {ConfigCollection} from "@/features/simulator/useConfigCollection"
import {
    AUTO_SAVE_DELAY_MS,
    useConfigAutoSave,
} from "@/features/simulator/useConfigAutoSave"
import type {SelectedParts} from "@/features/simulator/simulatorTypes"
import {loadLocalConfigCollection} from "@/lib/simulator-storage"

// 自動保存テスト用のパーツを生成
function createPart(id: number, price = 1000, weight = 200): Part {
    return {
        id,
        name: `Part ${id}`,
        brandName: "Test Brand",
        price,
        weight,
        blockedCategoryKeys: [],
    }
}

// 自動保存に必要な項目だけを持つ構成データ
function createCollection(
    local: ReturnType<typeof useLocalConfigCollection>,
): ConfigCollection {
    return {
        ...local.builds,
        ...local.order,
        configs: local.builds.builds,
        configsOperation: local.builds.operation,
        updateConfig: local.builds.update,
    } as unknown as ConfigCollection
}

// ローカル構成と自動保存を組み合わせたテスト用フック
function useHarness(options: {isActiveConfigLoaded?: boolean} = {}) {
    // ローカル構成の操作
    const local = useLocalConfigCollection({enabled: true})
    const [selectedParts, setSelectedParts] = useState<SelectedParts>({})
    // 選択中の構成ID
    const activeConfigId = local.builds.builds[0]?.id ?? ""

    useConfigAutoSave({
        collection: createCollection(local),
        selectedParts,
        activeConfigId,
        isConfigLoading: false,
        isActiveConfigLoaded: options.isActiveConfigLoaded ?? true,
        autoSaveEnabled: true,
    })

    return {local, selectedParts, setSelectedParts, activeConfigId}
}

// 未ログイン時の構成自動保存のタイミングと確定処理を保証
describe("useConfigAutoSave（未ログイン時）", () => {
    beforeEach(() => {
        window.localStorage.clear()
        vi.useFakeTimers()
    })

    afterEach(() => {
        cleanup()
        vi.restoreAllMocks()
        vi.useRealTimers()
        window.localStorage.clear()
    })

    // 選択中の構成の変更を、待ち時間の後にローカルへ保存
    it("選択中の構成の変更をローカルへ自動保存する", async () => {
        const {result} = renderHook(() => useHarness())

        act(() => {
            result.current.setSelectedParts({
                frame: createPart(10, 500000, 1133),
            })
        })

        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })

        expect(loadLocalConfigCollection().configs[0]?.parts).toEqual([
            {slotKey: "frame", partId: 10, price: 500000, weight: 1133},
        ])
    })

    // 保存内容を読み込む前の構成は、空で上書きしない
    it("未読込の構成は自動保存しない", async () => {
        const {result} = renderHook(() =>
            useHarness({isActiveConfigLoaded: false}))

        act(() => {
            result.current.setSelectedParts({
                frame: createPart(10, 500000, 1133),
            })
        })

        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })

        expect(loadLocalConfigCollection().configs[0]?.parts).toEqual([])
    })

    // ログアウト前の確定依頼では、待ち時間を置かずに保存
    it("ログアウト前の確定依頼で待たずに保存する", async () => {
        const {result} = renderHook(() => useHarness())

        act(() => {
            result.current.setSelectedParts({
                frame: createPart(10, 500000, 1133),
            })
        })

        // 確定依頼への応答モック
        const respond = vi.fn()

        await act(async () => {
            window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_FLUSH_EVENT, {
                detail: {
                    handled: false,
                    respond,
                } satisfies LogoutFlushDetail,
            }))
            await Promise.resolve()
            await Promise.resolve()
        })

        expect(loadLocalConfigCollection().configs[0]?.parts).toHaveLength(1)
        expect(respond).toHaveBeenCalledWith(true)
    })

    // 実行中の保存があっても、終わるまで待って確定
    it("実行中の保存を待ってから確定する", async () => {
        // 保存対象の構成一覧
        const configs = [{
            id: "slow-1",
            name: "構成1",
            version: 1,
            createdAt: "",
            updatedAt: "",
            parts: [],
        }]
        // 100ミリ秒後に完了する保存処理のモック
        const updateConfig = vi.fn(() => new Promise<void>((resolve) => {
            setTimeout(resolve, 100)
        }))

        // 保存に時間がかかる自動保存のテスト用フック
        function useSlowHarness() {
            const [selectedParts, setSelectedParts] = useState<SelectedParts>({})

            useConfigAutoSave({
                collection: {
                    configs,
                    configsOperation: null,
                    updateConfig,
                } as unknown as ConfigCollection,
                selectedParts,
                activeConfigId: "slow-1",
                isConfigLoading: false,
                isActiveConfigLoaded: true,
                autoSaveEnabled: true,
            })

            return {setSelectedParts, updateConfig}
        }

        const {result} = renderHook(() => useSlowHarness())

        act(() => {
            result.current.setSelectedParts({frame: createPart(10)})
        })

        // 2000ms後に保存が始まる
        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })

        // 確定依頼への応答モック
        const respond = vi.fn()

        // 保存中に確定依頼を出しても、完了を待って成功
        await act(async () => {
            window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_FLUSH_EVENT, {
                detail: {handled: false, respond} satisfies LogoutFlushDetail,
            }))
            await vi.advanceTimersByTimeAsync(500)
        })

        expect(respond).toHaveBeenCalledWith(true)
        // 待機後に二重保存しない
        expect(updateConfig).toHaveBeenCalledTimes(1)
    })

    // 変更が無い場合は、ログアウト時に保存しない
    it("変更が無ければログアウト時に保存しない", async () => {
        renderHook(() => useHarness())

        // 初期読み込み後の書き込みを数えないよう、ここから監視
        const setItem = vi.spyOn(Storage.prototype, "setItem")
        // 確定依頼への応答モック
        const respond = vi.fn()

        await act(async () => {
            window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_FLUSH_EVENT, {
                detail: {handled: false, respond} satisfies LogoutFlushDetail,
            }))
            await Promise.resolve()
        })

        expect(respond).toHaveBeenCalledWith(true)
        expect(setItem).not.toHaveBeenCalled()
    })

    // 実行中の保存が失敗した場合は、確定失敗として返す
    it("実行中の保存が失敗したら確定失敗にする", async () => {
        // 保存対象の構成一覧
        const configs = [{
            id: "slow-2",
            name: "構成1",
            version: 1,
            createdAt: "",
            updatedAt: "",
            parts: [],
        }]
        // 100ミリ秒後に失敗する保存処理のモック
        const updateConfig = vi.fn(() => new Promise<void>((_, reject) => {
            setTimeout(() => reject(new Error("failed")), 100)
        }))

        // 保存が失敗する自動保存のテスト用フック
        function useFailingHarness() {
            const [selectedParts, setSelectedParts] = useState<SelectedParts>({})

            useConfigAutoSave({
                collection: {
                    configs,
                    configsOperation: null,
                    updateConfig,
                } as unknown as ConfigCollection,
                selectedParts,
                activeConfigId: "slow-2",
                isConfigLoading: false,
                isActiveConfigLoaded: true,
                autoSaveEnabled: true,
            })

            return {setSelectedParts}
        }

        const {result} = renderHook(() => useFailingHarness())

        act(() => {
            result.current.setSelectedParts({frame: createPart(10)})
        })

        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })

        // 確定依頼への応答モック
        const respond = vi.fn()

        await act(async () => {
            window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_FLUSH_EVENT, {
                detail: {handled: false, respond} satisfies LogoutFlushDetail,
            }))
            await vi.advanceTimersByTimeAsync(500)
        })

        expect(respond).toHaveBeenCalledWith(false)
    })

    // 保存済みと同じ内容では、保存を繰り返さない
    it("保存済みと同じ内容では保存しない", async () => {
        const {result} = renderHook(() => useHarness())

        act(() => {
            result.current.setSelectedParts({
                frame: createPart(10, 500000, 1133),
            })
        })

        // 1回目の保存が実行され、2回目は二重書き込みされないことを監視
        const setItem = vi.spyOn(Storage.prototype, "setItem")

        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })

        expect(setItem).toHaveBeenCalledTimes(1)
        setItem.mockClear()

        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })

        expect(setItem).not.toHaveBeenCalled()
    })

    // 待機タイマー中に別構成へ切り替えても、切替前構成の未保存編集を即時保存して失わないことを確認
    it("待機中に構成を切り替えると切替前構成の編集を即時保存する", async () => {
        const configA: SavedBuild = {
            id: "config-a",
            name: "構成A",
            version: 1,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
            parts: [],
        } // 切替前の構成
        const configB: SavedBuild = {
            id: "config-b",
            name: "構成B",
            version: 1,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
            parts: [],
        } // 切替先の構成
        const updateConfig = vi.fn(async (config: SavedBuild, parts: SavedBuildPart[]) => ({
            ...config,
            version: config.version + 1,
            parts,
        })) // 更新APIモック

        const {rerender} = renderHook(
            (props: {
                activeConfigId: string
                selectedParts: SelectedParts
                isConfigLoading: boolean
            }) => {
                useConfigAutoSave({
                    collection: {
                        configs: [configA, configB],
                        configsOperation: null,
                        updateConfig,
                    } as unknown as ConfigCollection,
                    selectedParts: props.selectedParts,
                    activeConfigId: props.activeConfigId,
                    isConfigLoading: props.isConfigLoading,
                    isActiveConfigLoaded: true,
                    autoSaveEnabled: true,
                })
            },
            {
                initialProps: {
                    activeConfigId: "config-a",
                    selectedParts: {
                        frame: createPart(10, 500000, 1133),
                    } as SelectedParts,
                    isConfigLoading: false,
                },
            },
        )

        // 2000ms未満で構成Bへ切り替え、待機中の構成A編集が即時保存されることを確認
        await act(async () => {
            await vi.advanceTimersByTimeAsync(200)
            rerender({
                activeConfigId: "config-b",
                selectedParts: {},
                isConfigLoading: true,
            })
            await Promise.resolve()
        })

        expect(updateConfig).toHaveBeenCalledTimes(1)
        expect(updateConfig).toHaveBeenCalledWith(
            configA,
            [{slotKey: "frame", partId: 10, price: 500000, weight: 1133}],
        )
    })

    // 待機中に編集を保存済み状態へ戻してから構成を切り替えた場合、古い予約を保存しないことを確認
    it("待機中に編集を元へ戻してから構成を切り替えても保存しない", async () => {
        const configA: SavedBuild = {
            id: "config-a",
            name: "構成A",
            version: 1,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
            parts: [],
        } // 切替前の構成
        const configB: SavedBuild = {
            id: "config-b",
            name: "構成B",
            version: 1,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
            parts: [],
        } // 切替先の構成
        const updateConfig = vi.fn(async (config: SavedBuild, parts: SavedBuildPart[]) => ({
            ...config,
            version: config.version + 1,
            parts,
        })) // 更新APIモック

        const {rerender} = renderHook(
            (props: {
                activeConfigId: string
                selectedParts: SelectedParts
                isConfigLoading: boolean
            }) => {
                useConfigAutoSave({
                    collection: {
                        configs: [configA, configB],
                        configsOperation: null,
                        updateConfig,
                    } as unknown as ConfigCollection,
                    selectedParts: props.selectedParts,
                    activeConfigId: props.activeConfigId,
                    isConfigLoading: props.isConfigLoading,
                    isActiveConfigLoaded: true,
                    autoSaveEnabled: true,
                })
            },
            {
                initialProps: {
                    activeConfigId: "config-a",
                    selectedParts: {
                        frame: createPart(10, 500000, 1133),
                    } as SelectedParts,
                    isConfigLoading: false,
                },
            },
        )

        // 2000ms未満で空へ戻してReactへ反映した後、構成Bへ切り替え
        await act(async () => {
            await vi.advanceTimersByTimeAsync(200)
            rerender({
                activeConfigId: "config-a",
                selectedParts: {},
                isConfigLoading: false,
            })
        })
        await act(async () => {
            rerender({
                activeConfigId: "config-b",
                selectedParts: {},
                isConfigLoading: true,
            })
            await Promise.resolve()
        })

        expect(updateConfig).not.toHaveBeenCalled()
    })

    // 保存に失敗した内容を、内容が変わるまで自動で再送しない
    it("保存に失敗した内容を自動で再送しない", async () => {
        // 保存対象の構成
        const configs = [{
            id: "fail-1",
            name: "構成1",
            version: 1,
            createdAt: "",
            updatedAt: "",
            parts: [],
        }]
        // 保存処理へ渡されたパーツの記録
        const saveCalls = vi.fn()

        // 保存失敗時に操作中状態が戻る自動保存のテスト用フック
        function useFailingHarness() {
            const [selectedParts, setSelectedParts] = useState<SelectedParts>({})
            const [operation, setOperation] = useState<"update" | null>(null)
            // 操作中状態を立ててから失敗する保存処理
            const saveParts = useCallback(async (
                _build: SavedBuild,
                parts: SavedBuildPart[],
            ) => {
                saveCalls(parts)
                setOperation("update")
                // 操作中表示を反映してから失敗させる
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 10)
                })
                setOperation(null)
                throw new Error("保存に失敗しました")
            }, [])

            useConfigAutoSave({
                collection: {
                    configs,
                    configsOperation: operation,
                    updateConfig: saveParts,
                } as unknown as ConfigCollection,
                selectedParts,
                activeConfigId: "fail-1",
                isConfigLoading: false,
                isActiveConfigLoaded: true,
                autoSaveEnabled: true,
            })

            return {setSelectedParts}
        }

        const {result} = renderHook(() => useFailingHarness())

        act(() => {
            result.current.setSelectedParts({frame: createPart(10)})
        })

        // 1回目の自動保存を開始する
        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })
        expect(saveCalls).toHaveBeenCalledTimes(1)

        // 保存失敗と操作中状態の解除を反映する
        await act(async () => {
            await vi.advanceTimersByTimeAsync(10)
        })

        // 操作中状態が戻っても、同じ内容を再送しない
        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS * 3)
        })
        expect(saveCalls).toHaveBeenCalledTimes(1)

        // 明示操作（ログアウト前の確定）では同じ内容でも再試行する
        const respond = vi.fn()

        await act(async () => {
            window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_FLUSH_EVENT, {
                detail: {handled: false, respond} satisfies LogoutFlushDetail,
            }))
            await vi.advanceTimersByTimeAsync(50)
        })
        expect(saveCalls).toHaveBeenCalledTimes(2)
        expect(respond).toHaveBeenCalledWith(false)

        // 内容が変われば自動保存を再試行する
        act(() => {
            result.current.setSelectedParts({frame: createPart(11)})
        })
        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })
        expect(saveCalls).toHaveBeenCalledTimes(3)
        expect(saveCalls.mock.calls[2]?.[0]).toEqual([
            {slotKey: "frame", partId: 11, price: 1000, weight: 200},
        ])
    })

    // 延長後の待機時間（2000ms）の直前までは保存せず、到達時に1回だけ保存
    it("待機時間1999msでは保存されず2000ms到達で保存される", async () => {
        // 保存呼び出しを記録するスパイ
        const saveCalls = vi.fn()

        const {result} = renderHook(() => {
            const [selectedParts, setSelectedParts] = useState<SelectedParts>({
                frame: createPart(1),
            })
            const config: SavedBuild = {
                id: "config-1",
                name: "構成1",
                version: 1,
                createdAt: "2026-08-10T00:00:00.000Z",
                updatedAt: "2026-08-10T00:00:00.000Z",
                parts: [{slotKey: "frame", partId: 1, price: 1000, weight: 200}],
            }
            const updateConfig = useCallback(async (
                target: SavedBuild,
                parts: SavedBuildPart[],
            ) => {
                saveCalls(parts)
                return {...target, version: target.version + 1, parts}
            }, [])
            const collection = {
                configs: [config],
                configsOperation: null,
                updateConfig,
            } as unknown as ConfigCollection

            useConfigAutoSave({
                collection,
                selectedParts,
                activeConfigId: "config-1",
                isConfigLoading: false,
                isActiveConfigLoaded: true,
                autoSaveEnabled: true,
            })

            return {setSelectedParts}
        })

        act(() => {
            result.current.setSelectedParts({frame: createPart(2)})
        })

        // 1999ms経過時点ではまだ保存されない（旧800msより長く待てていることも併せて検証）
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1999)
        })
        expect(saveCalls).not.toHaveBeenCalled()

        // 残り1ms経過で2000msに到達し、1回だけ保存される
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1)
        })
        expect(saveCalls).toHaveBeenCalledTimes(1)
    })

    // 保存中の再編集を保留し、初回保存の完了後に最新の選択内容で追送することを検証
    it("保存中の再編集を完了後に最新パーツで自動保存する", async () => {
        // 保存呼び出しと最終保存結果を記録するスパイ
        const saveCalls = vi.fn()
        // 1回目の保存完了を後から制御するための解決関数
        let resolveFirstSave: ((saved: SavedBuild) => void) | undefined

        const {result} = renderHook(() => {
            const [selectedParts, setSelectedParts] = useState<SelectedParts>({
                frame: createPart(1),
            })
            const [config, setConfig] = useState<SavedBuild>({
                id: "pending-1",
                name: "構成1",
                version: 1,
                createdAt: "2026-08-10T00:00:00.000Z",
                updatedAt: "2026-08-10T00:00:00.000Z",
                parts: [{slotKey: "frame", partId: 1, price: 1000, weight: 200}],
            })
            const updateConfig = useCallback((
                target: SavedBuild,
                parts: SavedBuildPart[],
            ) => {
                saveCalls(parts)
                // 保存後の最新構成
                const nextConfig: SavedBuild = {
                    ...target,
                    version: target.version + 1,
                    parts,
                }

                // 1回目の保存は未完了のまま保持して保存中状態を作る
                if (saveCalls.mock.calls.length === 1) {
                    return new Promise<SavedBuild>((resolve) => {
                        resolveFirstSave = (saved) => {
                            setConfig(saved)
                            resolve(saved)
                        }
                    })
                }

                setConfig(nextConfig)
                return Promise.resolve(nextConfig)
            }, [])
            const collection = {
                configs: [config],
                configsOperation: null,
                updateConfig,
            } as unknown as ConfigCollection

            useConfigAutoSave({
                collection,
                selectedParts,
                activeConfigId: "pending-1",
                isConfigLoading: false,
                isActiveConfigLoaded: true,
                autoSaveEnabled: true,
            })

            return {config, setSelectedParts}
        })

        // 1回目の編集で自動保存を開始し、通信中の状態にする
        act(() => {
            result.current.setSelectedParts({frame: createPart(10)})
        })
        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })
        expect(saveCalls).toHaveBeenCalledTimes(1)
        expect(saveCalls.mock.calls[0]?.[0]).toEqual([
            {slotKey: "frame", partId: 10, price: 1000, weight: 200},
        ])

        // 保存中に連続で再編集しても、完了前には追加送信されない
        act(() => {
            result.current.setSelectedParts({frame: createPart(20)})
        })
        act(() => {
            result.current.setSelectedParts({frame: createPart(30)})
        })
        expect(saveCalls).toHaveBeenCalledTimes(1)

        // 1回目の保存を完了させ、保留していた再保存を予約させる
        await act(async () => {
            resolveFirstSave?.({
                id: "pending-1",
                name: "構成1",
                version: 2,
                createdAt: "2026-08-10T00:00:00.000Z",
                updatedAt: "2026-08-10T00:00:00.000Z",
                parts: [{slotKey: "frame", partId: 10, price: 1000, weight: 200}],
            })
            await Promise.resolve()
        })

        // 待機時間後に最新パーツ(30)だけで2回目の保存が走る
        await act(async () => {
            await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS)
        })
        expect(saveCalls).toHaveBeenCalledTimes(2)
        expect(saveCalls.mock.calls[1]?.[0]).toEqual([
            {slotKey: "frame", partId: 30, price: 1000, weight: 200},
        ])
        expect(result.current.config.parts).toEqual([
            {slotKey: "frame", partId: 30, price: 1000, weight: 200},
        ])
        expect(result.current.config.version).toBe(3)
    })
})
