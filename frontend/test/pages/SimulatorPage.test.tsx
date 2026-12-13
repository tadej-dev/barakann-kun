// @vitest-environment jsdom

import {act, cleanup, fireEvent, render as rtlRender, screen, waitFor} from "@testing-library/react"
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import {createSavedBuild, fetchSavedBuilds} from "@/api/savedBuilds"
import {
    hasIncompleteLocalMigration,
    markLocalMigrationIncomplete,
    saveLocalOrigin,
} from "@/lib/local-config-sync"
import {saveLocalConfigCollection} from "@/lib/simulator-storage"
import {SimulatorPage} from "@/pages/SimulatorPage"
import {QueryClientProvider} from "@tanstack/react-query"

import {useSavedBuilds} from "@/features/saved-builds/useSavedBuilds"
import {createAppQueryClient} from "@/lib/queryClient"
import {createQueryWrapper} from "../helpers/queryWrapper"

// 各テストに独立したQueryClientProviderを付けて画面を描画
function render(ui: Parameters<typeof rtlRender>[0]) {
    return rtlRender(ui, {wrapper: createQueryWrapper()})
}

// 画面の表示に必要な依存だけを差し替え、移行の配線を検証
vi.mock("@/features/auth/useAuth", () => ({
    useAuth: () => ({
        errorMessage: "",
        login: vi.fn(),
        status: "authenticated",
        user: {id: "user-1", displayName: "テスト"},
    }),
}))

vi.mock("@/api/categories", () => ({
    fetchCategories: vi.fn(async () => []),
}))

vi.mock("@/api/savedBuilds", async (importOriginal) => {
    // 元のAPI実装
    const actual = await importOriginal<typeof import("@/api/savedBuilds")>()

    return {
        ...actual,
        createSavedBuild: vi.fn(),
        deleteSavedBuild: vi.fn(),
        fetchSavedBuilds: vi.fn(),
    }
})

// Simulatorへ渡されたpropsを記録し、ページの配線を検証
const {simulatorProps} = vi.hoisted(() => ({
    simulatorProps: {} as {
        autoSaveEnabled?: boolean
        savedBuildsReloadKey?: number
    },
}))

vi.mock("@/components/simulator/Simulator", () => ({
    Simulator: (props: {
        autoSaveEnabled?: boolean
        savedBuildsReloadKey?: number
    }) => {
        Object.assign(simulatorProps, props)

        return <div data-testid="simulator" />
    },
}))

// 保存構成一覧の取得モック
const mockedFetchSavedBuilds = vi.mocked(fetchSavedBuilds)
// 構成作成のモック
const mockedCreateSavedBuild = vi.mocked(createSavedBuild)

// ローカル構成を保存
function seedLocalConfigs(configs: {
    id: string
    name: string
    parts: {slotKey: string; partId: number; price: number; weight: number}[]
}[]) {
    saveLocalConfigCollection(
        configs,
        configs.map((config) => `config:${config.id}`),
    )
}

// サーバー側の構成を作る
function createServerBuild(index: number) {
    return {
        id: `server-${index}`,
        name: `既存${index}`,
        version: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        parts: [],
    }
}

// ログイン時のローカル構成移行の表示・保存・自動保存制御を保証
describe("SimulatorPage の構成引き継ぎ", () => {
    beforeEach(() => {
        window.localStorage.clear()
        vi.clearAllMocks()
        mockedFetchSavedBuilds.mockResolvedValue([])
        // 前のテストで記録したSimulatorのpropsを消す
        delete simulatorProps.autoSaveEnabled
        delete simulatorProps.savedBuildsReloadKey
    })

    afterEach(() => {
        cleanup()
    })

    // 別アカウント由来のローカル構成は、移行候補にしない
    it("別アカウント由来なら移行ダイアログを出さない", async () => {
        saveLocalOrigin("user-2")
        seedLocalConfigs([{
            id: "local-1",
            name: "構成1",
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
        }])

        render(<SimulatorPage />)

        await screen.findByTestId("simulator")

        // 由来が違うため、サーバー側の取得も行わない
        expect(mockedFetchSavedBuilds).not.toHaveBeenCalled()
        expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()
    })

    // すべて一致している場合は、移行ダイアログを出さない
    it("すべて一致なら移行ダイアログを出さない", async () => {
        // 重複判定に使うパーツ構成
        const parts = [{slotKey: "frame", partId: 1, price: 100, weight: 1000}]

        saveLocalOrigin("user-1")
        seedLocalConfigs([{id: "local-1", name: "構成1", parts}])
        mockedFetchSavedBuilds.mockResolvedValue([{
            ...createServerBuild(1),
            name: "構成1",
            parts,
        }])

        render(<SimulatorPage />)

        await waitFor(() => {
            expect(mockedFetchSavedBuilds).toHaveBeenCalledTimes(1)
        })
        expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()
    })

    // 一部だけ一致している場合は、未移行の構成を移行できるようダイアログを出す
    it("一部だけ一致している場合は移行ダイアログを出す", async () => {
        // 重複判定に使うパーツ構成
        const parts = [{slotKey: "frame", partId: 1, price: 100, weight: 1000}]

        saveLocalOrigin("user-1")
        seedLocalConfigs([
            {id: "local-1", name: "構成1", parts},
            {
                id: "local-2",
                name: "構成2",
                parts: [{slotKey: "frame", partId: 2, price: 100, weight: 1000}],
            },
        ])
        mockedFetchSavedBuilds.mockResolvedValue([{
            ...createServerBuild(1),
            name: "構成1",
            parts,
        }])

        render(<SimulatorPage />)

        expect(await screen.findByText("構成をアカウントへ保存")).toBeTruthy()
    })

    // 上限超過の構成でも、他の選択を外せば保存できる
    it("上限超過の構成を選んで保存できる", async () => {
        saveLocalOrigin("user-1")
        seedLocalConfigs([
            {
                id: "local-1",
                name: "構成1",
                parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
            },
            {
                id: "local-2",
                name: "構成2",
                parts: [{slotKey: "frame", partId: 2, price: 100, weight: 1000}],
            },
        ])
        // 残り枠を1件にする
        mockedFetchSavedBuilds.mockResolvedValue(
            Array.from({length: 19}, (_, index) => createServerBuild(index)),
        )
        mockedCreateSavedBuild.mockResolvedValue({
            id: "created",
            name: "構成2",
            version: 1,
            createdAt: "",
            updatedAt: "",
            parts: [],
        })

        const {container} = render(<SimulatorPage />)

        await screen.findByText("構成をアカウントへ保存")

        // 移行ダイアログの表示中は自動保存を止める
        expect(simulatorProps.autoSaveEnabled).toBe(false)

        // 移行候補のチェックボックス
        const checkboxes = container.querySelectorAll('[data-slot="checkbox"]')

        // 既定の構成1を外し、上限超過の構成2を選ぶ
        fireEvent.click(checkboxes[0]!)
        fireEvent.click(checkboxes[1]!)

        fireEvent.click(screen.getByRole("button", {
            name: "選択した構成を保存",
        }))

        await waitFor(() => {
            expect(mockedCreateSavedBuild).toHaveBeenCalledTimes(1)
        })
        expect(mockedCreateSavedBuild).toHaveBeenCalledWith(
            "構成2",
            [{slotKey: "frame", partId: 2}],
        )

        // 保存できたらダイアログを閉じ、一覧を再取得
        await waitFor(() => {
            expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()
        })
        expect(simulatorProps.autoSaveEnabled).toBe(true)
        expect(simulatorProps.savedBuildsReloadKey).toBe(1)
    })
    // 移行に失敗した構成が残る場合、未移行として記録しログアウト時の上書きから守る
    it("移行に失敗したら未移行として記録する", async () => {
        saveLocalOrigin("user-1")
        seedLocalConfigs([{
            id: "local-1",
            name: "構成1",
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
        }])
        // 保存は失敗する
        mockedCreateSavedBuild.mockRejectedValue(new Error("failed"))

        render(<SimulatorPage />)

        await screen.findByText("構成をアカウントへ保存")
        fireEvent.click(screen.getByRole("button", {
            name: "選択した構成を保存",
        }))

        // 失敗の通知と記録
        await screen.findByText(/保存できませんでした/)
        expect(hasIncompleteLocalMigration("user-1")).toBe(true)
    })

    // 移行に成功したら未移行の記録を消す
    it("移行に成功したら未移行の記録を消す", async () => {
        saveLocalOrigin("user-1")
        // 以前の失敗で残っている未移行の記録
        markLocalMigrationIncomplete("user-1")
        seedLocalConfigs([{
            id: "local-1",
            name: "構成1",
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
        }])
        mockedCreateSavedBuild.mockResolvedValue({
            id: "created",
            name: "構成1",
            version: 1,
            createdAt: "",
            updatedAt: "",
            parts: [],
        })

        render(<SimulatorPage />)

        await screen.findByText("構成をアカウントへ保存")
        fireEvent.click(screen.getByRole("button", {
            name: "選択した構成を保存",
        }))

        await waitFor(() => {
            expect(hasIncompleteLocalMigration("user-1")).toBe(false)
        })
    })

    // 移行判定とuseSavedBuildsが同じキャッシュキーを共有し、GET /api/buildsが二重発行されない
    it("移行判定と保存構成一覧でGET /api/buildsを二重発行しない", async () => {
        const serverBuild = createServerBuild(1)
        saveLocalOrigin("user-1")
        seedLocalConfigs([{
            id: "local-1",
            name: "ローカル構成",
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
        }])
        mockedFetchSavedBuilds.mockResolvedValue([serverBuild])

        // SimulatorPageとuseSavedBuildsで共有するQueryClient
        const sharedClient = createAppQueryClient()
        // Simulator本体内のuseSavedBuilds購読を再現する子コンポーネント
        function SavedBuildsSubscriber() {
            const {builds} = useSavedBuilds({
                enabled: true,
                userId: "user-1",
                reloadKey: 0,
            })

            return <div data-testid="subscriber-count">{builds.length}</div>
        }

        rtlRender(
            <QueryClientProvider client={sharedClient}>
                <SimulatorPage />
                <SavedBuildsSubscriber />
            </QueryClientProvider>,
        )

        await screen.findByText("構成をアカウントへ保存")
        await waitFor(() => {
            expect(screen.getByTestId("subscriber-count").textContent).toBe("1")
        })
        expect(mockedFetchSavedBuilds).toHaveBeenCalledTimes(1)
    })

    // 全件一致で移行ダイアログが出なかった後、通常編集でキャッシュが更新されても移行ダイアログは開かない
    it("全件一致後に共有キャッシュが更新されても移行ダイアログを再表示しない", async () => {
        // ローカルとサーバーで一致する初期パーツ
        const parts = [{slotKey: "frame", partId: 1, price: 100, weight: 1000}]
        const serverBuild = {...createServerBuild(1), name: "構成1", parts}
        saveLocalOrigin("user-1")
        seedLocalConfigs([{id: "local-1", name: "構成1", parts}])
        mockedFetchSavedBuilds.mockResolvedValue([serverBuild])

        const sharedClient = createAppQueryClient()
        // 共有キャッシュの更新がReactの再描画へ反映されたことを観測する子コンポーネント
        function SavedBuildsVersionObserver() {
            const {builds} = useSavedBuilds({
                enabled: true,
                userId: "user-1",
                reloadKey: 0,
            })

            return (
                <div data-testid="subscriber-version">
                    {builds[0]?.version ?? ""}
                </div>
            )
        }

        rtlRender(
            <QueryClientProvider client={sharedClient}>
                <SimulatorPage />
                <SavedBuildsVersionObserver />
            </QueryClientProvider>,
        )

        await screen.findByTestId("simulator")
        await waitFor(() => {
            expect(screen.getByTestId("subscriber-version").textContent).toBe("1")
        })
        expect(mockedFetchSavedBuilds).toHaveBeenCalledTimes(1)
        expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()

        // 通常編集によるuseSavedBuildsのキャッシュ更新を再現し、再描画完了まで待機
        act(() => {
            sharedClient.setQueryData(["saved-builds", "user-1", 0], [
                {
                    ...serverBuild,
                    version: 2,
                    parts: [{slotKey: "frame", partId: 99, price: 200, weight: 900}],
                },
            ])
        })

        await waitFor(() => {
            expect(screen.getByTestId("subscriber-version").textContent).toBe("2")
        })
        expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()
    })

    // 移行完了後に画面遷移で再マウントしても、削除済みの旧reloadKey=0キャッシュが復活しない
    it("移行完了後に再マウントしても旧reloadKeyのキャッシュを復活させない", async () => {
        const initialEmptyBuild = {...createServerBuild(1), name: "構成1", parts: []}
        const migratedBuild = {
            id: "migrated-1",
            name: "ローカル構成",
            version: 1,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
        }
        saveLocalOrigin("user-1")
        seedLocalConfigs([{
            id: "local-1",
            name: "ローカル構成",
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
        }])
        mockedFetchSavedBuilds
            .mockResolvedValueOnce([initialEmptyBuild])
            .mockResolvedValueOnce([migratedBuild])
        mockedCreateSavedBuild.mockResolvedValue(migratedBuild)

        const sharedClient = createAppQueryClient()
        const firstMount = rtlRender(
            <QueryClientProvider client={sharedClient}>
                <SimulatorPage />
            </QueryClientProvider>,
        )

        await screen.findByText("構成をアカウントへ保存")
        fireEvent.click(screen.getByRole("button", {name: "選択した構成を保存"}))
        await waitFor(() => {
            expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()
        })
        firstMount.unmount()

        // 旧reloadKey=0のキャッシュは破棄済みのため、再マウント時は最新の構成を取得
        rtlRender(
            <QueryClientProvider client={sharedClient}>
                <SimulatorPage />
            </QueryClientProvider>,
        )

        await screen.findByTestId("simulator")
        await waitFor(() => {
            expect(mockedFetchSavedBuilds).toHaveBeenCalledTimes(2)
        })
        expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()
    })

    // ログアウト保存などでlocalStorageの由来が後から書き換わっても、起動時の別アカウント構成を誤認しない
    it("表示中にlocalStorageの由来が書き換わっても別アカウント構成で移行ダイアログを出さない", async () => {
        saveLocalOrigin("user-2")
        seedLocalConfigs([{
            id: "local-1",
            name: "別アカウント構成",
            parts: [{slotKey: "frame", partId: 1, price: 100, weight: 1000}],
        }])
        mockedFetchSavedBuilds.mockResolvedValue([createServerBuild(1)])

        const sharedClient = createAppQueryClient()
        // 共有キャッシュへ既にログイン中ユーザーの構成が入っている状態を再現
        sharedClient.setQueryData(["saved-builds", "user-1", 0], [createServerBuild(1)])
        const rendered = rtlRender(
            <QueryClientProvider client={sharedClient}>
                <SimulatorPage />
            </QueryClientProvider>,
        )

        await screen.findByTestId("simulator")
        expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()

        // ログアウト処理中の保存でlocalStorageの由来がログイン中ユーザーへ書き換わった状況を再現
        saveLocalOrigin("user-1")
        rendered.rerender(
            <QueryClientProvider client={sharedClient}>
                <SimulatorPage />
            </QueryClientProvider>,
        )

        expect(screen.queryByText("構成をアカウントへ保存")).toBeNull()
    })
})
