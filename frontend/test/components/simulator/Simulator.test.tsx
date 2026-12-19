// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react"

import {fetchConfigOrder, saveConfigOrder} from "@/api/configOrder"
import {fetchParts, fetchPartsByIds} from "@/api/parts"
import {
    createSavedBuild,
    deleteSavedBuild,
    fetchSavedBuilds,
    updateSavedBuild,
    type SavedBuild,
} from "@/api/savedBuilds"
import {Simulator} from "@/components/simulator/Simulator"
import {saveLocalConfigCollection} from "@/lib/simulator-storage"
import type {Category} from "@/types/category"
import type {Part} from "@/types/part"
import {createQueryWrapper} from "../../helpers/queryWrapper"

// テストごとに描画したDOMと保存状態を破棄
afterEach(() => {
    cleanup()
    window.localStorage.clear()
})

// jsdomはmatchMediaを持たないため、スマホ幅判定用の空実装を設定
if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
}

// パーツ取得APIだけをモックし、画面部品とコントローラーは実コードを通す
vi.mock("@/api/parts", () => ({
    fetchParts: vi.fn(),
    fetchPartsByIds: vi.fn(),
}))

// 保存構成APIだけをモックし、定数エクスポートは実モジュールを維持
vi.mock("@/api/savedBuilds", async (importOriginal) => {
    // 実モジュールのエクスポート
    const actual = await importOriginal<typeof import("@/api/savedBuilds")>()

    return {
        ...actual,
        fetchSavedBuilds: vi.fn(),
        createSavedBuild: vi.fn(),
        updateSavedBuild: vi.fn(),
        deleteSavedBuild: vi.fn(),
    }
})

// 構成表示順APIだけをモックし、定数エクスポートは実モジュールを維持
vi.mock("@/api/configOrder", async (importOriginal) => {
    // 実モジュールのエクスポート
    const actual = await importOriginal<typeof import("@/api/configOrder")>()

    return {
        ...actual,
        fetchConfigOrder: vi.fn(),
        saveConfigOrder: vi.fn(),
    }
})

// テストごとに切り替え可能な認証状態モック
let mockedAuthState: {
    status: "unauthenticated" | "authenticated" // 認証状態
    user: {id: string} | null // ログイン中ユーザー
} = {
    status: "unauthenticated",
    user: null,
}

// 認証フックをテスト用の認証状態へ差し替え
vi.mock("@/features/auth/useAuth", () => ({
    useAuth: () => mockedAuthState,
}))

const mockedFetchParts = vi.mocked(fetchParts) // 候補パーツ取得モック
const mockedFetchPartsByIds = vi.mocked(fetchPartsByIds) // ID指定パーツ取得モック
const mockedFetchSavedBuilds = vi.mocked(fetchSavedBuilds) // 保存構成一覧取得モック
const mockedCreateSavedBuild = vi.mocked(createSavedBuild) // 保存構成作成モック
const mockedUpdateSavedBuild = vi.mocked(updateSavedBuild) // 保存構成更新モック
const mockedDeleteSavedBuild = vi.mocked(deleteSavedBuild) // 保存構成削除モック
const mockedFetchConfigOrder = vi.mocked(fetchConfigOrder) // 表示順取得モック
const mockedSaveConfigOrder = vi.mocked(saveConfigOrder) // 表示順保存モック

const STORAGE_KEY = "barakann-simulator-configs-v4" // シミュレーター状態の保存キー

// テストで使用するカテゴリー一覧
const TEST_CATEGORIES: Category[] = [
    {id: 1, key: "frame", displayName: "フレーム"},
    {id: 19, key: "seatpost", displayName: "シートポスト"},
]

// 結合テスト用のパーツを生成
function createPart(
    id: number,
    categoryKey: string,
    specifications: Record<string, string> = {},
): Part {
    return {
        id,
        name: `Test Part ${id}`,
        brandName: "Test Brand",
        categoryKey,
        price: 10000,
        weight: 200,
        blockedCategoryKeys: [],
        specifications,
    }
}

// 結合テスト用の保存構成を生成
function createSavedBuildFixture(
    id: string,
    name: string,
    parts: SavedBuild["parts"],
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

// QueryClientProvider付きでSimulator本体を描画
function renderSimulator() {
    // テスト1件専用のQueryClientProviderラッパー
    const Wrapper = createQueryWrapper()

    return render(<Simulator categories={TEST_CATEGORIES} />, {
        wrapper: Wrapper,
    })
}

// Simulator画面本体の結線と復元警告・エラー通知の表示を保証
describe("Simulator 画面の結線と通知表示", () => {
    beforeEach(() => {
        window.localStorage.clear()
        mockedAuthState = {status: "unauthenticated", user: null}
        mockedFetchParts.mockReset()
        mockedFetchPartsByIds.mockReset()
        mockedFetchSavedBuilds.mockReset()
        mockedCreateSavedBuild.mockReset()
        mockedUpdateSavedBuild.mockReset()
        mockedDeleteSavedBuild.mockReset()
        mockedFetchConfigOrder.mockReset()
        mockedSaveConfigOrder.mockReset()
        mockedFetchParts.mockResolvedValue([])
        mockedFetchPartsByIds.mockResolvedValue([])
        mockedFetchSavedBuilds.mockResolvedValue([])
        mockedFetchConfigOrder.mockResolvedValue([])
        mockedSaveConfigOrder.mockResolvedValue([])
    })

    // 非互換な復元構成でSimulatorNoticesへ警告を表示し、選択解除で消えることを保証
    it("非互換構成の復元警告をSimulatorNoticesへ表示し、パーツ解除で消す", async () => {
        saveLocalConfigCollection(
            [{id: "config-1", name: "構成1", parts: []}],
            ["config:config-1"],
        )
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    frame: 1,
                    seatpost: 2,
                },
            },
        }))
        // シートポスト径が一致しないフレームとシートポスト
        const incompatibleFrame = createPart(1, "frame", {
            seatpost_diameter_mm: "31.6",
        })
        const incompatibleSeatpost = createPart(2, "seatpost", {
            seatpost_diameter_mm: "27.2",
        })
        mockedFetchPartsByIds.mockResolvedValue([
            incompatibleFrame,
            incompatibleSeatpost,
        ])
        mockedFetchParts.mockResolvedValue([incompatibleFrame])

        renderSimulator()

        // 復元警告がSimulatorNotices経由で画面へ描画され、不一致の理由を含む
        await waitFor(() => {
            expect(
                screen.getByText(/保存済みの構成に規格が一致しないパーツがあります.*シートポスト径/),
            ).not.toBeNull()
        })

        // 選択済みパーツ表の解除ボタンから非互換の原因パーツを外す
        const removeSeatpostButton = screen.getByRole("button", {
            name: "シートポストを解除",
        })
        fireEvent.click(removeSeatpostButton)

        // 非互換の解消に伴って復元警告が画面から消える
        await waitFor(() => {
            expect(
                screen.queryByText(/保存済みの構成に規格が一致しないパーツがあります/),
            ).toBeNull()
        })
    })

    // localStorage復元のAPI失敗時にSimulatorNoticesへ再読み込み案内を表示
    it("localStorage復元の取得失敗時にSimulatorNoticesへエラーと再読み込み案内を表示する", async () => {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            activeConfigId: "config-1",
            configs: {
                "config-1": {
                    frame: 1,
                },
            },
        }))
        mockedFetchPartsByIds.mockRejectedValue(
            new Error("パーツ取得に失敗しました"),
        )

        renderSimulator()

        // 復元エラーと再読み込み案内がSimulatorNotices経由で表示される
        await waitFor(() => {
            screen.getByText(
                "パーツ取得に失敗しました。ページを再読み込みしてください。",
            )
        })
    })

    // ログイン済み保存構成に欠損パーツがあるとき、ConfigListのエラー通知へ結線されることを保証
    it("保存構成に欠損パーツがあるとConfigListへ読み込みエラーを表示する", async () => {
        mockedAuthState = {status: "authenticated", user: {id: "user-1"}}
        const brokenBuild = createSavedBuildFixture("build-1", "欠損構成", [
            {slotKey: "frame", partId: 999, price: 10000, weight: 200},
        ])
        mockedFetchSavedBuilds.mockResolvedValue([brokenBuild])
        mockedFetchConfigOrder.mockResolvedValue(["config:build-1"])
        // カタログに存在しないパーツIDのため空配列を返す
        mockedFetchPartsByIds.mockResolvedValue([])

        renderSimulator()

        // 自動読み込みで失敗したエラーがConfigListのalertへ表示される
        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toContain(
                "「欠損構成」に含まれるパーツを読み込めませんでした",
            )
        })
    })
})
