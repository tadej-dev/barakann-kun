import {describe, expect, it} from "vitest"

import {
    calculateBuildSectionMetrics,
    findMissingPrerequisiteCategoryKey,
    formatGrams,
    formatYen,
    groupCategoriesIntoSections,
    resolveBuildSectionId,
} from "@/features/simulator/buildSections"
import {createPartSlot} from "@/features/simulator/partSlots"
import type {Category} from "@/types/category"
import type {Part} from "@/types/part"

// テスト用の最小パーツを作成
function createPart(overrides: Partial<Part> & {id: number; categoryKey: string}): Part {
    return {
        id: overrides.id,
        name: overrides.name ?? `Part ${overrides.id}`,
        brandName: overrides.brandName ?? "TestBrand",
        categoryKey: overrides.categoryKey,
        weight: overrides.weight ?? 100,
        price: overrides.price ?? 10000,
        specifications: overrides.specifications ?? {},
        includedItems: overrides.includedItems ?? [],
        blockedCategoryKeys: overrides.blockedCategoryKeys ?? [],
    }
}

// 部位セクション分類・重量集計・表示整形を検証
describe("buildSections", () => {
    // 日本円とグラムの丸め・カンマ整形を検証
    it("金額と重量を整数丸めかつカンマ区切りで整形", () => {
        expect(formatYen(12345.6)).toBe("￥12,346")
        expect(formatYen(0)).toBe("￥0")
        expect(formatGrams(6800.4)).toBe("6,800g")
        expect(formatGrams(999.6)).toBe("1,000g")
    })

    // 既知カテゴリーの分類と未知カテゴリーのフォールバックを検証
    it("カテゴリーキーを適切な部位セクションへ分類し未知キーは操舵他へフォールバック", () => {
        expect(resolveBuildSectionId("frame")).toBe("frame_group")
        expect(resolveBuildSectionId("crankset")).toBe("drivetrain_group")
        expect(resolveBuildSectionId("tire")).toBe("wheel_group")
        expect(resolveBuildSectionId("handlebar")).toBe("cockpit_group")
        expect(resolveBuildSectionId("unknown_category")).toBe("cockpit_group")
    })

    // 空セクション除外と前後2枠カテゴリーの展開を検証
    it("前後2枠カテゴリーを展開し空のセクションを除外", () => {
        const categories: Category[] = [
            {id: 1, key: "frame", displayName: "フレーム"},
            {id: 2, key: "tire", displayName: "タイヤ"},
        ]
        const sections = groupCategoriesIntoSections(categories)

        expect(sections.map((section) => section.id)).toEqual([
            "frame_group",
            "wheel_group",
        ])
        expect(sections[0]?.entries.map((entry) => entry.slot.key)).toEqual([
            "frame",
        ])
        expect(sections[1]?.entries.map((entry) => entry.slot.key)).toEqual([
            "tire:front",
            "tire:rear",
        ])
    })

    // ペア商品二重計上防止・占有枠完了数・交換済み付属コックピット除外・セット構成品除外を検証
    it("ペア重複・占有枠・交換済み付属コックピット・セット構成品を考慮して部位別重量を算出", () => {
        const categories: Category[] = [
            {id: 1, key: "frame", displayName: "フレーム"},
            {id: 2, key: "handlebar", displayName: "ハンドル"},
            {id: 3, key: "stem", displayName: "ステム"},
            {id: 4, key: "tire", displayName: "タイヤ"},
        ]
        const sections = groupCategoriesIntoSections(categories)
        const frame = createPart({
            id: 10,
            categoryKey: "frame",
            weight: 850,
            specifications: {cockpit_replaceable: "true"},
            blockedCategoryKeys: ["handlebar", "stem"],
            includedItems: [
                // 交換対象ハンドル（サードパーティ品選択時は除外される）
                {
                    name: "付属ハンドル",
                    quantity: 1,
                    categoryKey: "handlebar",
                    weight: 220,
                    price: 0,
                    isSetComponent: false,
                },
                // 交換対象ステム（一体型ハンドル選択時は除外される）
                {
                    name: "付属ステム",
                    quantity: 1,
                    categoryKey: "stem",
                    weight: 130,
                    price: 0,
                    isSetComponent: false,
                },
                // セット構成品は本体重量に含まれるため二重加算しない
                {
                    name: "専用シートポスト",
                    quantity: 1,
                    categoryKey: "seatpost",
                    weight: 180,
                    price: 0,
                    isSetComponent: true,
                },
            ],
        })
        const integratedBar = createPart({
            id: 20,
            categoryKey: "handlebar",
            weight: 310,
            blockedCategoryKeys: ["stem"],
        })
        const pairTire = createPart({
            id: 30,
            categoryKey: "tire",
            weight: 480,
            specifications: {package_unit: "pair"},
        })

        const metrics = calculateBuildSectionMetrics(
            sections,
            {
                frame,
                handlebar: integratedBar,
                "tire:front": pairTire,
                "tire:rear": pairTire,
            },
            new Set(["stem"]),
        )

        expect(metrics.totalSlots).toBe(5)
        expect(metrics.filledSlots).toBe(5)
        expect(metrics.sectionWeights.frame_group).toBe(850)
        // 一体型ハンドル310gのみ加算され、付属ハンドル220g・付属ステム130g・セット構成品180gは除外
        expect(metrics.sectionWeights.cockpit_group).toBe(310)
        // ペアタイヤは前後両方に選択されても1回分（480g）のみ加算
        expect(metrics.sectionWeights.wheel_group).toBe(480)
    })
})

// タイヤ・チューブの選択順の前提判定を検証
describe("findMissingPrerequisiteCategoryKey", () => {
    // ホイール選択の有無でタイヤの選択可否が変わる
    it("ホイール未選択のタイヤは前提不足を返す", () => {
        // 前輪タイヤの選択枠
        const tireSlot = createPartSlot("tire", "front")

        expect(findMissingPrerequisiteCategoryKey(tireSlot, {})).toBe("wheel")
        expect(findMissingPrerequisiteCategoryKey(tireSlot, {
            wheel: createPart({id: 1, categoryKey: "wheel"}),
        })).toBeNull()
    })

    // チューブは同じ位置のタイヤが選択済みのときだけ選択できる
    it("チューブは同位置のタイヤ未選択だと前提不足を返す", () => {
        // 前輪・後輪のチューブ選択枠
        const frontTubeSlot = createPartSlot("inner_tube", "front")
        const rearTubeSlot = createPartSlot("inner_tube", "rear")
        // 前輪・後輪のタイヤパーツ
        const frontTire = createPart({id: 1, categoryKey: "tire"})
        const rearTire = createPart({id: 2, categoryKey: "tire"})

        // 後輪タイヤだけ選択済み
        expect(findMissingPrerequisiteCategoryKey(frontTubeSlot, {
            "tire:rear": rearTire,
        })).toBe("tire")
        expect(findMissingPrerequisiteCategoryKey(rearTubeSlot, {
            "tire:rear": rearTire,
        })).toBeNull()

        // 前輪タイヤだけ選択済み
        expect(findMissingPrerequisiteCategoryKey(frontTubeSlot, {
            "tire:front": frontTire,
        })).toBeNull()
        expect(findMissingPrerequisiteCategoryKey(rearTubeSlot, {
            "tire:front": frontTire,
        })).toBe("tire")
    })

    // 前提カテゴリーの無い枠と旧形式の単一チューブ枠を検証
    it("前提の無い枠は選択可能で、旧形式のチューブは先頭タイヤを前提にする", () => {
        // 旧形式の単一チューブ選択枠
        const legacyTubeSlot = createPartSlot("inner_tube")

        expect(findMissingPrerequisiteCategoryKey(
            createPartSlot("frame"),
            {},
        )).toBeNull()
        expect(findMissingPrerequisiteCategoryKey(legacyTubeSlot, {})).toBe("tire")
        expect(findMissingPrerequisiteCategoryKey(legacyTubeSlot, {
            "tire:front": createPart({id: 1, categoryKey: "tire"}),
        })).toBeNull()
    })
})
