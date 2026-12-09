import {describe, expect, it} from "vitest"

import {buildCompatibilitySummary} from "@/features/simulator/compatibilitySummary"
import type {CompatibilityCounterpart} from "@/features/simulator/partCompatibility"

// スロットのカテゴリーキーを表示名へ変換する対応表
const categoryDisplayNames = {
    frame: "フレーム",
    cassette: "カセットスプロケット",
    disc_rotor: "ディスクローター",
}

// 比較結果を状態ごとの行へまとめる表示内容を保証
describe("buildCompatibilitySummary", () => {
    // 非互換・未確認・互換の順に行をまとめ、非互換には合わない値を併記
    it("状態ごとの行にまとめ、非互換には両側の値を併記する", () => {
        // 互換・非互換の比較結果
        const counterparts: CompatibilityCounterpart[] = [
            {
                slotKey: "frame",
                partName: "Frame A",
                status: "compatible",
                reasons: [],
                details: [{
                    label: "ホイール径",
                    status: "compatible",
                    specificationKey: "wheel_diameter",
                    candidateValue: "700C",
                    selectedValue: "700C",
                }],
            },
            {
                slotKey: "cassette",
                partName: "Cassette B",
                status: "incompatible",
                reasons: [],
                details: [{
                    label: "フリーボディ",
                    status: "incompatible",
                    specificationKey: "freehub_body",
                    candidateValue: "shimano_hg",
                    selectedValue: "sram_xdr",
                }],
            },
        ]

        // 状態ごとにまとめたサマリー行
        const lines = buildCompatibilitySummary(counterparts, categoryDisplayNames)

        expect(lines.map((line) => line.label)).toEqual(["非互換", "互換"])
        expect(lines[0]?.items[0]?.text).toBe(
            "フリーボディ（カセットスプロケット：HG（Shimano／SRAM共通）／SRAM XDR）",
        )
        expect(lines[1]?.items[0]?.text).toBe("ホイール径: 700C")
    })


    // 規格値を持たない判定は、理由文をそのまま並べる
    it("コックピットやタイヤの判定は理由文を表示する", () => {
        // 規格値を持たないコックピットとタイヤの判定
        const counterparts: CompatibilityCounterpart[] = [
            {
                slotKey: "frame",
                partName: "Frame A",
                status: "compatible",
                reasons: ["標準コックピットのフレームに装着できます"],
                details: [{
                    label: "コックピット",
                    status: "compatible",
                }],
            },
            {
                slotKey: "tire:front",
                partName: "Tire B",
                status: "compatible",
                reasons: ["700C・28mmで適合します"],
                details: [{
                    label: "タイヤサイズ",
                    status: "compatible",
                }],
            },
        ]

        const lines = buildCompatibilitySummary(counterparts, categoryDisplayNames)
        const texts = lines[0]?.items.map((item) => item.text)

        // 規格名だけでなく、判定の理由がそのまま出る
        expect(texts).toContain("標準コックピットのフレームに装着できます")
        expect(texts).toContain("700C・28mmで適合します")
        // 総称ラベルだけの項目は残さない
        expect(texts).not.toContain("コックピット")
        expect(texts).not.toContain("タイヤサイズ")
    })


    // コックピットシステムは一致した規格値を表示する
    it("コックピットシステムの行に一致した値を表示する", () => {
        // システムタグが一致したフレーム
        const counterparts: CompatibilityCounterpart[] = [{
            slotKey: "frame",
            partName: "Frame A",
            status: "compatible",
            reasons: ["コックピットシステムが適合します（fsa_acr,deda_dcr）"],
            details: [{
                label: "コックピットシステム",
                status: "compatible",
                specificationKey: "cockpit_system",
                candidateValue: "standard_1_1_8,fsa_acr,deda_dcr",
                selectedValue: "standard_1_1_8",
            }],
        }]

        const lines = buildCompatibilitySummary(counterparts, categoryDisplayNames)

        expect(lines[0]?.items[0]?.text).toBe(
            "コックピットシステム: 1-1/8標準コラム／FSA ACR対応／Deda DCR",
        )
    })


    // 規格値を持たない非互換は理由文を表示する
    it("フックレスとチューブの非互換は理由文を表示する", () => {
        // フックレスリムとチューブの判定
        const counterparts: CompatibilityCounterpart[] = [{
            slotKey: "wheel",
            partName: "Wheel A",
            status: "incompatible",
            reasons: ["フックレスリムはチューブレス専用のため、チューブを選べません"],
            details: [{label: "チューブレス", status: "incompatible"}],
        }]

        const lines = buildCompatibilitySummary(counterparts, categoryDisplayNames)

        expect(lines[0]?.label).toBe("非互換")
        expect(lines[0]?.items[0]?.text).toBe(
            "フックレスリムはチューブレス専用のため、チューブを選べません",
        )
    })

    // 前後のローターのように同じ文になる項目は1つにまとめる
    it("同じ文になる互換項目は1つにまとめる", () => {
        // 前後いずれかのローター比較結果を作る
        const createRotor = (slotKey: string): CompatibilityCounterpart => ({
            slotKey,
            partName: "Rotor",
            status: "compatible",
            reasons: [],
            details: [{
                label: "ローター取付方式",
                status: "compatible",
                specificationKey: "rotor_mount",
                candidateValue: "center_lock",
                selectedValue: "center_lock",
            }],
        })

        // 状態ごとにまとめたサマリー行
        const lines = buildCompatibilitySummary(
            [createRotor("disc_rotor:front"), createRotor("disc_rotor:rear")],
            categoryDisplayNames,
        )

        expect(lines).toHaveLength(1)
        expect(lines[0]?.items.map((item) => item.text)).toEqual([
            "ローター取付方式: センターロック",
        ])
    })

    // 適合の行は「規格名: 規格値」の形で一致した値を示す
    it("適合の行に規格名と一致した値を並べる", () => {
        // 状態ごとにまとめたサマリー行
        const lines = buildCompatibilitySummary([{
            slotKey: "frame",
            partName: "Frame A",
            status: "compatible",
            reasons: [],
            details: [{
                label: "クランク軸規格",
                status: "compatible",
                specificationKey: "crank_spindle",
                candidateValue: "hollowtech_ii",
                selectedValue: "hollowtech_ii",
            }],
        }], categoryDisplayNames)

        expect(lines[0]?.items[0]?.text).toBe(
            "クランク軸規格: Shimano HOLLOWTECH II",
        )
    })

    // 候補側の値が無い適合は、選択済み側の値を使う
    it("適合の行は候補側が未登録なら選択済み側の値を示す", () => {
        // 状態ごとにまとめたサマリー行
        const lines = buildCompatibilitySummary([{
            slotKey: "frame",
            partName: "Frame A",
            status: "compatible",
            reasons: [],
            details: [{
                label: "ホイール径",
                status: "compatible",
                specificationKey: "wheel_diameter",
                selectedValue: "700C",
            }],
        }], categoryDisplayNames)

        expect(lines[0]?.items[0]?.text).toBe("ホイール径: 700C")
    })

    // 両側とも値を持たない適合は、規格名だけを表示する
    it("適合の行に値が無ければ規格名だけを示す", () => {
        // 状態ごとにまとめたサマリー行
        const lines = buildCompatibilitySummary([{
            slotKey: "frame",
            partName: "Frame A",
            status: "compatible",
            reasons: [],
            details: [{
                label: "コラム径",
                status: "compatible",
            }],
        }], categoryDisplayNames)

        expect(lines[0]?.items[0]?.text).toBe("コラム径")
    })

    // 片側の値が未登録の未確認は、相手だけを行内に出し、値は詳細に回す
    it("未確認は相手を添え、詳細に未登録側を示す", () => {
        // 状態ごとにまとめたサマリー行
        const lines = buildCompatibilitySummary([{
            slotKey: "frame",
            partName: "Frame A",
            status: "unknown",
            reasons: [],
            details: [{
                label: "ホイール径",
                status: "unknown",
                specificationKey: "wheel_diameter",
                candidateValue: "700C",
            }],
        }], categoryDisplayNames)

        expect(lines[0]?.label).toBe("未確認")
        expect(lines[0]?.items[0]?.text).toBe("ホイール径（フレーム）")
        expect(lines[0]?.items[0]?.title).toContain("未登録")
    })
    // 上限と実値を1行にまとめても、両側の値を落とさない
    it("ローター径の行に両側の値を残す", () => {
        // 180mmローターを持つフレームの比較結果
        const counterparts: CompatibilityCounterpart[] = [{
            slotKey: "frame",
            partName: "Frame A",
            status: "incompatible",
            reasons: [],
            details: [{
                label: "直付け対応ローター径",
                status: "incompatible",
                specificationKey: "max_rotor_diameter_mm",
                candidateValue: "180",
                selectedValue: "160",
            }],
        }]

        // 画面に出す行
        const summary = buildCompatibilitySummary(counterparts, categoryDisplayNames)

        // 上限と実値の両方が1行に残る
        expect(summary[0]?.items).toHaveLength(1)
        expect(summary[0]?.items[0]?.text).toContain("直付け対応ローター径")
        expect(summary[0]?.items[0]?.title).toContain("180")
        expect(summary[0]?.items[0]?.title).toContain("160")
    })

})
