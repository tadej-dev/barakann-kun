// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {CandidatePartsFilterMenu} from "@/components/simulator/candidate-parts/CandidatePartsFilterMenu"
import {
    initialCandidateFilterState,
    type CandidateFilterState,
} from "@/features/simulator/candidatePartsFilter"

// テスト後にDOMを初期化
afterEach(cleanup)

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
        expect(trigger).toBeTruthy()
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
})
