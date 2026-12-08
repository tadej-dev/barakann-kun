// @vitest-environment jsdom
import {act, cleanup, renderHook} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {useCandidatePartsSelection} from "@/features/simulator/hooks/useCandidatePartsSelection"
import type {PartSlot} from "@/features/simulator/partSlots"
import type {SelectedParts} from "@/features/simulator/simulatorTypes"
import type {Part} from "@/types/part"

// テスト用の最小パーツを作成
function createPart(overrides: Partial<Part> & {id: number; categoryKey: string}): Part {
    return {
        id: overrides.id,
        name: overrides.name ?? `Part ${overrides.id}`,
        brandName: overrides.brandName ?? "Brand",
        categoryKey: overrides.categoryKey,
        weight: overrides.weight ?? 200,
        price: overrides.price ?? 10000,
        specifications: overrides.specifications ?? {},
        includedItems: overrides.includedItems ?? [],
        blockedCategoryKeys: overrides.blockedCategoryKeys ?? [],
    }
}

// テスト後にDOMと偽タイマーを復元
afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

// 候補パーツの選択・置換確認・前後一括選択フックを検証
describe("useCandidatePartsSelection", () => {
    // 競合・未確認が無い候補は確認ダイアログなしで即時選択されることを検証
    it("競合も規格未確認も無いパーツは確認なしで即時選択", () => {
        const onSelect = vi.fn()
        const slot: PartSlot = {
            key: "saddle",
            categoryKey: "saddle",
            position: "single",
        }
        const saddle = createPart({id: 1, categoryKey: "saddle"})
        const {result} = renderHook(() =>
            useCandidatePartsSelection(slot, {}, onSelect),
        )

        act(() => {
            result.current.requestSelection(saddle)
        })

        expect(onSelect).toHaveBeenCalledWith(saddle, ["saddle"])
        expect(result.current.pendingSelection).toBeNull()
    })

    // フレーム規格により選択不可のパーツは無視されることを検証
    it("selectionBlockedがtrueの非互換パーツは選択も確認表示も行わない", () => {
        const onSelect = vi.fn()
        const frame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {bb_standard: "bsa"},
        })
        const pressfitBb = createPart({
            id: 2,
            categoryKey: "bottom_bracket",
            specifications: {bb_standard: "bb86"},
        })
        const slot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }
        const {result} = renderHook(() =>
            useCandidatePartsSelection(slot, {frame}, onSelect),
        )

        act(() => {
            result.current.requestSelection(pressfitBb)
        })

        expect(onSelect).not.toHaveBeenCalled()
        expect(result.current.pendingSelection).toBeNull()
    })

    // 競合パーツがある場合は保留状態になり、確定・キャンセルが正しく動くことを検証
    it("既存パーツと競合する場合は確認待ちになり確定で解除付き選択を実行", () => {
        const onSelect = vi.fn()
        const selectedChain = createPart({
            id: 10,
            categoryKey: "chain",
            name: "11速チェーン",
            specifications: {drivetrain_speed: "11"},
        })
        const cassette12 = createPart({
            id: 20,
            categoryKey: "cassette",
            name: "12速カセット",
            specifications: {drivetrain_speed: "12"},
        })
        const slot: PartSlot = {
            key: "cassette",
            categoryKey: "cassette",
            position: "single",
        }
        const {result} = renderHook(() =>
            useCandidatePartsSelection(slot, {chain: selectedChain}, onSelect),
        )

        act(() => {
            result.current.requestSelection(cassette12)
        })

        expect(onSelect).not.toHaveBeenCalled()
        expect(result.current.pendingSelection?.removeSlotKeys).toEqual(["chain"])
        expect(result.current.pendingSelection?.removedPartNames).toEqual([
            "11速チェーン",
        ])

        // キャンセルで保留状態を破棄
        act(() => {
            result.current.cancelPendingSelection()
        })
        expect(result.current.pendingSelection).toBeNull()

        // 再度選択要求して確定
        act(() => {
            result.current.requestSelection(cassette12)
        })
        act(() => {
            result.current.confirmPendingSelection()
        })

        expect(onSelect).toHaveBeenCalledWith(cassette12, ["cassette"], ["chain"])
        expect(result.current.pendingSelection).toBeNull()
    })

    // 前後一括選択とフレーム置換時の自動解除メッセージおよび5秒後の消去を検証
    it("フレーム置換時の自動解除通知が5秒後に消え、前後一括選択で両スロットを対象にする", () => {
        vi.useFakeTimers()
        const onSelect = vi.fn()
        const oldBb = createPart({
            id: 2,
            categoryKey: "bottom_bracket",
            name: "BB86ボトムブラケット",
            specifications: {bb_standard: "bb86"},
        })
        const bsaFrame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {bb_standard: "bsa"},
        })
        const frameSlot: PartSlot = {
            key: "frame",
            categoryKey: "frame",
            position: "single",
        }
        const selectedParts: SelectedParts = {bottom_bracket: oldBb}
        const {result} = renderHook(() =>
            useCandidatePartsSelection(frameSlot, selectedParts, onSelect),
        )

        act(() => {
            result.current.requestSelection(bsaFrame)
        })

        expect(onSelect).toHaveBeenCalledWith(bsaFrame, ["frame"], ["bottom_bracket"])
        expect(result.current.replacementNotice).toContain("BB86ボトムブラケット")

        act(() => {
            vi.advanceTimersByTime(5000)
        })
        expect(result.current.replacementNotice).toBeNull()

        // 前後一括選択
        const tireSlot: PartSlot = {
            key: "tire:front",
            categoryKey: "tire",
            position: "front",
        }
        const tire = createPart({id: 30, categoryKey: "tire"})
        const {result: tireResult} = renderHook(() =>
            useCandidatePartsSelection(tireSlot, {}, onSelect),
        )

        act(() => {
            tireResult.current.requestSelectionBoth(tire)
        })
        expect(onSelect).toHaveBeenCalledWith(tire, ["tire:front", "tire:rear"])
    })
})
