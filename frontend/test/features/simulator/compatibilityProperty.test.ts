import {describe, expect, it} from "vitest"

import {
    calculateSelectedPartsTotals,
    getTotalsBreakdown,
} from "@/features/simulator/partCompatibility"
import type {SelectedParts} from "@/features/simulator/simulatorTypes"
import type {Part, PartIncludedItem} from "@/types/part"

import {
    compareParts,
    findCompatibilityIssues,
    type CompatibilityIssue,
} from "../../../../shared/part-compatibility-core"

// 乱数生成器の関数型（0以上1未満の浮動小数点数を返す）
type Prng = () => number

// Mulberry32アルゴリズムによる決定的疑似乱数生成器を作成
function createMulberry32(seed: number): Prng {
    // 内部状態（32ビット符号なし整数）
    let state = seed >>> 0

    // 0以上1未満の疑似乱数を生成
    return () => {
        state = (state + 0x6d2b79f5) >>> 0
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
}

// 範囲[min, max]内の整数を疑似乱数から生成
function nextInt(prng: Prng, min: number, max: number): number {
    return min + Math.floor(prng() * (max - min + 1))
}

// 配列から1要素を疑似乱数で選択
function pick<T>(prng: Prng, items: readonly T[]): T {
    return items[nextInt(prng, 0, items.length - 1)]
}

// Fisher-Yates法で配列のコピーをシャッフル
function shuffle<T>(prng: Prng, items: readonly T[]): T[] {
    // シャッフル対象のコピー配列
    const copy = [...items]

    for (let index = copy.length - 1; index > 0; index -= 1) {
        const swapIndex = nextInt(prng, 0, index)
        const current = copy[index]
        copy[index] = copy[swapIndex]
        copy[swapIndex] = current
    }

    return copy
}

// ランダムテストで対象とするスロットとカテゴリーの組一覧
const TEST_SLOTS: readonly {slotKey: string; categoryKey: string}[] = [
    {slotKey: "frame", categoryKey: "frame"},
    {slotKey: "wheel", categoryKey: "wheel"},
    {slotKey: "tire:front", categoryKey: "tire"},
    {slotKey: "tire:rear", categoryKey: "tire"},
    {slotKey: "inner_tube:front", categoryKey: "inner_tube"},
    {slotKey: "inner_tube:rear", categoryKey: "inner_tube"},
    {slotKey: "handlebar", categoryKey: "handlebar"},
    {slotKey: "stem", categoryKey: "stem"},
    {slotKey: "seatpost", categoryKey: "seatpost"},
    {slotKey: "saddle", categoryKey: "saddle"},
    {slotKey: "bottom_bracket", categoryKey: "bottom_bracket"},
    {slotKey: "crankset", categoryKey: "crankset"},
    {slotKey: "cassette", categoryKey: "cassette"},
    {slotKey: "chain", categoryKey: "chain"},
    {slotKey: "rear_derailleur", categoryKey: "rear_derailleur"},
    {slotKey: "front_derailleur", categoryKey: "front_derailleur"},
    {slotKey: "brake_caliper:front", categoryKey: "brake_caliper"},
    {slotKey: "brake_caliper:rear", categoryKey: "brake_caliper"},
    {slotKey: "brake_pad:front", categoryKey: "brake_pad"},
    {slotKey: "disc_rotor:front", categoryKey: "disc_rotor"},
    {slotKey: "disc_rotor:rear", categoryKey: "disc_rotor"},
    {slotKey: "groupset", categoryKey: "groupset"},
    {slotKey: "pedal", categoryKey: "pedal"},
    {slotKey: "shift_brake_lever", categoryKey: "shift_brake_lever"},
]

// 規格キーごとの候補値（正常値・複数値・境界値・不正表記を含む）
const SPEC_VALUE_POOLS: Readonly<Record<string, readonly string[]>> = {
    wheel_diameter: ["700C", "650B", "29", "27.5"],
    tire_width_mm: ["25", "28", "30", "32", "35", "0", "-1", " ", "28mm"],
    max_tire_width_mm: ["28", "30", "32", "35", "0", "-1", " "],
    min_tire_width_mm: ["23", "25", "28", "0"],
    bb_standard: ["bsa", "bb86", "t47_internal", "pf30"],
    bb_shell_width_mm: ["68", "68.0", "86.5", "68,70", "0x44", "+68", "0"],
    cockpit_interface: ["standard_1_1_8", "bmc_ics", "pinarello_ticr"],
    steerer_standard: ["tapered_1_1_8_1_5", "straight_1_1_4", "bmc_ics"],
    steerer_clamp_mm: ["28.6", "31.8", "28.6mm", "28.6,31.8", "0", "-1"],
    handlebar_clamp_mm: ["31.8", "31.80", "26.0,31.8", "35", "31.8mm"],
    seatpost_diameter_mm: ["27.2", "31.6", "d_shaped"],
    saddle_rail: ["round_7mm", "oval_7x9mm"],
    brake_mount: ["flat_mount", "post_mount", "rim"],
    max_rotor_diameter_mm: ["160", "180", "0"],
    max_rotor_diameter_front_mm: ["160", "180"],
    max_rotor_diameter_rear_mm: ["140", "160"],
    min_rotor_diameter_mm: ["140", "160"],
    rotor_diameter_mm: ["140", "160", "180", "0", "-1", "160mm"],
    rotor_mount: ["centerlock", "6_bolt"],
    freehub_body: ["shimano_12s", "sram_xdr", "sram_xd", "shimano_11s,shimano_12s"],
    crank_spindle: ["shimano_24mm", "sram_dub"],
    drivetrain_speed: ["11", "12"],
    shift_system: ["mechanical", "electronic"],
    chainring_count: ["1", "2"],
    chain_standard: ["shimano_12s", "sram_flattop_12s"],
    chainline_mm: ["43.5", "45.0", "43.5,45.0", "47.5", "0"],
    pad_family: ["shimano_l05a", "sram_hrd"],
    brake_actuation: ["hydraulic", "mechanical"],
    brake_fluid: ["mineral", "dot"],
    front_axle: ["12x100", "qr_100"],
    rear_axle: ["12x142", "qr_135"],
    max_sprocket_teeth: ["30", "34", "36", "0"],
    max_chainring_teeth: ["50", "52", "54"],
    rim_inner_width_mm: ["19", "21", "23", "25"],
    min_rim_inner_width_mm: ["17", "19", "21"],
    max_rim_inner_width_mm: ["23", "25"],
    rim_tire_interface: ["hooked", "hookless"],
    tire_bead: ["tube_type", "tubeless_ready", "tubular"],
    pedal_thread: ["9_16", "1_2"],
    control_clamp_mm: ["23.8", "24.2", "23.8,24.2"],
    wheel_position: ["front", "rear"],
    package_unit: ["single", "pair"],
    cockpit_replaceable: ["true", "false"],
}

// カテゴリーごとにランダム生成する規格キー一覧
const CATEGORY_SPEC_KEYS: Readonly<Record<string, readonly string[]>> = {
    frame: [
        "wheel_diameter",
        "max_tire_width_mm",
        "bb_standard",
        "bb_shell_width_mm",
        "cockpit_interface",
        "steerer_standard",
        "seatpost_diameter_mm",
        "brake_mount",
        "max_rotor_diameter_mm",
        "max_rotor_diameter_front_mm",
        "max_rotor_diameter_rear_mm",
        "min_rotor_diameter_mm",
        "front_axle",
        "rear_axle",
        "cockpit_replaceable",
    ],
    wheel: [
        "wheel_diameter",
        "front_axle",
        "rear_axle",
        "freehub_body",
        "rotor_mount",
        "rim_inner_width_mm",
        "rim_tire_interface",
    ],
    tire: [
        "wheel_diameter",
        "tire_width_mm",
        "min_rim_inner_width_mm",
        "max_rim_inner_width_mm",
        "tire_bead",
        "package_unit",
    ],
    inner_tube: ["wheel_diameter", "min_tire_width_mm", "max_tire_width_mm"],
    handlebar: ["cockpit_interface", "steerer_clamp_mm", "handlebar_clamp_mm", "control_clamp_mm"],
    stem: ["cockpit_interface", "steerer_clamp_mm", "handlebar_clamp_mm"],
    seatpost: ["seatpost_diameter_mm", "saddle_rail"],
    saddle: ["saddle_rail"],
    bottom_bracket: ["bb_standard", "bb_shell_width_mm", "crank_spindle"],
    crankset: ["crank_spindle", "drivetrain_speed", "chainring_count", "chainline_mm", "max_chainring_teeth", "pedal_thread"],
    cassette: ["freehub_body", "drivetrain_speed", "chain_standard", "max_sprocket_teeth"],
    chain: ["drivetrain_speed", "chain_standard"],
    rear_derailleur: ["drivetrain_speed", "shift_system", "chain_standard", "max_sprocket_teeth"],
    front_derailleur: ["drivetrain_speed", "shift_system", "chainring_count", "chainline_mm", "max_chainring_teeth"],
    brake_caliper: ["brake_mount", "pad_family", "brake_actuation", "brake_fluid", "max_rotor_diameter_mm", "wheel_position"],
    brake_pad: ["pad_family"],
    disc_rotor: ["rotor_mount", "rotor_diameter_mm", "package_unit"],
    groupset: ["brake_mount", "freehub_body", "crank_spindle", "drivetrain_speed", "shift_system", "chainring_count", "pad_family", "max_rotor_diameter_mm"],
    pedal: ["pedal_thread"],
    shift_brake_lever: ["drivetrain_speed", "shift_system", "brake_actuation", "brake_fluid", "control_clamp_mm"],
}

// ランダムな規格マップを生成（一定の確率で未登録を含める）
function generateRandomSpecifications(
    prng: Prng,
    categoryKey: string,
): Record<string, string> {
    // 対象カテゴリーで使用する規格キー一覧
    const keys = CATEGORY_SPEC_KEYS[categoryKey] ?? []
    // 生成した規格マップ
    const specifications: Record<string, string> = {}

    for (const key of keys) {
        // 30%の確率で未登録（undefined）にして規格不足ケースを混ぜる
        if (prng() < 0.3) {
            continue
        }

        const pool = SPEC_VALUE_POOLS[key]

        // 候補値が存在するキーだけ値を設定
        if (pool && pool.length > 0) {
            specifications[key] = pick(prng, pool)
        }
    }

    return specifications
}

// ランダムな付属品一覧を生成
function generateRandomIncludedItems(prng: Prng): PartIncludedItem[] {
    // 付属品の件数（0〜3件）
    const count = nextInt(prng, 0, 3)
    // 生成した付属品一覧
    const items: PartIncludedItem[] = []
    // 付属品の装着先カテゴリー候補
    const categoryCandidates: (string | null)[] = [null, "stem", "handlebar", "seatpost", "bar_tape"]

    for (let index = 0; index < count; index += 1) {
        const hasPrice = prng() < 0.5

        items.push({
            name: `Included ${index + 1}`,
            categoryKey: pick(prng, categoryCandidates),
            quantity: nextInt(prng, 1, 3),
            weight: nextInt(prng, 0, 300),
            price: hasPrice ? nextInt(prng, 1000, 30000) : null,
            isSetComponent: prng() < 0.35,
        })
    }

    return items
}

// ランダムなテスト用パーツを生成
function generateRandomPart(
    prng: Prng,
    id: number,
    categoryKey: string,
): Part {
    // 一体型ハンドルを表現するため、一定確率でステム占有を付与
    const blockedCategoryKeys = categoryKey === "handlebar" && prng() < 0.3
        ? ["stem"]
        : []

    return {
        id,
        name: `${categoryKey}-${id}`,
        brandName: "PropBrand",
        categoryKey,
        price: nextInt(prng, 0, 500000),
        weight: nextInt(prng, 10, 2000),
        blockedCategoryKeys,
        specifications: generateRandomSpecifications(prng, categoryKey),
        includedItems: generateRandomIncludedItems(prng),
    }
}

// 互換性問題一覧を順序に依存しない比較用キーへ正規化
function normalizeIssues(issues: CompatibilityIssue[]): string[] {
    return issues
        .map((issue) => `${issue.slotKeys.join(",")}|${issue.status}|${issue.reasons.join(";")}`)
        .sort()
}

// 問題一覧から構成全体の最重度ランクを算出（適合=0・未確認=1・非互換=2）
function overallSeverityRank(issues: CompatibilityIssue[]): number {
    // 非互換が1件でもあれば最重度2
    if (issues.some((issue) => issue.status === "incompatible")) {
        return 2
    }

    // 未確認が1件でもあれば重度1
    if (issues.some((issue) => issue.status === "unknown")) {
        return 1
    }

    return 0
}

// 決定的シードによる適合判定・合計計算のプロパティテスト
describe("compatibility property invariants", () => {
    // comparePartsの左右入れ替えで判定ステータスが常に一致することを保証
    it("comparePartsは左右のパーツを入れ替えても同一の判定ステータスを返す（500件）", () => {
        // 固定シードの疑似乱数生成器
        const prng = createMulberry32(20260401)

        for (let trial = 0; trial < 500; trial += 1) {
            const firstSlot = pick(prng, TEST_SLOTS)
            const secondSlot = pick(prng, TEST_SLOTS)
            const firstPart = generateRandomPart(prng, trial * 2 + 1, firstSlot.categoryKey)
            const secondPart = generateRandomPart(prng, trial * 2 + 2, secondSlot.categoryKey)

            const forward = compareParts(
                firstPart,
                firstSlot.categoryKey,
                secondPart,
                secondSlot.categoryKey,
                firstSlot.slotKey,
                secondSlot.slotKey,
            )
            const backward = compareParts(
                secondPart,
                secondSlot.categoryKey,
                firstPart,
                firstSlot.categoryKey,
                secondSlot.slotKey,
                firstSlot.slotKey,
            )

            expect(forward?.status).toBe(backward?.status)
        }
    })

    // findCompatibilityIssuesが入力配列の順序（逆順・シャッフル）に依存しないことを保証
    it("findCompatibilityIssuesはパーツ配列の逆順・シャッフルに対して同等の問題を返す（300件）", () => {
        // 固定シードの疑似乱数生成器
        const prng = createMulberry32(20260402)

        for (let trial = 0; trial < 300; trial += 1) {
            // 2〜8枠の重複なしスロットをランダム抽出
            const slotCount = nextInt(prng, 2, 8)
            const chosenSlots = shuffle(prng, TEST_SLOTS).slice(0, slotCount)
            const entries = chosenSlots.map((slot, index) => ({
                slotKey: slot.slotKey,
                part: generateRandomPart(prng, trial * 10 + index + 1, slot.categoryKey),
            }))

            const original = normalizeIssues(findCompatibilityIssues(entries))
            const reversed = normalizeIssues(findCompatibilityIssues([...entries].reverse()))
            const shuffled = normalizeIssues(findCompatibilityIssues(shuffle(prng, entries)))

            expect(reversed).toEqual(original)
            expect(shuffled).toEqual(original)
        }
    })

    // パーツ追加および非互換ペア追加で全体の重大度が下がらない単調性を保証
    it("パーツ追加や非互換ペア追加で構成全体の判定重大度が低下しない（300件）", () => {
        // 固定シードの疑似乱数生成器
        const prng = createMulberry32(20260403)
        // 非互換ペア追加枠（シートポスト・サドル）を除いた候補スロット
        const baseSlots = TEST_SLOTS.filter(
            (slot) => slot.categoryKey !== "seatpost" && slot.categoryKey !== "saddle",
        )

        for (let trial = 0; trial < 300; trial += 1) {
            // ベース構成と追加パーツ1件を生成
            const baseCount = nextInt(prng, 1, 6)
            const pickedSlots = shuffle(prng, baseSlots).slice(0, baseCount + 1)
            const baseEntries = pickedSlots.slice(0, baseCount).map((slot, index) => ({
                slotKey: slot.slotKey,
                part: generateRandomPart(prng, trial * 20 + index + 1, slot.categoryKey),
            }))
            const extraSlot = pickedSlots[baseCount]
            const extraEntry = {
                slotKey: extraSlot.slotKey,
                part: generateRandomPart(prng, trial * 20 + 15, extraSlot.categoryKey),
            }

            // 追加前後の最重度ランク
            const beforeRank = overallSeverityRank(findCompatibilityIssues(baseEntries))
            const withExtraRank = overallSeverityRank(
                findCompatibilityIssues([...baseEntries, extraEntry]),
            )

            expect(withExtraRank).toBeGreaterThanOrEqual(beforeRank)

            // 確実に非互換となるシートポスト・サドルの組を追加
            const incompatibleSeatpost: Part = {
                id: trial * 20 + 18,
                name: "Round Seatpost",
                brandName: "PropBrand",
                categoryKey: "seatpost",
                price: 10000,
                weight: 200,
                blockedCategoryKeys: [],
                specifications: {saddle_rail: "round_7mm"},
            }
            const incompatibleSaddle: Part = {
                id: trial * 20 + 19,
                name: "Oval Saddle",
                brandName: "PropBrand",
                categoryKey: "saddle",
                price: 15000,
                weight: 180,
                blockedCategoryKeys: [],
                specifications: {saddle_rail: "oval_7x9mm"},
            }
            const withIncompatibleRank = overallSeverityRank(
                findCompatibilityIssues([
                    ...baseEntries,
                    {slotKey: "seatpost", part: incompatibleSeatpost},
                    {slotKey: "saddle", part: incompatibleSaddle},
                ]),
            )

            expect(withIncompatibleRank).toBeGreaterThanOrEqual(beforeRank)
            expect(withIncompatibleRank).toBe(2)
        }
    })

    // 合計金額・重量がgetTotalsBreakdownの内訳合計と常に一致することを保証
    it("getTotalsBreakdownとcalculateSelectedPartsTotalsの合計が内訳の和と一致する（300件）", () => {
        // 固定シードの疑似乱数生成器
        const prng = createMulberry32(20260404)

        for (let trial = 0; trial < 300; trial += 1) {
            const slotCount = nextInt(prng, 1, 10) // ランダム構成の枠数（1〜10）
            const chosenSlots = shuffle(prng, TEST_SLOTS).slice(0, slotCount) // 選択対象の枠一覧
            const selectedParts: SelectedParts = {} // ランダムに生成した選択済みパーツ

            for (const [index, slot] of chosenSlots.entries()) {
                selectedParts[slot.slotKey] = generateRandomPart(
                    prng,
                    trial * 30 + index + 1,
                    slot.categoryKey,
                )
            }

            // 一定確率で前後タイヤに同一IDのペア商品を設定し、二重計上防止も含めて検証
            if (prng() < 0.4) {
                const pairTire: Part = {
                    ...generateRandomPart(prng, trial * 30 + 29, "tire"),
                    specifications: {
                        wheel_diameter: "700C",
                        tire_width_mm: "28",
                        package_unit: "pair",
                    },
                }
                selectedParts["tire:front"] = pairTire
                selectedParts["tire:rear"] = pairTire
            }

            const breakdown = getTotalsBreakdown(selectedParts)
            const totals = calculateSelectedPartsTotals(selectedParts)
            // 加算対象の付属品重量の合計（g）
            const includedWeightSum = breakdown.includedItems.reduce(
                (sum, item) => sum + item.totalWeight,
                0,
            )

            expect(totals.price).toBe(breakdown.totalPrice)
            expect(totals.weight).toBe(breakdown.totalWeight)
            expect(breakdown.totalPrice).toBe(breakdown.basePrice)
            expect(breakdown.totalWeight).toBe(breakdown.baseWeight + includedWeightSum)

            // すべての内訳項目で数量×単体重量が小計重量と一致することを検証
            for (const item of [
                ...breakdown.includedItems,
                ...breakdown.setComponents,
                ...breakdown.excludedItems,
            ]) {
                expect(item.totalWeight).toBe(item.quantity * item.unitWeight)
            }

            // 参考価格一覧のすべての項目で数量×単体価格が小計価格と一致することを検証
            for (const item of breakdown.referencePrices) {
                expect(item.unitPrice).not.toBeNull()
                expect(item.totalPrice).toBe(item.quantity * (item.unitPrice ?? 0))
            }
        }
    })
})
