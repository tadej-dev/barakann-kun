import {describe, expect, it} from "vitest"

import {
    calculateSelectedPartsTotals,
    evaluatePartCompatibility,
    evaluateSelectedPartsCompatibility,
    getFrameCockpitBadge,
    getFrameWeightBadge,
    getSpecificationLabel,
    getSpecificationValueLabel,
    getTotalsBreakdown,
    getWeightBreakdown,
} from "@/features/simulator/partCompatibility"
import {createPartSlot} from "@/features/simulator/partSlots"
import type {Part, PartIncludedItem} from "@/types/part"

// 規格判定テスト用のパーツを生成
function createPart(
    id: number,
    name: string,
    categoryKey: string,
    specifications: Record<string, string>,
    blockedCategoryKeys: string[] = [],
    includedItems: PartIncludedItem[] = [],
): Part {
    return {
        id,
        name,
        categoryKey,
        specifications,
        brandName: "Test Brand",
        weight: 100,
        price: 1000,
        blockedCategoryKeys,
        includedItems,
    }
}

// 規格が一致する場合・不明な場合・明確に不一致な場合の判定を確認
// 判定処理は共有コア(compareParts)が担い、ここではUI向けの選択可否・競合返却を固定
describe("evaluatePartCompatibility", () => {
    // 辞書にないmm系の規格値も、単位を補って表示できるようにする
    it("mm系の規格値には単位を補って表示する", () => {
        expect(getSpecificationValueLabel(
            "rotor_diameter_mm",
            "160",
        )).toBe("160mm")
        // 小数を含むクランプ径でも同じ規則で表示
        expect(getSpecificationValueLabel(
            "handlebar_clamp_mm",
            "31.8",
        )).toBe("31.8mm")
        // 重量も同じ規則で単位を補い、重量の内訳を読めるようにする
        expect(getSpecificationValueLabel(
            "frame_weight_g",
            "755",
        )).toBe("755g")
    })

    // 真偽値で持つ規格は、英語のまま出さず日本語で示す
    it("真偽値の規格は日本語で表示する", () => {
        expect(getSpecificationValueLabel(
            "cockpit_replaceable",
            "true",
        )).toBe("交換可")
        expect(getSpecificationValueLabel(
            "cockpit_replaceable",
            "false",
        )).toBe("交換不可")
    })

    // 値ラベルを登録した規格値と、未登録の値のフォールバックを固定
    it("規格値のラベルと未登録時の表示を固定する", () => {
        expect(getSpecificationValueLabel(
            "bb_standard",
            "bb30a",
        )).toBe("BB30A")
        // 未登録の値は、キーの単位規則だけを適用して表示
        expect(getSpecificationValueLabel(
            "bb_standard",
            "unknown_value",
        )).toBe("unknown_value")
    })

    // 複数対応の規格値は、各値を日本語ラベルで並べて表示
    it("複数対応の規格値を並べて表示する", () => {
        expect(getSpecificationValueLabel(
            "freehub_body",
            "shimano_hg,sram_xdr,campagnolo_n3w",
        )).toBe("HG（Shimano／SRAM共通）／SRAM XDR／Campagnolo N3W")
    })

    // インチ表記のホイール径は、同じリム径のフレンチ表記と併記する
    it("インチ表記のホイール径を対応する表記と併記する", () => {
        expect(getSpecificationValueLabel(
            "wheel_diameter",
            "29",
        )).toBe("29インチ（700C相当）")
        expect(getSpecificationValueLabel(
            "wheel_diameter",
            "27.5",
        )).toBe("27.5インチ（650B相当）")
        // 既存のフレンチ表記はそのまま表示する
        expect(getSpecificationValueLabel(
            "wheel_diameter",
            "700C",
        )).toBe("700C")
    })

    // チェーンリング枚数は、規格名と1x/2x/3xの値ラベルで表示する
    it("チェーンリング枚数の規格名と値ラベルを表示する", () => {
        expect(getSpecificationLabel("chainring_count")).toBe("チェーンリング枚数")
        expect(getSpecificationValueLabel("chainring_count", "1")).toBe("1x（シングル）")
        expect(getSpecificationValueLabel("chainring_count", "2")).toBe("2x（ダブル）")
        expect(getSpecificationValueLabel("chainring_count", "3")).toBe("3x（トリプル）")
    })

    // 追加した規格キーの表示名を返す
    it("チェーン・容量・ブレーキ系の規格名を表示する", () => {
        expect(getSpecificationLabel("chain_standard")).toBe("チェーン規格")
        expect(getSpecificationLabel("max_sprocket_teeth")).toBe("最大スプロケット歯数")
        expect(getSpecificationLabel("max_chainring_teeth")).toBe("最大チェーンリング歯数")
        expect(getSpecificationLabel("chainline_mm")).toBe("チェーンライン")
        expect(getSpecificationLabel("brake_actuation")).toBe("ブレーキ方式")
        expect(getSpecificationLabel("brake_fluid")).toBe("ブレーキフルード")
        expect(getSpecificationLabel("max_rotor_diameter_mm")).toBe("対応ローター径")
    })

    // 追加した規格値の表示名を返す（カンマ区切りも日本語で並べる）
    it("チェーン規格・ブレーキ方式・油種の値ラベルを表示する", () => {
        expect(getSpecificationValueLabel("chain_standard", "shimano_hg")).toBe("HG（Shimano／SRAM共通）")
        expect(getSpecificationValueLabel("chain_standard", "sram_flattop")).toBe("SRAM Flattop")
        expect(getSpecificationValueLabel("chain_standard", "sram_eagle")).toBe("SRAM Eagle")
        expect(getSpecificationValueLabel("chain_standard", "sram_t_type")).toBe("SRAM T-Type")
        expect(getSpecificationValueLabel("chain_standard", "shimano_linkglide"))
            .toBe("Shimano LinkGlide")
        expect(getSpecificationValueLabel("chain_standard", "campagnolo")).toBe("Campagnolo")
        expect(getSpecificationValueLabel(
            "chain_standard",
            "shimano_hg,campagnolo",
        )).toBe("HG（Shimano／SRAM共通）／Campagnolo")
        expect(getSpecificationValueLabel("brake_actuation", "hydraulic")).toBe("油圧")
        expect(getSpecificationValueLabel("brake_actuation", "mechanical")).toBe("機械式")
        expect(getSpecificationValueLabel("brake_fluid", "mineral_oil")).toBe("ミネラルオイル")
        expect(getSpecificationValueLabel("brake_fluid", "dot_4")).toBe("DOT 4")
        expect(getSpecificationValueLabel("brake_fluid", "dot_5_1")).toBe("DOT 5.1")
        // 歯数は単位を付けず、mm系は単位を補う
        expect(getSpecificationValueLabel("max_sprocket_teeth", "36")).toBe("36")
        expect(getSpecificationValueLabel("chainline_mm", "43.5")).toBe("43.5mm")
        expect(getSpecificationValueLabel("max_rotor_diameter_mm", "180")).toBe("180mm")
    })

    // フレームの最大タイヤ幅を超えるタイヤは、フレームを維持したまま選べない
    it("フレームの最大タイヤ幅を超えるタイヤは選択できない", () => {
        // 最大タイヤ幅30mmのフレームと幅32mmのタイヤ
        const frame = createPart(1, "Frame", "frame", {max_tire_width_mm: "30"})
        const tire = createPart(2, "Tire", "tire", {tire_width_mm: "32"})

        const result = evaluatePartCompatibility(
            tire,
            createPartSlot("tire", "front"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 最大幅以内のタイヤは適合として扱う
    it("フレームの最大タイヤ幅以内のタイヤは適合する", () => {
        // 最大タイヤ幅30mmのフレームと幅28mmのタイヤ
        const frame = createPart(1, "Frame", "frame", {max_tire_width_mm: "30"})
        const tire = createPart(2, "Tire", "tire", {tire_width_mm: "28"})

        const result = evaluatePartCompatibility(
            tire,
            createPartSlot("tire", "front"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // フレームのブレーキマウントと合わないキャリパーは選択できない
    it("ブレーキマウントが異なるキャリパーは選択できない", () => {
        // フラットマウントのフレームとポストマウントのキャリパー
        const frame = createPart(1, "Frame", "frame", {brake_mount: "flat_mount"})
        const caliper = createPart(2, "Caliper", "brake_caliper", {brake_mount: "post_mount"})

        const result = evaluatePartCompatibility(
            caliper,
            createPartSlot("brake_caliper", "front"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 段数が一致していても変速方式が異なれば、どちらの理由も残して非互換にする
    it("レバーとディレイラーは段数と変速方式の両方を判定する", () => {
        // 機械式レバーと電動ディレイラー（段数は12で一致）
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            drivetrain_speed: "12",
            shift_system: "mechanical",
        })
        const derailleur = createPart(2, "RD", "rear_derailleur", {
            drivetrain_speed: "12",
            shift_system: "electronic_wireless",
        })

        const result = evaluatePartCompatibility(
            derailleur,
            createPartSlot("rear_derailleur", "single"),
            {shift_brake_lever: lever},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons).toEqual([
            "対応段数が適合します",
            "変速方式が一致しません",
        ])
    })

    // カセットとチェーンの段数が異なれば非互換にする
    it("段数が異なるカセットとチェーンは非互換にする", () => {
        // 12速カセットと11速チェーン
        const cassette = createPart(1, "Cassette", "cassette", {drivetrain_speed: "12"})
        const chain = createPart(2, "Chain", "chain", {drivetrain_speed: "11"})

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain", "single"),
            {cassette},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["cassette"])
    })

    // コンポセットのクランク軸規格とBBを比較
    it("コンポセットとクランク軸規格が異なるBBは非互換にする", () => {
        // クランク軸が異なるコンポセットとBB
        const groupset = createPart(1, "Groupset", "groupset", {crank_spindle: "hollowtech_ii"})
        const bottomBracket = createPart(2, "BB", "bottom_bracket", {crank_spindle: "dub"})

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket", "single"),
            {groupset},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["groupset"])
    })

    // コンポセットのフリーボディに対応するホイールは適合
    it("コンポセットのフリーボディに対応するホイールは適合する", () => {
        // SRAM XDR対応のコンポセットと複数対応ホイール
        const groupset = createPart(1, "Groupset", "groupset", {freehub_body: "sram_xdr"})
        const wheel = createPart(2, "Wheel", "wheel", {freehub_body: "shimano_hg,sram_xdr"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel", "single"),
            {groupset},
        )

        expect(result?.status).toBe("compatible")
    })

    // チューブ側の最小・最大幅にタイヤ幅が収まる場合は選択可能にする
    it("タイヤ幅がチューブの対応範囲内なら適合する", () => {
        // 幅28mmのタイヤと対応範囲25〜32mmのチューブ
        const tire = createPart(1, "Tire", "tire", {
            wheel_diameter: "700C",
            tire_width_mm: "28",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "700C",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("compatible")
    })

    // 700Cと29インチは同じ径としてタイヤとチューブを適合させる
    it("700Cタイヤと29インチチューブは適合する", () => {
        // 幅28mmの700Cタイヤと29インチ表記のチューブ
        const tire = createPart(1, "Tire", "tire", {
            wheel_diameter: "700C",
            tire_width_mm: "28",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "29",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("compatible")
    })

    // 28インチは622mmと635mmの両方で使われるため等価にしない
    it("700Cフレームと28インチホイールは非互換にする", () => {
        // 700Cのフレームと28インチ表記のホイール
        const frame = createPart(1, "Frame", "frame", {wheel_diameter: "700C"})
        const wheel = createPart(2, "Wheel", "wheel", {wheel_diameter: "28"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
    })

    // 650Bと27.5インチも同じ径として扱う
    it("650Bタイヤと27.5インチチューブは適合する", () => {
        // 幅40mmの650Bタイヤと27.5インチ表記のチューブ
        const tire = createPart(1, "Tire", "tire", {
            wheel_diameter: "650B",
            tire_width_mm: "40",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "27.5",
            min_tire_width_mm: "35",
            max_tire_width_mm: "45",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("compatible")
    })

    // 径が違う組み合わせは等価扱いにしない
    it("650Bタイヤと700Cチューブは非互換にする", () => {
        // 幅28mmの650Bタイヤと700Cのチューブ
        const tire = createPart(1, "Tire", "tire", {
            wheel_diameter: "650B",
            tire_width_mm: "28",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "700C",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("incompatible")
    })


    // 対応範囲外なら競合するタイヤのスロットも結果へ返す
    it("タイヤ幅がチューブの対応範囲外なら競合として扱う", () => {
        // 幅35mmのタイヤと対応範囲20〜28mmのチューブ
        const tire = createPart(1, "Tire", "tire", {
            wheel_diameter: "700C",
            tire_width_mm: "35",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "700C",
            min_tire_width_mm: "20",
            max_tire_width_mm: "28",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["tire:front"])
    })

    // 必要な規格が片側にない場合は、誤って選択を禁止せず未確認と判定
    it("規格不足は非互換ではなく未確認にする", () => {
        // 規格未登録のキャリパーと形状規格ありのパッド
        const caliper = createPart(1, "Caliper", "brake_caliper", {})
        const pad = createPart(2, "Pad", "brake_pad", {
            pad_family: "shimano_road_flat_mount",
        })

        const result = evaluatePartCompatibility(
            pad,
            createPartSlot("brake_pad", "front"),
            {"brake_caliper:front": caliper},
        )

        expect(result?.status).toBe("unknown")
    })

    // 前後位置制約に反する候補は、選択操作自体を止める
    it("前輪専用タイヤは後輪で非互換にする", () => {
        // 前輪専用のタイヤ
        const tire = createPart(1, "Front Tire", "tire", {
            allowed_position: "front",
        })

        const result = evaluatePartCompatibility(
            tire,
            createPartSlot("tire", "rear"),
            {},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 選択済み構成でも前後位置の食い違いを非互換として返す
    it("選択済み構成で前輪専用タイヤを後輪に置くと非互換を返す", () => {
        // 後輪スロットへ置いた前輪専用タイヤ
        const issues = evaluateSelectedPartsCompatibility({
            "tire:rear": createPart(1, "Front Tire", "tire", {
                allowed_position: "front",
            }),
        })

        expect(issues).toHaveLength(1)
        expect(issues[0]?.status).toBe("incompatible")
        expect(issues[0]?.slotKeys).toEqual(["tire:rear"])
        expect(issues[0]?.reasons[0]).toContain("前輪専用")
    })

    // 対応位置とスロット位置が一致する専用品は非互換にしない
    it("前輪専用タイヤを前輪に置くと位置の非互換を返さない", () => {
        // 前輪スロットへ置いた前輪専用タイヤ
        const issues = evaluateSelectedPartsCompatibility({
            "tire:front": createPart(1, "Front Tire", "tire", {
                allowed_position: "front",
            }),
        })

        expect(issues).toEqual([])
    })


    // 選択済み構成でも推奨外は問題として返さない
    it("選択済み構成でフックレスの推奨範囲外は問題として返さない", () => {
        // 推奨範囲外になるフックレスのホイールとタイヤ
        const issues = evaluateSelectedPartsCompatibility({
            wheel: createPart(1, "Wheel", "wheel", {
                rim_tire_interface: "hookless",
                rim_inner_width_mm: "25",
            }),
            "tire:front": createPart(2, "Tire", "tire", {
                min_rim_inner_width_mm: "13",
                max_rim_inner_width_mm: "21",
                tire_bead: "tubeless",
            }),
        })

        // 推奨外は構成の診断に含めない
        expect(issues).toEqual([])
    })

    // 枚数が食い違うクランクとフロントディレイラーは同時に選べない
    it("1xクランクと2xフロントディレイラーは非互換にする", () => {
        // 1xクランクと2xフロントディレイラー
        const crankset = createPart(1, "Crankset", "crankset", {
            chainring_count: "1",
        })
        const frontDerailleur = createPart(2, "FD", "front_derailleur", {
            chainring_count: "2",
        })

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["crankset"])
        expect(result?.reasons.join("、")).toContain("チェーンリング枚数")
    })

    // 枚数が一致するクランクとフロントディレイラーは適合にする
    it("2xクランクと2xフロントディレイラーは適合にする", () => {
        // 2xクランクと2xフロントディレイラー
        const crankset = createPart(1, "Crankset", "crankset", {
            chainring_count: "2",
        })
        const frontDerailleur = createPart(2, "FD", "front_derailleur", {
            chainring_count: "2",
        })

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("compatible")
    })

    // コンポセットとフロントディレイラー・クランクの枚数も比較する
    it.each([
        ["コンポセットとフロントディレイラー", "groupset", "front_derailleur"],
        ["コンポセットとクランク", "groupset", "crankset"],
    ])("%sのチェーンリング枚数が食い違う場合は非互換にする", (
        _label,
        selectedCategory,
        candidateCategory,
    ) => {
        // 2xのコンポセットと1xの構成パーツ
        const groupset = createPart(1, "Groupset", "groupset", {
            chainring_count: "2",
        })
        const candidate = createPart(2, "Candidate", candidateCategory, {
            chainring_count: "1",
        })

        const result = evaluatePartCompatibility(
            candidate,
            createPartSlot(candidateCategory),
            {[selectedCategory]: groupset},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons.join("、")).toContain("チェーンリング枚数")
    })

    // 占有された専用ステムを一体型ハンドルで置き換えられない
    it("専用ステムを占有するフレームに一体型ハンドルは選択できない", () => {
        // 専用ステムを占有し、ステム式のみを受け付けるフレームと一体型ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            cockpit_connection: "integrated_only",
        }, ["stem"])
        const handlebar = createPart(2, "Integrated", "handlebar", {
            cockpit_interface: "standard_1_1_8",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 一体型・ステム式の両対応フレームは、付属ステムを外して一体型へ交換できる
    it("一体型とステム式の両対応フレームは一体型ハンドルを許可する", () => {
        // Tarmac SL8のように、付属ステムを持ち両対応のフレーム
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            cockpit_connection: "either",
            steerer_standard: "tapered_1_1_8_1_5",
        }, ["stem"])
        const handlebar = createPart(2, "Roval Rapide Cockpit", "handlebar", {
            cockpit_interface: "standard_1_1_8",
            steerer_clamp_mm: "28.6",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // 交換可の付属コックピットなら、一体型ハンドルの交換を許可する
    it("交換可の専用ステムなら一体型ハンドルを許可する", () => {
        // 専用ステムを占有するが交換可のフレームと一体型ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            cockpit_replaceable: "true",
        }, ["stem"])
        const handlebar = createPart(2, "Integrated", "handlebar", {
            cockpit_interface: "standard_1_1_8",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // フレームを外して解決するのではなく、候補だけを選択不可にする
    it("フレームと規格が異なる候補はフレームを解除せず選択不可にする", () => {
        // 専用コックピットのフレームと標準ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "canyon_cp0018",
            cockpit_connection: "integrated_only",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            cockpit_interface: "standard_road",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
        expect(result?.conflictingSlotKeys).toEqual([])
    })

    // フレームは基準パーツ。径が異なるシートポストは解除対象にし、フレームは選択可能にする
    it("径が異なるシートポストが選択済みでもフレームは選択可能にする", () => {
        // シートポスト径27.2mmのフレームと31.6mmのシートポスト
        const frame = createPart(1, "Frame", "frame", {
            seatpost_diameter_mm: "27.2",
        })
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            seatpost_diameter_mm: "31.6",
        })

        const result = evaluatePartCompatibility(
            frame,
            createPartSlot("frame"),
            {seatpost},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(false)
        expect(result?.conflictingSlotKeys).toEqual(["seatpost"])
    })

    // フレーム規格が未登録でも自由に適合とはせず、確認が必要な状態を表示
    it("コックピット規格がないフレームは未確認として扱う", () => {
        // コックピット規格が未登録のフレームとハンドル
        const frame = createPart(1, "Frame", "frame", {})
        const handlebar = createPart(2, "Handlebar", "handlebar", {})

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.selectionBlocked).toBe(false)
    })

    // 専用フォーク(either接続・ステム非占有)では、通常ハンドルをスルーせずフォーク規格と比較
    it("専用フォークと規格外の通常ハンドルは選択不可にする", () => {
        // 専用フォークのフレームとクランプ径31.8mmのハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "cannondale_delta",
            cockpit_connection: "either",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            handlebar_clamp_mm: "31.8",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 専用フォークに適合する専用規格のハンドルは選択できる
    it("専用フォークと適合する専用ハンドルは選択できる", () => {
        // 専用フォークと専用規格のハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "cannondale_delta",
            cockpit_connection: "either",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            cockpit_interface: "cannondale_delta",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.selectionBlocked).toBe(false)
    })

    // 標準フレームと通常ハンドルはステムを介して装着できる
    it("標準フレームと通常ハンドルは装着できるため適合にする", () => {
        // 標準コックピットのフレームとクランプ径31.8mmのハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            handlebar_clamp_mm: "31.8",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons.join("、")).toContain("標準コックピット")
    })

    // 丸型コラムのオープン規格は、標準1-1/8の一体型ハンドルも装着できる
    it("丸型オープン規格は標準一体型ハンドルを適合にする", () => {
        // 丸型オープン規格のフレームと標準一体型ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "fsa_acr",
            cockpit_connection: "either",
        })
        const handlebar = createPart(2, "Integrated", "handlebar", {
            cockpit_interface: "standard_1_1_8",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // D字コラムのオープン規格は標準コックピットを装着できない
    it("D字オープン規格は標準一体型ハンドルを非互換にする", () => {
        // D字オープン規格のフレームと標準一体型ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "pinarello_ticr",
            cockpit_connection: "integrated_only",
        })
        const handlebar = createPart(2, "Integrated", "handlebar", {
            cockpit_interface: "standard_1_1_8",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
    })

    // D字コラムのオープン規格でも、規格一致の専用コックピットは装着できる
    it("D字オープン規格は規格一致の専用ハンドルを適合にする", () => {
        // D字オープン規格のフレームと規格一致の専用ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "pinarello_ticr",
            cockpit_connection: "integrated_only",
        })
        const handlebar = createPart(2, "Dedicated", "handlebar", {
            cockpit_interface: "pinarello_ticr",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // 標準ステムは、丸型オープン規格では適合し、D字オープン規格では非互換になる
    it("標準ステムの可否を丸型とD字のオープン規格で分ける", () => {
        // 丸型とD字のフレーム、標準ステム
        const roundFrame = createPart(1, "Frame", "frame", {
            cockpit_interface: "fsa_acr",
            cockpit_connection: "either",
        })
        const dShapedFrame = createPart(2, "Frame", "frame", {
            cockpit_interface: "pinarello_ticr",
            cockpit_connection: "either",
        })
        const stem = createPart(3, "Stem", "stem", {
            cockpit_interface: "standard_1_1_8",
        })

        const roundResult = evaluatePartCompatibility(
            stem,
            createPartSlot("stem"),
            {frame: roundFrame},
        )
        const dShapedResult = evaluatePartCompatibility(
            stem,
            createPartSlot("stem"),
            {frame: dShapedFrame},
        )

        expect(roundResult?.status).toBe("compatible")
        expect(dShapedResult?.status).toBe("incompatible")
    })

    // コラム規格から上端径を引ける場合、ステムのコラムクランプ径と比較
    it("コラム径が一致するフレームとステムは適合にする", () => {
        // テーパーコラムのフレームとコラムクランプ28.6mmのステム
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            steerer_standard: "tapered_1_1_8_1_5",
        })
        const stem = createPart(2, "Stem", "stem", {
            cockpit_interface: "standard_1_1_8",
            steerer_clamp_mm: "28.6",
        })

        const result = evaluatePartCompatibility(
            stem,
            createPartSlot("stem"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.selectionBlocked).toBe(false)
    })

    // 1-1/4インチのコラムに1-1/8インチ用ステムは取り付けられない
    it("コラム径が異なるステムは選択不可にする", () => {
        // 1-1/4インチコラムのフレームと28.6mm用ステム
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            steerer_standard: "straight_1_1_4",
        })
        const stem = createPart(2, "Stem", "stem", {
            cockpit_interface: "standard_1_1_8",
            steerer_clamp_mm: "28.6",
        })

        const result = evaluatePartCompatibility(
            stem,
            createPartSlot("stem"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 専用形状(Delta/ICS/OverDrive Aero)は径の比較をしない
    it("専用形状のコラムはコラム径で判定しない", () => {
        // 専用形状コラムのフレームと専用ステム
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "bmc_ics",
            steerer_standard: "bmc_ics",
        })
        const stem = createPart(2, "Stem", "stem", {
            cockpit_interface: "bmc_ics",
        })

        const result = evaluatePartCompatibility(
            stem,
            createPartSlot("stem"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // システムタグが交差すれば、規格名が異なっても装着できる(例: DCR車とEXS)
    it("コックピットシステムが交差するフレームとハンドルは適合にする", () => {
        // 複数システム対応のハンドルと3種のフレーム
        const dedaFrame = createPart(1, "Frame", "frame", {
            cockpit_interface: "pinarello_ticr",
            cockpit_system: "deda_dcr",
            cockpit_connection: "integrated_only",
        })
        const fsaFrame = createPart(2, "Frame", "frame", {
            cockpit_interface: "fsa_acr",
            cockpit_system: "fsa_acr",
            cockpit_connection: "either",
        })
        const standardFrame = createPart(3, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            cockpit_system: "standard_1_1_8",
            cockpit_connection: "either",
        })
        const barrier = createPart(4, "EXS AEROVER", "handlebar", {
            cockpit_system: "standard_1_1_8,fsa_acr,deda_dcr",
        }, ["stem"])

        for (const frame of [dedaFrame, fsaFrame, standardFrame]) {
            const result = evaluatePartCompatibility(
                barrier,
                createPartSlot("handlebar"),
                {frame},
            )

            expect(result?.status).toBe("compatible")
        }
    })

    // 交換不可の付属コックピットは、システムが一致しても別ハンドルを選べない
    it("交換不可の付属コックピットは別ハンドルを選択不可にする", () => {
        // 交換不可の付属コックピットを持つフレームと社外ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "canyon_cp0018",
            cockpit_system: "canyon_cp0018",
            cockpit_connection: "integrated_only",
        }, ["handlebar", "stem"])
        const barrier = createPart(2, "EXS AEROVER", "handlebar", {
            cockpit_system: "standard_1_1_8,fsa_acr,deda_dcr",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            barrier,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 交換可の付属コックピットは、システムが一致するハンドルへ交換できる
    it("交換可の付属コックピットは適合するハンドルへ交換できる", () => {
        // 交換可の付属コックピットを持つフレームと社外ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "pinarello_ticr",
            cockpit_system: "deda_dcr",
            cockpit_replaceable: "true",
            cockpit_connection: "integrated_only",
        }, ["handlebar", "stem"])
        const barrier = createPart(2, "EXS AEROVER", "handlebar", {
            cockpit_system: "standard_1_1_8,fsa_acr,deda_dcr",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            barrier,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.selectionBlocked).toBe(false)
    })

    // フレームは基準パーツ。選択済みハンドルと規格が合わない場合は
    // フレーム側を選択不可にせず、解除対象にして選び直せるようにする
    it("フレーム候補は選択済みハンドルと合わない場合に解除対象にする", () => {
        // 専用コックピットのフレーム候補と選択済みハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "canyon_cp0018",
            cockpit_connection: "integrated_only",
        })
        const handlebar = createPart(2, "Integrated", "handlebar", {
            cockpit_interface: "giant_overdrive_aero",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            frame,
            createPartSlot("frame"),
            {handlebar},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(false)
        expect(result?.conflictingSlotKeys).toEqual(["handlebar"])
    })

    // 専用ステムが付属する場合も、通常ハンドルは付属ステムのクランプ径で判定
    it("専用ステム付属フレームと通常ハンドルはクランプ径で適合判定する", () => {
        // 専用ステム付きフレームとクランプ径31.8mmのハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "focus_cis",
            cockpit_connection: "stem",
            handlebar_clamp_mm: "31.8",
        }, ["stem"])
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            handlebar_clamp_mm: "31.8",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.selectionBlocked).toBe(false)
    })

    // 一体型専用フレームは、通常ハンドルの規格値が欠けていても選択を許可しない
    it("一体型専用フレームでは通常ハンドルを選択不可にする", () => {
        // 一体型専用フレームとクランプ径31.8mmのハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "colnago_cc01",
            cockpit_connection: "integrated_only",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            handlebar_clamp_mm: "31.8",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 通常ハンドルはフレーム規格ではなく、接続相手となるステムのクランプ径で判定
    it("通常ハンドルとステムはクランプ径で適合判定する", () => {
        // クランプ径31.8mmのステムと35mmのハンドル
        const stem = createPart(1, "Stem", "stem", {
            handlebar_clamp_mm: "31.8",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            handlebar_clamp_mm: "35",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {stem},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["stem"])
    })

    // 付属コックピット枠を持つフレームでは、別売ハンドルを追加できない
    it("コックピット付属フレームでは別のハンドルを選択不可にする", () => {
        // コックピットが付属するフレームと別売ハンドル
        const frame = createPart(1, "Frame", "frame", {})
        frame.blockedCategoryKeys = ["handlebar", "stem"]
        const handlebar = createPart(2, "Handlebar", "handlebar", {})

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
    })

    // 一体型ハンドルを選ぶときは、既存ステムを黙って解除せず確認対象にする
    it("一体型ハンドルと既存ステムの同時選択を確認対象にする", () => {
        // ステムと、ステムを占有する一体型ハンドル
        const stem = createPart(1, "Stem", "stem", {})
        const handlebar = createPart(2, "Integrated Handlebar", "handlebar", {}, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {stem},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(false)
        expect(result?.conflictingSlotKeys).toEqual(["stem"])
    })

    // キャリパーとパッドの規格が違えば、相互に対応しない候補として扱う
    it("キャリパーとパッドの形状が異なる場合は競合として扱う", () => {
        // 形状規格が異なるキャリパーとパッド
        const caliper = createPart(1, "Caliper", "brake_caliper", {
            pad_family: "shimano_road_flat_mount",
        })
        const pad = createPart(2, "Pad", "brake_pad", {
            pad_family: "campagnolo_db310",
        })

        const result = evaluatePartCompatibility(
            pad,
            createPartSlot("brake_pad", "front"),
            {"brake_caliper:front": caliper},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["brake_caliper:front"])
    })
    // キャリパーを同梱しないコンポセットは、パッド形状を比較しない
    it("キャリパー非同梱のコンポセットとパッドを未確認にしない", () => {
        // Swordのようにキャリパーを同梱しないセット
        const groupset = createPart(1, "Sword", "groupset", {}, [
            "shift_brake_lever",
            "rear_derailleur",
        ])
        // パッド形状を持つパッド
        const pad = createPart(2, "Pad", "brake_pad", {
            pad_family: "shimano_road_flat_mount",
        })

        const result = evaluatePartCompatibility(
            pad,
            createPartSlot("brake_pad", "front"),
            {groupset},
        )

        // 比較対象のルールが無いため未確認にしない
        expect(result).toBeNull()
    })

    // キャリパーを同梱するがパッド形状が未登録のセットは、未確認のままにする
    it("キャリパー同梱でパッド形状が未登録なら未確認にする", () => {
        // パッド形状だけ未登録のセット
        const groupset = createPart(1, "Groupset", "groupset", {}, [
            "brake_caliper",
        ])
        const pad = createPart(2, "Pad", "brake_pad", {
            pad_family: "shimano_road_flat_mount",
        })

        const result = evaluatePartCompatibility(
            pad,
            createPartSlot("brake_pad", "front"),
            {groupset},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("パッド形状")
    })

    // キャリパーを同梱するセットは、従来どおりパッド形状を比較する
    it("キャリパー同梱のコンポセットとパッド形状が違えば非互換にする", () => {
        // パッド形状を持つセット
        const groupset = createPart(1, "Groupset", "groupset", {
            pad_family: "shimano_road_flat_mount",
        }, ["brake_caliper"])
        const pad = createPart(2, "Pad", "brake_pad", {
            pad_family: "campagnolo_db310",
        })

        const result = evaluatePartCompatibility(
            pad,
            createPartSlot("brake_pad", "front"),
            {groupset},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons.join("、")).toContain("パッド形状")
    })

    // ホイール側へ追加した取付規格を使い、6ボルトローターとの不一致を検出
    it("ホイールとローターの取付方式が異なる場合は競合として扱う", () => {
        // センターロックのホイールと6ボルトローター
        const wheel = createPart(1, "Wheel", "wheel", {
            rotor_mount: "center_lock",
        })
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_mount: "6_bolt",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {wheel},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons).toContain("ローター取付方式が一致しません")
    })

    // 650Bホイールに700Cタイヤは装着できないため非互換にする
    it("ホイール径が異なるタイヤは競合として扱う", () => {
        // 650Bホイールと700Cタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            wheel_diameter: "650B",
        })
        const tire = createPart(2, "Tire", "tire", {
            wheel_diameter: "700C",
            tire_width_mm: "28",
        })

        const result = evaluatePartCompatibility(
            tire,
            createPartSlot("tire", "front"),
            {wheel},
        )

        expect(result?.status).toBe("incompatible")
    })

    // 非互換の原因となった相手パーツを結果へ含め、UIで相手を特定できるようにする
    it("非互換の相手パーツを結果へ含める", () => {
        // 専用コックピットのフレームと通常ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "canyon_cp0018",
            cockpit_connection: "integrated_only",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            handlebar_clamp_mm: "31.8",
        })

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.counterparts[0]?.partName).toBe("Frame")
        expect(result?.counterparts[0]?.slotKey).toBe("frame")
    })

    // 複数フリーボディ対応のホイールは、対応集合に含まれるカセットを適合と判定
    it("複数フリーボディ対応のホイールは集合内のカセットを適合とする", () => {
        // HG（Shimano／SRAM共通）・SRAM XDR対応ホイールとXDRカセット
        const wheel = createPart(1, "Wheel", "wheel", {
            freehub_body: "shimano_hg,sram_xdr",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            freehub_body: "sram_xdr",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result?.status).toBe("compatible")
    })

    // 対応集合に含まれないカセットは非互換と判定
    it("複数フリーボディ対応のホイールでも集合外のカセットは非互換にする", () => {
        // HG（Shimano／SRAM共通）・SRAM XDR対応ホイールとCampagnoloカセット
        const wheel = createPart(1, "Wheel", "wheel", {
            freehub_body: "shimano_hg,sram_xdr",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            freehub_body: "campagnolo_n3w",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result?.status).toBe("incompatible")
    })

    // XDRドライバは1.85mmスペーサー併用でXDカセットを受け入れる
    it("XDRドライバのホイールはXDカセットを適合とする", () => {
        // XDR専用ドライバのホイールとXDカセット
        const wheel = createPart(1, "Wheel", "wheel", {
            freehub_body: "sram_xdr",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            freehub_body: "sram_xd",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toEqual([
            "フリーボディが適合します（XDRドライバはXDカセットを1.85mmスペーサー併用で受け入れます）",
        ])
    })

    // XDドライバはXDRカセットを受け入れない（受入は片方向だけ成立）
    it("XDドライバのホイールはXDRカセットを非互換にする", () => {
        // XD専用ドライバのホイールとXDRカセット
        const wheel = createPart(1, "Wheel", "wheel", {
            freehub_body: "sram_xd",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            freehub_body: "sram_xdr",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons).toEqual(["フリーボディが一致しません"])
    })

    // 複数対応ホイールでも受入対象を含めばXDカセットは適合
    it("複数対応ホイールは受入対象のXDカセットを適合とする", () => {
        // HG（Shimano／SRAM共通）・SRAM XDR対応ホイールとXDカセット
        const wheel = createPart(1, "Wheel", "wheel", {
            freehub_body: "shimano_hg,sram_xdr",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            freehub_body: "sram_xd",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result?.status).toBe("compatible")
    })

    // 受入対象を持たないホイールはXDカセットを非互換にする
    it("HG（Shimano／SRAM共通）専用ホイールはXDカセットを非互換にする", () => {
        // HG（Shimano／SRAM共通）専用ドライバのホイールとXDカセット
        const wheel = createPart(1, "Wheel", "wheel", {
            freehub_body: "shimano_hg",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            freehub_body: "sram_xd",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result?.status).toBe("incompatible")
    })

    // コンポセットのフリーボディは同梱カセットの要求なのでホイールをハブ側にする
    it("XDRドライバのホイールはXDカセットのコンポセットを適合とする", () => {
        // XDカセットを同梱するコンポセットとXDRドライバのホイール
        const groupset = createPart(1, "Groupset", "groupset", {
            freehub_body: "sram_xd",
        })
        const wheel = createPart(2, "Wheel", "wheel", {
            freehub_body: "sram_xdr",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel", "single"),
            {groupset},
        )

        expect(result?.status).toBe("compatible")
    })

    // 逆方向は成立しないため、XDドライバはXDRカセットのコンポセットを非互換
    it("XDドライバのホイールはXDRカセットのコンポセットを非互換にする", () => {
        // XDRカセットを同梱するコンポセットとXDドライバのホイール
        const groupset = createPart(1, "Groupset", "groupset", {
            freehub_body: "sram_xdr",
        })
        const wheel = createPart(2, "Wheel", "wheel", {
            freehub_body: "sram_xd",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel", "single"),
            {groupset},
        )

        expect(result?.status).toBe("incompatible")
    })

    // カセット側だけ規格がある場合は、従来どおり未確認として扱う
    it("ホイールのフリーボディ未登録は未確認にする", () => {
        // フリーボディ未登録のホイールとXDカセット
        const wheel = createPart(1, "Wheel", "wheel", {})
        const cassette = createPart(2, "Cassette", "cassette", {
            freehub_body: "sram_xd",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons).toEqual(["フリーボディが未確認です"])
    })

    // 両側とも規格が未登録なら、判定そのものを行わない
    it("フリーボディが両側で未登録なら判定しない", () => {
        // フリーボディを登録していないホイールとカセット
        const wheel = createPart(1, "Wheel", "wheel", {})
        const cassette = createPart(2, "Cassette", "cassette", {})

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {wheel},
        )

        expect(result).toBeNull()
    })

    // 700Cと29インチは同じリム径なので、表記が違っても適合とする
    it("700Cフレームと29インチホイールは同じ規格として適合する", () => {
        // 700Cのフレームと29インチ表記のホイール
        const frame = createPart(1, "Frame", "frame", {wheel_diameter: "700C"})
        const wheel = createPart(2, "Wheel", "wheel", {wheel_diameter: "29"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel", "single"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("ホイール径が同じ規格のため適合します")
    })

    // 650Bと27.5インチも同じリム径なので適合とする
    it("650Bホイールと27.5インチタイヤは同じ規格として適合する", () => {
        // 650Bのホイールと27.5インチ表記のタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {wheel_diameter: "650B"})
        const tire = createPart(2, "Tire", "tire", {
            wheel_diameter: "27.5",
            tire_width_mm: "28",
        })

        const result = evaluatePartCompatibility(
            tire,
            createPartSlot("tire", "front"),
            {wheel},
        )

        expect(result?.status).toBe("compatible")
    })

    // 等価でない表記は従来どおり非互換
    it("700Cフレームと650Bホイールは非互換にする", () => {
        // 700Cのフレームと650Bのホイール
        const frame = createPart(1, "Frame", "frame", {wheel_diameter: "700C"})
        const wheel = createPart(2, "Wheel", "wheel", {wheel_diameter: "650B"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel", "single"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
    })

    // 同じペア商品を前後スロットに置いても、価格・重量を二重計上しない
    it("前後セット商品の合計は1回だけ加算する", () => {
        // 前後セット販売のタイヤ
        const pair = createPart(1, "Pair", "tire", {
            package_unit: "pair",
        })

        expect(calculateSelectedPartsTotals({
            "tire:front": pair,
            "tire:rear": pair,
        })).toEqual({price: 1000, weight: 100})
    })

    // 占有枠の付属品は数量込みの重量を加算し、価格は加算しない
    it("カテゴリー付き付属品の重量を合計に加算する", () => {
        // ハンドルとシートポストが付属するフレーム
        const frame: Part = {
            ...createPart(1, "Frame", "frame", {}),
            weight: 780,
            includedItems: [
                {
                    name: "Basso Fuga Integrated Handlebar",
                    quantity: 1,
                    categoryKey: "handlebar",
                    weight: 320,
                },
                {
                    name: "Basso Piuma Seatpost",
                    quantity: 1,
                    categoryKey: "seatpost",
                    weight: 200,
                },
            ],
        }

        expect(calculateSelectedPartsTotals({frame}))
            .toEqual({price: 1000, weight: 780 + 320 + 200})
    })

    // コンポセットの構成品は重量・価格がセット本体に含まれるため、合計へ加算しない
    it("セット構成品の重量と参考価格は合計に加算しない", () => {
        // 構成品を含むコンポセット
        const groupset: Part = {
            ...createPart(1, "Groupset", "groupset", {}),
            weight: 2500,
            includedItems: [{
                name: "RD-R7150",
                quantity: 1,
                categoryKey: "rear_derailleur",
                weight: 262,
                price: 40000,
                isSetComponent: true,
            }],
        }

        expect(calculateSelectedPartsTotals({groupset}))
            .toEqual({price: 1000, weight: 2500})
    })

    // カテゴリーなし付属品（クリート等）は完成重量へ加算しない
    it("カテゴリーなし付属品の重量は合計に加算しない", () => {
        // クリート付属のペダル
        const pedal: Part = {
            ...createPart(1, "Pedal", "pedal", {}),
            includedItems: [{
                name: "SPD-SLクリートセット",
                quantity: 1,
                categoryKey: null,
                weight: 100,
            }],
        }

        expect(calculateSelectedPartsTotals({pedal}))
            .toEqual({price: 1000, weight: 100})
    })

    // 前後セット商品の付属品も、親商品と一緒に1回だけ加算
    it("前後セット商品の付属品は二重計上しない", () => {
        // チューブ付属の前後セットタイヤ
        const pair: Part = {
            ...createPart(1, "Pair", "tire", {package_unit: "pair"}),
            includedItems: [{
                name: "チューブ",
                quantity: 1,
                categoryKey: "inner_tube",
                weight: 50,
                price: 300,
            }],
        }

        expect(calculateSelectedPartsTotals({
            "tire:front": pair,
            "tire:rear": pair,
        })).toEqual({price: 1000, weight: 100 + 50})
    })

    // 付属品・ペア商品・セット構成品が混在しても合計が正しい
    it("付属品・ペア商品・セット構成品をまとめて正しく合計する", () => {
        // カテゴリー付属品とカテゴリーなし付属品を持つフレーム
        const frame: Part = {
            ...createPart(1, "Frame", "frame", {}),
            price: 1000,
            weight: 780,
            includedItems: [
                {
                    name: "ハンドル",
                    quantity: 1,
                    categoryKey: "handlebar",
                    weight: 320,
                },
                {
                    name: "シートポスト",
                    quantity: 1,
                    categoryKey: "seatpost",
                    weight: 200,
                },
                {
                    name: "クリート",
                    quantity: 1,
                    categoryKey: null,
                    weight: 60,
                },
            ],
        }
        // 前後ペア販売でチューブが付属するタイヤ
        const pair: Part = {
            ...createPart(2, "Tire pair", "tire", {package_unit: "pair"}),
            price: 500,
            weight: 100,
            includedItems: [{
                name: "チューブ",
                quantity: 1,
                categoryKey: "inner_tube",
                weight: 50,
            }],
        }
        // 構成品の重量をセット本体に含むグループセット
        const groupset: Part = {
            ...createPart(3, "Groupset", "groupset", {}),
            price: 2000,
            weight: 2500,
            includedItems: [{
                name: "RD",
                quantity: 1,
                categoryKey: "rear_derailleur",
                weight: 262,
                price: 40000,
                isSetComponent: true,
            }],
        }

        expect(calculateSelectedPartsTotals({
            frame,
            "tire:front": pair,
            "tire:rear": pair,
            groupset,
        })).toEqual({
            // RD構成品の参考価格は合計金額へ加算しない
            price: 1000 + 500 + 2000,
            // フレーム本体 + ハンドル + シートポスト + ペア本体 + チューブ + セット本体
            // カテゴリーなしのクリート60gとセット構成品262gは含めない
            weight: 780 + 320 + 200 + 100 + 50 + 2500,
        })
    })
})

// チェーン規格・容量上限・ブレーキ方式の判定を確認
describe("追加した規格の判定", () => {
    // Eagle規格のチェーンはHG規格のカセットに適合しない
    it("Eagle規格のチェーンとHG規格のカセットは非互換にする", () => {
        // Eagle規格のチェーンとHG規格のカセット
        const chain = createPart(1, "Eagle Chain", "chain", {
            chain_standard: "sram_eagle",
        })
        const cassette = createPart(2, "HG Cassette", "cassette", {
            chain_standard: "shimano_hg",
        })

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain"),
            {cassette},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons.join("、")).toContain("チェーン規格")
    })

    // チェーンとカセットの規格が一致する場合は適合
    it("Eagle規格同士のチェーンとカセットは適合する", () => {
        // Eagle規格のチェーンとカセット
        const chain = createPart(1, "Eagle Chain", "chain", {
            chain_standard: "sram_eagle",
        })
        const cassette = createPart(2, "Eagle Cassette", "cassette", {
            chain_standard: "sram_eagle",
        })

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain"),
            {cassette},
        )

        expect(result?.status).toBe("compatible")
    })

    // HG規格同士のチェーンとカセットは段数が同じなら適合する
    it("チェーン規格が一致するチェーンとカセットは適合する", () => {
        // HG（Shimano／SRAM共通）対応のチェーンとカセット
        const chain = createPart(1, "Chain", "chain", {chain_standard: "shimano_hg"})
        const cassette = createPart(2, "Cassette", "cassette", {chain_standard: "shimano_hg"})

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain"),
            {cassette},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("チェーン規格が適合します")
    })

    // チェーンとカセットの規格が一致しない場合は非互換
    it("チェーン規格が一致しないチェーンとカセットは非互換にする", () => {
        // SRAM Flattop専用チェーンとHG（Shimano／SRAM共通）カセット
        const chain = createPart(1, "Chain", "chain", {chain_standard: "sram_flattop"})
        const cassette = createPart(2, "Cassette", "cassette", {chain_standard: "shimano_hg"})

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain"),
            {cassette},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["cassette"])
        expect(result?.reasons.join("、")).toContain("チェーン規格")
    })

    // カンマ区切りの対応規格が1つでも重なれば適合
    it("チェーン規格がカンマ区切りで交差すれば適合する", () => {
        // 複数規格対応チェーンとSRAM Flattopカセット
        const chain = createPart(1, "Chain", "chain", {
            chain_standard: "shimano_hg,sram_flattop",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            chain_standard: "sram_flattop",
        })

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain"),
            {cassette},
        )

        expect(result?.status).toBe("compatible")
    })

    // カンマ区切りの対応規格が交差しない場合は非互換
    it("チェーン規格がカンマ区切りで交差しなければ非互換にする", () => {
        // Campagnolo専用チェーンとHG（Shimano／SRAM共通）・SRAM Flattop対応カセット
        const chain = createPart(1, "Chain", "chain", {chain_standard: "campagnolo"})
        const cassette = createPart(2, "Cassette", "cassette", {
            chain_standard: "shimano_hg,sram_flattop",
        })

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain"),
            {cassette},
        )

        expect(result?.status).toBe("incompatible")
    })

    // チェーン規格はリアディレイラーとも比較する（一致・不一致）
    it.each([
        // 規格が一致する組み合わせと一致しない組み合わせ
        ["shimano_hg", "shimano_hg", "compatible"],
        ["shimano_hg", "sram_flattop", "incompatible"],
    ])(
        "チェーン規格が%sのチェーンと%sのリアディレイラーは%sにする",
        (chainStandard, derailleurStandard, expectedStatus) => {
            // チェーン規格が異なるチェーンとリアディレイラー
            const chain = createPart(1, "Chain", "chain", {
                chain_standard: chainStandard,
            })
            const derailleur = createPart(2, "RD", "rear_derailleur", {
                chain_standard: derailleurStandard,
            })

            const result = evaluatePartCompatibility(
                derailleur,
                createPartSlot("rear_derailleur"),
                {chain},
            )

            expect(result?.status).toBe(expectedStatus)
        },
    )

    // チェーン規格が片側だけ未登録なら未確認
    it.each([
        ["カセット", "cassette"],
        ["リアディレイラー", "rear_derailleur"],
    ])("チェーン規格が片側だけ未登録のチェーンと%sは未確認にする", (
        _label,
        selectedCategory,
    ) => {
        // 規格を登録したチェーンと未登録の相手パーツ
        const chain = createPart(1, "Chain", "chain", {chain_standard: "shimano_hg"})
        const selected = createPart(2, "Selected", selectedCategory, {})

        const result = evaluatePartCompatibility(
            chain,
            createPartSlot("chain"),
            {[selectedCategory]: selected},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("チェーン規格")
    })

    // チェーンラインが一致するクランクとFDは適合
    it("チェーンラインが一致するクランクとフロントディレイラーは適合する", () => {
        // チェーンライン43.5mmで一致するクランクとフロントディレイラー
        const crankset = createPart(1, "Crankset", "crankset", {chainline_mm: "43.5"})
        const frontDerailleur = createPart(2, "FD", "front_derailleur", {
            chainline_mm: "43.5",
        })

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons.join("、")).toContain("チェーンラインが適合します")
    })

    // チェーンラインの差が許容範囲を超える場合は非互換にする
    it("チェーンラインが大きく離れている場合は非互換にする", () => {
        // チェーンライン43.5mmのクランクと47.5mmのフロントディレイラー
        const crankset = createPart(1, "Crankset", "crankset", {chainline_mm: "43.5"})
        const frontDerailleur = createPart(2, "FD", "front_derailleur", {
            chainline_mm: "47.5",
        })

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons.join("、")).toContain("チェーンラインが合いません")
        // フレーム以外との不一致は解除対象として扱う
        expect(result?.conflictingSlotKeys).toContain("crankset")
    })

    // 許容差の内側の差は調整で吸収できるため適合
    it("チェーンラインの差が0.5mmなら適合にする", () => {
        // チェーンライン44mmのクランクと44.5mmのフロントディレイラー
        const crankset = createPart(1, "Crankset", "crankset", {chainline_mm: "44"})
        const frontDerailleur = createPart(2, "FD", "front_derailleur", {
            chainline_mm: "44.5",
        })

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons.join("、")).toContain("差0.5mm")
    })

    // 許容差ちょうどの2mmは適合、超える2.5mmは非互換
    it("チェーンラインの差が2mmちょうどなら適合、2.5mmなら非互換にする", () => {
        // チェーンライン44.5mmのクランク
        const crankset = createPart(1, "Crankset", "crankset", {chainline_mm: "44.5"})
        // 差2mmのフロントディレイラー
        const boundary = createPart(2, "FD", "front_derailleur", {chainline_mm: "46.5"})
        // 差2.5mmのフロントディレイラー
        const over = createPart(3, "FD", "front_derailleur", {chainline_mm: "47"})

        const boundaryResult = evaluatePartCompatibility(
            boundary,
            createPartSlot("front_derailleur"),
            {crankset},
        )
        const overResult = evaluatePartCompatibility(
            over,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(boundaryResult?.status).toBe("compatible")
        expect(overResult?.status).toBe("incompatible")
    })

    // 表記ゆれ（45と45.0）でも同じ値として扱う
    it("チェーンラインの表記ゆれを同じ値として扱う", () => {
        const crankset = createPart(1, "Crankset", "crankset", {chainline_mm: "45"})
        const frontDerailleur = createPart(2, "FD", "front_derailleur", {
            chainline_mm: "45.0",
        })

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("compatible")
    })

    // 複数のシェル幅に対応するBBは、いずれかが一致すれば適合
    it("BBが複数のシェル幅に対応していれば適合にする", () => {
        // 68mmのフレームと、68/73mm対応のBB
        const frame = createPart(1, "Frame", "frame", {bb_shell_width_mm: "68"})
        const bottomBracket = createPart(2, "BB", "bottom_bracket", {
            bb_shell_width_mm: "68,73",
        })

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // 複数対応でも一致する幅が無ければ非互換
    it("BBの対応シェル幅に一致が無ければ非互換にする", () => {
        // 68mmのフレームと、73/86mm対応のBB
        const frame = createPart(1, "Frame", "frame", {bb_shell_width_mm: "68"})
        const bottomBracket = createPart(2, "BB", "bottom_bracket", {
            bb_shell_width_mm: "73,86",
        })

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
    })

    // チェーンラインが片側だけ未登録なら未確認
    it("チェーンラインが片側だけ未登録なら未確認にする", () => {
        // チェーンラインを登録したクランクと未登録のフロントディレイラー
        const crankset = createPart(1, "Crankset", "crankset", {chainline_mm: "43.5"})
        const frontDerailleur = createPart(2, "FD", "front_derailleur", {})

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("チェーンラインが未確認です")
    })

    // 油圧レバーと油圧キャリパーの方式・油種が一致する場合は適合
    it("ブレーキ方式と油種が一致するレバーとキャリパーは適合する", () => {
        // ミネラルオイルの油圧レバーとキャリパー
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            brake_actuation: "hydraulic",
            brake_fluid: "mineral_oil",
        })
        const caliper = createPart(2, "Caliper", "brake_caliper", {
            brake_actuation: "hydraulic",
            brake_fluid: "mineral_oil",
        })

        const result = evaluatePartCompatibility(
            caliper,
            createPartSlot("brake_caliper", "front"),
            {shift_brake_lever: lever},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toEqual([
            "ブレーキ方式が適合します",
            "ブレーキフルードが適合します",
        ])
    })

    // 油圧レバーと機械式キャリパーの方式が異なる場合は非互換
    it("ブレーキ方式が異なるレバーとキャリパーは非互換にする", () => {
        // 油圧レバーと機械式キャリパー
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            brake_actuation: "hydraulic",
        })
        const caliper = createPart(2, "Caliper", "brake_caliper", {
            brake_actuation: "mechanical",
        })

        const result = evaluatePartCompatibility(
            caliper,
            createPartSlot("brake_caliper", "front"),
            {shift_brake_lever: lever},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons.join("、")).toContain("ブレーキ方式が一致しません")
    })

    // 油種が異なる油圧レバーとキャリパーは非互換
    it("ブレーキフルードが異なるレバーとキャリパーは非互換にする", () => {
        // ミネラルオイルの油圧レバーとDOT 4の油圧キャリパー
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            brake_actuation: "hydraulic",
            brake_fluid: "mineral_oil",
        })
        const caliper = createPart(2, "Caliper", "brake_caliper", {
            brake_actuation: "hydraulic",
            brake_fluid: "dot_4",
        })

        const result = evaluatePartCompatibility(
            caliper,
            createPartSlot("brake_caliper", "front"),
            {shift_brake_lever: lever},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons).toContain("ブレーキフルードが一致しません")
    })

    // 油種が片側だけ未登録なら未確認
    it("ブレーキフルードが片側だけ未登録なら未確認にする", () => {
        // 油種を登録したレバーと油種が未登録のキャリパー
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            brake_actuation: "hydraulic",
            brake_fluid: "mineral_oil",
        })
        const caliper = createPart(2, "Caliper", "brake_caliper", {
            brake_actuation: "hydraulic",
        })

        const result = evaluatePartCompatibility(
            caliper,
            createPartSlot("brake_caliper", "front"),
            {shift_brake_lever: lever},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("ブレーキフルードが未確認です")
    })

    // ブレーキ方式・油種のどちらも未登録なら判定しない
    it("ブレーキ方式と油種が未登録のレバーとキャリパーは判定しない", () => {
        // 規格を持たないレバーとキャリパー
        const lever = createPart(1, "Lever", "shift_brake_lever", {})
        const caliper = createPart(2, "Caliper", "brake_caliper", {})

        const result = evaluatePartCompatibility(
            caliper,
            createPartSlot("brake_caliper", "front"),
            {shift_brake_lever: lever},
        )

        expect(result).toBeNull()
    })

    // 実値が上限ちょうどなら適合（境界値）
    it("カセットの最大歯数がリアディレイラーの上限ちょうどなら適合する", () => {
        // 最大36T対応のリアディレイラーと最大36Tのカセット
        const derailleur = createPart(1, "RD", "rear_derailleur", {
            max_sprocket_teeth: "36",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            max_sprocket_teeth: "36",
        })

        const result = evaluatePartCompatibility(
            derailleur,
            createPartSlot("rear_derailleur"),
            {cassette},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("最大スプロケット歯数が適合します")
    })

    // 実値が上限を超える場合は非互換（表示用の内訳も上限と実値を持つ）
    it("カセットの最大歯数がリアディレイラーの上限を超える場合は非互換にする", () => {
        // 最大36T対応のリアディレイラーと最大42Tのカセット
        const derailleur = createPart(1, "RD", "rear_derailleur", {
            max_sprocket_teeth: "36",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            max_sprocket_teeth: "42",
        })

        const result = evaluatePartCompatibility(
            derailleur,
            createPartSlot("rear_derailleur"),
            {cassette},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["cassette"])
        expect(result?.reasons).toContain(
            "最大スプロケット歯数が上限を超えています（上限36T / 実値42T）",
        )
        expect(result?.counterparts[0]?.details).toEqual([{
            label: "最大スプロケット歯数",
            status: "incompatible",
            specificationKey: "max_sprocket_teeth",
            candidateValue: "36",
            selectedValue: "42",
        }])
    })

    // 候補と選択済みが逆でも、上限側と実値側を取り違えず判定する
    it("カセットを候補にしてもリアディレイラーの上限で判定する", () => {
        // 最大36T対応のリアディレイラーと最大42Tのカセット
        const derailleur = createPart(1, "RD", "rear_derailleur", {
            max_sprocket_teeth: "36",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            max_sprocket_teeth: "42",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {rear_derailleur: derailleur},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["rear_derailleur"])
    })

    // 実値が片側だけ未登録なら未確認
    it("カセットの最大歯数が未登録ならリアディレイラーとの判定を未確認にする", () => {
        // 最大36T対応のリアディレイラーと最大歯数が未登録のカセット
        const derailleur = createPart(1, "RD", "rear_derailleur", {
            max_sprocket_teeth: "36",
        })
        const cassette = createPart(2, "Cassette", "cassette", {})

        const result = evaluatePartCompatibility(
            derailleur,
            createPartSlot("rear_derailleur"),
            {cassette},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("最大スプロケット歯数が未確認です")
    })

    // 数値でない上限・実値は未確認
    it("最大歯数が数値でない場合は未確認にする", () => {
        // 数値でない上限を持つリアディレイラーと数値のカセット
        const derailleur = createPart(1, "RD", "rear_derailleur", {
            max_sprocket_teeth: "36T",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            max_sprocket_teeth: "42",
        })

        const result = evaluatePartCompatibility(
            derailleur,
            createPartSlot("rear_derailleur"),
            {cassette},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("最大スプロケット歯数が未確認です")
    })

    // 上限と実値のどちらも未登録なら判定しない
    it("最大歯数がどちらも未登録なら判定しない", () => {
        // 最大歯数を持たないリアディレイラーとカセット
        const derailleur = createPart(1, "RD", "rear_derailleur", {})
        const cassette = createPart(2, "Cassette", "cassette", {})

        const result = evaluatePartCompatibility(
            derailleur,
            createPartSlot("rear_derailleur"),
            {cassette},
        )

        expect(result).toBeNull()
    })

    // 最大チェーンリング歯数はFDの上限とクランクの実値を比較する
    it.each([
        // 上限と実値が同じ場合と上限を超える場合
        ["52", "52", "compatible"],
        ["50", "53", "incompatible"],
    ])(
        "FDの上限が%sT・クランクが%sTなら%sにする",
        (limit, actual, expectedStatus) => {
            // 最大チェーンリング歯数を持つFDとクランク
            const frontDerailleur = createPart(1, "FD", "front_derailleur", {
                max_chainring_teeth: limit,
            })
            const crankset = createPart(2, "Crankset", "crankset", {
                max_chainring_teeth: actual,
            })

            const result = evaluatePartCompatibility(
                frontDerailleur,
                createPartSlot("front_derailleur"),
                {crankset},
            )

            expect(result?.status).toBe(expectedStatus)
        },
    )

    // クランクの最大チェーンリング歯数が未登録なら未確認
    it("クランクの最大チェーンリング歯数が未登録なら未確認にする", () => {
        // 上限を登録したFDと実値が未登録のクランク
        const frontDerailleur = createPart(1, "FD", "front_derailleur", {
            max_chainring_teeth: "52",
        })
        const crankset = createPart(2, "Crankset", "crankset", {})

        const result = evaluatePartCompatibility(
            frontDerailleur,
            createPartSlot("front_derailleur"),
            {crankset},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("最大チェーンリング歯数が未確認です")
    })

    // キャリパーの対応ローター径とローターの径を比較する
    it.each([
        // 径が上限ちょうどと上限を超える場合
        ["180", "180", "compatible"],
        ["180", "203", "incompatible"],
    ])(
        "キャリパーの上限が%smm・ローターが%smmなら%sにする",
        (limit, actual, expectedStatus) => {
            // 対応ローター径を持つキャリパーと径の異なるローター
            const caliper = createPart(1, "Caliper", "brake_caliper", {
                max_rotor_diameter_mm: limit,
            })
            const rotor = createPart(2, "Rotor", "disc_rotor", {
                rotor_diameter_mm: actual,
            })

            const result = evaluatePartCompatibility(
                rotor,
                createPartSlot("disc_rotor", "front"),
                {"brake_caliper:front": caliper},
            )

            expect(result?.status).toBe(expectedStatus)
        },
    )

    // ローターの径が未登録なら未確認
    it("ローター径が未登録ならキャリパーとの判定を未確認にする", () => {
        // 対応ローター径を持つキャリパーと径が未登録のローター
        const caliper = createPart(1, "Caliper", "brake_caliper", {
            max_rotor_diameter_mm: "180",
        })
        const rotor = createPart(2, "Rotor", "disc_rotor", {})

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {"brake_caliper:front": caliper},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("対応ローター径が未確認です")
    })

    // フレームの対応ローター径がローター径以上なら適合
    it("フレームの対応ローター径以内のローターは適合する", () => {
        // 最大180mm対応のフレームと160mmローター
        const frame = createPart(1, "Frame", "frame", {max_rotor_diameter_mm: "180"})
        const rotor = createPart(2, "Rotor", "disc_rotor", {rotor_diameter_mm: "160"})

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // フレームの対応ローター径を超えるローターは選択できない
    it("フレームの対応ローター径を超えるローターは選択できない", () => {
        // 最大160mm対応のフレームと180mmローター
        const frame = createPart(1, "Frame", "frame", {max_rotor_diameter_mm: "160"})
        const rotor = createPart(2, "Rotor", "disc_rotor", {rotor_diameter_mm: "180"})

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
        expect(result?.reasons.join("、")).toContain("対応ローター径が上限を超えています")
    })

    // フレームの対応ローター径が未登録なら判定しない（任意規格のため）
    it("フレームの対応ローター径が未登録なら判定しない", () => {
        // 対応ローター径が未登録のフレームと180mmローター
        const frame = createPart(1, "Frame", "frame", {})
        const rotor = createPart(2, "Rotor", "disc_rotor", {rotor_diameter_mm: "180"})

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result).toBeNull()
    })

    // フレームとローターの両方に径の規格が無ければ判定しない
    it("フレームとローターの両方に径の規格が無ければ判定しない", () => {
        // 径の規格を持たないフレームとローター
        const frame = createPart(1, "Frame", "frame", {})
        const rotor = createPart(2, "Rotor", "disc_rotor", {})

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result).toBeNull()
    })
})

// アクスル・BBシェル幅・タイヤ・サドル・ペダル・シートポストの判定を確認
describe("アクスル・BBシェル幅・タイヤ・サドル・ペダル・シートポストの判定", () => {
    // 追加した規格キーの表示名を返す
    it("追加した規格の表示名を返す", () => {
        expect(getSpecificationLabel("front_axle")).toBe("前輪アクスル")
        expect(getSpecificationLabel("rear_axle")).toBe("後輪アクスル")
        expect(getSpecificationLabel("bb_shell_width_mm")).toBe("BBシェル幅")
        expect(getSpecificationLabel("rim_tire_interface")).toBe("リムのタイヤ対応")
        expect(getSpecificationLabel("tire_bead")).toBe("タイヤのビード")
        expect(getSpecificationLabel("rim_inner_width_mm")).toBe("リム内幅")
        expect(getSpecificationLabel("min_rim_inner_width_mm"))
            .toBe("対応リム内幅（最小）")
        expect(getSpecificationLabel("max_rim_inner_width_mm"))
            .toBe("対応リム内幅（最大）")
        expect(getSpecificationLabel("saddle_rail")).toBe("サドルレール")
        expect(getSpecificationLabel("pedal_thread")).toBe("ペダル軸規格")
        expect(getSpecificationValueLabel("front_axle", "15x110")).toBe("15x110mm")
        expect(getSpecificationValueLabel("rear_axle", "12x148")).toBe("12x148mm")
        expect(getSpecificationLabel("control_clamp_mm")).toBe("クランプ径")
        expect(getSpecificationLabel("seatpost_min_insert_mm")).toBe("ポスト最小挿入長")
        expect(getSpecificationLabel("seat_tube_depth_mm")).toBe("シートチューブ長")
    })

    // アクスル・タイヤビード・ペダル軸の値ラベルを返す
    it("追加した規格値の表示名を返す", () => {
        expect(getSpecificationValueLabel("front_axle", "12x100")).toBe("12x100mm")
        expect(getSpecificationValueLabel("rear_axle", "12x142")).toBe("12x142mm")
        expect(getSpecificationValueLabel("rear_axle", "qr_135")).toBe("QR 135mm")
        expect(getSpecificationValueLabel("rim_tire_interface", "hooked")).toBe("フックあり")
        expect(getSpecificationValueLabel("rim_tire_interface", "hookless")).toBe("フックレス")
        expect(getSpecificationValueLabel("tire_bead", "tube_type")).toBe("チューブタイプ")
        expect(getSpecificationValueLabel("tire_bead", "tubeless")).toBe("チューブレス")
        expect(getSpecificationValueLabel("tire_bead", "tubular")).toBe("チューブラー")
        expect(getSpecificationValueLabel("pedal_thread", "9_16_20tpi")).toBe("9/16-20TPI")
        expect(getSpecificationValueLabel("pedal_thread", "1_2_20tpi")).toBe("1/2-20TPI")
    })

    // フレームの前輪アクスルがホイールの対応複数に含まれれば適合
    it("前輪アクスルが一致するフレームとホイールは適合する", () => {
        // 12x100mmのフレームと12x100/15x110mm対応ホイール
        const frame = createPart(1, "Frame", "frame", {front_axle: "12x100"})
        const wheel = createPart(2, "Wheel", "wheel", {
            front_axle: "12x100,15x110",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("前輪アクスルが適合します")
    })

    // フレームの前輪アクスルがホイールの対応複数に無ければ非互換
    it("前輪アクスルが一致しないフレームとホイールは非互換にする", () => {
        // 12x100mmのフレームと15x110mm専用ホイール
        const frame = createPart(1, "Frame", "frame", {front_axle: "12x100"})
        const wheel = createPart(2, "Wheel", "wheel", {front_axle: "15x110"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
        expect(result?.reasons.join("、")).toContain(
            "前輪アクスルが一致しないため、フレームを維持したまま選択できません",
        )
    })

    // フレームの前輪アクスルが未登録なら判定しない
    it("前輪アクスルが片側だけ未登録なら判定しない", () => {
        // アクスル規格を持たないフレームと12x100mmホイール
        const frame = createPart(1, "Frame", "frame", {})
        const wheel = createPart(2, "Wheel", "wheel", {front_axle: "12x100"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {frame},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // フレームの後輪アクスルがホイールの対応複数に含まれれば適合
    it("後輪アクスルが一致するフレームとホイールは適合する", () => {
        // 12x142mmのフレームと12x142/QR135mm対応ホイール
        const frame = createPart(1, "Frame", "frame", {rear_axle: "12x142"})
        const wheel = createPart(2, "Wheel", "wheel", {
            rear_axle: "12x142,qr_135",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("後輪アクスルが適合します")
    })

    // フレームの後輪アクスルがホイールの対応複数に無ければ非互換
    it("後輪アクスルが一致しないフレームとホイールは非互換にする", () => {
        // 12x142mmのフレームとQR135mm専用ホイール
        const frame = createPart(1, "Frame", "frame", {rear_axle: "12x142"})
        const wheel = createPart(2, "Wheel", "wheel", {rear_axle: "qr_135"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
        expect(result?.reasons.join("、")).toContain(
            "後輪アクスルが一致しないため、フレームを維持したまま選択できません",
        )
    })

    // ホイールの後輪アクスルが未登録なら判定しない
    it("後輪アクスルが片側だけ未登録なら判定しない", () => {
        // 12x142mmのフレームとアクスル規格を持たないホイール
        const frame = createPart(1, "Frame", "frame", {rear_axle: "12x142"})
        const wheel = createPart(2, "Wheel", "wheel", {})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {frame},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // BBシェル幅の68と68.0を同じ値として扱う
    it("BBシェル幅が表記ゆれでも一致すれば適合する", () => {
        // 68mmのフレームと68.0mm表記のBB
        const frame = createPart(1, "Frame", "frame", {bb_shell_width_mm: "68"})
        const bottomBracket = createPart(2, "BB", "bottom_bracket", {
            bb_shell_width_mm: "68.0",
        })

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("BBシェル幅が適合します")
    })

    // BBシェル幅が異なるフレームとBBは非互換
    it("BBシェル幅が一致しないフレームとBBは非互換にする", () => {
        // 68mmのフレームと73mmのBB
        const frame = createPart(1, "Frame", "frame", {bb_shell_width_mm: "68"})
        const bottomBracket = createPart(2, "BB", "bottom_bracket", {
            bb_shell_width_mm: "73",
        })

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
        expect(result?.reasons.join("、")).toContain("BBシェル幅")
    })

    // BBシェル幅が片側だけ未登録なら判定しない
    it("BBシェル幅が片側だけ未登録なら判定しない", () => {
        // BBシェル幅を持たないフレームと68mmのBB
        const frame = createPart(1, "Frame", "frame", {})
        const bottomBracket = createPart(2, "BB", "bottom_bracket", {
            bb_shell_width_mm: "68",
        })

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // サドルのレール規格がシートポストの対応複数に含まれれば適合
    it("サドルレールが一致するサドルとシートポストは適合する", () => {
        // カーボン7x9mmレールのサドルとアロイ7mm/カーボン7x9mm対応ポスト
        const saddle = createPart(1, "Saddle", "saddle", {
            saddle_rail: "carbon_7x9",
        })
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            saddle_rail: "alloy_7mm,carbon_7x9",
        })

        const result = evaluatePartCompatibility(
            saddle,
            createPartSlot("saddle"),
            {seatpost},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("サドルレールが適合します")
    })

    // サドルのレール規格がシートポストの対応複数に無ければ非互換
    it("サドルレールが一致しないサドルとシートポストは非互換にする", () => {
        // カーボン7x9.3mmレールのサドルとカーボン7x9mm対応ポスト
        const saddle = createPart(1, "Saddle", "saddle", {
            saddle_rail: "carbon_7x9_3",
        })
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            saddle_rail: "carbon_7x9",
        })

        const result = evaluatePartCompatibility(
            saddle,
            createPartSlot("saddle"),
            {seatpost},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["seatpost"])
        expect(result?.reasons.join("、")).toContain("サドルレールが一致しません")
    })

    // サドルレールが片側だけ未登録なら判定しない
    it("サドルレールが片側だけ未登録なら判定しない", () => {
        // レール規格を持つサドルと規格未登録のシートポスト
        const saddle = createPart(1, "Saddle", "saddle", {
            saddle_rail: "carbon_7x9",
        })
        const seatpost = createPart(2, "Seatpost", "seatpost", {})

        const result = evaluatePartCompatibility(
            saddle,
            createPartSlot("saddle"),
            {seatpost},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // ペダル軸規格がクランクの対応複数に含まれれば適合
    it("ペダル軸規格が一致するペダルとクランクは適合する", () => {
        // 9/16-20TPIのペダルと9/16/1/2-20TPI対応クランク
        const pedal = createPart(1, "Pedal", "pedal", {
            pedal_thread: "9_16_20tpi",
        })
        const crankset = createPart(2, "Crankset", "crankset", {
            pedal_thread: "9_16_20tpi,1_2_20tpi",
        })

        const result = evaluatePartCompatibility(
            pedal,
            createPartSlot("pedal"),
            {crankset},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("ペダル軸規格が適合します")
    })

    // ペダル軸規格がクランクの対応複数に無ければ非互換
    it("ペダル軸規格が一致しないペダルとクランクは非互換にする", () => {
        // 1/2-20TPIのペダルと9/16-20TPI専用クランク
        const pedal = createPart(1, "Pedal", "pedal", {
            pedal_thread: "1_2_20tpi",
        })
        const crankset = createPart(2, "Crankset", "crankset", {
            pedal_thread: "9_16_20tpi",
        })

        const result = evaluatePartCompatibility(
            pedal,
            createPartSlot("pedal"),
            {crankset},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.conflictingSlotKeys).toEqual(["crankset"])
        expect(result?.reasons.join("、")).toContain("ペダル軸規格が一致しません")
    })

    // ペダル軸規格が片側だけ未登録なら判定しない
    it("ペダル軸規格が片側だけ未登録なら判定しない", () => {
        // 軸規格を持つペダルと規格未登録のクランク
        const pedal = createPart(1, "Pedal", "pedal", {
            pedal_thread: "9_16_20tpi",
        })
        const crankset = createPart(2, "Crankset", "crankset", {})

        const result = evaluatePartCompatibility(
            pedal,
            createPartSlot("pedal"),
            {crankset},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // クランプ径の差が0.5mmちょうどなら調整範囲内として適合
    it("クランプ径の差が0.5mmちょうどなら適合する", () => {
        // 32.0mmのレバーと32.5mmのハンドル
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            control_clamp_mm: "32.0",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            control_clamp_mm: "32.5",
        })

        const result = evaluatePartCompatibility(
            lever,
            createPartSlot("shift_brake_lever"),
            {handlebar},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons.join("、")).toContain("差0.5mm")
    })

    // クランプ径の差が0.5mmを超える場合は調整確認にする
    it("クランプ径の差が0.5mmを超える場合は未確認にする", () => {
        // 32.0mmのレバーと32.6mmのハンドル
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            control_clamp_mm: "32.0",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            control_clamp_mm: "32.6",
        })

        const result = evaluatePartCompatibility(
            lever,
            createPartSlot("shift_brake_lever"),
            {handlebar},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("調整範囲を確認してください")
        expect(result?.selectionBlocked).toBe(false)
    })

    // クランプ径が片側だけ未登録なら判定しない
    it("クランプ径が片側だけ未登録なら判定しない", () => {
        // クランプ径を持つレバーと規格未登録のハンドル
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            control_clamp_mm: "32.0",
        })
        const handlebar = createPart(2, "Handlebar", "handlebar", {})

        const result = evaluatePartCompatibility(
            lever,
            createPartSlot("shift_brake_lever"),
            {handlebar},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // タイヤの対応リム内幅にホイールのリム内幅が収まれば適合
    it("リム内幅がタイヤの対応範囲内なら適合する", () => {
        // リム内幅21mmのホイールと19〜25mm対応タイヤ
        const wheel = createPart(1, "Wheel", "wheel", {rim_inner_width_mm: "21"})
        const tire = createPart(2, "Tire", "tire", {
            min_rim_inner_width_mm: "19",
            max_rim_inner_width_mm: "25",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons.join("、")).toContain(
            "リム内幅21mmは対応リム内幅19〜25mmの範囲内です",
        )
    })

    // 対応範囲の内訳は単位を重ねない
    it("対応リム内幅の内訳に単位を重ねない", () => {
        // 21mmのホイールと19〜25mm対応タイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_inner_width_mm: "21",
        })
        const tire = createPart(2, "Tire", "tire", {
            min_rim_inner_width_mm: "19",
            max_rim_inner_width_mm: "25",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        // 範囲側の内訳は整形済みの値をそのまま示す
        expect(result?.counterparts[0]?.details[1]?.specificationKey)
            .toBeUndefined()
        expect(result?.counterparts[0]?.details[1]?.selectedValue)
            .toBe("19〜25mm")
    })


    // 対応範囲の下限・上限ちょうどは適合（境界値）
    it.each([
        // 下限ちょうどと上限ちょうどのリム内幅
        ["19", "compatible"],
        ["25", "compatible"],
    ])(
        "リム内幅が%smmなら%sにする",
        (rimInnerWidth, expectedStatus) => {
            // 19〜25mm対応タイヤと境界値のホイール
            const wheel = createPart(1, "Wheel", "wheel", {
                rim_inner_width_mm: rimInnerWidth,
            })
            const tire = createPart(2, "Tire", "tire", {
                min_rim_inner_width_mm: "19",
                max_rim_inner_width_mm: "25",
            })

            const result = evaluatePartCompatibility(
                wheel,
                createPartSlot("wheel"),
                {"tire:front": tire},
            )

            expect(result?.status).toBe(expectedStatus)
        },
    )

    // 対応範囲の外側は推奨外として注意表示する
    it.each([
        // 下限未満と上限超過のリム内幅
        ["18", "advisory"],
        ["26", "advisory"],
        ["40", "advisory"],
    ])(
        "リム内幅が%smmなら%sにする",
        (rimInnerWidth, expectedStatus) => {
            // 19〜25mm対応タイヤと範囲外のホイール
            const wheel = createPart(1, "Wheel", "wheel", {
                rim_inner_width_mm: rimInnerWidth,
            })
            const tire = createPart(2, "Tire", "tire", {
                min_rim_inner_width_mm: "19",
                max_rim_inner_width_mm: "25",
            })

            const result = evaluatePartCompatibility(
                wheel,
                createPartSlot("wheel"),
                {"tire:front": tire},
            )

            expect(result?.status).toBe(expectedStatus)
            // 範囲外であることを示す理由と、選択を止めないことを確認する
            expect(result?.reasons.join("、")).toContain("推奨範囲外")
            expect(result?.selectionBlocked).toBe(false)
        },
    )

    // 許容差0.5mmの内側は適合、超えると注意・要確認（advisory）
    it.each([
        // 上限+0.5mmちょうどと、それを超える値
        ["25.5", "compatible"],
        ["25.6", "advisory"],
    ])(
        "リム内幅が%smmなら%sにする",
        (rimInnerWidth, expectedStatus) => {
            // 19〜25mm対応タイヤと許容差の境界となるホイール
            const wheel = createPart(1, "Wheel", "wheel", {
                rim_inner_width_mm: rimInnerWidth,
            })
            const tire = createPart(2, "Tire", "tire", {
                min_rim_inner_width_mm: "19",
                max_rim_inner_width_mm: "25",
            })

            const result = evaluatePartCompatibility(
                wheel,
                createPartSlot("wheel"),
                {"tire:front": tire},
            )

            expect(result?.status).toBe(expectedStatus)
            // 許容差の内側なら理由に許容差を示す
            expect(result?.reasons.join("、")).toContain(
                rimInnerWidth === "25.5" ? "許容差0.5mm以内" : "推奨範囲外",
            )
        },
    )

    // 許容差は下限側にも適用する
    it.each([
        // 下限-0.5mmちょうどと、それを超える値
        ["18.5", "compatible"],
        ["18.4", "advisory"],
    ])(
        "リム内幅が%smmなら%sにする",
        (rimInnerWidth, expectedStatus) => {
            // 19〜25mm対応タイヤと下限側の境界となるホイール
            const wheel = createPart(1, "Wheel", "wheel", {
                rim_inner_width_mm: rimInnerWidth,
            })
            const tire = createPart(2, "Tire", "tire", {
                min_rim_inner_width_mm: "19",
                max_rim_inner_width_mm: "25",
            })

            const result = evaluatePartCompatibility(
                wheel,
                createPartSlot("wheel"),
                {"tire:front": tire},
            )

            expect(result?.status).toBe(expectedStatus)
        },
    )

    // フックレスリムには許容差を適用せず推奨外にする
    it("フックレスリムは許容差を適用せず推奨外にする", () => {
        // リム内幅25.5mmのフックレスホイールと19〜25mm対応タイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_inner_width_mm: "25.5",
            rim_tire_interface: "hookless",
        })
        const tire = createPart(2, "Tire", "tire", {
            min_rim_inner_width_mm: "19",
            max_rim_inner_width_mm: "25",
            tire_bead: "tubeless",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("advisory")
        expect(result?.selectionBlocked).toBe(false)
    })

    // ベアリングキットはフレーム規格を持たないため判定しない
    it("ベアリングキットとフレームはBB規格を判定しない", () => {
        // BB規格を持つフレーム
        const frame = createPart(1, "Frame", "frame", {bb_standard: "bsa"})
        // BB規格を持たないベアリングキット
        const kit = createPart(2, "Bearing Kit", "bottom_bracket", {
            bb_type: "bearing_kit",
            crank_spindle: "campagnolo_ultra_torque",
        })

        const result = evaluatePartCompatibility(
            kit,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        // BB規格の比較結果は無く、他の規格の判定だけが残る
        expect(result?.reasons.join("、") ?? "").not.toContain("BB規格")
    })

    // パッド形状が異なるキャリパーとパッドは非互換
    it("L04系のキャリパーとL03系のパッドは非互換にする", () => {
        // L04系のキャリパーとL03系のパッド
        const caliper = createPart(1, "Caliper", "brake_caliper", {
            pad_family: "shimano_flat_mount_l04",
        })
        const pad = createPart(2, "Pad", "brake_pad", {
            pad_family: "shimano_flat_mount_l03",
        })

        const result = evaluatePartCompatibility(
            pad,
            createPartSlot("brake_pad"),
            {"brake_caliper:front": caliper},
        )

        expect(result?.status).toBe("incompatible")
    })

    // パッド形状が同じキャリパーとパッドは適合
    it("L03系同士のキャリパーとパッドは適合する", () => {
        // L03系のキャリパーとパッド
        const caliper = createPart(1, "Caliper", "brake_caliper", {
            pad_family: "shimano_flat_mount_l03",
        })
        const pad = createPart(2, "Pad", "brake_pad", {
            pad_family: "shimano_flat_mount_l03",
        })

        const result = evaluatePartCompatibility(
            pad,
            createPartSlot("brake_pad"),
            {"brake_caliper:front": caliper},
        )

        expect(result?.status).toBe("compatible")
    })


    // 未確認と推奨外が同時にある場合は未確認を優先する
    it("未確認と推奨外が同時にある場合は未確認にする", () => {
        // ホイール径が一致し、リム内幅が推奨範囲外になるタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            wheel_diameter: "700C",
            rim_inner_width_mm: "25",
        })
        const tire = createPart(2, "Tire", "tire", {
            min_rim_inner_width_mm: "13",
            max_rim_inner_width_mm: "21",
            tire_bead: "tubeless",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        // タイヤのホイール径が未登録のため未確認を優先する
        expect(result?.status).toBe("unknown")
    })


    // 標準コックピットを受け付けるオープン規格のフレームは、規格未登録の一体型ハンドルを未確認にしない
    it("オープン規格のフレームと規格未登録の一体型ハンドルは未確認にしない", () => {
        // 丸型コラムのオープン規格(fsa_acr)のフレーム
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "fsa_acr",
            cockpit_connection: "either",
            steerer_standard: "tapered_1_1_8_1_5",
        })
        // ステムを占有する一体型ハンドル(接続規格は未登録)
        const handlebar = createPart(2, "Handlebar", "handlebar", {
            steerer_clamp_mm: "28.6",
        }, ["stem"])

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        // コックピット規格ではなくコラム径の判定だけを行い、未確認にしない
        expect(result?.status).not.toBe("unknown")
    })


    // フックレスリムはチューブレス専用のため、チューブを選べない
    it("フックレスホイールとチューブは非互換にする", () => {
        // フックレスリムのホイールとチューブ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_tire_interface: "hookless",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "700C",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"wheel": wheel, "tire:front": createPart(3, "Tire", "tire", {
                wheel_diameter: "700C",
                tire_width_mm: "28",
            })},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons.join("、")).toContain("チューブレス専用")
    })

    // コックピットシステムの適合は一致した値を内訳に残す
    it("コックピットシステムの適合は一致した値を内訳に残す", () => {
        // システムタグが交差するオープン規格のフレームと一体型ハンドル
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "fsa_acr",
            cockpit_system: "standard_1_1_8,fsa_acr",
        })
        const handlebar = createPart(
            2,
            "Handlebar",
            "handlebar",
            {
                cockpit_interface: "deda_dcr",
                cockpit_system: "fsa_acr,deda_dcr",
            },
            ["stem"],
        )

        const result = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {frame},
        )

        // 一致したシステムタグを値つきで返す
        const systemDetail = result?.counterparts
            .flatMap((counterpart) => counterpart.details)
            .find((detail) => detail.specificationKey === "cockpit_system")
        // 候補側（ハンドル）の値と選択済み側（フレーム）の値を取り違えない
        expect(systemDetail?.candidateValue).toBe("fsa_acr,deda_dcr")
        expect(systemDetail?.selectedValue).toBe("standard_1_1_8,fsa_acr")
    })


    // タイヤとチューブの適合はタイヤ幅の内訳を残す
    it("タイヤとチューブの適合はタイヤ幅の内訳を残す", () => {
        // タイヤとチューブのサイズが合う組み合わせ
        const tire = createPart(1, "Tire", "tire", {
            wheel_diameter: "700C",
            tire_width_mm: "28",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "700C",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"tire:front": tire},
        )

        // タイヤ幅の内訳を値つきで返す
        const widthDetail = result?.counterparts
            .flatMap((counterpart) => counterpart.details)
            .find((detail) => detail.specificationKey === "tire_width_mm")
        expect(widthDetail?.candidateValue).toContain("25")
    })


    // フックありリムはチューブを選べる
    it("フックありホイールとチューブは判定しない", () => {
        // フックありリムのホイールとチューブ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_tire_interface: "hooked",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "700C",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"wheel": wheel},
        )

        // フックありではチューブを妨げない
        expect(result?.status).not.toBe("incompatible")
    })


    // チューブとタイヤのホイール径が違う場合は径の内訳を返す
    it("チューブとタイヤのホイール径が違う場合は径の内訳を返す", () => {
        // 650Bのチューブと700Cのタイヤ
        const tire = createPart(1, "Tire", "tire", {
            wheel_diameter: "700C",
            tire_width_mm: "28",
        })
        const tube = createPart(2, "Tube", "inner_tube", {
            wheel_diameter: "650B",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })

        const result = evaluatePartCompatibility(
            tube,
            createPartSlot("inner_tube", "front"),
            {"tire:front": tire},
        )

        // 幅ではなくホイール径の不一致として示す
        const detail = result?.counterparts
            .flatMap((counterpart) => counterpart.details)
            .find((item) => item.label === "ホイール径")
        expect(detail?.specificationKey).toBe("wheel_diameter")
        expect(detail?.candidateValue).toBe("650B")
        expect(detail?.selectedValue).toBe("700C")
    })

    // リム内幅が未登録なら判定しない
    it("リム内幅が片側だけ未登録なら判定しない", () => {
        // リム内幅を持たないホイールと19〜25mm対応タイヤ
        const wheel = createPart(1, "Wheel", "wheel", {})
        const tire = createPart(2, "Tire", "tire", {
            min_rim_inner_width_mm: "19",
            max_rim_inner_width_mm: "25",
        })

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // 対応リム内幅が未登録なら判定しない
    it("対応リム内幅が未登録なら判定しない", () => {
        // リム内幅21mmのホイールと対応範囲を持たないタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {rim_inner_width_mm: "21"})
        const tire = createPart(2, "Tire", "tire", {})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })

    // 数値規格が数値でない場合は未確認
    it("BBシェル幅が数値でない場合は未確認にする", () => {
        // 68mmのフレームと「68mm」表記のBB
        const frame = createPart(1, "Frame", "frame", {bb_shell_width_mm: "68"})
        const bottomBracket = createPart(2, "BB", "bottom_bracket", {
            bb_shell_width_mm: "68mm",
        })

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        expect(result?.status).toBe("unknown")
    })

    // リム内幅と対応範囲のどちらも未登録なら判定しない
    it("リム内幅と対応リム内幅のどちらも未登録なら判定しない", () => {
        // リム内幅の規格を持たないホイールとタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {})
        const tire = createPart(2, "Tire", "tire", {})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        expect(result).toBeNull()
    })

    // フックレスリムとチューブタイヤは装着できない
    // 非互換の内訳は、候補側と選択済み側を取り違えない
    it("非互換の内訳で候補と選択済みの値を取り違えない", () => {
        // チューブタイヤを候補にしたときのフックレスリム
        const wheel = createPart(1, "Wheel A", "wheel", {
            rim_tire_interface: "hookless",
        })
        const tire = createPart(2, "Tire B", "tire", {tire_bead: "tube_type"})

        const result = evaluatePartCompatibility(
            tire,
            createPartSlot("tire", "front"),
            {wheel: wheel},
        )

        // 2つ目の内訳はタイヤ側の値を候補として示す
        expect(result?.counterparts[0]?.details[1]?.label).toBe("タイヤのビード")
        expect(result?.counterparts[0]?.details[1]?.candidateValue)
            .toBe("tube_type")
        expect(result?.counterparts[0]?.details[1]?.selectedValue).toBeUndefined()
    })


    it("フックレスリムとチューブタイヤは非互換にする", () => {
        // フックレスリムのホイールとチューブタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_tire_interface: "hookless",
        })
        const tire = createPart(2, "Tire", "tire", {tire_bead: "tube_type"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons).toContain(
            "フックレスリムにチューブタイヤは装着できません",
        )
        expect(result?.counterparts[0]?.details?.map((detail) => detail.label))
            .toEqual(["リムのタイヤ対応", "タイヤのビード"])
    })

    // フックレスリムでもチューブレスタイヤは判定しない
    it("フックレスリムとチューブレスタイヤは判定しない", () => {
        // フックレスリムのホイールとチューブレスタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_tire_interface: "hookless",
        })
        const tire = createPart(2, "Tire", "tire", {tire_bead: "tubeless"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        // 装着できる組み合わせのため、この規格では判定しない
        expect(result).toBeNull()
    })

    // フックありリムならチューブタイヤも判定しない
    it("フックありリムとチューブタイヤは判定しない", () => {
        // フックありリムのホイールとチューブタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_tire_interface: "hooked",
        })
        const tire = createPart(2, "Tire", "tire", {tire_bead: "tube_type"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        // 装着できる組み合わせのため、この規格では判定しない
        expect(result).toBeNull()
    })

    // フックレスリムはチューブラータイヤも装着できない
    it("フックレスリムとチューブラータイヤは非互換にする", () => {
        // フックレスリムのホイールとチューブラータイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_tire_interface: "hookless",
        })
        const tire = createPart(2, "Tire", "tire", {tire_bead: "tubular"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("incompatible")
    })

    // リムのタイヤ対応が未登録なら未確認
    it("リムのタイヤ対応が未登録なら未確認にする", () => {
        // リム対応規格を持たないホイールとチューブタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {})
        const tire = createPart(2, "Tire", "tire", {tire_bead: "tube_type"})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons).toContain("リムのタイヤ対応が未確認です")
    })

    // タイヤのビードが未登録なら未確認
    it("タイヤのビードが未登録なら未確認にする", () => {
        // フックレスリムのホイールとビード規格を持たないタイヤ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_tire_interface: "hookless",
        })
        const tire = createPart(2, "Tire", "tire", {})

        const result = evaluatePartCompatibility(
            wheel,
            createPartSlot("wheel"),
            {"tire:front": tire},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons).toContain("タイヤのビードが未確認です")
    })

    // 候補と選択済みが逆でもリム内幅とタイヤビードを判定する
    it("候補と選択済みが逆でもリム内幅とタイヤビードを判定する", () => {
        // 範囲内のリム内幅とフックレス×チューブタイヤの組み合わせ
        const wheel = createPart(1, "Wheel", "wheel", {
            rim_inner_width_mm: "21",
            rim_tire_interface: "hookless",
        })
        const tire = createPart(2, "Tire", "tire", {
            min_rim_inner_width_mm: "19",
            max_rim_inner_width_mm: "25",
            tire_bead: "tube_type",
        })

        // タイヤを候補、ホイールを選択済みにして判定
        const result = evaluatePartCompatibility(
            tire,
            createPartSlot("tire", "front"),
            {wheel},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.reasons).toContain(
            "フックレスリムにチューブタイヤは装着できません",
        )
        expect(result?.reasons.join("、")).toContain("範囲内です")
    })

    // シートチューブ長とポスト最小挿入長が同じなら適合（境界値）
    it("シートチューブ長とポスト最小挿入長が同じなら適合する", () => {
        // シートチューブ長150mmのフレームと最小挿入長150mmのポスト
        const frame = createPart(1, "Frame", "frame", {
            seat_tube_depth_mm: "150",
        })
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            seatpost_min_insert_mm: "150",
        })

        const result = evaluatePartCompatibility(
            seatpost,
            createPartSlot("seatpost"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.reasons).toContain("シートチューブ長が適合します")
    })

    // 上限と実値が別の規格なら、内訳を分けて示す
    it("シートチューブ長とポスト最小挿入長の内訳を分けて示す", () => {
        // シートチューブ長120mmのフレームと最小挿入長150mmのポスト
        const frame = createPart(1, "Frame", "frame", {seat_tube_depth_mm: "120"})
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            seatpost_min_insert_mm: "150",
        })

        const result = evaluatePartCompatibility(
            seatpost,
            createPartSlot("seatpost"),
            {frame},
        )

        // 内訳はシートチューブ長とポスト最小挿入長の2件
        expect(result?.counterparts[0]?.details.map((detail) => detail.label))
            .toEqual(["シートチューブ長", "ポスト最小挿入長"])
        // それぞれのキーで値を示す
        expect(result?.counterparts[0]?.details.map((detail) =>
            detail.specificationKey)).toEqual([
            "seat_tube_depth_mm",
            "seatpost_min_insert_mm",
        ])
        // 候補はポスト、選択済みはフレームなので、値を取り違えない
        expect(result?.counterparts[0]?.details[0]?.selectedValue).toBe("120")
        expect(result?.counterparts[0]?.details[0]?.candidateValue).toBeUndefined()
        expect(result?.counterparts[0]?.details[1]?.candidateValue).toBe("150")
        expect(result?.counterparts[0]?.details[1]?.selectedValue).toBeUndefined()
    })

    // ポスト最小挿入長がシートチューブ長を超える場合は非互換
    it("ポスト最小挿入長がシートチューブ長を超える場合は非互換にする", () => {
        // シートチューブ長120mmのフレームと最小挿入長150mmのポスト
        const frame = createPart(1, "Frame", "frame", {
            seat_tube_depth_mm: "120",
        })
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            seatpost_min_insert_mm: "150",
        })

        const result = evaluatePartCompatibility(
            seatpost,
            createPartSlot("seatpost"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
        // どちらが大きいかを読み違えない文言にする
        expect(result?.reasons.join("、")).toContain(
            "ポスト最小挿入長150mmがシートチューブ長120mmを超えています",
        )
    })

    // フレームのシートチューブ長が未登録なら判定しない（任意規格のため）
    it("シートチューブ長が未登録なら判定しない", () => {
        // シートチューブ長を持たないフレームと最小挿入長150mmのポスト
        const frame = createPart(1, "Frame", "frame", {})
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            seatpost_min_insert_mm: "150",
        })

        const result = evaluatePartCompatibility(
            seatpost,
            createPartSlot("seatpost"),
            {frame},
        )

        expect(result).toBeNull()
    })

    // ポスト最小挿入長が未登録なら判定しない
    it("ポスト最小挿入長が未登録なら判定しない", () => {
        // シートチューブ長150mmのフレームと最小挿入長が未登録のポスト
        const frame = createPart(1, "Frame", "frame", {
            seat_tube_depth_mm: "150",
        })
        const seatpost = createPart(2, "Seatpost", "seatpost", {})

        const result = evaluatePartCompatibility(
            seatpost,
            createPartSlot("seatpost"),
            {frame},
        )

        // 登録漏れのため判定しない
        expect(result).toBeNull()
    })
})

// 上限と実値が別規格の内訳は、比較の向きを変えても値を取り違えない
describe("上限ルールの内訳（逆方向）", () => {
    // フレームが候補、シートポストが選択済みでも左右を取り違えない
    it("フレームとシートポストの内訳を逆方向でも取り違えない", () => {
        // シートチューブ長120mmのフレーム候補と最小挿入長150mmのポスト
        const frame = createPart(1, "Frame", "frame", {seat_tube_depth_mm: "120"})
        const seatpost = createPart(2, "Seatpost", "seatpost", {
            seatpost_min_insert_mm: "150",
        })

        const result = evaluatePartCompatibility(
            frame,
            createPartSlot("frame"),
            {seatpost},
        )

        // シートチューブ長は候補、最小挿入長は選択済みの値として示す
        expect(result?.counterparts[0]?.details[0]?.candidateValue).toBe("120")
        expect(result?.counterparts[0]?.details[0]?.selectedValue).toBeUndefined()
        expect(result?.counterparts[0]?.details[1]?.candidateValue).toBeUndefined()
        expect(result?.counterparts[0]?.details[1]?.selectedValue).toBe("150")
    })
})

// 上限と実値が別の規格でも、実値側の名前が無ければ内訳を1件にまとめる
describe("上限ルールの内訳", () => {
    // フレームとローターの内訳は1件にまとめ、両側の値を残す
    it("フレームとローターの内訳を1件にまとめる", () => {
        // 上限160mmのフレームと180mmローター
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_mm: "160",
        })
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        // 内訳は1件で、候補と選択済みの両方の値を残す
        expect(result?.counterparts[0]?.details).toHaveLength(1)
        expect(result?.counterparts[0]?.details[0]?.candidateValue).toBe("180")
        expect(result?.counterparts[0]?.details[0]?.selectedValue).toBe("160")
    })

    // フレームが候補、ローターが選択済みでも値を取り違えない
    it("フレームとローターの内訳を逆方向でも取り違えない", () => {
        // 上限160mmのフレーム候補と180mmローター
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_mm: "160",
        })
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        const result = evaluatePartCompatibility(
            frame,
            createPartSlot("frame"),
            {"disc_rotor:front": rotor},
        )

        expect(result?.counterparts[0]?.details).toHaveLength(1)
        expect(result?.counterparts[0]?.details[0]?.candidateValue).toBe("160")
        expect(result?.counterparts[0]?.details[0]?.selectedValue).toBe("180")
    })

    // フレームに上限がありローター径が未登録なら未確認にする
    it("ローター径が未登録なら未確認にする", () => {
        // 上限160mmのフレームと径が未登録のローター
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_mm: "160",
        })
        const rotor = createPart(2, "Rotor", "disc_rotor", {})

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("直付け対応ローター径")
    })

    // キャリパーとローターの内訳も1件にまとめる
    it("キャリパーとローターの内訳を1件にまとめる", () => {
        // 上限160mmのキャリパーと180mmローター
        const caliper = createPart(1, "Caliper", "brake_caliper", {
            max_rotor_diameter_mm: "160",
        })
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {"brake_caliper:front": caliper},
        )

        expect(result?.counterparts[0]?.details).toHaveLength(1)
        expect(result?.counterparts[0]?.details[0]?.candidateValue).toBe("180")
        expect(result?.counterparts[0]?.details[0]?.selectedValue).toBe("160")
    })
})


// フレームのコックピットバッジを確認
describe("getFrameCockpitBadge", () => {
    // 付属は規格名を併記し、標準付属か専用付属かを区別
    it("付属は規格名を併記したバッジを返す", () => {
        // 専用規格と標準規格の付属コックピットを持つフレーム
        const proprietaryFrame = createPart(1, "Frame", "frame", {
            cockpit_interface: "canyon_cp0018",
            cockpit_connection: "integrated_only",
        }, ["handlebar", "stem"])
        const standardFrame = createPart(2, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            cockpit_connection: "integrated_only",
        }, ["handlebar"])

        expect(getFrameCockpitBadge(proprietaryFrame)?.label).toBe(
            "コックピット付属（Canyon CP0018専用）",
        )
        expect(getFrameCockpitBadge(standardFrame)?.label).toBe(
            "コックピット付属（1-1/8標準コラム）",
        )
    })

    // ハンドル未占有で専用規格は、規格名だけを表示
    it("専用規格は規格名のバッジを返す", () => {
        // 専用規格でハンドル未占有のフレーム
        const frame = createPart(1, "Frame", "frame", {
            cockpit_interface: "cervelo_s5_hb19",
            cockpit_connection: "either",
        })

        expect(getFrameCockpitBadge(frame)?.label).toBe("Cervélo S5 HB19専用")
    })

    // サードパーティ製コックピットが装着できる規格は、具体名を表示
    it("オープン規格は規格名のバッジを返す", () => {
        // 丸型とD字のオープン規格フレーム
        const roundSteererFrame = createPart(1, "Frame", "frame", {
            cockpit_interface: "fsa_acr",
            cockpit_connection: "either",
        })
        const dShapedFrame = createPart(2, "Frame", "frame", {
            cockpit_interface: "pinarello_ticr",
            cockpit_connection: "either",
        })

        expect(getFrameCockpitBadge(roundSteererFrame)?.label).toBe("FSA ACR対応")
        expect(getFrameCockpitBadge(dShapedFrame)?.label).toBe("Pinarello TiCR対応")
    })

    // 標準規格は 1-1/8 標準コラム。規格が無ければ null
    it("標準規格は標準コラム、規格なしは null を返す", () => {
        // 標準規格のフレームと規格未登録のフレーム
        const standardFrame = createPart(1, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
        })
        const unknownFrame = createPart(2, "Frame", "frame", {})

        expect(getFrameCockpitBadge(standardFrame)?.label).toBe("1-1/8標準コラム")
        expect(getFrameCockpitBadge(unknownFrame)).toBeNull()
    })
})

// フレームの重量がフロントフォークを含むことを示すバッジを確認
describe("getFrameWeightBadge", () => {
    // 重量の範囲がフレーム＋フロントフォークのときだけバッジを出す
    it("フレーム＋フロントフォークのフレームはバッジを返す", () => {
        // フレーム＋フォークの重量範囲を持つフレーム
        const frameset = createPart(1, "Frameset", "frame", {
            weight_scope: "frame_and_fork",
        })

        expect(getFrameWeightBadge(frameset)?.label).toBe("フォーク込み")
    })

    // 非公式・別条件の値は、公式の値と混ざらないよう「参考値」と併記
    it("参考値のフレームは参考値つきのバッジを返す", () => {
        // 参考値の重量を持つフレーム
        const referenceFrameset = createPart(2, "Frameset", "frame", {
            weight_scope: "frame_and_fork",
            weight_source: "reference",
        })

        expect(getFrameWeightBadge(referenceFrameset)?.label).toBe(
            "フォーク込み・参考値",
        )
    })

    // 範囲が未登録のフレームと、フレーム以外にはバッジを出さない
    it("範囲が未登録のフレームとフレーム以外は null を返す", () => {
        // 範囲未登録のフレームとフレーム以外のパーツ
        const unknownFrame = createPart(1, "Frame", "frame", {})
        const wheel = createPart(2, "Wheel", "wheel", {
            weight_scope: "frame_and_fork",
        })

        expect(getFrameWeightBadge(unknownFrame)).toBeNull()
        expect(getFrameWeightBadge(wheel)).toBeNull()
    })
})

// 完成重量が何の足し算かを示す内訳を確認
describe("getWeightBreakdown", () => {
    // フレーム＋フロントフォークの内訳を、単位つきで並べて返す
    it("フレームとフロントフォークの内訳を返す", () => {
        // フレームとフォークの重量内訳を持つフレーム
        const frameset = createPart(1, "Frameset", "frame", {
            weight_scope: "frame_and_fork",
            frame_weight_g: "755",
            fork_weight_g: "378",
        })

        expect(getWeightBreakdown(frameset)).toBe("755g + 378g")
    })

    // 内訳が未登録、または重量の範囲が違う場合は null を返す
    it("内訳が未登録なら null を返す", () => {
        // 内訳未登録と範囲違いのフレーム
        const missingBreakdown = createPart(1, "Frameset", "frame", {
            weight_scope: "frame_and_fork",
        })
        const frameOnly = createPart(2, "Frame", "frame", {
            frame_weight_g: "755",
            fork_weight_g: "378",
        })

        expect(getWeightBreakdown(missingBreakdown)).toBeNull()
        expect(getWeightBreakdown(frameOnly)).toBeNull()
    })
    // 合計の内訳を返し、加算・除外の区分を保つ
    it("合計の内訳を返す", () => {
        // 付属品とカテゴリーなし付属品を持つフレーム
        const frame: Part = {
            ...createPart(1, "Frame", "frame", {}),
            price: 1000,
            weight: 800,
            includedItems: [
                {
                    name: "ハンドル",
                    quantity: 2,
                    categoryKey: "handlebar",
                    weight: 200,
                    price: 500,
                },
                {
                    name: "クリート",
                    quantity: 1,
                    categoryKey: null,
                    weight: 50,
                },
            ],
        }
        // 構成品を同梱するグループセット
        const groupset: Part = {
            ...createPart(2, "Groupset", "groupset", {}),
            price: 2000,
            weight: 2500,
            includedItems: [{
                name: "RD",
                quantity: 1,
                categoryKey: "rear_derailleur",
                weight: 200,
                price: 1000,
                isSetComponent: true,
            }],
        }
        const breakdown = getTotalsBreakdown({frame, groupset})

        expect(breakdown.basePrice).toBe(3000)
        expect(breakdown.baseWeight).toBe(3300)
        expect(breakdown.totalPrice).toBe(3000)
        expect(breakdown.totalWeight).toBe(3700)
        expect(breakdown.includedItems).toEqual([{
            name: "ハンドル",
            quantity: 2,
            unitWeight: 200,
            totalWeight: 400,
            unitPrice: 500,
            totalPrice: 1000,
            sourcePartName: "Frame",
            categoryKey: "handlebar",
            isSetComponent: false,
        }])
        expect(breakdown.setComponents).toEqual([{
            name: "RD",
            quantity: 1,
            unitWeight: 200,
            totalWeight: 200,
            unitPrice: 1000,
            totalPrice: 1000,
            sourcePartName: "Groupset",
            categoryKey: "rear_derailleur",
            isSetComponent: true,
        }])
        expect(breakdown.excludedItems[0]).toMatchObject({
            name: "クリート",
            quantity: 1,
            totalWeight: 50,
            totalPrice: null,
            categoryKey: null,
            isSetComponent: false,
        })
        expect(breakdown.referencePrices.map((item) => [
            item.name,
            item.totalPrice,
        ])).toEqual([["ハンドル", 1000], ["RD", 1000]])
    })



    // 機械式ブレーキは油種を持たないため、フルードの未確認を出さない
    it("機械式キャリパーではブレーキフルードを比較しない", () => {
        // 油圧レバーと機械式キャリパー
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            brake_actuation: "hydraulic",
            brake_fluid: "mineral_oil",
        })
        const caliper = createPart(2, "Caliper", "brake_caliper", {
            brake_actuation: "mechanical",
        })

        const result = evaluatePartCompatibility(
            caliper,
            createPartSlot("brake_caliper", "front"),
            {shift_brake_lever: lever},
        )

        // 方式の不一致だけを理由にし、油種の未確認は出さない
        expect(result?.reasons.join("、")).toContain("ブレーキ方式")
        expect(result?.reasons.join("、")).not.toContain("ブレーキフルード")
    })

    // 容量の実値が数値でない場合も未確認にする
    it("実値が数値でない容量は未確認にする", () => {
        // 最大42T表記のカセットと34T対応のリアディレイラー
        const rearDerailleur = createPart(1, "RD", "rear_derailleur", {
            max_sprocket_teeth: "34",
        })
        const cassette = createPart(2, "Cassette", "cassette", {
            max_sprocket_teeth: "42T",
        })

        const result = evaluatePartCompatibility(
            cassette,
            createPartSlot("cassette"),
            {rear_derailleur: rearDerailleur},
        )

        expect(result?.status).toBe("unknown")
    })

})

// フレームの対応ローター径を前後別・最小径で判定
describe("フレームの対応ローター径（前後別・最小径）", () => {
    // 追加した規格キーの表示名と値の単位
    it("前後別・最小径の規格名と値の単位を表示する", () => {
        expect(getSpecificationLabel("max_rotor_diameter_front_mm"))
            .toBe("対応ローター径（前輪）")
        expect(getSpecificationLabel("max_rotor_diameter_rear_mm"))
            .toBe("対応ローター径（後輪）")
        expect(getSpecificationLabel("min_rotor_diameter_front_mm"))
            .toBe("対応ローター径（最小・前輪）")
        expect(getSpecificationLabel("min_rotor_diameter_rear_mm"))
            .toBe("対応ローター径（最小・後輪）")
        expect(getSpecificationLabel("min_rotor_diameter_mm"))
            .toBe("対応ローター径（最小）")
        expect(getSpecificationValueLabel("max_rotor_diameter_front_mm", "180"))
            .toBe("180mm")
        expect(getSpecificationValueLabel("min_rotor_diameter_front_mm", "160"))
            .toBe("160mm")
    })

    // 前輪と後輪で上限が異なるフレームは、ローターの位置で判定を変える
    // 前後別の上限と単一値が両方ある場合は前後別を優先する
    it("前後別の上限を単一値より優先する", () => {
        // 単一値160・前輪180のフレーム
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_mm: "160",
            max_rotor_diameter_front_mm: "180",
        })
        // 180mmローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        // 前輪は前輪別の上限180まで許容する
        const frontResult = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )
        expect(frontResult?.status).toBe("compatible")

        // 後輪は単一値160が上限のため非互換
        const rearResult = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )
        expect(rearResult?.status).toBe("incompatible")
    })

    // 前後別の最小径と単一値が両方ある場合は前後別を優先する
    it("前後別の最小径を単一値より優先する", () => {
        // 単一の最小径150・前輪の最小径160のフレーム
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_mm: "180",
            min_rotor_diameter_mm: "150",
            min_rotor_diameter_front_mm: "160",
        })
        // 150mmローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "150",
        })

        // 前輪は前輪別の最小径160を下回るため非互換
        const frontResult = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )
        expect(frontResult?.status).toBe("incompatible")

        // 後輪は単一の最小径150以上なので適合
        const rearResult = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )
        expect(rearResult?.status).toBe("compatible")
    })

    // 最小径を下回る場合は「適合します」を理由に含めない
    it("最小径を下回る場合は適合の理由を含めない", () => {
        // 最大180・前輪の最小160のフレームに140mmローター
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_mm: "180",
            min_rotor_diameter_front_mm: "160",
        })
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "140",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        // 上限は満たすが最小径を下回るため、適合の理由は表示しない
        expect(result?.reasons.join("、")).not.toContain("適合します")
        expect(result?.reasons.join("、")).toContain("下回っています")
    })

    // 前後で最大径が異なるフレームは取付位置で上限を切り替える
    it("前輪180mm・後輪160mmのフレームを位置別に判定する", () => {
        // 前輪180mm・後輪160mmのフレーム
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_front_mm: "180",
            max_rotor_diameter_rear_mm: "160",
        })
        // 前輪180mmのローター
        const frontRotor = createPart(2, "Front Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        // 前輪スロットでの判定
        const frontResult = evaluatePartCompatibility(
            frontRotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(frontResult?.status).toBe("compatible")
        expect(frontResult?.counterparts[0]?.details[0]?.label)
            .toBe("対応ローター径（前輪）")
        expect(frontResult?.counterparts[0]?.details[0]?.specificationKey)
            .toBe("max_rotor_diameter_front_mm")

        // 後輪180mmのローター
        const rearRotor = createPart(3, "Rear Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        // 後輪スロットでの判定
        const rearResult = evaluatePartCompatibility(
            rearRotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )

        expect(rearResult?.status).toBe("incompatible")
        expect(rearResult?.selectionBlocked).toBe(true)
        expect(rearResult?.reasons.join("、")).toContain("後輪")
        expect(rearResult?.counterparts[0]?.details[0]?.label)
            .toBe("対応ローター径（後輪）")
        expect(rearResult?.counterparts[0]?.details[0]?.selectedValue).toBe("160")
    })

    // 最小径を下回るローターは非互換、最小径ちょうどは適合
    it("最小径160mmのフレームで140mmを非互換・160mmを適合にする", () => {
        // 最小160mmのフレーム
        const frame = createPart(1, "Frame", "frame", {
            min_rotor_diameter_mm: "160",
        })
        // 最小径を下回る140mmローター
        const smallerRotor = createPart(2, "Smaller Rotor", "disc_rotor", {
            rotor_diameter_mm: "140",
        })

        // 前輪スロットでの判定
        const smallerResult = evaluatePartCompatibility(
            smallerRotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(smallerResult?.status).toBe("incompatible")
        expect(smallerResult?.reasons.join("、")).toContain("下回っています")
        expect(smallerResult?.counterparts[0]?.details[0]?.label)
            .toBe("対応ローター径（最小）")

        // 最小径ちょうどの160mmローター
        const boundaryRotor = createPart(3, "Boundary Rotor", "disc_rotor", {
            rotor_diameter_mm: "160",
        })

        // 後輪スロットでも同じ最小径で判定
        const boundaryResult = evaluatePartCompatibility(
            boundaryRotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )

        expect(boundaryResult?.status).toBe("compatible")
    })

    // 前輪と後輪で最小径が異なるフレームは、ローターの位置で判定を変える
    it("前輪の最小径160mm・後輪の最小径140mmのフレームを位置別に判定する", () => {
        // 前輪160mm・後輪140mmの最小径を持つフレーム
        const frame = createPart(1, "Frame", "frame", {
            min_rotor_diameter_front_mm: "160",
            min_rotor_diameter_rear_mm: "140",
        })
        // 前輪の最小径を下回る140mmローター
        const frontRotor = createPart(2, "Front Rotor", "disc_rotor", {
            rotor_diameter_mm: "140",
        })

        // 前輪スロットでの判定
        const frontResult = evaluatePartCompatibility(
            frontRotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(frontResult?.status).toBe("incompatible")
        expect(frontResult?.reasons.join("、")).toContain("下回っています")
        expect(frontResult?.counterparts[0]?.details[0]?.label)
            .toBe("対応ローター径（最小・前輪）")

        // 後輪の最小径と同じ140mmローター
        const rearRotor = createPart(3, "Rear Rotor", "disc_rotor", {
            rotor_diameter_mm: "140",
        })

        // 後輪スロットでは最小径ちょうどのため適合
        const rearResult = evaluatePartCompatibility(
            rearRotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )

        expect(rearResult?.status).toBe("compatible")
        expect(rearResult?.counterparts[0]?.details[0]?.label)
            .toBe("対応ローター径（最小・後輪）")
    })

    // 前輪の最小径ちょうどのローターは適合（境界）
    it("前輪の最小径ちょうどのローターは適合する", () => {
        // 前輪160mm・後輪140mmの最小径を持つフレーム
        const frame = createPart(1, "Frame", "frame", {
            min_rotor_diameter_front_mm: "160",
            min_rotor_diameter_rear_mm: "140",
        })
        // 前輪の最小径ちょうどの160mmローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "160",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
    })

    // 前後別の最小径が未登録なら単一値で判定（後方互換）
    it("前後別の最小径が未登録なら単一値で判定する", () => {
        // 単一値160mmの最小径を持つフレーム
        const frame = createPart(1, "Frame", "frame", {
            min_rotor_diameter_mm: "160",
        })
        // 最小径を下回る140mmローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "140",
        })

        // 後輪スロットでの判定
        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.counterparts[0]?.details[0]?.label)
            .toBe("対応ローター径（最小）")
    })

    // 前輪の最小径だけを登録したフレームでは、後輪の最小径を判定しない
    it("前輪の最小径だけでは後輪を判定しない", () => {
        // 前輪の最小径160mmのみを持つフレーム
        const frame = createPart(1, "Frame", "frame", {
            min_rotor_diameter_front_mm: "160",
        })
        // 140mmローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "140",
        })

        // 後輪スロットでの判定
        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )

        expect(result).toBeNull()
    })

    // 前後別の上限が未登録なら単一値で判定（後方互換）
    it("前後別の上限が未登録なら単一値で判定する", () => {
        // 単一値160mmのフレーム
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_mm: "160",
        })
        // 前輪160mmのローター
        const frontRotor = createPart(2, "Front Rotor", "disc_rotor", {
            rotor_diameter_mm: "160",
        })

        // 前輪スロットでの判定
        const frontResult = evaluatePartCompatibility(
            frontRotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(frontResult?.status).toBe("compatible")

        // 後輪180mmのローター
        const rearRotor = createPart(3, "Rear Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        // 後輪スロットでの判定
        const rearResult = evaluatePartCompatibility(
            rearRotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )

        expect(rearResult?.status).toBe("incompatible")
    })

    // 前輪の上限だけを登録したフレームでは、後輪の上限を判定しない
    it("前輪の上限だけでは後輪を判定しない", () => {
        // 前輪上限160mmのみのフレーム
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_front_mm: "160",
        })
        // 後輪180mmのローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "rear"),
            {frame},
        )

        expect(result).toBeNull()
    })

    // 前後別も単一値も無ければ判定しない
    it("フレームにローター径の上限が無ければ判定しない", () => {
        // 上限が未登録のフレーム
        const frame = createPart(1, "Frame", "frame", {})
        // 180mmローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result).toBeNull()
    })

    // 上限が数値でない場合は未確認
    it("前輪の上限が数値でない場合は未確認にする", () => {
        // 前輪上限が数値でないフレーム
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_front_mm: "abc",
        })
        // 160mmローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "160",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result?.status).toBe("unknown")
        expect(result?.reasons.join("、")).toContain("対応ローター径（前輪）")
    })

    // 上限と最小径が両方ある場合は両方の内訳を出す
    it("上限と最小径が両方ある場合は両方の内訳を出す", () => {
        // 前輪180mm・最小160mmのフレーム
        const frame = createPart(1, "Frame", "frame", {
            max_rotor_diameter_front_mm: "180",
            min_rotor_diameter_mm: "160",
        })
        // 前輪180mmのローター
        const rotor = createPart(2, "Rotor", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        const result = evaluatePartCompatibility(
            rotor,
            createPartSlot("disc_rotor", "front"),
            {frame},
        )

        expect(result?.status).toBe("compatible")
        expect(result?.counterparts[0]?.details.map((detail) => detail.label))
            .toEqual(["対応ローター径（前輪）", "対応ローター径（最小）"])
    })

    // 交換可能コックピット付属フレームで別ハンドルを選んだときに重量を二重計上しないことを確認
    it("交換可能コックピット付属フレームでハンドル交換時は付属重量を加算しない", () => {
        const frame: Part = {
            ...createPart(1, "Replaceable Frame", "frame", {
                cockpit_replaceable: "true",
                cockpit_system: "deda_dcr",
            }),
            weight: 850,
            price: 600000,
            blockedCategoryKeys: ["handlebar", "stem"],
            includedItems: [
                {
                    name: "Included Aero Bar",
                    categoryKey: "handlebar",
                    quantity: 1,
                    weight: 398,
                    price: 80000,
                    isSetComponent: false,
                },
            ],
        } // 交換可能コックピット付属フレーム
        const replacementHandlebar: Part = {
            ...createPart(2, "Third Party Bar", "handlebar", {
                cockpit_system: "deda_dcr",
            }),
            weight: 300,
            price: 50000,
        } // 交換用ハンドル

        // ハンドル未選択時は付属ハンドル398gを含めて1,248g
        expect(getTotalsBreakdown({frame}).totalWeight).toBe(1248)
        // 交換用ハンドル300g選択時は付属ハンドル398gを除き1,150g
        expect(
            getTotalsBreakdown({frame, handlebar: replacementHandlebar}).totalWeight,
        ).toBe(1150)
    })

    // 交換可能コックピット付属フレームに一体型ハンドルを選んだとき付属ハンドルと付属ステム両方を除くことを確認
    it("交換可能コックピット付属フレームで一体型ハンドル選択時は付属ステム重量も加算しない", () => {
        const frame: Part = {
            ...createPart(1, "Replaceable Frame", "frame", {
                cockpit_replaceable: "true",
                cockpit_system: "deda_dcr",
            }),
            weight: 850,
            price: 600000,
            blockedCategoryKeys: ["handlebar", "stem"],
            includedItems: [
                {
                    name: "Included Bar",
                    categoryKey: "handlebar",
                    quantity: 1,
                    weight: 220,
                    price: 40000,
                    isSetComponent: false,
                },
                {
                    name: "Included Stem",
                    categoryKey: "stem",
                    quantity: 1,
                    weight: 150,
                    price: 20000,
                    isSetComponent: false,
                },
            ],
        } // ハンドルとステムが付属する交換可能フレーム
        const integratedBar: Part = {
            ...createPart(2, "Integrated Aero Bar", "handlebar", {
                cockpit_system: "deda_dcr",
            }),
            weight: 330,
            price: 90000,
            blockedCategoryKeys: ["stem"],
        } // ステム一体型ハンドル

        // 未交換時はフレーム850g + 付属ハンドル220g + 付属ステム150g = 1,220g
        expect(getTotalsBreakdown({frame}).totalWeight).toBe(1220)
        // 一体型ハンドル330gへ交換時は付属ハンドル・付属ステム両方除外され1,180g
        expect(
            getTotalsBreakdown({frame, handlebar: integratedBar}).totalWeight,
        ).toBe(1180)
    })

    // 交換可能な付属コックピットと標準1-1/8フレームで非一体型ハンドルを許可
    it("cockpit_replaceable=trueかつstandard_1_1_8フレームで非一体型ハンドルを許可", () => {
        const frame = createPart(
            1,
            "Replaceable Frame",
            "frame",
            {
                cockpit_interface: "standard_1_1_8",
                cockpit_replaceable: "true",
                cockpit_connection: "either",
                handlebar_clamp_mm: "31.8",
            },
            ["handlebar", "stem"],
        ) // 交換可能コックピット付属の標準フレーム
        const normalHandlebar = createPart(2, "Normal Bar", "handlebar", {
            handlebar_clamp_mm: "31.8",
        }) // 非一体型の汎用ハンドル
        const result = evaluatePartCompatibility(
            normalHandlebar,
            createPartSlot("handlebar"),
            {frame},
        ) // 適合判定結果

        expect(result?.status).toBe("compatible")
    })

    // 浮動小数点誤差（16.1 - 15.6 = 0.5000000000000018）でちょうど0.5mm許容差が適合になることを保証
    it("許容差境界の浮動小数点誤差で誤って注意や非互換にならない", () => {
        const lever = createPart(1, "Lever", "shift_brake_lever", {
            control_clamp_mm: "16.1",
        }) // レバーのクランプ径
        const handlebar = createPart(2, "Bar", "handlebar", {
            control_clamp_mm: "15.6",
        }) // ハンドルのクランプ径
        const equalityResult = evaluatePartCompatibility(
            handlebar,
            createPartSlot("handlebar"),
            {shift_brake_lever: lever},
        ) // 等値許容差の判定結果

        expect(equalityResult?.status).toBe("compatible")

        const wheel = createPart(3, "Wheel", "wheel", {
            rim_inner_width_mm: "15.6",
        }) // 下限境界のリム内幅
        const tire = createPart(4, "Tire", "tire", {
            min_rim_inner_width_mm: "16.1",
            max_rim_inner_width_mm: "21.0",
        }) // 最小推奨リム内幅16.1mmのタイヤ
        const rangeResult = evaluatePartCompatibility(
            tire,
            createPartSlot("tire"),
            {wheel},
        ) // 範囲許容差の判定結果

        expect(rangeResult?.status).toBe("compatible")
    })

    // カンマ区切り複数値が数値正規化・許容差・フックレス非互換ルールで正しく判定されることを保証
    it("カンマ区切りの複数規格値を数値正規化・許容差・フックレス非互換で正しく判定", () => {
        const handlebar = createPart(1, "Bar", "handlebar", {
            handlebar_clamp_mm: "31.80",
        }) // 小数末尾0付きのハンドルクランプ径
        const multiStem = createPart(2, "Multi Stem", "stem", {
            handlebar_clamp_mm: "26.0,31.8",
        }) // カンマ区切りで複数クランプ径を持つステム
        expect(
            evaluatePartCompatibility(
                multiStem,
                createPartSlot("stem"),
                {handlebar},
            )?.status,
        ).toBe("compatible")

        const multiCrank = createPart(3, "Multi Crank", "crankset", {
            chainline_mm: "43.5,45.0",
        }) // 複数チェーンライン対応クランク
        const fd = createPart(4, "FD", "front_derailleur", {
            chainline_mm: "46.5",
        }) // 許容差内で最小差1.5mmとなるフロントディレイラー
        expect(
            evaluatePartCompatibility(
                fd,
                createPartSlot("front_derailleur"),
                {crankset: multiCrank},
            )?.status,
        ).toBe("compatible")

        const hooklessWheel = createPart(5, "Hookless Wheel", "wheel", {
            rim_tire_interface: "hookless",
        }) // フックレスリムのホイール
        const dualBeadTire = createPart(6, "Dual Bead Tire", "tire", {
            tire_bead: "tube_type,tubeless_ready",
        }) // チューブレスレディ併用のタイヤ
        const incompatibleOnlyTire = createPart(7, "Incompatible Tire", "tire", {
            tire_bead: "tube_type,tubular",
        }) // 非互換ビードのみのタイヤ
        expect(
            evaluatePartCompatibility(
                dualBeadTire,
                createPartSlot("tire"),
                {wheel: hooklessWheel},
            ),
        ).toBeNull()
        expect(
            evaluatePartCompatibility(
                incompatibleOnlyTire,
                createPartSlot("tire"),
                {wheel: hooklessWheel},
            )?.status,
        ).toBe("incompatible")
    })

    // 数値規格の異常表記が適合扱いへ流れず未確認になることを保証
    it.each([
        " ",
        "0",
        "-1",
        "28.6mm",
        "28.6,31.8",
        "0x44",
        "1e2",
        "+68",
    ])("異常な数値規格値(%j)がフレーム・ステム・ローターの判定で適合にならない", (invalidValue) => {
        // タイヤ幅上限を持つフレームと異常値タイヤ
        const frameForTire = createPart(1, "Frame", "frame", {
            max_tire_width_mm: "120",
        })
        const invalidTire = createPart(2, "Invalid Tire", "tire", {
            tire_width_mm: invalidValue,
        })
        const tireResult = evaluatePartCompatibility(
            invalidTire,
            createPartSlot("tire", "front"),
            {frame: frameForTire},
        )

        expect(tireResult?.status).toBe("unknown")
        expect(tireResult?.status).not.toBe("compatible")

        // コラム径を持つフレームと異常値ステム
        const frameForStem = createPart(3, "Frame", "frame", {
            cockpit_interface: "standard_1_1_8",
            steerer_standard: "tapered_1_1_8_1_5",
        })
        const invalidStem = createPart(4, "Invalid Stem", "stem", {
            cockpit_interface: "standard_1_1_8",
            steerer_clamp_mm: invalidValue,
        })
        const stemResult = evaluatePartCompatibility(
            invalidStem,
            createPartSlot("stem"),
            {frame: frameForStem},
        )

        expect(stemResult?.status).toBe("unknown")
        expect(stemResult?.status).not.toBe("compatible")

        // 最大ローター径を持つフレームと異常値ローター
        const frameForRotor = createPart(5, "Frame", "frame", {
            max_rotor_diameter_mm: "180",
        })
        const invalidRotor = createPart(6, "Invalid Rotor", "disc_rotor", {
            rotor_diameter_mm: invalidValue,
        })
        const rotorResult = evaluatePartCompatibility(
            invalidRotor,
            createPartSlot("disc_rotor", "front"),
            {frame: frameForRotor},
        )

        expect(rotorResult?.status).toBe("unknown")
        expect(rotorResult?.status).not.toBe("compatible")
    })

    // 複数値対応の数値規格でも異常表記（空白・0以下・単位・16進・指数・符号）が適合にならないことを保証
    it.each([
        " ",
        "0",
        "-1",
        "28.6mm",
        "0x44",
        "1e2",
        "+68",
    ])("BBシェル幅とハンドルクランプ径の異常値(%j)が適合にならない", (invalidValue) => {
        // BBシェル幅の比較対象となるフレームとボトムブラケット
        const frame = createPart(1, "Frame", "frame", {
            bb_standard: "bsa",
            bb_shell_width_mm: "68",
        })
        const invalidBb = createPart(2, "Invalid BB", "bottom_bracket", {
            bb_standard: "bsa",
            bb_shell_width_mm: invalidValue,
        })
        const bbResult = evaluatePartCompatibility(
            invalidBb,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        expect(bbResult?.status).toBe("unknown")

        // ハンドルクランプ径の両側に同じ異常値が入っても適合へ倒さない
        const invalidBar = createPart(3, "Invalid Bar", "handlebar", {
            handlebar_clamp_mm: invalidValue,
        })
        const invalidStem = createPart(4, "Invalid Stem", "stem", {
            handlebar_clamp_mm: invalidValue,
        })
        const clampResult = evaluatePartCompatibility(
            invalidStem,
            createPartSlot("stem"),
            {handlebar: invalidBar},
        )

        expect(clampResult?.status).toBe("unknown")
    })

    // フレーム最大タイヤ幅の上限ちょうど(30mm)と1mm超過(31mm)の境界判定を保証
    it("フレーム最大タイヤ幅30mmに対して30mmタイヤは適合し31mmタイヤは非互換になる", () => {
        // 最大タイヤ幅30mmのフレーム
        const frame = createPart(1, "Frame 30", "frame", {
            max_tire_width_mm: "30",
        })
        // 上限ちょうどの30mmタイヤ
        const exactTire = createPart(2, "Tire 30", "tire", {
            tire_width_mm: "30",
        })
        // 上限を1mm超える31mmタイヤ
        const overTire = createPart(3, "Tire 31", "tire", {
            tire_width_mm: "31",
        })

        expect(
            evaluatePartCompatibility(
                exactTire,
                createPartSlot("tire", "front"),
                {frame},
            )?.status,
        ).toBe("compatible")
        expect(
            evaluatePartCompatibility(
                overTire,
                createPartSlot("tire", "front"),
                {frame},
            )?.status,
        ).toBe("incompatible")
    })

    // チューブ対応タイヤ幅の下限ちょうど(25mm)と上限ちょうど(32mm)の境界判定を保証
    it("チューブ対応幅25〜32mmに対して25mmと32mmは適合し24mmと33mmは非互換になる", () => {
        // 対応幅25〜32mmの700Cチューブ
        const tube = createPart(1, "Tube 25-32", "inner_tube", {
            wheel_diameter: "700C",
            min_tire_width_mm: "25",
            max_tire_width_mm: "32",
        })
        // 境界値ごとのタイヤ幅と期待する判定ステータス
        const cases: [string, "compatible" | "incompatible"][] = [
            ["24", "incompatible"],
            ["25", "compatible"],
            ["32", "compatible"],
            ["33", "incompatible"],
        ]

        for (const [width, expectedStatus] of cases) {
            // 検証対象のタイヤ
            const tire = createPart(10, `Tire ${width}`, "tire", {
                wheel_diameter: "700C",
                tire_width_mm: width,
            })
            const result = evaluatePartCompatibility(
                tire,
                createPartSlot("tire", "front"),
                {"inner_tube:front": tube},
            )

            expect(result?.status).toBe(expectedStatus)
        }
    })

    // フレーム最大ローター径の上限ちょうど(160mm)と超過(180mm)の境界判定を保証
    it("フレーム最大ローター径160mmに対して160mmローターは適合し180mmローターは非互換になる", () => {
        // 最大ローター径160mmのフレーム
        const frame = createPart(1, "Frame 160", "frame", {
            max_rotor_diameter_mm: "160",
        })
        // 上限ちょうどの160mmローター
        const exactRotor = createPart(2, "Rotor 160", "disc_rotor", {
            rotor_diameter_mm: "160",
        })
        // 上限を超える180mmローター
        const overRotor = createPart(3, "Rotor 180", "disc_rotor", {
            rotor_diameter_mm: "180",
        })

        expect(
            evaluatePartCompatibility(
                exactRotor,
                createPartSlot("disc_rotor", "front"),
                {frame},
            )?.status,
        ).toBe("compatible")
        expect(
            evaluatePartCompatibility(
                overRotor,
                createPartSlot("disc_rotor", "front"),
                {frame},
            )?.status,
        ).toBe("incompatible")
    })

    // 同一ペアで非互換と未確認が混在したとき非互換が優先されることを保証
    it("非互換と未確認が同時に生じたペアでは非互換ステータスを優先する", () => {
        // BB規格が非互換かつBBシェル幅が不正値（未確認）となるフレームとボトムブラケット
        const frame = createPart(1, "Frame BSA", "frame", {
            bb_standard: "bsa",
            bb_shell_width_mm: "68",
        })
        const bottomBracket = createPart(2, "BB Mixed", "bottom_bracket", {
            bb_standard: "bb86",
            bb_shell_width_mm: "68mm",
        })

        const result = evaluatePartCompatibility(
            bottomBracket,
            createPartSlot("bottom_bracket"),
            {frame},
        )

        expect(result?.status).toBe("incompatible")
        expect(result?.selectionBlocked).toBe(true)
        // 相手パーツ詳細には非互換と未確認の両方が含まれ、総合状態は非互換を優先
        const details = result?.counterparts[0]?.details ?? []
        expect(details.some((detail) => detail.status === "incompatible")).toBe(true)
        expect(details.some((detail) => detail.status === "unknown")).toBe(true)
    })
})
