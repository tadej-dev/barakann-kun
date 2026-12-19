// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from "@testing-library/react"
import {useState} from "react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {CandidatePartsFilterMenu} from "@/components/simulator/candidate-parts/CandidatePartsFilterMenu"
import {
    initialCandidateFilterState,
    type CandidateFilterState,
    type CockpitStatus,
    type SpecFilter,
} from "@/features/simulator/candidatePartsFilter"

// テスト後にDOMを初期化
afterEach(cleanup)

// 指定ラベルのサブメニューをホバー操作で開く
function openSubMenu(label: string) {
    // 対象のサブメニュートリガー
    const trigger = screen.getByRole("menuitem", {name: label})

    fireEvent.mouseEnter(trigger)
    fireEvent.mouseMove(trigger)
}

// 連続操作時の状態遷移を検証するための状態保持ラッパー
function StatefulFilterMenu({
    initialFilters = initialCandidateFilterState,
    brands = ["Shimano", "SRAM"],
    specFilters = [],
    showViewFilter = true,
    cockpitStatuses = [],
    modelYears = [],
    showIntegratedHandlebarFilter = false,
    onFiltersChange,
}: {
    initialFilters?: CandidateFilterState // 初期絞り込み状態
    brands?: string[] // メーカー候補一覧
    specFilters?: SpecFilter[] // 規格値フィルター一覧
    showViewFilter?: boolean // 表示モードフィルターの表示有無
    cockpitStatuses?: CockpitStatus[] // コックピット候補一覧
    modelYears?: number[] // 年式候補一覧
    showIntegratedHandlebarFilter?: boolean // ステム一体型フィルターの表示有無
    onFiltersChange: (next: CandidateFilterState) => void // 状態変更の記録コールバック
}) {
    // テスト内で現在適用中の絞り込み状態
    const [filters, setFilters] = useState<CandidateFilterState>(initialFilters)

    return (
        <CandidatePartsFilterMenu
            filters={filters}
            brands={brands}
            specFilters={specFilters}
            showViewFilter={showViewFilter}
            cockpitStatuses={cockpitStatuses}
            modelYears={modelYears}
            showIntegratedHandlebarFilter={showIntegratedHandlebarFilter}
            onFiltersChange={(next) => {
                setFilters(next)
                onFiltersChange(next)
            }}
        />
    )
}

// 候補パーツ絞り込みメニューの件数バッジ表示とリセット動作を検証
describe("CandidatePartsFilterMenu", () => {
    // 絞り込み件数バッジの表示と未設定時の非表示を検証
    it("適用中の絞り込み条件数をトリガーボタンのバッジに表示", () => {
        const {rerender} = render(
            <CandidatePartsFilterMenu
                filters={initialCandidateFilterState}
                brands={["Shimano", "SRAM"]}
                specFilters={[]}
                showViewFilter={true}
                cockpitStatuses={[]}
                modelYears={[2025, 2026]}
                showIntegratedHandlebarFilter={false}
                onFiltersChange={vi.fn()}
            />,
        )

        const trigger = screen.getByRole("button", {name: /絞り込み/})
        expect(trigger.textContent).not.toContain("2")

        const activeFilters: CandidateFilterState = {
            ...initialCandidateFilterState,
            brands: ["Shimano"],
            viewMode: "compatibleOnly",
        }
        rerender(
            <CandidatePartsFilterMenu
                filters={activeFilters}
                brands={["Shimano", "SRAM"]}
                specFilters={[]}
                showViewFilter={true}
                cockpitStatuses={[]}
                modelYears={[2025, 2026]}
                showIntegratedHandlebarFilter={false}
                onFiltersChange={vi.fn()}
            />,
        )

        expect(screen.getByRole("button", {name: /絞り込み/}).textContent).toContain(
            "2",
        )
    })

    // メニューを開いてステム一体型のみ切替と絞り込み解除を実行できることを検証
    it("メニュー内でステム一体型のみ切替と絞り込みを解除がonFiltersChangeを呼ぶ", () => {
        const onFiltersChange = vi.fn()
        const activeFilters: CandidateFilterState = {
            ...initialCandidateFilterState,
            brands: ["Shimano"],
        }

        render(
            <CandidatePartsFilterMenu
                filters={activeFilters}
                brands={["Shimano", "SRAM"]}
                specFilters={[]}
                showViewFilter={true}
                cockpitStatuses={[]}
                modelYears={[2025]}
                showIntegratedHandlebarFilter={true}
                onFiltersChange={onFiltersChange}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: /絞り込み/}))

        const integratedItem = screen.getByRole("menuitemcheckbox", {
            name: "ステム一体型のみ",
        })
        fireEvent.click(integratedItem)
        expect(onFiltersChange).toHaveBeenCalledWith({
            ...activeFilters,
            integratedHandlebarOnly: true,
        })

        // 絞り込みを解除で初期状態へ戻す
        const resetItem = screen.getByRole("menuitem", {name: "絞り込みを解除"})
        fireEvent.click(resetItem)
        expect(onFiltersChange).toHaveBeenCalledWith(initialCandidateFilterState)
    })

    // 表示モードの選択肢をすべてと適合のみの2件だけにする
    it("表示モードの選択肢をすべてと適合のみの2件だけにする", async () => {
        render(
            <CandidatePartsFilterMenu
                filters={initialCandidateFilterState}
                brands={[]}
                specFilters={[]}
                showViewFilter={true}
                cockpitStatuses={[]}
                modelYears={[]}
                showIntegratedHandlebarFilter={false}
                onFiltersChange={vi.fn()}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: /絞り込み/}))

        // 表示のサブメニューを開く
        const viewTrigger = screen.getByRole("menuitem", {name: "表示"})
        fireEvent.mouseEnter(viewTrigger)
        fireEvent.mouseMove(viewTrigger)

        // 表示モードの選択肢
        const options = await screen.findAllByRole("menuitemradio")

        expect(options.map((option) => option.textContent)).toEqual([
            "すべて",
            "適合のみ",
        ])
    })

    // 表示モード・年式・規格値フィルターの選択と解除がonFiltersChangeへ反映されることを検証
    it("表示モード・年式・規格値フィルターの切替をonFiltersChangeへ反映", async () => {
        const onFiltersChange = vi.fn() // 変更履歴を記録するスパイ
        const specFilters: SpecFilter[] = [
            {
                key: "bb_standard",
                label: "BB規格",
                options: [
                    {value: "bsa", label: "BSA"},
                    {value: "t47", label: "T47"},
                ],
            },
        ] // 規格値フィルター定義

        render(
            <StatefulFilterMenu
                specFilters={specFilters}
                modelYears={[2025, 2026]}
                onFiltersChange={onFiltersChange}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: /絞り込み/}))

        // 表示モードを「適合のみ」へ切替
        openSubMenu("表示")
        fireEvent.click(await screen.findByRole("menuitemradio", {name: "適合のみ"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            viewMode: "compatibleOnly",
        })

        // 年式の複数選択と解除を検証
        openSubMenu("年式")
        fireEvent.click(await screen.findByRole("menuitemcheckbox", {name: "2025"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            viewMode: "compatibleOnly",
            modelYears: [2025],
        })
        fireEvent.click(await screen.findByRole("menuitemcheckbox", {name: "2026"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            viewMode: "compatibleOnly",
            modelYears: [2025, 2026],
        })
        fireEvent.click(await screen.findByRole("menuitemcheckbox", {name: "2025"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            viewMode: "compatibleOnly",
            modelYears: [2026],
        })

        // 規格値の選択と全解除（キー削除）を検証
        openSubMenu("BB規格")
        fireEvent.click(await screen.findByRole("menuitemcheckbox", {name: "BSA"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            viewMode: "compatibleOnly",
            modelYears: [2026],
            specs: {bb_standard: ["bsa"]},
        })
        fireEvent.click(await screen.findByRole("menuitemcheckbox", {name: "BSA"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            viewMode: "compatibleOnly",
            modelYears: [2026],
            specs: {},
        })
    })

    // コックピット付属チェックと接続規格ラジオの排他切替・絞り込み解除を検証
    it("コックピット付属と接続規格の排他切替および解除を実行", async () => {
        const onFiltersChange = vi.fn() // 変更履歴を記録するスパイ

        render(
            <StatefulFilterMenu
                cockpitStatuses={["included", "dedicated", "open", "standard"]}
                onFiltersChange={onFiltersChange}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: /絞り込み/}))

        // 初期状態では「絞り込みを解除」が無効化されている
        const initialResetItem = screen.getByRole("menuitem", {name: "絞り込みを解除"})
        expect(initialResetItem.getAttribute("aria-disabled")).toBe("true")

        // コックピット付属をチェックしてから接続規格ラジオを排他切替
        openSubMenu("コックピット")
        fireEvent.click(
            await screen.findByRole("menuitemcheckbox", {name: "コックピット付属"}),
        )
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            cockpits: ["included"],
        })

        fireEvent.click(await screen.findByRole("menuitemradio", {name: "専用規格"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            cockpits: ["included", "dedicated"],
        })

        // 別の接続規格を選ぶと専用規格から置き換わり、付属チェックは保持される
        fireEvent.click(
            await screen.findByRole("menuitemradio", {name: "サードパーティ対応"}),
        )
        expect(onFiltersChange).toHaveBeenLastCalledWith({
            ...initialCandidateFilterState,
            cockpits: ["included", "open"],
        })

        // 絞り込みを解除で初期状態へ戻る
        fireEvent.click(screen.getByRole("menuitem", {name: "絞り込みを解除"}))
        expect(onFiltersChange).toHaveBeenLastCalledWith(initialCandidateFilterState)
    })
})
