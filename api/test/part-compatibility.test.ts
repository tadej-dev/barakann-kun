// API保存時の規格適合ラッパー（findIncompatiblePartPairs）と共通コアの連携を検証
// 共通コア（shared/part-compatibility-core.ts）の網羅的なルール検証は
// frontend/test/features/simulator/partCompatibility.test.ts で実施
import {describe, expect, it} from "vitest"

import {
    compareParts,
    findCompatibilityIssues,
    isAllowedPositionMismatch,
} from "../../shared/part-compatibility-core"
import {findIncompatiblePartPairs} from "../src/db/part-compatibility"

// 保存構成の規格判定に使う最小パーツ（ID・カテゴリー・規格・占有カテゴリー）
function part(
    id: number,
    categoryKey: string,
    specifications: Record<string, string> = {},
    blockedCategoryKeys: string[] = [],
) {
    return {
        id,
        categoryKey,
        specifications,
        blockedCategoryKeys,
    }
}

// 保存構成のパーツ組み合わせで規格適合ラッパーの振る舞いを検証
describe("保存構成の規格適合チェック", () => {
    // 適合するフレームとハンドルの組み合わせは不一致を返さない
    it("適合するパーツ同士は不一致を返さない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    cockpit_interface: "standard_1_1_8",
                    cockpit_system: "fsa_acr",
                }),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {
                    cockpit_interface: "standard_1_1_8",
                    cockpit_system: "fsa_acr",
                }),
            },
        ])

        expect(issues).toEqual([])
    })

    // 規格不一致のフレームとハンドルをincompatibleとして検出し、slotKeysとpartIdsを返却
    it("非互換のパーツ組み合わせを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    cockpit_interface: "canyon_cp0018",
                    cockpit_connection: "integrated_only",
                }),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {
                    cockpit_interface: "standard_1_1_8",
                }),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.status).toBe("incompatible")
        expect(issues[0]?.slotKeys).toEqual(["frame", "handlebar"])
        expect(issues[0]?.partIds).toEqual([1, 2])
        expect(issues[0]?.reasons.length).toBeGreaterThan(0)
    })

    // 規格未登録による未確認の組み合わせは保存拒否対象に含めない
    it("規格が未登録の組み合わせは保存拒否対象にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel"),
            },
            {
                slotKey: "tire:front",
                part: part(2, "tire", {tire_width_mm: "28"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 共通コアがunknownを返す組み合わせをfindIncompatiblePartPairsが除外
    it("共通コアのunknown判定を保存拒否対象から除外する", () => {
        const storedParts = [
            {
                slotKey: "shift_brake_lever",
                part: part(1, "shift_brake_lever", {control_clamp_mm: "31.8"}),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {control_clamp_mm: "32.4"}),
            },
        ]

        // 共通コアではunknownとして報告される
        const coreIssues = findCompatibilityIssues(storedParts)
        expect(coreIssues).toHaveLength(1)
        expect(coreIssues[0]?.status).toBe("unknown")

        // APIラッパーはincompatibleのみを返すため除外される
        expect(findIncompatiblePartPairs(storedParts)).toEqual([])
    })

    // 共通コアがadvisoryを返す推奨範囲外の組み合わせは保存を止めない
    it("共通コアのadvisory判定は保存拒否対象にしない", () => {
        const wheel = part(1, "wheel", {rim_inner_width_mm: "26"})
        const tire = part(2, "tire", {
            min_rim_inner_width_mm: "19",
            max_rim_inner_width_mm: "25",
        })

        // 単体比較ではadvisory（注意）として扱われる
        expect(compareParts(wheel, "wheel", tire, "tire")?.status).toBe("advisory")

        // 保存時の適合チェックでは拒否対象にならない
        const issues = findIncompatiblePartPairs([
            {slotKey: "wheel", part: wheel},
            {slotKey: "tire:front", part: tire},
        ])
        expect(issues).toEqual([])
    })

    // 占有カテゴリーが競合するフレームと一体型ハンドルを不一致として検出
    it("専用ステムを占有するフレームへの一体型ハンドルを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(
                    1,
                    "frame",
                    {cockpit_interface: "standard_1_1_8"},
                    ["stem"],
                ),
            },
            {
                slotKey: "handlebar",
                part: part(
                    2,
                    "handlebar",
                    {cockpit_interface: "standard_1_1_8"},
                    ["stem"],
                ),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.status).toBe("incompatible")
        expect(issues[0]?.slotKeys).toEqual(["frame", "handlebar"])
    })

    // 前輪スロットの不一致だけが検出され、適合する後輪スロットへ波及しない
    it("前輪と後輪のスロットを分離して判定する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {wheel_diameter: "700C"}),
            },
            {
                slotKey: "tire:front",
                part: part(2, "tire", {
                    wheel_diameter: "650B",
                    tire_width_mm: "28",
                }),
            },
            {
                slotKey: "tire:rear",
                part: part(3, "tire", {
                    wheel_diameter: "700C",
                    tire_width_mm: "28",
                }),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["tire:front", "wheel"])
    })

    // 前輪専用パーツを後輪スロットへ配置した構成を不一致として検出
    it("前輪専用タイヤを後輪スロットに置いた構成を不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "tire:rear",
                part: part(1, "tire", {allowed_position: "front"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["tire:rear"])
        expect(issues[0]?.partIds).toEqual([1])
    })

    // saved-build-repositoryが直接参照するallowed_position判定の境界を検証
    it("allowed_positionはfront/rearのみ反対側スロットで不一致にする", () => {
        expect(isAllowedPositionMismatch("front", "rear")).toBe(true)
        expect(isAllowedPositionMismatch("rear", "front")).toBe(true)
        expect(isAllowedPositionMismatch("front", "front")).toBe(false)
        expect(isAllowedPositionMismatch("front", "single")).toBe(false)
        expect(isAllowedPositionMismatch("front", null)).toBe(false)
        // front/rear以外の値は位置制限なしとして扱う
        expect(isAllowedPositionMismatch("both", "front")).toBe(false)
        expect(isAllowedPositionMismatch(null, "front")).toBe(false)
    })
})
