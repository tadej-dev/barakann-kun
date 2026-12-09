import {describe, expect, it} from "vitest"

import {
    compareParts,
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

// 保存構成のパーツ組み合わせで規格不一致を検出
describe("保存構成の規格適合チェック", () => {
    // フレーム側のコックピット規格と一致しないハンドルは、接続方式の違いに
    // よらず保存不可にし、競合する両パーツをslotKeys/partIdsへ整形して返す
    it.each([
        [
            // 専用インターフェースのフレームへ、標準規格のハンドルを組むケース
            "一体型専用フレーム",
            {
                cockpit_interface: "canyon_cp0018",
                cockpit_connection: "integrated_only",
            },
            {cockpit_interface: "standard_1_1_8"},
        ],
        [
            // ステムを介さずハンドルがフォークへ直結する専用フォークのケース
            "専用フォーク(either接続)",
            {
                cockpit_interface: "cannondale_delta",
                cockpit_connection: "either",
            },
            {handlebar_clamp_mm: "31.8"},
        ],
    ])(
        "%sと規格外の通常ハンドルを不一致として検出する",
        (_label, frameSpecs, handlebarSpecs) => {
            const issues = findIncompatiblePartPairs([
                {
                    slotKey: "frame",
                    part: part(1, "frame", frameSpecs),
                },
                {
                    slotKey: "handlebar",
                    part: part(2, "handlebar", handlebarSpecs),
                },
            ])

            expect(issues).toHaveLength(1)
            expect(issues[0]?.slotKeys).toEqual(["frame", "handlebar"])
            expect(issues[0]?.partIds).toEqual([1, 2])
        },
    )

    // システムタグが交差すれば、規格名が違っても適合として扱う
    it("コックピットシステムが交差するフレームとハンドルは不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    cockpit_interface: "pinarello_ticr",
                    cockpit_system: "deda_dcr",
                    cockpit_connection: "integrated_only",
                }),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {
                    cockpit_system: "standard_1_1_8,fsa_acr,deda_dcr",
                }, ["stem"]),
            },
        ])

        expect(issues).toHaveLength(0)
    })

    // 交換可の付属コックピットは、システムが一致するハンドルへの交換を許可
    it("交換可の付属コックピットは適合ハンドルへの交換を不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    cockpit_interface: "pinarello_ticr",
                    cockpit_system: "deda_dcr",
                    cockpit_replaceable: "true",
                    cockpit_connection: "integrated_only",
                }, ["handlebar", "stem"]),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {
                    cockpit_system: "standard_1_1_8,fsa_acr,deda_dcr",
                }, ["stem"]),
            },
        ])

        expect(issues).toHaveLength(0)
    })

    // 交換不可の付属コックピットは、システムが一致しても別ハンドルを不一致にする
    it("交換不可の付属コックピットは別ハンドルを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    cockpit_interface: "deda_dcr",
                    cockpit_system: "deda_dcr",
                    cockpit_connection: "integrated_only",
                }, ["handlebar", "stem"]),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {
                    cockpit_interface: "deda_dcr",
                    cockpit_system: "standard_1_1_8,fsa_acr,deda_dcr",
                }, ["stem"]),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["frame", "handlebar"])
    })

    // 前後に同じ規格でも、反対側にしか対応しないパーツ同士は混ぜて判定しない
    it("前輪と後輪の規格は混ぜずに判定する", () => {        const issues = findIncompatiblePartPairs([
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

    // 複数フリーボディ対応のホイールは、対応集合に含まれるカセットを許可
    it("複数フリーボディ対応のホイールは集合内のカセットを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {
                    freehub_body: "shimano_hg,sram_xdr",
                }),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {freehub_body: "sram_xdr"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 対応集合に含まれないカセットは保存不可として検出
    it("複数フリーボディ対応でも集合外のカセットを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {
                    freehub_body: "shimano_hg,sram_xdr",
                }),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {
                    freehub_body: "campagnolo_n3w",
                }),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["cassette", "wheel"])
        expect(issues[0]?.partIds).toEqual([2, 1])
    })

    // XDRドライバは1.85mmスペーサー併用でXDカセットを受け入れる
    it("XDRドライバのホイールはXDカセットを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {freehub_body: "sram_xdr"}),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {freehub_body: "sram_xd"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // XDドライバはXDRカセットを受け入れないため、保存不可として検出
    it("XDドライバのホイールはXDRカセットを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {freehub_body: "sram_xd"}),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {freehub_body: "sram_xdr"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["cassette", "wheel"])
        expect(issues[0]?.partIds).toEqual([2, 1])
    })

    // 複数対応ホイールでも、受入対象の値が含まれればXDカセットを許可
    it("複数対応ホイールは受入対象のXDカセットを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {
                    freehub_body: "shimano_hg,sram_xdr",
                }),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {freehub_body: "sram_xd"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 700Cと29インチは同じリム径なので、保存時の判定でも不一致にしない
    it("700Cフレームと29インチホイールは同じ規格として不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {wheel_diameter: "700C"}),
            },
            {
                slotKey: "wheel",
                part: part(2, "wheel", {wheel_diameter: "29"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 等価でないホイール径は保存不可として検出
    it("700Cフレームと650Bホイールを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {wheel_diameter: "700C"}),
            },
            {
                slotKey: "wheel",
                part: part(2, "wheel", {wheel_diameter: "650B"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["frame", "wheel"])
        expect(issues[0]?.partIds).toEqual([1, 2])
    })

    // 規格が未登録の組み合わせは、適合不明として保存を許可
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

    // チェーンリング枚数が食い違う組み合わせは保存不可として検出
    it("1xクランクと2xフロントディレイラーを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "crankset",
                part: part(1, "crankset", {chainring_count: "1"}),
            },
            {
                slotKey: "front_derailleur",
                part: part(2, "front_derailleur", {chainring_count: "2"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["crankset", "front_derailleur"])
        expect(issues[0]?.reasons.join("、")).toContain("チェーンリング枚数")
    })

    // チェーンリング枚数が一致する組み合わせは不一致にしない
    it("2xクランクと2xフロントディレイラーを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "crankset",
                part: part(1, "crankset", {chainring_count: "2"}),
            },
            {
                slotKey: "front_derailleur",
                part: part(2, "front_derailleur", {chainring_count: "2"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 前輪専用タイヤを後輪スロットへ置いた構成は保存不可として検出
    it("前輪専用タイヤを後輪に置いた構成を不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "tire:rear",
                part: part(1, "tire", {allowed_position: "front"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.status).toBe("incompatible")
        expect(issues[0]?.slotKeys).toEqual(["tire:rear"])
        expect(issues[0]?.partIds).toEqual([1])
        expect(issues[0]?.reasons[0]).toContain("前輪専用")
    })

    // 対応位置とスロット位置が一致する構成は不一致にしない
    it("前輪専用タイヤを前輪に置いた構成を不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "tire:front",
                part: part(1, "tire", {allowed_position: "front"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 占有された専用ステムを一体型ハンドルで置き換えられない
    it("専用ステムを占有するフレームへの一体型ハンドルを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    cockpit_interface: "standard_1_1_8",
                }, ["stem"]),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {
                    cockpit_interface: "standard_1_1_8",
                }, ["stem"]),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["frame", "handlebar"])
    })

    // チェーン規格が一致しないチェーンとカセットは保存不可として検出
    it("チェーン規格が一致しないチェーンとカセットを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "chain",
                part: part(1, "chain", {chain_standard: "sram_flattop"}),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {chain_standard: "shimano_hg"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["cassette", "chain"])
        expect(issues[0]?.reasons.join("、")).toContain("チェーン規格")
    })

    // カンマ区切りの対応規格が重なる場合は保存を許可
    it("チェーン規格がカンマ区切りで交差するチェーンとカセットを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "chain",
                part: part(1, "chain", {
                    chain_standard: "shimano_hg,sram_flattop",
                }),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {chain_standard: "sram_flattop"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // リアディレイラーの上限を超えるカセットは保存不可として検出
    it("リアディレイラーの上限を超えるカセットを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "rear_derailleur",
                part: part(1, "rear_derailleur", {max_sprocket_teeth: "36"}),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {max_sprocket_teeth: "42"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["cassette", "rear_derailleur"])
        expect(issues[0]?.reasons.join("、")).toContain("最大スプロケット歯数")
    })

    // 上限ちょうどのカセットは保存を許可
    it("リアディレイラーの上限ちょうどのカセットを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "rear_derailleur",
                part: part(1, "rear_derailleur", {max_sprocket_teeth: "36"}),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {max_sprocket_teeth: "36"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 上限値が数値でない場合は適否を断定せず保存を許可
    it("最大スプロケット歯数が数値でない組み合わせは保存を許可する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "rear_derailleur",
                part: part(1, "rear_derailleur", {max_sprocket_teeth: "36T"}),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {max_sprocket_teeth: "42"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 上限値が片側だけ未登録の場合は未確認として保存を許可
    it("最大スプロケット歯数が片側だけ未登録の組み合わせは保存を許可する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "rear_derailleur",
                part: part(1, "rear_derailleur", {max_sprocket_teeth: "36"}),
            },
            {
                slotKey: "cassette",
                part: part(2, "cassette", {}),
            },
        ])

        expect(issues).toEqual([])
    })

    // フロントディレイラーの上限を超えるクランクは保存不可として検出
    it("フロントディレイラーの上限を超えるクランクを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "front_derailleur",
                part: part(1, "front_derailleur", {max_chainring_teeth: "50"}),
            },
            {
                slotKey: "crankset",
                part: part(2, "crankset", {max_chainring_teeth: "53"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.reasons.join("、")).toContain("最大チェーンリング歯数")
    })

    // ブレーキフルードが異なるレバーとキャリパーは保存不可として検出
    it("ブレーキフルードが異なるレバーとキャリパーを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "shift_brake_lever",
                part: part(1, "shift_brake_lever", {
                    brake_actuation: "hydraulic",
                    brake_fluid: "mineral_oil",
                }),
            },
            {
                slotKey: "brake_caliper:front",
                part: part(2, "brake_caliper", {
                    brake_actuation: "hydraulic",
                    brake_fluid: "dot_4",
                }),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.reasons.join("、")).toContain("ブレーキフルード")
    })

    // フレームの対応ローター径を超えるローターは保存不可として検出
    it("フレームの対応ローター径を超えるローターを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {max_rotor_diameter_mm: "160"}),
            },
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "180"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["disc_rotor:front", "frame"])
        expect(issues[0]?.reasons.join("、")).toContain("対応ローター径")
    })

    // 前輪と後輪で上限が異なるフレームは、ローターの位置に応じて判定
    it("前輪と後輪で上限が異なるフレームを位置別に判定する", () => {
        // 前輪180mm・後輪160mmのフレーム
        const frame = part(1, "frame", {
            max_rotor_diameter_front_mm: "180",
            max_rotor_diameter_rear_mm: "160",
        })

        // 前輪180mmは前輪の上限ちょうどのため保存を許可
        const frontIssues = findIncompatiblePartPairs([
            {slotKey: "frame", part: frame},
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "180"}),
            },
        ])
        expect(frontIssues).toEqual([])

        // 後輪180mmは後輪の上限を超えるため不一致
        const rearIssues = findIncompatiblePartPairs([
            {slotKey: "frame", part: frame},
            {
                slotKey: "disc_rotor:rear",
                part: part(3, "disc_rotor", {rotor_diameter_mm: "180"}),
            },
        ])
        expect(rearIssues).toHaveLength(1)
        expect(rearIssues[0]?.slotKeys).toEqual(["disc_rotor:rear", "frame"])
        expect(rearIssues[0]?.reasons.join("、")).toContain("後輪")
    })

    // 前後別の上限が未登録なら、従来の単一値で判定
    it("前後別の上限が未登録なら単一値の上限で判定する", () => {
        // 単一値160mmのフレームと後輪180mmローター
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {max_rotor_diameter_mm: "160"}),
            },
            {
                slotKey: "disc_rotor:rear",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "180"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.reasons.join("、")).toContain("対応ローター径")
    })

    // 前輪の上限だけを登録したフレームでは、後輪を判定しない
    it("前輪の上限だけでは後輪を不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {max_rotor_diameter_front_mm: "160"}),
            },
            {
                slotKey: "disc_rotor:rear",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "180"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 前後別も単一値も未登録なら判定せず、保存を許可
    it("フレームにローター径の上限が無ければ保存を許可する", () => {
        const issues = findIncompatiblePartPairs([
            {slotKey: "frame", part: part(1, "frame", {})},
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "180"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 最小径を下回るローターは保存不可として検出
    it("最小ローター径を下回るローターを不一致として検出する", () => {
        // 最小160mmのフレームと140mmローター
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {min_rotor_diameter_mm: "160"}),
            },
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "140"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.reasons.join("、")).toContain("下回っています")
    })

    // 最小径ちょうどのローターは保存を許可
    it("最小ローター径ちょうどのローターを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {min_rotor_diameter_mm: "160"}),
            },
            {
                slotKey: "disc_rotor:rear",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "160"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 前輪と後輪で最小径が異なるフレームは、ローターの位置に応じて判定
    it("前輪と後輪で最小径が異なるフレームを位置別に判定する", () => {
        // 前輪160mm・後輪140mmの最小径を持つフレーム
        const frame = part(1, "frame", {
            min_rotor_diameter_front_mm: "160",
            min_rotor_diameter_rear_mm: "140",
        })

        // 前輪140mmは前輪の最小径を下回るため不一致
        const frontIssues = findIncompatiblePartPairs([
            {slotKey: "frame", part: frame},
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "140"}),
            },
        ])
        expect(frontIssues).toHaveLength(1)
        expect(frontIssues[0]?.reasons.join("、")).toContain("下回っています")

        // 後輪140mmは後輪の最小径ちょうどのため保存を許可
        const rearIssues = findIncompatiblePartPairs([
            {slotKey: "frame", part: frame},
            {
                slotKey: "disc_rotor:rear",
                part: part(3, "disc_rotor", {rotor_diameter_mm: "140"}),
            },
        ])
        expect(rearIssues).toEqual([])
    })

    // 前輪の最小径だけを登録したフレームでは、後輪を判定しない
    it("前輪の最小径だけでは後輪を不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {min_rotor_diameter_front_mm: "160"}),
            },
            {
                slotKey: "disc_rotor:rear",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "140"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 前後別の最小径が未登録なら単一値で判定
    it("前後別の最小径が未登録なら単一値の最小径で判定する", () => {
        // 単一値160mmの最小径を持つフレームと後輪140mmローター
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {min_rotor_diameter_mm: "160"}),
            },
            {
                slotKey: "disc_rotor:rear",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "140"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.reasons.join("、")).toContain("下回っています")
    })

    // 上限が数値でない組み合わせは未確認として保存を許可
    it("前後別の上限が数値でない組み合わせは保存を許可する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {max_rotor_diameter_front_mm: "abc"}),
            },
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "160"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 後輪アクスルが一致しないフレームとホイールは保存不可として検出
    it("後輪アクスルが一致しないフレームとホイールを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {rear_axle: "12x142"}),
            },
            {
                slotKey: "wheel",
                part: part(2, "wheel", {rear_axle: "qr_135"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["frame", "wheel"])
        expect(issues[0]?.reasons.join("、")).toContain("後輪アクスル")
    })

    // ホイールの複数対応にフレームのアクスルが含まれれば保存を許可
    it("後輪アクスルの対応が交差するフレームとホイールを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {rear_axle: "12x142"}),
            },
            {
                slotKey: "wheel",
                part: part(2, "wheel", {rear_axle: "12x142,qr_135"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // BBシェル幅の表記ゆれ（68と68.0）は同じ値として保存を許可
    it("BBシェル幅が表記ゆれでも不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {bb_shell_width_mm: "68"}),
            },
            {
                slotKey: "bottom_bracket",
                part: part(2, "bottom_bracket", {bb_shell_width_mm: "68.0"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // BBシェル幅が異なるフレームとBBは保存不可として検出
    it("BBシェル幅が異なるフレームとBBを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {bb_shell_width_mm: "68"}),
            },
            {
                slotKey: "bottom_bracket",
                part: part(2, "bottom_bracket", {bb_shell_width_mm: "73"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["bottom_bracket", "frame"])
        expect(issues[0]?.reasons.join("、")).toContain("BBシェル幅")
    })

    // サドルレールが一致しないサドルとシートポストは保存不可として検出
    it("サドルレールが一致しないサドルとシートポストを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "saddle",
                part: part(1, "saddle", {saddle_rail: "carbon_7x9_3"}),
            },
            {
                slotKey: "seatpost",
                part: part(2, "seatpost", {saddle_rail: "carbon_7x9"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["saddle", "seatpost"])
        expect(issues[0]?.reasons.join("、")).toContain("サドルレール")
    })

    // ペダル軸規格が一致しないペダルとクランクは保存不可として検出
    it("ペダル軸規格が一致しないペダルとクランクを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "pedal",
                part: part(1, "pedal", {pedal_thread: "1_2_20tpi"}),
            },
            {
                slotKey: "crankset",
                part: part(2, "crankset", {pedal_thread: "9_16_20tpi"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["crankset", "pedal"])
        expect(issues[0]?.reasons.join("、")).toContain("ペダル軸規格")
    })

    // フックレスリムとチューブタイヤは保存不可として検出
    it("フックレスリムとチューブタイヤを不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {rim_tire_interface: "hookless"}),
            },
            {
                slotKey: "tire:front",
                part: part(2, "tire", {tire_bead: "tube_type"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["tire:front", "wheel"])
        expect(issues[0]?.reasons).toContain(
            "フックレスリムにチューブタイヤは装着できません",
        )
    })

    // フックレスリムでもチューブレスタイヤは保存を許可
    it("フックレスリムとチューブレスタイヤを不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {rim_tire_interface: "hookless"}),
            },
            {
                slotKey: "tire:front",
                part: part(2, "tire", {tire_bead: "tubeless"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // リム内幅がタイヤの推奨範囲外でも保存は許可
    it("リム内幅がタイヤの対応範囲外でも保存を止めない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {rim_inner_width_mm: "26"}),
            },
            {
                slotKey: "tire:front",
                part: part(2, "tire", {
                    min_rim_inner_width_mm: "19",
                    max_rim_inner_width_mm: "25",
                }),
            },
        ])

        // 推奨範囲外は注意として扱い、保存は許可する
        expect(issues).toHaveLength(0)
    })

    // リム内幅が対応範囲の境界ちょうどなら保存を許可
    it("リム内幅がタイヤの対応範囲ちょうどなら不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {rim_inner_width_mm: "25"}),
            },
            {
                slotKey: "tire:front",
                part: part(2, "tire", {
                    min_rim_inner_width_mm: "19",
                    max_rim_inner_width_mm: "25",
                }),
            },
        ])

        expect(issues).toEqual([])
    })

    // ポスト最小挿入長がシートチューブ長を超えると保存不可として検出
    it("ポスト最小挿入長がシートチューブ長を超えると不一致として検出する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {seat_tube_depth_mm: "120"}),
            },
            {
                slotKey: "seatpost",
                part: part(2, "seatpost", {seatpost_min_insert_mm: "150"}),
            },
        ])

        expect(issues).toHaveLength(1)
        expect(issues[0]?.slotKeys).toEqual(["frame", "seatpost"])
        expect(issues[0]?.reasons.join("、")).toContain("シートチューブ長")
    })

    // フレームのシートチューブ長が未登録なら保存を許可
    it("シートチューブ長が未登録の組み合わせは保存を許可する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {}),
            },
            {
                slotKey: "seatpost",
                part: part(2, "seatpost", {seatpost_min_insert_mm: "150"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // クランプ径の差が0.5mmを超える場合は未確認として保存を許可
    it("クランプ径の差が0.5mmを超える組み合わせは保存を許可する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "shift_brake_lever",
                part: part(1, "shift_brake_lever", {control_clamp_mm: "31.8"}),
            },
            {
                slotKey: "handlebar",
                part: part(2, "handlebar", {control_clamp_mm: "32.4"}),
            },
        ])

        expect(issues).toEqual([])
    })
    // XDRドライバのホイールはXDカセットをスペーサー併用で受け入れる
    it("XDRドライバのホイールとXDカセットは不一致にしない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {freehub_body: "shimano_hg,sram_xdr"}),
            },
            {
                slotKey: "groupset",
                part: part(2, "groupset", {freehub_body: "sram_xd"}),
            },
        ])

        expect(issues).toEqual([])
    })

    // 前後別の上限が単一値より優先されることを保存経路でも保証する
    it("前後別の上限を単一値より優先して判定する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    max_rotor_diameter_mm: "160",
                    max_rotor_diameter_front_mm: "180",
                }),
            },
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "180"}),
            },
        ])

        // 前輪は前輪別の上限180まで許容する
        expect(issues).toEqual([])
    })

    // 前後別の最小径も単一値より優先される
    it("前後別の最小径を単一値より優先して判定する", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "frame",
                part: part(1, "frame", {
                    max_rotor_diameter_mm: "180",
                    min_rotor_diameter_mm: "150",
                    min_rotor_diameter_front_mm: "160",
                }),
            },
            {
                slotKey: "disc_rotor:front",
                part: part(2, "disc_rotor", {rotor_diameter_mm: "150"}),
            },
        ])

        // 前輪は前輪別の最小径160を下回るため不一致
        expect(issues).toHaveLength(1)
    })

    // クランクのチェーン規格は判定対象にしない
    it("クランクのチェーン規格は判定しない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "chain",
                part: part(1, "chain", {chain_standard: "sram_flattop"}),
            },
            {
                slotKey: "crankset",
                part: part(2, "crankset", {
                    chain_standard: "shimano_hg",
                    chainring_count: "2",
                }),
            },
        ])

        expect(issues).toEqual([])
    })

    // フックレスの推奨範囲外は保存を妨げない
    it("フックレスの推奨範囲外は不一致として扱わない", () => {
        const issues = findIncompatiblePartPairs([
            {
                slotKey: "wheel",
                part: part(1, "wheel", {
                    rim_inner_width_mm: "25",
                    rim_tire_interface: "hookless",
                }),
            },
            {
                slotKey: "tire:front",
                part: part(2, "tire", {
                    min_rim_inner_width_mm: "13",
                    max_rim_inner_width_mm: "21",
                    tire_bead: "tubeless",
                }),
            },
        ])

        // 推奨外は警告に留め、保存は許可する
        expect(issues).toEqual([])
    })

    // コンポセットの変速段数・変速方式・ブレーキマウント・ローター径上限を検証
    it("コンポセットの変速段数・変速方式・ブレーキマウント・ローター径上限を判定", () => {
        // 変速段数不一致（12速コンポセット × 11速チェーン）
        const speedResult = compareParts(
            part(1, "groupset", {drivetrain_speed: "12"}),
            "groupset",
            part(2, "chain", {drivetrain_speed: "11"}),
            "chain",
        )
        expect(speedResult?.status).toBe("incompatible")

        // 変速方式不一致（電動無線コンポセット × 機械式リアディレイラー）
        const shiftResult = compareParts(
            part(1, "groupset", {shift_system: "electronic_wireless"}),
            "groupset",
            part(2, "rear_derailleur", {shift_system: "mechanical"}),
            "rear_derailleur",
        )
        expect(shiftResult?.status).toBe("incompatible")

        // ブレーキマウント不一致（フラットマウントフレーム × リムブレーキコンポセット）
        const mountResult = compareParts(
            part(1, "frame", {brake_mount: "flat_mount"}),
            "frame",
            part(2, "groupset", {brake_mount: "rim_direct_mount"}),
            "groupset",
        )
        expect(mountResult?.status).toBe("incompatible")

        // 直付け最大ローター径超過（最大160mmコンポセット × 180mmローター）
        const rotorResult = compareParts(
            part(1, "groupset", {max_rotor_diameter_mm: "160"}),
            "groupset",
            part(2, "disc_rotor", {rotor_diameter_mm: "180"}),
            "disc_rotor",
        )
        expect(rotorResult?.status).toBe("incompatible")

        // キャリパー非同梱コンポセット（brake_mount未登録）はフレームと未確認にならない
        const partialGroupsetResult = compareParts(
            part(1, "frame", {brake_mount: "flat_mount"}),
            "frame",
            part(2, "groupset", {drivetrain_speed: "12"}),
            "groupset",
        )
        expect(partialGroupsetResult).toBeNull()
    })

    // 交換可能な付属コックピット＋標準1-1/8フレームで通常ハンドルが拒否されないことを確認
    it("cockpit_replaceable=trueかつstandard_1_1_8フレームで非一体型ハンドルを許可", () => {
        const frame = part(
            1,
            "frame",
            {
                cockpit_interface: "standard_1_1_8",
                cockpit_replaceable: "true",
                cockpit_connection: "either",
                handlebar_clamp_mm: "31.8",
            },
            ["handlebar", "stem"],
        )
        const normalHandlebar = part(2, "handlebar", {handlebar_clamp_mm: "31.8"})
        const result = compareParts(frame, "frame", normalHandlebar, "handlebar")

        // 標準コックピットのフレームには装着できるため適合
        expect(result?.status).toBe("compatible")
    })

    // 浮動小数点誤差（16.1 - 15.6 = 0.5000000000000018）でちょうど0.5mm許容差が適合になることを確認
    it("許容差境界の浮動小数点誤差で誤って未確認にならない", () => {
        const lever = part(1, "shift_brake_lever", {control_clamp_mm: "16.1"})
        const handlebar = part(2, "handlebar", {control_clamp_mm: "15.6"})
        const equalityResult = compareParts(
            lever,
            "shift_brake_lever",
            handlebar,
            "handlebar",
        )
        expect(equalityResult?.status).toBe("compatible")

        // 範囲ルール下限（16.1 - 0.5 = 15.600000000000001）も浮動小数点誤差で落ちない
        const wheel = part(3, "wheel", {rim_inner_width_mm: "15.6"})
        const tire = part(4, "tire", {
            min_rim_inner_width_mm: "16.1",
            max_rim_inner_width_mm: "21.0",
        })
        const rangeResult = compareParts(wheel, "wheel", tire, "tire")
        expect(rangeResult?.status).toBe("compatible")
    })

    // カンマ区切り複数値がコックピット・クランプ径・許容差・非互換ルールで正しく判定されることを確認
    it("カンマ区切りの複数規格値を各比較ルールで正しく判定", () => {
        // コックピット規格のカンマ区切り一致
        const cockpitFrame = part(1, "frame", {cockpit_interface: "fsa_acr"})
        const multiCockpitStem = part(2, "stem", {
            cockpit_interface: "standard_1_1_8,fsa_acr",
        })
        expect(
            compareParts(cockpitFrame, "frame", multiCockpitStem, "stem")?.status,
        ).toBe("compatible")

        // ハンドルクランプ径のカンマ区切り＆数値表記ゆれ一致
        const handlebar = part(3, "handlebar", {handlebar_clamp_mm: "31.80"})
        const multiStem = part(4, "stem", {handlebar_clamp_mm: "26.0,31.8"})
        expect(
            compareParts(handlebar, "handlebar", multiStem, "stem")?.status,
        ).toBe("compatible")

        // 許容差つき数値規格のカンマ区切り最小差判定
        const multiCrank = part(5, "crankset", {chainline_mm: "43.5,45.0"})
        const fd = part(6, "front_derailleur", {chainline_mm: "46.5"})
        expect(
            compareParts(multiCrank, "crankset", fd, "front_derailleur")?.status,
        ).toBe("compatible")

        // 非互換ルール: フックレスリム × チューブレス併用タイヤは適合（非互換のみなら拒否）
        const hooklessWheel = part(7, "wheel", {rim_tire_interface: "hookless"})
        const dualBeadTire = part(8, "tire", {tire_bead: "tube_type,tubeless_ready"})
        const incompatibleOnlyTire = part(9, "tire", {tire_bead: "tube_type,tubular"})
        expect(
            compareParts(hooklessWheel, "wheel", dualBeadTire, "tire"),
        ).toBeNull()
        expect(
            compareParts(hooklessWheel, "wheel", incompatibleOnlyTire, "tire")
                ?.status,
        ).toBe("incompatible")
    })

    // allowed_positionの判定基準がフロント・API・一括診断で一致することを確認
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
