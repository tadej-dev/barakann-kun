// @vitest-environment jsdom
import {act, cleanup, renderHook} from "@testing-library/react"
import {afterEach, describe, expect, it} from "vitest"

import {useCandidatePartsTable} from "@/features/simulator/hooks/useCandidatePartsTable"
import type {CompatibilityResult} from "@/features/simulator/partCompatibility"
import type {Part} from "@/types/part"

// テスト後にDOMを初期化
afterEach(cleanup)

// テスト用の候補パーツを作成
function createPart(overrides: Partial<Part> & {id: number; categoryKey: string}): Part {
    return {
        id: overrides.id,
        name: overrides.name ?? `Part ${overrides.id}`,
        modelName: overrides.modelName,
        variantName: overrides.variantName,
        brandName: overrides.brandName ?? "BrandA",
        categoryKey: overrides.categoryKey,
        weight: overrides.weight ?? 200,
        price: overrides.price ?? 10000,
        modelYear: overrides.modelYear,
        edition: overrides.edition,
        specifications: overrides.specifications ?? {},
        includedItems: overrides.includedItems ?? [],
        blockedCategoryKeys: overrides.blockedCategoryKeys ?? [],
    }
}

// 候補パーツ表のモデル集約・バリアント切替・並び替え・検索・絞り込み状態を検証
describe("useCandidatePartsTable", () => {
    // 同一モデルのバリアント集約と手動バリアント切替を検証
    it("同一モデルを1行へ集約しchangeVariantで表示バリアントを切り替えられる", () => {
        const parts: Part[] = [
            createPart({
                id: 1,
                categoryKey: "frame",
                brandName: "BrandA",
                modelName: "Aero",
                variantName: "52",
                weight: 820,
                price: 500000,
                specifications: {cockpit_interface: "standard_1_1_8"},
            }),
            createPart({
                id: 2,
                categoryKey: "frame",
                brandName: "BrandA",
                modelName: "Aero",
                variantName: "54",
                weight: 850,
                price: 500000,
                specifications: {cockpit_interface: "standard_1_1_8"},
            }),
            createPart({
                id: 3,
                categoryKey: "frame",
                brandName: "BrandB",
                modelName: "Climb",
                variantName: "50",
                weight: 700,
                price: 600000,
                blockedCategoryKeys: ["handlebar", "stem"],
            }),
        ]
        const compatibilityMap = new Map<number, CompatibilityResult | null>()

        const {result} = renderHook(() =>
            useCandidatePartsTable(parts, compatibilityMap, undefined, "frame"),
        )

        expect(result.current.candidateRows).toHaveLength(2)
        expect(result.current.brands).toEqual(["BrandA", "BrandB"])
        expect(result.current.cockpitStatuses).toEqual(["included", "standard"])

        const aeroRow = result.current.candidateRows.find(
            (row) => row.activePart.modelName === "Aero",
        )
        expect(aeroRow?.variants.map((variant) => variant.id)).toEqual([1, 2])
        expect(aeroRow?.activePart.id).toBe(1)

        act(() => {
            result.current.changeVariant(aeroRow!.key, 2)
        })

        const updatedAero = result.current.candidateRows.find(
            (row) => row.key === aeroRow!.key,
        )
        expect(updatedAero?.activePart.id).toBe(2)
    })

    // 並び替えの昇順・降順トグルと検索文字列・絞り込み判定を検証
    it("changeSortの昇降順切替と検索文字列・一体型ハンドル判定が正しく機能", () => {
        const parts: Part[] = [
            createPart({
                id: 1,
                categoryKey: "handlebar",
                brandName: "BrandB",
                name: "Light Bar",
                weight: 190,
                price: 45000,
            }),
            createPart({
                id: 2,
                categoryKey: "handlebar",
                brandName: "BrandA",
                name: "Integrated Bar",
                weight: 310,
                price: 90000,
                blockedCategoryKeys: ["stem"],
            }),
        ]
        const {result} = renderHook(() =>
            useCandidatePartsTable(parts, new Map(), undefined, "handlebar"),
        )

        expect(result.current.showIntegratedHandlebarFilter).toBe(true)

        // 重量の昇順 → 降順トグル
        act(() => {
            result.current.changeSort("weight")
        })
        expect(result.current.sortDescriptor).toEqual({
            column: "weight",
            direction: "ascending",
        })
        expect(result.current.candidateRows.map((row) => row.activePart.id)).toEqual([
            1,
            2,
        ])

        act(() => {
            result.current.changeSort("weight")
        })
        expect(result.current.sortDescriptor).toEqual({
            column: "weight",
            direction: "descending",
        })
        expect(result.current.candidateRows.map((row) => row.activePart.id)).toEqual([
            2,
            1,
        ])

        // 検索文字列で絞り込み
        act(() => {
            result.current.setSearchQuery("Light")
        })
        expect(result.current.candidateRows.map((row) => row.activePart.id)).toEqual([
            1,
        ])

        // メーカー絞り込みでhasActiveFiltersがtrueになる
        act(() => {
            result.current.setFilters((current) => ({
                ...current,
                brands: ["BrandA"],
            }))
        })
        expect(result.current.hasActiveFilters).toBe(true)
        expect(result.current.candidateRows).toEqual([])
    })

    // 事前正規化済みの検索対象で全角・半角・年式・エディションを絞り込み、ソート切替後も維持
    it("NFKC正規化・年式・エディション検索がソート切替後も正しく機能", () => {
        const parts: Part[] = [
            createPart({
                id: 1,
                categoryKey: "frame",
                brandName: "BrandA",
                name: "S-Works Tarmac SL8",
                modelName: "Tarmac",
                edition: "Gen 5",
                modelYear: 2026,
                price: 800000,
            }),
            createPart({
                id: 2,
                categoryKey: "frame",
                brandName: "BrandB",
                name: "Venge Pro",
                modelName: "Venge",
                edition: "Team",
                modelYear: 2024,
                price: 600000,
            }),
        ]
        const {result} = renderHook(() =>
            useCandidatePartsTable(parts, new Map(), undefined, "frame"),
        )

        // 全角英数でも半角名に一致
        act(() => {
            result.current.setSearchQuery("ＴＡＲＭＡＣ")
        })
        expect(result.current.candidateRows.map((row) => row.activePart.id)).toEqual([1])

        // 年式で絞り込み後にソート方向を切り替えても結果を維持
        act(() => {
            result.current.setSearchQuery("２０２４")
        })
        expect(result.current.candidateRows.map((row) => row.activePart.id)).toEqual([2])

        act(() => {
            result.current.changeSort("price")
        })
        expect(result.current.candidateRows.map((row) => row.activePart.id)).toEqual([2])

        // editionの空白・大小文字ゆれにも一致
        act(() => {
            result.current.setSearchQuery("gen 5")
        })
        expect(result.current.candidateRows.map((row) => row.activePart.id)).toEqual([1])
    })
})
