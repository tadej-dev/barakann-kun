import {
    collectReplacedCockpitCategories,
    getPartPackageUnit,
    isReplacedIncludedCockpitItem,
} from "@/features/simulator/partCompatibility"
import {
    getPartSlots,
    type PartSlot,
} from "@/features/simulator/partSlots"
import type {SelectedParts} from "@/features/simulator/simulatorTypes"
import type {Category} from "@/types/category"

// パーツ構成シートの部位セクション識別子
export type BuildSectionId =
    | "frame_group"
    | "drivetrain_group"
    | "wheel_group"
    | "cockpit_group"

// 部位セクションの静的定義
export type BuildSectionDefinition = {
    id: BuildSectionId // セクション識別子
    label: string // 見出し用の部位名
    shortLabel: string // 凡例用の短い部位名
    barColorClass: string // 部位別重量バーおよび選択縦線の背景色クラス
    activeRowClass: string // 選択行の背景色クラス
    activeTextClass: string // 選択行のカテゴリ文字色クラス
    categoryKeys: readonly string[] // 所属するカテゴリーキー一覧
}

// 選択枠と親カテゴリーをまとめた表示用エントリ
export type SectionSlotEntry = {
    category: Category // 所属カテゴリー情報
    slot: PartSlot // 選択枠情報
}

// APIカテゴリーを分類した部位セクションの表示データ
export type GroupedBuildSection = {
    id: BuildSectionId // セクション識別子
    label: string // 見出し用の部位名
    shortLabel: string // 凡例用の短い部位名
    barColorClass: string // 部位別重量バーおよび選択縦線の背景色クラス
    activeRowClass: string // 選択行の背景色クラス
    activeTextClass: string // 選択行のカテゴリ文字色クラス
    entries: SectionSlotEntry[] // セクションに属する選択枠一覧
}

// 構成全体の部位別重量とスロット完了数の集計結果
export type BuildSectionMetrics = {
    sectionWeights: Record<BuildSectionId, number> // 部位別の重量小計(g)
    filledSlots: number // 選択または占有で埋まった枠数
    totalSlots: number // 全選択枠数
}

// ロードバイクの部位別にカテゴリーを分類する定義
export const BUILD_SECTION_DEFINITIONS: readonly BuildSectionDefinition[] = [
    {
        id: "frame_group",
        label: "フレームセット",
        shortLabel: "フレーム",
        barColorClass: "bg-slate-800",
        activeRowClass: "bg-slate-100/80",
        activeTextClass: "text-slate-900",
        categoryKeys: ["frame"],
    },
    {
        id: "drivetrain_group",
        label: "ドライブトレイン＆ブレーキ",
        shortLabel: "駆動",
        barColorClass: "bg-orange-500",
        activeRowClass: "bg-orange-50/75",
        activeTextClass: "text-orange-700",
        categoryKeys: [
            "groupset",
            "shift_brake_lever",
            "front_derailleur",
            "rear_derailleur",
            "crankset",
            "cassette",
            "chain",
            "brake_caliper",
            "bottom_bracket",
            "brake_pad",
            "disc_rotor",
        ],
    },
    {
        id: "wheel_group",
        label: "ホイール＆足回り",
        shortLabel: "足回り",
        barColorClass: "bg-blue-600",
        activeRowClass: "bg-blue-50/75",
        activeTextClass: "text-blue-700",
        categoryKeys: ["wheel", "tire", "inner_tube"],
    },
    {
        id: "cockpit_group",
        label: "コックピット＆フィニッシング",
        shortLabel: "操舵他",
        barColorClass: "bg-teal-500",
        activeRowClass: "bg-teal-50/75",
        activeTextClass: "text-teal-700",
        categoryKeys: [
            "handlebar",
            "stem",
            "bar_tape",
            "seatpost",
            "saddle",
            "pedal",
        ],
    },
]

// カテゴリーキーから所属セクションIDを引く対応表
const SECTION_BY_CATEGORY_KEY = new Map<string, BuildSectionId>(
    BUILD_SECTION_DEFINITIONS.flatMap((section) =>
        section.categoryKeys.map(
            (categoryKey) => [categoryKey, section.id] as const,
        ),
    ),
)

// 選択に必要な前提カテゴリー（タイヤはホイール、チューブは同位置のタイヤ）
const SELECTION_PREREQUISITE_CATEGORY_KEYS: Partial<Record<string, string>> = {
    tire: "wheel",
    inner_tube: "tire",
}

// 日本円の整数表記フォーマッター
const PRICE_FORMATTER = new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY",
    maximumFractionDigits: 0,
})

// 金額を日本円の整数表記へ整形
export function formatYen(amount: number): string {
    return PRICE_FORMATTER.format(Math.round(amount))
}

// 重量をカンマ区切りのグラム表記へ整形
export function formatGrams(weight: number): string {
    return `${Math.round(weight).toLocaleString("ja-JP")}g`
}

// カテゴリーキーに対応する部位セクションIDを取得（未知キーはコックピットへ分類）
export function resolveBuildSectionId(categoryKey: string): BuildSectionId {
    return SECTION_BY_CATEGORY_KEY.get(categoryKey) ?? "cockpit_group"
}

// 選択枠の前提パーツが未選択なら、足りない前提カテゴリーキーを返す
export function findMissingPrerequisiteCategoryKey(
    slot: PartSlot,
    selectedParts: SelectedParts,
): string | null {
    // 選択枠に前提カテゴリーがあるか
    const prerequisiteCategoryKey =
        SELECTION_PREREQUISITE_CATEGORY_KEYS[slot.categoryKey]

    // 前提が無いカテゴリーは常に選択できる
    if (!prerequisiteCategoryKey) {
        return null
    }

    // 前提カテゴリーの選択枠一覧
    const prerequisiteSlots = getPartSlots(prerequisiteCategoryKey)
    // 同じ位置の前提枠（前後が無い前提カテゴリーは単一枠）
    const prerequisiteSlot =
        prerequisiteSlots.find(
            (candidate) => candidate.position === slot.position,
        ) ?? prerequisiteSlots[0]

    // 前提パーツが未選択なら足りない前提カテゴリーキーを返す
    if (!selectedParts[prerequisiteSlot.key]) {
        return prerequisiteCategoryKey
    }

    return null
}

// APIから取得したカテゴリー一覧を部位セクションへ分類して展開
export function groupCategoriesIntoSections(
    categories: Category[],
): GroupedBuildSection[] {
    const entriesBySection: Record<BuildSectionId, SectionSlotEntry[]> = {
        frame_group: [],
        drivetrain_group: [],
        wheel_group: [],
        cockpit_group: [],
    }

    for (const category of categories) {
        const sectionId = resolveBuildSectionId(category.key)
        const slots = getPartSlots(category.key)

        for (const slot of slots) {
            entriesBySection[sectionId].push({category, slot})
        }
    }

    return BUILD_SECTION_DEFINITIONS.map((definition) => ({
        id: definition.id,
        label: definition.label,
        shortLabel: definition.shortLabel,
        barColorClass: definition.barColorClass,
        activeRowClass: definition.activeRowClass,
        activeTextClass: definition.activeTextClass,
        entries: entriesBySection[definition.id],
    })).filter((section) => section.entries.length > 0)
}

// 実選択パーツと占有状態から部位別重量とスロット完了数を算出
export function calculateBuildSectionMetrics(
    sections: GroupedBuildSection[],
    selectedParts: SelectedParts,
    blockedCategoryKeys: ReadonlySet<string>,
): BuildSectionMetrics {
    const sectionWeights: Record<BuildSectionId, number> = {
        frame_group: 0,
        drivetrain_group: 0,
        wheel_group: 0,
        cockpit_group: 0,
    } // 部位別の重量小計(g)
    const countedPairIds = new Set<number>() // 二重加算を防ぐペア商品のID集合
    const selectedCategoryKeys = collectReplacedCockpitCategories(
        Object.values(selectedParts),
    ) // 交換済みコックピットとみなすカテゴリーキー集合
    let filledSlots = 0 // 選択または占有で埋まった枠数
    let totalSlots = 0 // 全選択枠数

    for (const section of sections) {
        for (const {category, slot} of section.entries) {
            totalSlots += 1
            const isBlocked = blockedCategoryKeys.has(category.key)
            const part = selectedParts[slot.key]

            // 占有されている枠は完了扱いとして加算
            if (isBlocked) {
                filledSlots += 1
                continue
            }

            // 未選択の枠は重量集計をスキップ
            if (!part) {
                continue
            }

            filledSlots += 1

            // 前後ペア商品は1回だけ本体重量と付属品重量を加算
            if (getPartPackageUnit(part) === "pair") {
                // すでに集計済みのペア商品ならスキップ
                if (countedPairIds.has(part.id)) {
                    continue
                }

                countedPairIds.add(part.id)
            }

            sectionWeights[section.id] += part.weight

            // セット構成品・交換済みコックピット以外のカテゴリー付き付属品の重量を装着先セクションへ加算
            for (const item of part.includedItems ?? []) {
                // 交換済み付属コックピットは二重計上しない
                if (
                    isReplacedIncludedCockpitItem(
                        part,
                        item.categoryKey,
                        selectedCategoryKeys,
                    )
                ) {
                    continue
                }

                // 装着先カテゴリーがありセット構成品でない付属品のみ加算
                if (item.categoryKey !== null && !item.isSetComponent) {
                    const targetSectionId = resolveBuildSectionId(
                        item.categoryKey,
                    )
                    sectionWeights[targetSectionId] +=
                        item.quantity * item.weight
                }
            }
        }
    }

    return {
        sectionWeights,
        filledSlots,
        totalSlots,
    }
}
