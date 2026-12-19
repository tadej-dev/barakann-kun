// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"
import {act, cleanup, renderHook as rtlRenderHook, waitFor} from "@testing-library/react"

import {fetchPartsByIds} from "@/api/parts"
import {diagnoseBuild} from "@/features/simulator/buildDiagnosis"
import {useSimulatorController} from "@/features/simulator/useSimulatorController"
import type {Part} from "@/types/part"
import {createQueryWrapper} from "../../helpers/queryWrapper"

// 各テストに独立したQueryClientProviderを付けてフックを描画
function renderHook<TResult, TProps>(
    callback: (initialProps: TProps) => TResult,
    options?: Parameters<typeof rtlRenderHook<TResult, TProps>>[1],
) {
    return rtlRenderHook(callback, {
        wrapper: createQueryWrapper(),
        ...options,
    })
}

// localStorage復元に必要なパーツ取得だけをモック
vi.mock("@/api/parts", () => ({
    fetchPartsByIds: vi.fn(),
}))

// テストごとに切り替え可能な認証状態モック
let mockedAuthState: {
    status: "unauthenticated" | "authenticated" // 認証状態
    user: {id: string} | null // ログイン中ユーザー
} = {
    status: "unauthenticated",
    user: null,
}

// 認証状態フックをテスト用状態へ差し替える
vi.mock("@/features/auth/useAuth", () => ({
    useAuth: () => mockedAuthState,
}))

// パーツ取得処理のモック
const mockedFetchPartsByIds = vi.mocked(fetchPartsByIds)

// シミュレーター状態の保存キー
const STORAGE_KEY = "barakann-simulator-configs-v4"

// 復元テスト用のパーツを生成
function createPart(
    id: number,
    categoryKey: string,
    specifications: Record<string, string> = {},
): Part {
    return {
        id,
        name: `Part ${id}`,
        brandName: "Test Brand",
        categoryKey,
        price: 1000,
        weight: 200,
        blockedCategoryKeys: [],
        specifications,
    }
}

// 非互換の構成をlocalStorageへ保存
function storeIncompatibleState() {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        activeConfigId: "config-1",
        configs: {
            "config-1": {
                frame: 1,
                wheel: 2,
            },
        },
    }))
}

// localStorage復元時の非互換の扱いを保証
describe("useSimulatorController のlocalStorage復元", () => {
    beforeEach(() => {
        window.localStorage.clear()
        mockedFetchPartsByIds.mockReset()
        mockedAuthState = {status: "unauthenticated", user: null}
    })

    afterEach(() => {
        cleanup()
        window.localStorage.clear()
    })

    // 非互換の構成を空にせず、理由を表示して診断で見せる
    it("非互換の構成を保持し、復元理由を表示する", async () => {
        storeIncompatibleState()
        // ホイール径が一致しないフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "650B"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        // 復元した2パーツが選択状態に残る
        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts).sort()).toEqual([
                "frame",
                "wheel",
            ])
        })

        // 非互換の理由を定型文の警告として残し、再読み込みエラーとは分ける
        expect(result.current.restoreWarning).toBe(
            "保存済みの構成に規格が一致しないパーツがあります。比較画面で確認してください（ホイール径が一致しないため、フレームを維持したまま選択できません）",
        )
        expect(result.current.restoreError).toBe("")

        // パーツを消さず、構成診断では非互換として見える
        expect(diagnoseBuild(
            result.current.selectedParts,
            [],
        ).incompatibleCount).toBeGreaterThan(0)

        // localStorageも空の構成へ書き換えない
        const stored = JSON.parse(
            window.localStorage.getItem(STORAGE_KEY) ?? "{}",
        ) as {configs?: Record<string, Record<string, number>>}

        expect(stored.configs?.["config-1"]).toEqual({frame: 1, wheel: 2})
    })

    // 非互換が無ければ、復元警告を表示しない
    it("適合する構成では復元警告を表示しない", async () => {
        storeIncompatibleState()
        // ホイール径が一致するフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        // 復元後に警告が残らない
        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts)).toHaveLength(2)
        })
        expect(result.current.restoreWarning).toBe("")
        expect(result.current.restoreError).toBe("")
    })

    // 構成を切り替えると警告を消し、非互換が残る構成へ戻すと再表示
    it("構成を切り替えると復元警告を消し、戻すと再表示する", async () => {
        storeIncompatibleState()
        // ホイール径が一致しないフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "650B"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        // 復元直後は警告が出る
        await waitFor(() => {
            expect(result.current.restoreWarning).toContain("ホイール径")
        })

        // 構成を切り替えると警告が消える
        act(() => {
            result.current.changeConfig("config-2")
        })

        expect(result.current.restoreWarning).toBe("")

        // 非互換が残る config-1 へ戻すと警告が再び出る
        act(() => {
            result.current.changeConfig("config-1")
        })

        expect(result.current.restoreWarning).toContain("ホイール径")
    })

    // 非互換のパーツを解除すると、警告が消える
    it("非互換のパーツを解除すると復元警告を消す", async () => {
        storeIncompatibleState()
        // ホイール径が一致しないフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "650B"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(result.current.restoreWarning).toContain("ホイール径")
        })

        // 非互換の原因になっているホイールを解除
        act(() => {
            result.current.onRemovePart("wheel")
        })

        expect(result.current.restoreWarning).toBe("")
    })

    // 構成を空にすると、警告が消える
    it("構成を空にすると復元警告を消す", async () => {
        storeIncompatibleState()
        // ホイール径が一致しないフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "650B"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(result.current.restoreWarning).toContain("ホイール径")
        })

        // 編集対象の構成を空にする
        await act(async () => {
            await result.current.clearConfig("config-1")
        })

        expect(result.current.restoreWarning).toBe("")
    })

    // 非互換なパーツを選ぶと、警告が出る
    it("非互換なパーツを選ぶと警告を表示する", async () => {
        storeIncompatibleState()
        // ホイール径が一致するフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts)).toHaveLength(2)
        })
        expect(result.current.restoreWarning).toBe("")

        // ホイール径が合わないホイールへ選び直す
        act(() => {
            result.current.onSelectPart(
                createPart(3, "wheel", {wheel_diameter: "650B"}),
                ["wheel"],
            )
        })

        expect(result.current.restoreWarning).toContain("ホイール径")
    })

    // 規格が未確認だけの構成では、警告を表示しない
    it("未確認の構成では復元警告を表示しない", async () => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    "brake_caliper:front": 1,
                    "brake_pad:front": 2,
                },
            },
        }))
        // 規格未登録のキャリパーと形状規格ありのパッド
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "brake_caliper"),
            createPart(2, "brake_pad", {
                pad_family: "shimano_road_flat_mount",
            }),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts)).toHaveLength(2)
        })

        // 未確認として診断され、非互換ではない
        const diagnosis = diagnoseBuild(result.current.selectedParts, [])
        expect(diagnosis.unknownCount).toBeGreaterThan(0)
        expect(diagnosis.incompatibleCount).toBe(0)
        expect(result.current.restoreWarning).toBe("")
    })

    // 複数の非互換理由を重複なく並べる
    it("複数の非互換理由を重複なく警告へ並べる", async () => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    frame: 1,
                    "wheel:front": 2,
                    "wheel:rear": 3,
                    seatpost: 4,
                },
            },
        }))
        // フレームと2つのホイールでホイール径が合わず、シートポスト径も合わない
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {
                wheel_diameter: "700C",
                seatpost_diameter_mm: "31.6",
            }),
            createPart(2, "wheel", {wheel_diameter: "650B"}),
            createPart(3, "wheel", {wheel_diameter: "650B"}),
            createPart(4, "seatpost", {seatpost_diameter_mm: "27.2"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts)).toHaveLength(4)
        })

        expect(result.current.restoreWarning).toBe(
            "保存済みの構成に規格が一致しないパーツがあります。比較画面で確認してください（ホイール径が一致しないため、フレームを維持したまま選択できません、シートポスト径が一致しないため、フレームを維持したまま選択できません）",
        )
    })

    // 非互換の警告には非互換の理由だけを出す
    it("非互換の警告に適合した判定の理由を含めない", async () => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    frame: 1,
                    stem: 2,
                },
            },
        }))
        // コックピット規格は合うが、コラム径が合わないフレームとステム
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {
                cockpit_interface: "standard_1_1_8",
                steerer_standard: "straight_1_1_8",
            }),
            createPart(2, "stem", {
                cockpit_interface: "standard_1_1_8",
                steerer_clamp_mm: "31.8",
            }),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts)).toHaveLength(2)
        })

        expect(result.current.restoreWarning).toContain("コラム径が一致しません")
        expect(result.current.restoreWarning).not.toContain("適合します")
    })

    // 上限・最小径の混在でも、非互換の警告に未確認の理由を含めない
    it("ローター径の非互換警告に未確認の理由を含めない", async () => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    frame: 1,
                    "disc_rotor:front": 2,
                },
            },
        }))
        // 最小径が数値でなく未確認だが、最大径を超えるローター
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {
                max_rotor_diameter_mm: "160",
                min_rotor_diameter_mm: "oops",
            }),
            createPart(2, "disc_rotor", {rotor_diameter_mm: "180"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts)).toHaveLength(2)
        })

        expect(result.current.restoreWarning).toContain("上限を超えています")
        expect(result.current.restoreWarning).not.toContain("未確認です")
    })

    // 適合する保存構成を開くと、前の警告を残さない
    it("適合する保存構成を開くと復元警告を消す", async () => {
        storeIncompatibleState()
        // 最初は非互換の構成を復元して警告を出す
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "650B"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(result.current.restoreWarning).toContain("ホイール径")
        })

        // 適合する構成のパーツを返すように切り替える
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(3, "frame", {wheel_diameter: "700C"}),
            createPart(4, "wheel", {wheel_diameter: "700C"}),
        ])

        // 保存構成を開く
        await act(async () => {
            await result.current.selectConfig({
                id: "config-2",
                name: "正常構成",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [
                    {slotKey: "frame", partId: 3, price: 1000, weight: 200},
                    {slotKey: "wheel", partId: 4, price: 1000, weight: 200},
                ],
            })
        })

        expect(result.current.restoreWarning).toBe("")
    })

    // 非互換な保存構成を開くと、警告が出る
    it("非互換な保存構成を開くと警告を表示する", async () => {
        // ホイール径が一致しないフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(3, "frame", {wheel_diameter: "700C"}),
            createPart(4, "wheel", {wheel_diameter: "650B"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await act(async () => {
            await result.current.selectConfig({
                id: "config-2",
                name: "非互換構成",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [
                    {slotKey: "frame", partId: 3, price: 1000, weight: 200},
                    {slotKey: "wheel", partId: 4, price: 1000, weight: 200},
                ],
            })
        })

        expect(result.current.restoreWarning).toContain("ホイール径")
    })

    // 解除関数が指定した1枠だけを構成から消す
    it("解除関数で指定した枠のパーツだけを解除する", async () => {
        storeIncompatibleState()
        // ホイール径が一致するフレームとホイール
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        // 復元した2パーツのうち、ホイールだけを解除する
        await waitFor(() => {
            expect(Object.keys(result.current.selectedParts)).toHaveLength(2)
        })
        act(() => {
            result.current.onRemovePart("wheel")
        })

        expect(Object.keys(result.current.selectedParts)).toEqual(["frame"])
    })

    // 構成読み込み中に認証ユーザーが切り替わった場合、古い応答が新状態を汚染しないことを検証
    it("構成読み込み中に認証ユーザーが変わると古い応答を破棄する", async () => {
        mockedAuthState = {status: "authenticated", user: {id: "user-a"}}
        // 構成取得を任意タイミングで解決するための制御関数
        let resolveParts!: (parts: Part[]) => void
        mockedFetchPartsByIds.mockImplementation(() =>
            new Promise<Part[]>((resolve) => {
                resolveParts = resolve
            }),
        )

        const {result, rerender} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        // ユーザーAの構成読み込みを開始（完了前に保留）
        let selectPromise!: Promise<void>
        act(() => {
            selectPromise = result.current.selectConfig({
                id: "user-a-config",
                name: "ユーザーA構成",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [
                    {slotKey: "frame", partId: 99, price: 1000, weight: 200},
                ],
            })
        })
        expect(result.current.isConfigLoading).toBe(true)

        // 読み込み途中でユーザーBへ切り替え
        mockedAuthState = {status: "authenticated", user: {id: "user-b"}}
        rerender()
        expect(result.current.isConfigLoading).toBe(false)

        // 遅延していたユーザーAの取得応答を解決
        await act(async () => {
            resolveParts([createPart(99, "frame", {wheel_diameter: "700C"})])
            await selectPromise
        })

        // ユーザーAの構成は反映されず読み込み済みにも入らない
        expect(result.current.activeConfigId).not.toBe("user-a-config")
        expect(result.current.loadedConfigIds).not.toContain("user-a-config")
        expect(result.current.selectedParts).toEqual({})
    })

    // 構成読み込み失敗後にsyncActiveConfigIdでフォールバックするとエラーと読み込み状態が初期化される
    it("構成読み込み失敗後にsyncActiveConfigIdで切替えるとエラーを解除する", async () => {
        mockedFetchPartsByIds.mockRejectedValue(new Error("通信エラー"))

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await act(async () => {
            await result.current.selectConfig({
                id: "broken-config",
                name: "壊れた構成",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [
                    {slotKey: "frame", partId: 77, price: 1000, weight: 200},
                ],
            })
        })

        expect(result.current.savedBuildError).toBe("通信エラー")

        act(() => {
            result.current.syncActiveConfigId("fallback-config")
        })

        expect(result.current.activeConfigId).toBe("fallback-config")
        expect(result.current.savedBuildError).toBe("")
        expect(result.current.isConfigLoading).toBe(false)
    })

    // 同一イベント内でchangeConfig直後にselectConfigを呼んでも新しい読み込みが破棄されないことを検証
    it("changeConfig直後の同一ティックでselectConfigを呼んでも正しく読み込む", async () => {
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(50, "frame", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await act(async () => {
            result.current.changeConfig("config-a")
            await result.current.selectConfig({
                id: "config-b",
                name: "構成B",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [
                    {slotKey: "frame", partId: 50, price: 1000, weight: 200},
                ],
            })
        })

        expect(result.current.activeConfigId).toBe("config-b")
        expect(result.current.selectedParts.frame?.id).toBe(50)
        expect(result.current.loadedConfigIds).toContain("config-b")
    })

    // 保存構成のパーツIDがカタログに存在しない場合は復元せずエラーにする
    it("保存構成にカタログ未登録のパーツIDがあると読み込みエラーにする", async () => {
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await act(async () => {
            await result.current.selectConfig({
                id: "missing-part-config",
                name: "欠損パーツ構成",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [
                    {slotKey: "frame", partId: 1, price: 1000, weight: 200},
                    {slotKey: "wheel", partId: 999, price: 1000, weight: 200},
                ],
            })
        })

        expect(result.current.savedBuildError).toBe(
            "「欠損パーツ構成」に含まれるパーツを読み込めませんでした",
        )
        expect(result.current.loadedConfigIds).not.toContain("missing-part-config")
        expect(result.current.selectedParts).toEqual({})
    })

    // 保存構成のスロットとカタログのカテゴリーが一致しない場合は復元せずエラーにする
    it("保存構成のパーツカテゴリーがスロットと不一致なら読み込みエラーにする", async () => {
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(10, "wheel", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await act(async () => {
            await result.current.selectConfig({
                id: "mismatched-category-config",
                name: "カテゴリー不一致構成",
                version: 1,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                parts: [
                    {slotKey: "frame", partId: 10, price: 1000, weight: 200},
                ],
            })
        })

        expect(result.current.savedBuildError).toBe(
            "「カテゴリー不一致構成」に含まれるパーツを読み込めませんでした",
        )
        expect(result.current.loadedConfigIds).not.toContain(
            "mismatched-category-config",
        )
        expect(result.current.selectedParts.frame).toBeUndefined()
    })

    // localStorage復元にカタログ未登録のパーツIDが含まれる場合は該当枠だけ除外
    it("localStorage復元でカタログ未登録のパーツIDを除外して残りを復元する", async () => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    frame: 1,
                    wheel: 999,
                },
            },
        }))
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(result.current.selectedParts.frame?.id).toBe(1)
        })

        expect(Object.keys(result.current.selectedParts)).toEqual(["frame"])
        expect(result.current.restoreError).toBe("")
    })

    // localStorage復元にカテゴリー不一致のパーツが含まれる場合は該当枠だけ除外
    it("localStorage復元でカテゴリー不一致のパーツを除外して残りを復元する", async () => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    frame: 1,
                    seatpost: 2,
                },
            },
        }))
        mockedFetchPartsByIds.mockResolvedValue([
            createPart(1, "frame", {wheel_diameter: "700C"}),
            createPart(2, "wheel", {wheel_diameter: "700C"}),
        ])

        const {result} = renderHook(() => useSimulatorController({
            categories: [],
            autoSaveEnabled: true,
        }))

        await waitFor(() => {
            expect(result.current.selectedParts.frame?.id).toBe(1)
        })

        expect(Object.keys(result.current.selectedParts)).toEqual(["frame"])
        expect(result.current.restoreError).toBe("")
    })

})
