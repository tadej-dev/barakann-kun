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

    // 適合判定が未確認(unknown)のパーツは理由付きの確認待ちになり、確定で選択されることを検証
    it("規格未確認パーツの選択は理由付きで確認待ちになり確定でonSelectを呼ぶ", () => {
        const onSelect = vi.fn() // パーツ選択コールバック
        const frame = createPart({
            id: 40,
            categoryKey: "frame",
            name: "規格未登録フレーム",
            specifications: {},
        }) // コックピット規格が未登録のフレーム
        const handlebar = createPart({
            id: 41,
            categoryKey: "handlebar",
            name: "規格未登録ハンドル",
            specifications: {},
        }) // コックピット規格が未登録のハンドル
        const handlebarSlot: PartSlot = {
            key: "handlebar",
            categoryKey: "handlebar",
            position: "single",
        } // ハンドルの選択スロット
        const {result} = renderHook(() =>
            useCandidatePartsSelection(handlebarSlot, {frame}, onSelect),
        )

        act(() => {
            result.current.requestSelection(handlebar)
        })

        expect(onSelect).not.toHaveBeenCalled()
        expect(result.current.pendingSelection).not.toBeNull()
        expect(result.current.pendingSelection?.removeSlotKeys).toEqual([])
        expect(result.current.pendingSelection?.removedPartNames).toEqual([])
        expect(result.current.pendingSelection?.unknownReasons.length).toBeGreaterThan(0)

        act(() => {
            result.current.confirmPendingSelection()
        })

        expect(onSelect).toHaveBeenCalledWith(handlebar, ["handlebar"], [])
        expect(result.current.pendingSelection).toBeNull()
    })

    // 前後ペア販売品は通常選択でも両スロットを対象にし既存選択があれば置換確認へ移す
    it("前後ペア販売品は両スロットを対象にし既存パーツがある場合は確認待ちにする", () => {
        const onSelect = vi.fn() // パーツ選択コールバック
        const tireSlot: PartSlot = {
            key: "tire:front",
            categoryKey: "tire",
            position: "front",
        } // 前輪タイヤスロット
        const pairTire = createPart({
            id: 50,
            categoryKey: "tire",
            name: "前後ペアタイヤ",
            specifications: {package_unit: "pair"},
        }) // 前後ペア販売のタイヤ

        // 既存選択が無い場合は確認なしで両スロットへ即時反映
        const {result: emptyResult} = renderHook(() =>
            useCandidatePartsSelection(tireSlot, {}, onSelect),
        )
        act(() => {
            emptyResult.current.requestSelection(pairTire)
        })
        expect(onSelect).toHaveBeenCalledWith(pairTire, ["tire:front", "tire:rear"])

        // 後輪に別タイヤがある場合は両スロット対象かつ後輪解除の確認待ちになる
        const existingRearTire = createPart({
            id: 51,
            categoryKey: "tire",
            name: "既存リアタイヤ",
        })
        const onSelectWithExisting = vi.fn()
        const {result: conflictResult} = renderHook(() =>
            useCandidatePartsSelection(
                tireSlot,
                {"tire:rear": existingRearTire},
                onSelectWithExisting,
            ),
        )
        act(() => {
            conflictResult.current.requestSelection(pairTire)
        })
        expect(onSelectWithExisting).not.toHaveBeenCalled()
        expect(conflictResult.current.pendingSelection?.slotKeys).toEqual([
            "tire:front",
            "tire:rear",
        ])
        expect(conflictResult.current.pendingSelection?.removeSlotKeys).toEqual([
            "tire:rear",
        ])
        expect(conflictResult.current.pendingSelection?.removedPartNames).toEqual([
            "既存リアタイヤ",
        ])
    })

    // 前後位置が合わない専用品は選択を遮断し確認待ちにもしないことを検証
    it("前後位置不一致の専用品は選択をブロックして確認待ちにもしない", () => {
        const onSelect = vi.fn() // パーツ選択コールバック
        const frontTireSlot: PartSlot = {
            key: "tire:front",
            categoryKey: "tire",
            position: "front",
        } // 前輪スロット
        const rearOnlyTire = createPart({
            id: 60,
            categoryKey: "tire",
            name: "後輪専用タイヤ",
            specifications: {allowed_position: "rear"},
        }) // 後輪専用タイヤ

        const {result} = renderHook(() =>
            useCandidatePartsSelection(frontTireSlot, {}, onSelect),
        )

        act(() => {
            result.current.requestSelection(rearOnlyTire)
        })

        expect(onSelect).not.toHaveBeenCalled()
        expect(result.current.pendingSelection).toBeNull()
    })

    // 解除パーツの表示名が0件のときは汎用メッセージで自動解除通知を出すことを検証
    it("フレーム置換で解除パーツ名が0件のときは汎用メッセージで通知する", () => {
        const onSelect = vi.fn() // パーツ選択コールバック
        const unnamedBb = createPart({
            id: 70,
            categoryKey: "bottom_bracket",
            name: "",
            brandName: "",
            specifications: {bb_standard: "bb86"},
        }) // 表示名が空になるボトムブラケット
        const bsaFrame = createPart({
            id: 71,
            categoryKey: "frame",
            specifications: {bb_standard: "bsa"},
        }) // BSA規格のフレーム
        const frameSlot: PartSlot = {
            key: "frame",
            categoryKey: "frame",
            position: "single",
        } // フレームスロット

        const {result} = renderHook(() =>
            useCandidatePartsSelection(
                frameSlot,
                {bottom_bracket: unnamedBb},
                onSelect,
            ),
        )

        act(() => {
            result.current.requestSelection(bsaFrame)
        })

        expect(onSelect).toHaveBeenCalledWith(bsaFrame, ["frame"], ["bottom_bracket"])
        expect(result.current.replacementNotice).toBe(
            "規格が合わないパーツを解除しました",
        )
    })
})
