// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from "vitest"
import {cleanup, fireEvent, render, screen, within} from "@testing-library/react"

import type {Category} from "@/types/category"
import type {Part} from "@/types/part"
import type {PartSlot} from "@/features/simulator/partSlots"
import {SelectedPartsTable} from "@/components/simulator/SelectedPartsTable"

// テストごとに描画したDOMを破棄し、次のテストへ持ち越さない
afterEach(cleanup)

// 選択表に並べるテスト用カテゴリー
const categories: Category[] = [
    {id: 1, key: "frame", displayName: "フレーム"},
    {id: 14, key: "tire", displayName: "タイヤ"},
    {id: 19, key: "seatpost", displayName: "シートポスト"},
]

// 選択済みパーツを作る
function createPart(overrides: Partial<Part> = {}): Part {
    return {
        id: 1,
        name: "Test Part",
        brandName: "Test Brand",
        categoryKey: "frame",
        weight: 200,
        price: 10000,
        blockedCategoryKeys: [],
        ...overrides,
    }
}

type TableOptions = {
    activeSlotKey?: string
    blockedCategoryKeys?: string[]
    onSlotChange?: (slot: PartSlot) => void
}

// 選択済みパーツを指定して選択表を描画
function renderTable(
    selectedParts: Record<string, Part>,
    options: TableOptions = {},
) {
    return render(
        <SelectedPartsTable
            categories={categories}
            activeSlotKey={options.activeSlotKey ?? "frame"}
            selectedParts={selectedParts}
            blockedCategoryKeys={new Set(options.blockedCategoryKeys ?? [])}
            onSlotChange={options.onSlotChange ?? (() => {})}
        />,
    )
}

// 選択済み・未選択・占有カテゴリの表示と枠切り替えを保証
describe("SelectedPartsTable", () => {
    // 選択済みのパーツと、まだ選んでいない枠を同じ表に並べる
    it("選択済みのパーツと未選択の枠を表示する", () => {
        renderTable({
            frame: createPart({
                id: 1,
                name: "Madone",
                brandName: "Trek",
                categoryKey: "frame",
                weight: 1133,
                price: 500000,
            }),
        })

        expect(screen.getByText("フレーム")).toBeTruthy()
        expect(screen.getByText("Madone")).toBeTruthy()
        // タイヤ（前後）とシートポストは未選択のまま枠だけを表示
        expect(screen.getAllByText("+ パーツを選ぶ")).toHaveLength(3)
    })

    // 選択中の枠は、指定した行だけを強調
    it("選択中の枠だけを選択状態にする", () => {
        renderTable({}, {activeSlotKey: "tire:rear"})

        // 選択状態のボタン項目
        const selectedButtons = screen
            .getAllByRole("button")
            .filter(
                (button) => button.getAttribute("aria-current") === "true",
            )

        expect(selectedButtons).toHaveLength(1)
        // 指定した枠（後輪）の項目だけが選択状態になる
        expect(within(selectedButtons[0]).getByText("タイヤ")).toBeTruthy()
        expect(within(selectedButtons[0]).getByText("後輪")).toBeTruthy()
    })

    // 行のクリックで、クリックした枠を選択対象にする
    it("行のクリックで選択枠を切り替える", () => {
        // 枠変更の通知先モック
        const onSlotChange = vi.fn()
        renderTable({}, {onSlotChange})

        fireEvent.click(screen.getByText("フレーム"))

        expect(onSlotChange).toHaveBeenCalledTimes(1)
        expect(onSlotChange.mock.calls[0]?.[0]).toMatchObject({
            key: "frame",
            categoryKey: "frame",
        })
    })

    // ネイティブボタンとしてキーボードからフォーカス・選択できることを保証
    it("キーボードでフォーカスして選択枠を切り替えられるボタンにする", () => {
        // 枠変更の通知先モック
        const onSlotChange = vi.fn()
        renderTable({}, {onSlotChange})

        // キーボード操作の対象ボタン
        const button = screen
            .getByText("フレーム")
            .closest('[data-slot="selected-part-item"]') as HTMLButtonElement

        expect(button.tagName).toBe("BUTTON")
        expect(button.tabIndex).toBe(0)
        fireEvent.click(button)

        expect(onSlotChange).toHaveBeenCalledTimes(1)
        expect(onSlotChange).toHaveBeenNthCalledWith(1, {
            key: "frame",
            categoryKey: "frame",
            position: "single",
        })
    })

    // 他のパーツが枠を占有しているカテゴリは、占有元の付属品を示す
    it("占有しているカテゴリは付属品として示す", () => {
        renderTable({
            frame: createPart({
                id: 1,
                name: "Madone",
                brandName: "Trek",
                categoryKey: "frame",
                includedItems: [{
                    name: "専用シートポスト",
                    quantity: 1,
                    categoryKey: "seatpost",
                    weight: 200,
                    price: 30000,
                }],
            }),
        }, {blockedCategoryKeys: ["seatpost"]})

        // 占有カテゴリのボタン項目
        const row = screen
            .getByText("シートポスト")
            .closest('[data-slot="selected-part-item"]') as HTMLElement

        expect(within(row).getByText("専用シートポスト")).toBeTruthy()
        expect(within(row).getByText("付属品")).toBeTruthy()
        // 単品定価は合計に含めないため、参考値として示す
        expect(within(row).getByText(/30,000/)).toBeTruthy()
    })
})
