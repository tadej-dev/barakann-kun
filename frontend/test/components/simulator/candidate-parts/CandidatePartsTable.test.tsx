// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {CandidatePartsTable} from "@/components/simulator/candidate-parts/CandidatePartsTable"
import type {PartSlot} from "@/features/simulator/partSlots"
import type {Category} from "@/types/category"
import type {Part} from "@/types/part"

// テスト後にDOMを初期化
afterEach(cleanup)

// テスト用のカテゴリー一覧
const CATEGORIES: Category[] = [
    {id: 1, key: "frame", displayName: "フレーム"},
    {id: 2, key: "bottom_bracket", displayName: "ボトムブラケット"},
    {id: 3, key: "tire", displayName: "タイヤ"},
]

// テスト用の最小パーツを作成
function createPart(overrides: Partial<Part> & {id: number; categoryKey: string}): Part {
    return {
        id: overrides.id,
        name: overrides.name ?? `Part ${overrides.id}`,
        brandName: overrides.brandName ?? "TestBrand",
        categoryKey: overrides.categoryKey,
        weight: overrides.weight ?? 200,
        price: overrides.price ?? 10000,
        specifications: overrides.specifications ?? {},
        includedItems: overrides.includedItems ?? [],
        blockedCategoryKeys: overrides.blockedCategoryKeys ?? [],
    }
}

// 候補パーツ一覧パネルの読み込み・エラー・占有・互換表示・選択操作を検証
describe("CandidatePartsTable", () => {
    // 読み込み中とAPIエラー時の表示を検証
    it("読み込み中とAPI取得エラー時の案内を表示", () => {
        const slot: PartSlot = {
            key: "frame",
            categoryKey: "frame",
            position: "single",
        }
        const {rerender} = render(
            <CandidatePartsTable
                parts={[]}
                categories={CATEGORIES}
                activeSlot={slot}
                selectedParts={{}}
                isLoading={true}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={false}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        expect(screen.getByText("パーツを読み込んでいます...")).toBeTruthy()

        rerender(
            <CandidatePartsTable
                parts={[]}
                categories={CATEGORIES}
                activeSlot={slot}
                selectedParts={{}}
                isLoading={false}
                errorMessage="パーツの取得に失敗しました"
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={false}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        expect(screen.getByText("パーツの取得に失敗しました")).toBeTruthy()
    })

    // 占有カテゴリーの案内メッセージと解除ボタンの呼び出しを検証
    it("占有されている枠では案内と占有パーツ解除ボタンを表示", () => {
        const onRemoveBlockingParts = vi.fn()
        const slot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }

        render(
            <CandidatePartsTable
                parts={[]}
                categories={CATEGORIES}
                activeSlot={slot}
                selectedParts={{}}
                isLoading={false}
                errorMessage=""
                blockedMessage="コンポセットに含まれているため選択できません"
                blockingCategoryNames={["コンポセット"]}
                blockingPartNames={["Dura-Ace セット"]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={onRemoveBlockingParts}
            />,
        )

        expect(
            screen.getByText("コンポセットに含まれているため選択できません"),
        ).toBeTruthy()
        fireEvent.click(screen.getByRole("button", {name: /解除/}))
        expect(onRemoveBlockingParts).toHaveBeenCalledTimes(1)
    })

    // 互換バッジ表示・選択操作・前後一括選択を検証
    it("候補パーツの互換判定を表示し、選択および前後に選択でonSelectを呼ぶ", () => {
        const onSelect = vi.fn()
        const frame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {bb_standard: "bsa"},
        })
        const compatibleBb = createPart({
            id: 2,
            categoryKey: "bottom_bracket",
            name: "BSA BB",
            specifications: {bb_standard: "bsa"},
        })
        const incompatibleBb = createPart({
            id: 3,
            categoryKey: "bottom_bracket",
            name: "BB86 BB",
            specifications: {bb_standard: "bb86"},
        })
        const bbSlot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }

        const {rerender} = render(
            <CandidatePartsTable
                parts={[compatibleBb, incompatibleBb]}
                categories={CATEGORIES}
                activeSlot={bbSlot}
                selectedParts={{frame}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={onSelect}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        expect(screen.getByText("BSA BB")).toBeTruthy()
        expect(screen.getByText("BB86 BB")).toBeTruthy()
        expect(screen.getByText("互換")).toBeTruthy()
        expect(screen.getByText("非互換")).toBeTruthy()

        // 非互換候補を押下しても選択されない
        fireEvent.click(screen.getByText("BB86 BB"))
        expect(onSelect).not.toHaveBeenCalled()

        // 適合候補カードを押下して選択
        fireEvent.click(screen.getByText("BSA BB"))
        expect(onSelect).toHaveBeenCalledWith(compatibleBb, ["bottom_bracket"])

        // 前後スロットの「前後に選択」
        const tire = createPart({id: 10, categoryKey: "tire", name: "GP5000"})
        const tireSlot: PartSlot = {
            key: "tire:front",
            categoryKey: "tire",
            position: "front",
        }
        rerender(
            <CandidatePartsTable
                parts={[tire]}
                categories={CATEGORIES}
                activeSlot={tireSlot}
                selectedParts={{frame}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                slotPositionLabel="前輪"
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSlotChange={vi.fn()}
                onSelect={onSelect}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: "前後に選択"}))
        expect(onSelect).toHaveBeenCalledWith(tire, ["tire:front", "tire:rear"])
    })
})
