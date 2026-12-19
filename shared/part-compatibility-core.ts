// 候補選択（画面）と保存APIで共通に使う規格判定
// Part（画面）とCompatibilityPart（API）の両方に合う最小入力で動く

// 規格が適合するかの判定（互換 | 推奨外 | 未確認 | 非互換）
export type CompatibilityStatus =
    | "compatible"
    | "advisory"
    | "unknown"
    | "incompatible"

// 規格判定に必要な最小限の入力
export type CompatibilityInput = {
    categoryKey?: string // パーツのカテゴリーキー
    blockedCategoryKeys?: string[] // 占有するカテゴリーのキー
    specifications?: Record<string, string> // 規格キーと値の対応
}

// 規格ごとの判定結果。画面で状態別にまとめて表示するために使う
export type CompatibilityDetail = {
    label: string // 規格名（例: フリーボディ）
    status: CompatibilityStatus // 対象規格の判定結果
    specificationKey?: string // 表示用ラベルへの変換に使う規格キー（省略可）
    candidateValue?: string // 候補側の規格値（省略可）
    selectedValue?: string // 選択済み側の規格値（省略可）
}

// 2パーツ間の判定結果
type PairCompatibilityResult = {
    status: CompatibilityStatus // パーツ同士の判定
    reasons: string[] // 判定結果の理由（画面・APIに表示する文章）
    incompatibleReasons?: string[] // 非互換の判定だけの理由
    details?: CompatibilityDetail[] // 比較結果の内訳
}

// 同じ規格値を求める組み合わせ
type EqualityRule = {
    categories: readonly [string, string] // 対象カテゴリーの組
    specificationKey: string // 比較する規格キー
    label: string // 表示名（規格）
    protectedCategory?: string // 維持するカテゴリーのキー
    protectedCategoryLabel?: string // 維持するカテゴリーの表示名
    toleranceMm?: number // 数値規格で許容する差（mm）
    beyondToleranceStatus?: "unknown" | "incompatible" // 許容差を超えたときの判定（未確認 | 非互換）
    numeric?: boolean // 数値として比較し、表記ゆれを吸収する
    missingBehavior?: "unknown" | "ignore" // 片側未登録時の扱い（未確認 | 判定しない）
    acceptance?: AcceptanceRule // 片方向の受入（ハブ側→カセット側）
}

// ハブ側がカセット側の値を受け入れる片方向の関係
// フリーボディ規格は、片方向だけ成立する組み合わせがある
type AcceptanceRule = {
    hubCategory: string // ハブ側（ドライバを備える）のカテゴリー
    cassetteCategory: string // カセット側（ドライバを要求する）のカテゴリー
    acceptedValues: Record<string, readonly string[]> // ハブ側の値→受け入れるカセット側の値
    note: string // 理由に添える条件（スペーサーの併用など）
}

// 値の表記が違っても同じ規格として扱う値の組（双方向の等価）
type EquivalentValueGroup = {
    specificationKey: string // 等価とみなす規格キー
    values: readonly string[] // 互いに同じ規格として扱う値
}

// 上限値を持つ側と実値を持つ側を比べる組み合わせ
// 歯数や径の容量は一致ではなく「上限以下か」で判定する
type LimitRule = {
    categories: readonly [string, string] // 対象カテゴリーの組
    limitCategory: string // 上限値を持つカテゴリー
    limitSpecificationKey: string // 上限値の規格キー
    actualSpecificationKey: string // 実値の規格キー
    label: string // 表示名（規格）
    actualLabel?: string // 実値側の表示名（省略時は実値）
    unit: string // 理由に添える値の単位（歯数はT、径はmm）
    optionalLimit?: boolean // 上限が未登録なら判定しない
    note?: string // 理由に添える条件（例: アダプター無し）
    missingBehavior?: "unknown" | "ignore" // 片側未登録時の扱い（未確認 | 判定しない）
}


// 片側未登録時の結果を作る（判定しない規格はnull、それ以外は未確認）
function createMissingResult(
    missingBehavior: "unknown" | "ignore" | undefined,
    label: string,
    createDetails: (status: CompatibilityStatus) => CompatibilityDetail[],
): PairCompatibilityResult | null {
    // 登録漏れで未確認を出さない規格は、判定そのものを行わない
    if (missingBehavior === "ignore") {
        return null
    }

    return {
        status: "unknown",
        reasons: [`${label}が未確認です`],
        details: createDetails("unknown"),
    }
}

// 実値が対応範囲に収まるかを比べる組み合わせ

// タイヤの対応リム内幅のように、片側が下限と上限を持つ範囲規格で使う
type RangeRule = {
    categories: readonly [string, string] // 対象カテゴリーの組
    rangeCategory: string // 対応範囲を持つカテゴリー
    minSpecificationKey: string // 対応範囲の下限
    maxSpecificationKey: string // 対応範囲の上限
    actualSpecificationKey: string // 実値の規格キー
    actualLabel: string // 実値側の表示名（規格）
    label: string // 表示名（対応範囲の規格）
    unit: string // 理由に添える値の単位（径はmm）
    toleranceMm?: number // 範囲の外側で許容する差（mm）
    outsideRangeStatus?: "unknown" | "compatible" | "advisory" // 許容差を超えて範囲外のときの判定（未確認 | 適合 | 推奨外）
    toleranceExcludedKey?: string // 許容差を適用しない条件の規格キー
    toleranceExcludedValues?: readonly string[] // 許容差を適用しない規格値
    missingBehavior?: "unknown" | "ignore" // 片側未登録時の扱い（未確認 | 判定しない）
}

// 特定の値の組み合わせだけを非互換にする組み合わせ
// フックレスリムとチューブタイヤのように、片側の値だけでは決まらない組み合わせで使う
type IncompatibilityRule = {
    categories: readonly [string, string] // 対象カテゴリーの組
    firstCategory: string // 1つ目の値を持つカテゴリー
    firstSpecificationKey: string // 1つ目の規格キー
    firstValue: string // 1つ目の非互換値
    firstLabel: string // 1つ目の表示名（規格）
    secondCategory: string // 2つ目の値を持つカテゴリー
    secondSpecificationKey: string // 2つ目の規格キー
    secondValue: string // 2つ目の非互換値
    secondLabel: string // 2つ目の表示名（規格）
    reason: string // 非互換の理由（画面・APIに表示する文章）
    skipWhenNotMatched?: boolean // 非互換の組み合わせ以外は判定しない
}

// 変速段数をそろえる必要がある駆動系のカテゴリー
// レバーの段数に合わせてディレイラー・カセット・チェーン・チェーンリングの幅が決まるため、全組み合わせで比較
const DRIVETRAIN_SPEED_CATEGORIES = [
    "shift_brake_lever",
    "front_derailleur",
    "rear_derailleur",
    "crankset",
    "cassette",
    "chain",
    "groupset",
] as const

// 変速方式(機械式・電動有線・電動無線)をそろえる必要があるカテゴリー
// 信号をやり取りするのはレバーとディレイラーだけなので、クランクなどは含めない
const SHIFT_SYSTEM_CATEGORIES = [
    "shift_brake_lever",
    "front_derailleur",
    "rear_derailleur",
    "groupset",
] as const

// チェーンリング枚数(1x/2x/3x)をそろえる必要があるカテゴリー
// クランクとFDの対応枚数が食い違うと変速できないため、全組み合わせで比較
const CHAINRING_COUNT_CATEGORIES = [
    "crankset",
    "front_derailleur",
    "groupset",
] as const

// 指定したカテゴリーの全組み合わせに、同じ規格キーの一致ルールを作る
function createPairwiseRules(
    categories: readonly string[], // 比較するカテゴリー
    specificationKey: string, // 比較する規格
    label: string, // 規格の表示名
): EqualityRule[] {
    const rules: EqualityRule[] = []

    for (const [index, first] of categories.entries()) {
        for (const second of categories.slice(index + 1)) {
            rules.push({categories: [first, second], specificationKey, label})
        }
    }

    return rules
}

// 表記が違っても同じ規格として扱う値の組
// 出典: DT Swiss「Rim Diameter for Road」
//   700c = 622mm = 29インチ、650b = 584mm = 27.5インチ
//   https://www.dtswiss.com/en/support/wheel-characteristics/rim-diameter-road
//   確認日: 2026-11-27
// 28インチは622mmと635mmの2通りに使われるため、等価として登録しない
export const EQUIVALENT_VALUE_GROUPS: readonly EquivalentValueGroup[] = [
    {specificationKey: "wheel_diameter", values: ["700C", "29"]},
    {specificationKey: "wheel_diameter", values: ["650B", "27.5"]},
]

// 規格値が一致しない場合に、候補を解除確認または選択不可へ導く関係を定義
export const EQUALITY_RULES: EqualityRule[] = [
    {categories: ["brake_caliper", "brake_pad"], specificationKey: "pad_family", label: "パッド形状"},
    {categories: ["wheel", "tire"], specificationKey: "wheel_diameter", label: "ホイール径"},
    {categories: ["wheel", "disc_rotor"], specificationKey: "rotor_mount", label: "ローター取付方式"},
    // XDRドライバは1.85mmスペーサー併用でXDカセットを受け入れる（逆は不可）
    // 出典: SRAM「XD and XDR Driver Body Explained」
    //   https://www.sram.com/en/service/articles/sram-xd-and-xdr-driver-body-explained
    // 出典: SRAM カセット取扱説明書
    //   https://docs.sram.com/en-US/publications/2cG2yNlJjDq98qJIYqGxWd/UM%20-%20Cassettes
    // 確認日: 2026-11-27
    {
        categories: ["wheel", "cassette"],
        specificationKey: "freehub_body",
        label: "フリーボディ",
        acceptance: {
            hubCategory: "wheel",
            cassetteCategory: "cassette",
            acceptedValues: {sram_xdr: ["sram_xd"]},
            note: "XDRドライバはXDカセットを1.85mmスペーサー併用で受け入れます",
        },
    },
    {categories: ["crankset", "bottom_bracket"], specificationKey: "crank_spindle", label: "クランク軸規格"},
    {
        categories: ["frame", "seatpost"],
        specificationKey: "seatpost_diameter_mm",
        label: "シートポスト径",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
    },
    // サドルはレール規格を1つ、シートポストは対応する複数を持つ
    {
        categories: ["saddle", "seatpost"],
        specificationKey: "saddle_rail",
        label: "サドルレール",
        // 片側の登録漏れで未確認を増やさない
        missingBehavior: "ignore",
    },
    {
        categories: ["frame", "bottom_bracket"],
        specificationKey: "bb_standard",
        label: "BB規格",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
    },
    // BBシェル幅は数値の表記ゆれ（68と68.0）を吸収して比較
    {
        categories: ["frame", "bottom_bracket"],
        specificationKey: "bb_shell_width_mm",
        label: "BBシェル幅",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
        numeric: true,
        // 片側の登録漏れで未確認を増やさない
        missingBehavior: "ignore",
    },
    {
        categories: ["frame", "wheel"],
        specificationKey: "wheel_diameter",
        label: "ホイール径",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
    },
    // フレームは前後アクスルを1つずつ、ホイールは対応する複数を持つ
    {
        categories: ["frame", "wheel"],
        specificationKey: "front_axle",
        label: "前輪アクスル",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
        // 片側の登録漏れで未確認を増やさない
        missingBehavior: "ignore",
    },
    {
        categories: ["frame", "wheel"],
        specificationKey: "rear_axle",
        label: "後輪アクスル",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
        // 片側の登録漏れで未確認を増やさない
        missingBehavior: "ignore",
    },
    {
        categories: ["frame", "brake_caliper"],
        specificationKey: "brake_mount",
        label: "ブレーキマウント",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
    },
    // コンポセット同梱のブレーキキャリパーとフレームのブレーキマウントを比較
    {
        categories: ["frame", "groupset"],
        specificationKey: "brake_mount",
        label: "ブレーキマウント",
        protectedCategory: "frame",
        protectedCategoryLabel: "フレーム",
        // キャリパー非同梱セットでの未確認増加を防ぐ
        missingBehavior: "ignore",
    },
    // コンポセットは構成品(クランク・カセット・キャリパー)の規格をセット本体に持たせて判定
    // 構成品のカテゴリーはセットが占有するため、単体パーツとの組み合わせはボトムブラケット・ホイール・ブレーキパッドの3つだけになる
    {categories: ["groupset", "bottom_bracket"], specificationKey: "crank_spindle", label: "クランク軸規格"},
    // コンポセットのフリーボディは同梱カセットの要求なので、ホイールをハブ側にする
    {
        categories: ["groupset", "wheel"],
        specificationKey: "freehub_body",
        label: "フリーボディ",
        acceptance: {
            hubCategory: "wheel",
            cassetteCategory: "groupset",
            acceptedValues: {sram_xdr: ["sram_xd"]},
            note: "XDRドライバはXDカセットを1.85mmスペーサー併用で受け入れます",
        },
    },
    {categories: ["groupset", "brake_pad"], specificationKey: "pad_family", label: "パッド形状"},
    // チェーンは対応規格、カセット・リアディレイラーは受入規格として交差で比較
    {categories: ["chain", "cassette"], specificationKey: "chain_standard", label: "チェーン規格"},
    {categories: ["chain", "rear_derailleur"], specificationKey: "chain_standard", label: "チェーン規格"},
    // クランクはチェーンリングの歯形が製品ごとに異なり公式の規格記載も無いため、
    // チェーン規格の判定対象にしない（チェーン×カセット・チェーン×RDで判定する）
    // クランクとフロントディレイラーはチェーンラインをそろえる
    {
        categories: ["crankset", "front_derailleur"],
        specificationKey: "chainline_mm",
        label: "チェーンライン",
        // フロントディレイラーの取付調整で吸収できる範囲を2mmまでとみなす
        // メーカーが調整代を公表していないため、実装上の目安として設定する
        toleranceMm: 2.0,
        // 2mmを超える差は取付調整では吸収できないため非互換にする
        beyondToleranceStatus: "incompatible",
    },
    // レバーとキャリパーはブレーキの駆動方式と油種をそろえる
    {
        categories: ["shift_brake_lever", "brake_caliper"],
        specificationKey: "brake_actuation",
        label: "ブレーキ方式",
    },
    {
        categories: ["shift_brake_lever", "brake_caliper"],
        specificationKey: "brake_fluid",
        label: "ブレーキフルード",
    },
    // レバーとハンドルのクランプ径は±0.5mmの差まで調整で吸収できる
    {
        categories: ["shift_brake_lever", "handlebar"],
        specificationKey: "control_clamp_mm",
        label: "クランプ径",
        toleranceMm: 0.5,
        // エアロ・一体型バーは径を公表しないため、未確認を出さない
        missingBehavior: "ignore",
    },
    // ペダルは軸規格を1つ、クランクは対応する複数を持つ
    {
        categories: ["pedal", "crankset"],
        specificationKey: "pedal_thread",
        label: "ペダル軸規格",
        // 片側の登録漏れで未確認を増やさない
        missingBehavior: "ignore",
    },
    ...createPairwiseRules(
        DRIVETRAIN_SPEED_CATEGORIES,
        "drivetrain_speed",
        "対応段数",
    ),
    ...createPairwiseRules(
        SHIFT_SYSTEM_CATEGORIES,
        "shift_system",
        "変速方式",
    ),
    ...createPairwiseRules(
        CHAINRING_COUNT_CATEGORIES,
        "chainring_count",
        "チェーンリング枚数",
    ),
]

// 上限値を持つ側が、実値を持つ側の容量以上かを比較する組み合わせ
// 実値が上限を超える場合は、その組み合わせを非互換として扱う
const LIMIT_RULES: LimitRule[] = [
    {
        categories: ["rear_derailleur", "cassette"],
        limitCategory: "rear_derailleur",
        limitSpecificationKey: "max_sprocket_teeth",
        actualSpecificationKey: "max_sprocket_teeth",
        label: "最大スプロケット歯数",
        unit: "T",
    },
    {
        categories: ["front_derailleur", "crankset"],
        limitCategory: "front_derailleur",
        limitSpecificationKey: "max_chainring_teeth",
        actualSpecificationKey: "max_chainring_teeth",
        label: "最大チェーンリング歯数",
        unit: "T",
    },
    {
        categories: ["brake_caliper", "disc_rotor"],
        limitCategory: "brake_caliper",
        limitSpecificationKey: "max_rotor_diameter_mm",
        actualSpecificationKey: "rotor_diameter_mm",
        label: "直付け対応ローター径",
        unit: "mm",
        note: "アダプター無し",
    },
    // コンポセット同梱のブレーキキャリパーとローター径の上限を比較
    {
        categories: ["groupset", "disc_rotor"],
        limitCategory: "groupset",
        limitSpecificationKey: "max_rotor_diameter_mm",
        actualSpecificationKey: "rotor_diameter_mm",
        label: "直付け対応ローター径",
        unit: "mm",
        note: "アダプター無し",
        // キャリパー非同梱セットでの未確認増加を防ぐ
        missingBehavior: "ignore",
    },
    // フレームのシートチューブ長は任意の規格で、登録があるフレームだけ比較する
    // ポストの最小挿入長がシートチューブ長を超えると、十分に差し込めない
    {
        categories: ["frame", "seatpost"],
        limitCategory: "frame",
        limitSpecificationKey: "seat_tube_depth_mm",
        actualSpecificationKey: "seatpost_min_insert_mm",
        label: "シートチューブ長",
        actualLabel: "ポスト最小挿入長",
        unit: "mm",
        optionalLimit: true,
        missingBehavior: "ignore",
    },
]

// 実値が対応範囲に収まるかを比べる組み合わせ
const RANGE_RULES: RangeRule[] = [
    // タイヤの対応リム内幅に、ホイールのリム内幅が収まるか
    {
        categories: ["wheel", "tire"],
        rangeCategory: "tire",
        minSpecificationKey: "min_rim_inner_width_mm",
        maxSpecificationKey: "max_rim_inner_width_mm",
        actualSpecificationKey: "rim_inner_width_mm",
        actualLabel: "リム内幅",
        label: "対応リム内幅",
        unit: "mm",
        // メーカーの推奨値と実測値の丸め差を吸収する
        toleranceMm: 0.5,
        // 推奨範囲外はフックの有無にかかわらず推奨外として注意表示する
        outsideRangeStatus: "advisory",
        // フックレスは推奨範囲を超えると外れる危険があるため許容差を適用しない
        toleranceExcludedKey: "rim_tire_interface",
        toleranceExcludedValues: ["hookless"],
        // メーカーが公開しない対応幅で未確認を増やさない
        missingBehavior: "ignore",
    },
]

// 特定の値の組み合わせだけを非互換にする組み合わせ
const INCOMPATIBILITY_RULES: IncompatibilityRule[] = [
    // フックレスリムはタイヤビードを引っ掛けるフックが無いため、チューブタイヤを装着できない
    {
        categories: ["wheel", "tire"],
        firstCategory: "wheel",
        firstSpecificationKey: "rim_tire_interface",
        firstValue: "hookless",
        firstLabel: "リムのタイヤ対応",
        secondCategory: "tire",
        secondSpecificationKey: "tire_bead",
        secondValue: "tube_type,tubular",
        secondLabel: "タイヤのビード",
        reason: "フックレスリムにチューブタイヤは装着できません",
        skipWhenNotMatched: true,
    },
]

// 標準コックピットの規格値
export const STANDARD_COCKPIT_INTERFACE = "standard_1_1_8"

// 浮動小数点の丸め誤差（例: 16.1 - 15.6 = 0.5000000000000018）を吸収する微小値
const FLOAT_TOLERANCE_EPSILON = 1e-9

// 丸型1-1/8コラムのオープン規格。標準コックピットの装着可否を分岐させるために使う
const ROUND_STEERER_OPEN_COCKPIT_INTERFACES: readonly string[] = [
    "fsa_acr",
    "focus_cis",
    "look_aero_combo",
    "orbea_icr",
]

// 専用規格でもサードパーティ製コックピットが装着できるフレームの規格値
// 丸型コラム系は標準1-1/8のステム／一体型ハンドルも装着でき、D字コラム系は規格一致品のみ
const OPEN_COCKPIT_INTERFACES = new Set<string>([
    ...ROUND_STEERER_OPEN_COCKPIT_INTERFACES,
    // サードパーティ製の専用コックピットがある車種
    "bianchi_specialissima_rc",
    "bmc_ics",
    "cannondale_delta",
    "cannondale_knot",
    "colnago_cc01",
    "pinarello_ticr",
    "wilier_filante",
    "trek_madone_gen7",
    "factor_ostro_vam",
])

// フレームのコックピット対応（付属 | 専用 | 標準 | オープン | 未確認）
export type FrameCockpitStatus =
    | "included"
    | "dedicated"
    | "standard"
    | "open"
    | "unknown"

// 指定した規格値を取得
function getSpecification(part: CompatibilityInput, key: string) {
    // 規格が未登録の場合はundefinedのまま返し、適合不明として扱えるようにする
    return part.specifications?.[key]
}

// カンマ区切りの規格値を分解し、比較できる値の配列にする
function splitSpecificationValues(value: string) {
    return value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
}

// カンマ区切りの規格値は、いずれか一致すれば適合とみなす
// 複数フリーボディ対応など、1パーツが複数規格に跨るケースを表現
function specificationValuesMatch(first: string, second: string) {
    const firstValues = splitSpecificationValues(first)
    const secondValues = splitSpecificationValues(second)

    return firstValues.some((value) => secondValues.includes(value))
}

// 表記が違っても同じ規格として扱う値の組に、両側が含まれるか判定
// 片方向だけ成り立つ値の組は登録しない
function equivalentSpecificationValuesMatch(
    specificationKey: string,
    first: string,
    second: string,
) {
    const firstValues = splitSpecificationValues(first)
    const secondValues = splitSpecificationValues(second)

    return EQUIVALENT_VALUE_GROUPS.some((group) =>
        group.specificationKey === specificationKey &&
        firstValues.some((value) => group.values.includes(value)) &&
        secondValues.some((value) => group.values.includes(value)),
    )
}

// ハブ側の値が、カセット側の値を受け入れるか判定
// どちらもカンマ区切りの複数対応を取れるため、値ごとに照合する
function acceptanceValuesMatch(
    acceptance: AcceptanceRule,
    hubValue: string,
    cassetteValue: string,
) {
    // ハブ側の各値が受け入れる値の一覧
    const acceptedValues = splitSpecificationValues(hubValue)
        .flatMap((value) => acceptance.acceptedValues[value] ?? [])

    return splitSpecificationValues(cassetteValue)
        .some((value) => acceptedValues.includes(value))
}

// 正の十進数値（整数または小数）を表す正規表現
const POSITIVE_DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/

// 寸法や歯数などの単一数値規格を正の有限数へ変換（不正表記・0以下はnull）
function parsePositiveNumericSpecification(value: string | undefined): number | null {
    // 規格が未登録
    if (value === undefined) {
        return null
    }

    // 前後の空白を除いた規格文字列
    const trimmed = value.trim()

    // 十進の整数・小数以外の表記（単位付き・16進数・指数・符号付き・カンマ区切り・空白のみ）は不正
    if (!POSITIVE_DECIMAL_PATTERN.test(trimmed)) {
        return null
    }

    // 文字列から変換した数値
    const parsed = Number(trimmed)

    // 0以下または有限数でない値は規格値として無効
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return null
    }

    return parsed
}

// カンマ区切りの数値規格を正の数値一覧へ変換（空要素や不正値が1つでもあればnull）
function parsePositiveNumericSpecificationList(
    value: string | undefined,
): number[] | null {
    // 規格が未登録
    if (value === undefined) {
        return null
    }

    // カンマ区切りで分解した各要素
    const parts = value.split(",").map((part) => part.trim())

    // 要素が無い、または空要素が含まれる
    if (parts.length === 0 || parts.some((part) => part === "")) {
        return null
    }

    // 正の数値へ変換した結果一覧
    const numbers: number[] = []

    for (const part of parts) {
        // カンマ区切りの1要素を正の数値へ変換
        const parsed = parsePositiveNumericSpecification(part)

        // 数値として読めない値または0以下が含まれる
        if (parsed === null) {
            return null
        }

        numbers.push(parsed)
    }

    return numbers
}

// 数値規格の表記ゆれ（68と68.0）を同じ文字列へそろえる
// カンマ区切りの複数対応は、各値を正規化してカンマで連結
// 数値として読めない値や0以下が1つでもあればnullを返し、未確認として扱えるようにする
function normalizeNumericSpecificationValue(value: string) {
    // 正の数値へ変換した値一覧
    const numbers = parsePositiveNumericSpecificationList(value)

    // 数値として読めない値や0以下が含まれる
    if (numbers === null) {
        return null
    }

    return numbers.map(String).join(",")
}

// 正規化したカテゴリーペアキーを生成（順序を問わず同じキーにする）
function createCategoryPairKey(
    firstCategory: string,
    secondCategory: string,
): string {
    return firstCategory < secondCategory
        ? `${firstCategory}|${secondCategory}`
        : `${secondCategory}|${firstCategory}`
}

// カテゴリーペア単位で絞り込み済みの判定ルール束
type CategoryPairRules = {
    equality: EqualityRule[] // 一致判定ルール一覧
    limit: LimitRule[] // 上限判定ルール一覧
    range: RangeRule[] // 範囲判定ルール一覧
    incompatibility: IncompatibilityRule[] // 非互換判定ルール一覧
}

// 全判定ルールをカテゴリーペアキーごとに事前索引化
function buildRulesByCategoryPair(): Map<string, CategoryPairRules> {
    const index = new Map<string, CategoryPairRules>() // カテゴリーペア別のルール束

    // 該当ペアのルール束を取得（未作成なら空配列で登録）
    function getBucket(categories: readonly [string, string]): CategoryPairRules {
        const key = createCategoryPairKey(categories[0], categories[1])
        let bucket = index.get(key)

        // 初出のカテゴリーペアだけ新しい配列束を作成
        if (!bucket) {
            bucket = {
                equality: [],
                limit: [],
                range: [],
                incompatibility: [],
            }
            index.set(key, bucket)
        }

        return bucket
    }

    for (const rule of EQUALITY_RULES) {
        getBucket(rule.categories).equality.push(rule)
    }

    for (const rule of LIMIT_RULES) {
        getBucket(rule.categories).limit.push(rule)
    }

    for (const rule of RANGE_RULES) {
        getBucket(rule.categories).range.push(rule)
    }

    for (const rule of INCOMPATIBILITY_RULES) {
        getBucket(rule.categories).incompatibility.push(rule)
    }

    return index
}

// 起動時に1回だけ生成するカテゴリーペア別ルール索引
const RULES_BY_CATEGORY_PAIR = buildRulesByCategoryPair()

// 2つのカテゴリーが指定の組か判定
function hasCategoryPair(
    firstCategory: string,
    secondCategory: string,
    expectedCategories: readonly [string, string],
) {
    // 同じカテゴリー同士を誤って関連判定しないよう、異なる2カテゴリーだけを比較
    return (
        expectedCategories.includes(firstCategory) &&
        expectedCategories.includes(secondCategory) &&
        firstCategory !== secondCategory
    )
}

// 一体型ハンドルか判定
function isIntegratedHandlebar(part: CompatibilityInput) {
    // ステムカテゴリーを占有するハンドルは、フレームへ直接接続する一体型コックピットとして扱う
    return (
        part.categoryKey === "handlebar" &&
        (part.blockedCategoryKeys ?? []).includes("stem")
    )
}

// フレームのコックピット対応を判定
export function getFrameCockpitStatus(
    frame: CompatibilityInput,
): FrameCockpitStatus | null {
    // フレーム以外は対象外
    if (frame.categoryKey !== "frame") {
        return null
    }

    // ハンドル選択枠を占有するフレームは、専用コックピットが商品に含まれる
    if ((frame.blockedCategoryKeys ?? []).includes("handlebar")) {
        return "included"
    }

    const cockpitInterface = getSpecification(frame, "cockpit_interface")

    // 規格が未登録
    if (!cockpitInterface) {
        return "unknown"
    }

    // 標準コックピット規格の場合
    if (cockpitInterface === STANDARD_COCKPIT_INTERFACE) {
        return "standard"
    }

    // サードパーティ製コックピットが装着できるオープン規格か判定
    return OPEN_COCKPIT_INTERFACES.has(cockpitInterface)
        ? "open"
        : "dedicated"
}

// コラム規格から上端のコラム径（mm）を引く
// 専用形状（Cannondale Delta / BMC ICS / Giant OverDrive Aero）は丸型ではないため対象外
const STEERER_TOP_MM: Record<string, number> = {
    tapered_1_1_8_1_5: 28.6,
    tapered_1_1_8_1_3_8: 28.6,
    tapered_1_1_8_1_1_4: 28.6,
    straight_1_1_8: 28.6,
    tapered_1_1_4_1_1_5: 31.8,
    straight_1_1_4: 31.8,
}

// 丸型のコラムか判定する。専用形状や未登録は径の比較をしない
function isRoundSteerer(steererStandard: string | undefined) {
    return (
        steererStandard !== undefined &&
        STEERER_TOP_MM[steererStandard] !== undefined
    )
}

// フレームのコラム径と、ステム・一体型ハンドルのクランプ径を比較
// どちらかの径が未登録の場合は判定しない(未確認にもしない)
// クランプ径が登録済みで不正表記の場合は未確認として扱い、適合へ流さない
function compareSteererClamp(
    frame: CompatibilityInput,
    connectedPart: CompatibilityInput,
): PairCompatibilityResult | null {
    const steererStandard = getSpecification(frame, "steerer_standard")
    const frameTopMm = steererStandard ? STEERER_TOP_MM[steererStandard] : undefined
    const clampValue = getSpecification(connectedPart, "steerer_clamp_mm")

    // コラム規格またはクランプ径が未登録
    if (frameTopMm === undefined || clampValue === undefined) {
        return null
    }

    // クランプ径（単一の正の数値として読めなければnull）
    const clampMm = parsePositiveNumericSpecification(clampValue)

    // クランプ径が正の単一数値でない（空白・0以下・単位付き・カンマ区切り等）
    if (clampMm === null) {
        return {
            status: "unknown",
            reasons: ["コラム径が未確認です"],
            details: [{label: "コラム径", status: "unknown"}],
        }
    }

    return clampMm === frameTopMm
        ? {
            status: "compatible",
            reasons: [`コラム径${frameTopMm}mmが適合します`],
            details: [{label: "コラム径", status: "compatible"}],
        }
        : {
            status: "incompatible",
            reasons: [`コラム径が一致しません（フレーム${frameTopMm}mm / パーツ${clampValue}mm）`],
            details: [{label: "コラム径", status: "incompatible"}],
        }
}

// null を除いてコックピット系の判定を1つにまとめる
function combineCockpitChecks(
    ...results: (PairCompatibilityResult | null)[]
) {
    return combinePairResults(
        results.filter((result): result is PairCompatibilityResult => result !== null),
    )
}

// 丸型1-1/8コラムのフレームは、専用規格でも標準コックピットを装着できる
// 標準コックピット規格、または丸型コラムのオープン規格ならtrueを返す
function acceptsStandardCockpit(frame: CompatibilityInput) {
    const cockpitInterface = getSpecification(frame, "cockpit_interface")

    // 標準コックピット規格の場合
    if (cockpitInterface === STANDARD_COCKPIT_INTERFACE) {
        return true
    }

    // コラム規格が登録されていれば、上端が1-1/8インチの丸型コラムかで判定
    // 専用形状（Cannondale Delta / BMC ICS / Giant OverDrive Aero）は丸型ではないため対象外
    const steererStandard = getSpecification(frame, "steerer_standard")

    // 丸型コラムは上端の径で判定
    if (steererStandard && isRoundSteerer(steererStandard)) {
        return STEERER_TOP_MM[steererStandard] === 28.6
    }

    // コラム規格が未登録のフレームは、従来の丸型コラム一覧で判定（後方互換）
    return (
        !!cockpitInterface &&
        ROUND_STEERER_OPEN_COCKPIT_INTERFACES.includes(cockpitInterface)
    )
}

// 付属コックピットをサードパーティ品へ交換できるフレームか判定
// 交換可フレームでは、フレームが占有するハンドル/ステムを規格判定側で可否決定
export function allowsCockpitReplacement(frame: CompatibilityInput) {
    return getSpecification(frame, "cockpit_replaceable") === "true"
}

// システムタグ(cockpit_system)が交差すれば、規格名が違っても装着できるとみなす
// 例: Deda DCR系フレームと、DCR対応を宣言したサードパーティ製ハンドル
function cockpitSystemsMatch(
    frame: CompatibilityInput,
    connectedPart: CompatibilityInput,
) {
    const frameSystem = getSpecification(frame, "cockpit_system")
    const connectedSystem = getSpecification(connectedPart, "cockpit_system")

    // システムタグのどちらかが未登録
    if (!frameSystem || !connectedSystem) {
        return false
    }

    return specificationValuesMatch(frameSystem, connectedSystem)
}

// パーツがカテゴリーを占有しているか判定
// 交換可能な付属コックピットの占有は、規格判定側で可否を決めるため占有扱いから除く
export function blocksCategory(
    part: CompatibilityInput,
    categoryKey: string,
) {
    // 対象カテゴリーを占有していない
    if (!(part.blockedCategoryKeys ?? []).includes(categoryKey)) {
        return false
    }

    return !(
        part.categoryKey === "frame" &&
        allowsCockpitReplacement(part) &&
        (categoryKey === "handlebar" || categoryKey === "stem")
    )
}

// 交換可能な付属コックピットを含め、接続規格に基づく実効コックピット対応を判定
function getEffectiveCockpitStatus(
    frame: CompatibilityInput,
): FrameCockpitStatus | null {
    const frameStatus = getFrameCockpitStatus(frame)

    // 付属コックピット以外または交換不可フレームは元の判定結果をそのまま返す
    if (frameStatus !== "included" || !allowsCockpitReplacement(frame)) {
        return frameStatus
    }

    const cockpitInterface = getSpecification(frame, "cockpit_interface")

    // 交換可フレームで接続規格が未登録
    if (!cockpitInterface) {
        return "unknown"
    }

    // 標準1-1/8規格の交換可フレームは標準コックピット扱いで判定
    if (cockpitInterface === STANDARD_COCKPIT_INTERFACE) {
        return "standard"
    }

    // サードパーティ製コックピットが装着できるオープン規格か判定
    return OPEN_COCKPIT_INTERFACES.has(cockpitInterface)
        ? "open"
        : "dedicated"
}

// フレームとコックピットの接続規格を比較
function compareCockpitInterface(
    frame: CompatibilityInput,
    connectedPart: CompatibilityInput,
    connectedIsCandidate = false,
): PairCompatibilityResult | null {
    const frameStatus = getFrameCockpitStatus(frame)

    // 付属コックピットでも、交換可フレームは規格適合したサードパーティ品を許可
    if (frameStatus === "included" && !allowsCockpitReplacement(frame)) {
        return {
            status: "incompatible",
            reasons: ["フレームにコックピットが付属するため、別のハンドルやステムは選択できません"],
        }
    }

    // 交換可フレームは接続規格ベースの実効ステータスで判定
    const effectiveStatus = getEffectiveCockpitStatus(frame)

    // フレームのコックピット規格が未確認
    if (effectiveStatus === "unknown") {
        return {
            status: "unknown",
            reasons: ["フレームのコックピット規格が未確認です"],
        }
    }

    // システムタグが交差すれば、規格名が一致しなくても装着できる
    if (cockpitSystemsMatch(frame, connectedPart)) {
        // 一致したシステムタグ（候補側を優先して表示する）
        const frameSystem = getSpecification(frame, "cockpit_system")
        const connectedSystem = getSpecification(connectedPart, "cockpit_system")

        return {
            status: "compatible",
            reasons: ["コックピットシステムが適合します"],
            details: [{
                label: "コックピットシステム",
                status: "compatible",
                specificationKey: "cockpit_system",
                candidateValue: connectedIsCandidate ? connectedSystem : frameSystem,
                selectedValue: connectedIsCandidate ? frameSystem : connectedSystem,
            }],
        }
    }

    const frameInterface = getSpecification(frame, "cockpit_interface")
    const connectedInterface = getSpecification(connectedPart, "cockpit_interface")

    // 相手の接続規格が未登録
    if (!connectedInterface) {
        // 専用品(D字オープン規格・専用コックピット)は規格不明の候補へ逃がさず、
        // 適合が確認できた製品だけを選択可能にする
        const requiresInterfaceMatch =
            effectiveStatus === "dedicated" ||
            (effectiveStatus === "open" && !acceptsStandardCockpit(frame))

        // 専用コックピットが要求されるフレームでは非互換
        if (requiresInterfaceMatch) {
            return {
                status: "incompatible",
                reasons: ["専用コックピットへの適合が確認できない製品です"],
            }
        }

        // 標準コックピットを受け付けるフレームでは、コックピット規格を判定しない
        // ステムを介する一般的なハンドルは接続規格を持たないため
        return null
    }

    // フレームと相手の接続規格が不一致（カンマ区切りの複数規格に対応）
    if (!frameInterface || !specificationValuesMatch(frameInterface, connectedInterface)) {
        // 丸型コラムのオープン規格は、標準1-1/8のコックピットも装着できる
        if (
            acceptsStandardCockpit(frame) &&
            splitSpecificationValues(connectedInterface).includes(STANDARD_COCKPIT_INTERFACE)
        ) {
            return {
                status: "compatible",
                reasons: ["オープン規格のため標準コックピットが適合します"],
            }
        }

        return {
            status: "incompatible",
            reasons: ["コックピット規格が一致しません"],
        }
    }

    return {
        status: "compatible",
        reasons: ["コックピット規格が適合します"],
    }
}

// ハンドルとステムのクランプ径を比較（カンマ区切りの複数径と数値表記ゆれに対応）
function compareHandlebarClamp(
    firstPart: CompatibilityInput,
    secondPart: CompatibilityInput,
): PairCompatibilityResult {
    const firstClamp = getSpecification(firstPart, "handlebar_clamp_mm")
    const secondClamp = getSpecification(secondPart, "handlebar_clamp_mm")

    // クランプ径が未登録
    if (!firstClamp || !secondClamp) {
        return {
            status: "unknown",
            reasons: ["ハンドルクランプ径が未確認です"],
        }
    }

    // 数値表記ゆれ（31.8と31.80）を吸収しつつカンマ区切り複数値を正規化
    const firstNormalized = normalizeNumericSpecificationValue(firstClamp)
    const secondNormalized = normalizeNumericSpecificationValue(secondClamp)

    // どちらかのクランプ径が正の数値として読めない
    if (firstNormalized === null || secondNormalized === null) {
        return {
            status: "unknown",
            reasons: ["ハンドルクランプ径が未確認です"],
        }
    }

    const firstValues = splitSpecificationValues(firstNormalized)
    const secondValues = splitSpecificationValues(secondNormalized)
    // クランプ径が1つでも一致するか
    const matched = firstValues.some((value) => secondValues.includes(value))

    return matched
        ? {
            status: "compatible",
            reasons: ["ハンドルクランプ径が適合します"],
        }
        : {
            status: "incompatible",
            reasons: ["ハンドルクランプ径が一致しません"],
        }
}

// コックピット構成の互換性を比較
function compareCockpitParts(
    candidate: CompatibilityInput,
    candidateCategory: string,
    selectedPart: CompatibilityInput,
    selectedCategory: string,
): PairCompatibilityResult | null {
    // フレームとハンドルの組み合わせ
    if (hasCategoryPair(candidateCategory, selectedCategory, ["frame", "handlebar"])) {
        // フォークは独立パーツでなくフレームのcockpit_interfaceとして扱う
        // ハンドルがフォーク(フレーム)へ直接付くか、ステムを介して付くかを分岐して判定
        const frame = candidateCategory === "frame" ? candidate : selectedPart
        const handlebar = candidateCategory === "handlebar" ? candidate : selectedPart
        const frameStatus = getFrameCockpitStatus(frame)
        const effectiveStatus = getEffectiveCockpitStatus(frame)
        const cockpitConnection = getSpecification(frame, "cockpit_connection")

        // 専用ステムを占有し、ステム式を受け付けないフレームだけ一体型ハンドルを拒否する
        // 一体型・ステム式の両対応(either)は、付属ステムを外して一体型へ交換できる
        if (
            isIntegratedHandlebar(handlebar) &&
            blocksCategory(frame, "stem") &&
            cockpitConnection !== "either"
        ) {
            return {
                status: "incompatible",
                reasons: ["フレームが専用ステムを占有するため、一体型ハンドルは選択できません"],
            }
        }

        // 交換不可のコックピット付属フレームや規格未確認フレームは、接続規格判定へ委ねる
        if (
            (frameStatus === "included" && !allowsCockpitReplacement(frame)) ||
            effectiveStatus === "unknown"
        ) {
            return compareCockpitInterface(
                frame,
                handlebar,
                candidateCategory === "handlebar",
            )
        }

        // 一体型ハンドルはステムを兼ねてフォークへ直結するため、フォーク規格と比較
        // コラム径が分かる場合は径も比較
        if (isIntegratedHandlebar(handlebar)) {
            return combineCockpitChecks(
                compareCockpitInterface(
                    frame,
                    handlebar,
                    candidateCategory === "handlebar",
                ),
                compareSteererClamp(frame, handlebar),
            )
        }

        // 交換不可の専用ステムが付属する車種では、専用ステムへ通常ハンドルをクランプ径で組み付ける
        if (blocksCategory(frame, "stem")) {
            return compareHandlebarClamp(frame, handlebar)
        }

        // 一体型コックピット専用フレームは、通常ハンドルを組み付けられない
        if (cockpitConnection === "integrated_only") {
            return {
                status: "incompatible",
                reasons: ["一体型コックピット専用フレームのため、通常ハンドルは選択できません"],
            }
        }

        // 専用フォーク(cockpit_interfaceが専用規格)のフレームは、ステムもハンドルも専用規格を要求
        // 通常ハンドルをスルーせず、フォーク規格と一致するハンドルだけを許可
        if (effectiveStatus === "dedicated") {
            return compareCockpitInterface(
                frame,
                handlebar,
                candidateCategory === "handlebar",
            )
        }

        // D字コラムのオープン規格も、規格一致する専用ハンドルだけを許可
        // 丸型コラムのオープン規格は標準ハンドルを装着できるため、適合として扱う
        if (effectiveStatus === "open" && !acceptsStandardCockpit(frame)) {
            return compareCockpitInterface(
                frame,
                handlebar,
                candidateCategory === "handlebar",
            )
        }

        // 標準フォークの通常ハンドルはフレームへ直接接続せず、ステムを介して装着できる
        // 適合が確認できないわけではないため、フレームとの組み合わせは適合として示す
        return {
            status: "compatible",
            reasons: ["標準コックピットのフレームに装着できます"],
        }
    }

    // フレームとステムの組み合わせ
    if (hasCategoryPair(candidateCategory, selectedCategory, ["frame", "stem"])) {
        const frame = candidateCategory === "frame" ? candidate : selectedPart
        const stem = candidateCategory === "stem" ? candidate : selectedPart
        const cockpitConnection = getSpecification(frame, "cockpit_connection")

        // ステムを占有する／一体型専用のフレーム
        if (
            blocksCategory(frame, "stem") ||
            cockpitConnection === "integrated_only"
        ) {
            return {
                status: "incompatible",
                reasons: ["このフレームでは別のステムを選択できません"],
            }
        }

        // コックピット規格(形状)に加え、コラム径も判定
        return combineCockpitChecks(
            compareCockpitInterface(frame, stem, candidateCategory === "stem"),
            compareSteererClamp(frame, stem),
        )
    }

    // ステムとハンドルの組み合わせ
    if (hasCategoryPair(candidateCategory, selectedCategory, ["stem", "handlebar"])) {
        const handlebar = candidateCategory === "handlebar" ? candidate : selectedPart

        // 一体型ハンドルはステムを置き換えるため、クランプ径ではなくカテゴリー排他で処理
        if (isIntegratedHandlebar(handlebar)) {
            return null
        }

        return compareHandlebarClamp(candidate, selectedPart)
    }

    return null
}

// タイヤとチューブのサイズを比較
function compareTireAndTube(
    tire: CompatibilityInput,
    tube: CompatibilityInput,
    tireIsCandidate = false,
): PairCompatibilityResult {
    const tireDiameter = getSpecification(tire, "wheel_diameter")
    const tubeDiameter = getSpecification(tube, "wheel_diameter")
    const tireWidth = parsePositiveNumericSpecification(
        getSpecification(tire, "tire_width_mm"),
    ) // タイヤ幅の正の数値（読めなければnull）
    const minWidth = parsePositiveNumericSpecification(
        getSpecification(tube, "min_tire_width_mm"),
    ) // チューブ対応最小幅の正の数値（読めなければnull）
    const maxWidth = parsePositiveNumericSpecification(
        getSpecification(tube, "max_tire_width_mm"),
    ) // チューブ対応最大幅の正の数値（読めなければnull）
    // タイヤ幅とチューブの対応幅を表示用に整える
    const tireWidthText = getSpecification(tire, "tire_width_mm")
    const tubeRangeText = [getSpecification(tube, "min_tire_width_mm"),
        getSpecification(tube, "max_tire_width_mm")].filter(Boolean).join("〜")
    // チューブの対応範囲を示す詳細（候補側を優先して表示する）
    const widthDetail = (status: CompatibilityStatus): CompatibilityDetail[] => [{
        label: "タイヤサイズ",
        status,
        specificationKey: "tire_width_mm",
        candidateValue: tireIsCandidate ? tireWidthText : tubeRangeText,
        selectedValue: tireIsCandidate ? tubeRangeText : tireWidthText,
    }]

    // サイズ情報が不足または不正な場合は未確認にする
    if (
        !tireDiameter ||
        !tubeDiameter ||
        tireWidth === null ||
        minWidth === null ||
        maxWidth === null
    ) {
        // 規格不足は安全側に倒し、適合と断定せず利用者へ確認を促す
        return {
            status: "unknown",
            reasons: ["タイヤとチューブのサイズ情報が不足しています"],
            details: widthDetail("unknown"),
        }
    }

    // ホイール径の不一致（700Cと29インチのような等価表記は同じ径として扱う）
    if (
        !specificationValuesMatch(tireDiameter, tubeDiameter) &&
        !equivalentSpecificationValuesMatch("wheel_diameter", tireDiameter, tubeDiameter)
    ) {
        return {
            status: "incompatible",
            reasons: [`ホイール径が一致しません（${tireDiameter} / ${tubeDiameter}）`],
            details: [{
                label: "ホイール径",
                status: "incompatible",
                specificationKey: "wheel_diameter",
                candidateValue: tireIsCandidate ? tireDiameter : tubeDiameter,
                selectedValue: tireIsCandidate ? tubeDiameter : tireDiameter,
            }],
        }
    }

    // チューブの対応幅の外
    if (tireWidth < minWidth || tireWidth > maxWidth) {
        return {
            status: "incompatible",
            reasons: [`${tireWidth}mmのタイヤはチューブの対応範囲${minWidth}〜${maxWidth}mm外です`],
            details: widthDetail("incompatible"),
        }
    }

    return {
        status: "compatible",
        reasons: [`${tireDiameter}・${tireWidth}mmで適合します`],
        details: widthDetail("compatible"),
    }
}

// フレームのタイヤクリアランスとタイヤ幅を比較
// 一致ではなく「最大幅以下か」で判定するため、一致ルールとは別に扱う
function compareFrameAndTire(
    frame: CompatibilityInput,
    tire: CompatibilityInput,
): PairCompatibilityResult | null {
    const maxWidthValue = getSpecification(frame, "max_tire_width_mm")
    const tireWidthValue = getSpecification(tire, "tire_width_mm")

    // フレームの最大幅・タイヤ幅がどちらも未登録
    if (maxWidthValue === undefined && tireWidthValue === undefined) {
        return null
    }

    // フレーム最大幅とタイヤ幅（正の数値として読めなければnull）
    const maxWidth = parsePositiveNumericSpecification(maxWidthValue)
    const tireWidth = parsePositiveNumericSpecification(tireWidthValue)

    // 正の数値でない（未登録・空白・0以下・不正表記を含む）
    if (maxWidth === null || tireWidth === null) {
        return {
            status: "unknown",
            reasons: ["フレームの対応タイヤ幅が未確認です"],
        }
    }

    // フレームの最大幅を超える
    if (tireWidth > maxWidth) {
        // フレームは構成の基準なので、入らないタイヤはフレームを維持したまま選べない扱いにする
        return {
            status: "incompatible",
            reasons: [
                `${tireWidth}mmのタイヤはフレームの最大${maxWidth}mmを超えるため、フレームを維持したまま選択できません`,
            ],
        }
    }

    return {
        status: "compatible",
        reasons: [`タイヤ幅${tireWidth}mmはフレームの最大${maxWidth}mm以内です`],
    }
}

// 複数ルールの判定結果を1つにまとめる
// 同じ組み合わせに規格が複数ある場合(段数と変速方式など)、最も重い結果を採用し、理由はすべて残す
function combinePairResults(
    results: PairCompatibilityResult[],
): PairCompatibilityResult | null {
    // 比較した結果が無い
    if (results.length === 0) {
        return null
    }

    // 最も重い結果を採用
    const hasIncompatible = results.some((result) => result.status === "incompatible")
    const hasUnknown = results.some((result) => result.status === "unknown")
    const hasAdvisory = results.some((result) => result.status === "advisory")
    const status: CompatibilityStatus = hasIncompatible
        ? "incompatible"
        : hasUnknown
            ? "unknown"
            : hasAdvisory
                ? "advisory"
                : "compatible"
    // 非互換のサブ判定が持つ理由だけを集める
    const incompatibleReasons = results.flatMap((result) =>
        result.status === "incompatible"
            ? result.incompatibleReasons ?? result.reasons
            : [],
    )

    return {
        status,
        reasons: results.flatMap((result) => result.reasons),
        incompatibleReasons,
        details: results.flatMap((result) => result.details ?? []),
    }
}

// ベアリングキットか判定する
// ベアリングキットはフレーム側の規格を持たないため、BB規格の比較から外す
function isBearingKit(part: CompatibilityInput) {
    return getSpecification(part, "bb_type") === "bearing_kit"
}

// ベアリングキットを含むBB規格の比較か判定する
function skipsBearingKitRule(
    rule: EqualityRule,
    candidate: CompatibilityInput,
    selected: CompatibilityInput,
) {
    // BB規格以外のルールは対象外
    if (rule.specificationKey !== "bb_standard") return false
    // どちらかがベアリングキットなら比較しない
    return isBearingKit(candidate) || isBearingKit(selected)
}

function compareByEqualityRule(
    rule: EqualityRule,
    candidate: CompatibilityInput,
    candidateCategory: string,
    selected: CompatibilityInput,
    selectedCategory: string,
): PairCompatibilityResult | null {
    const candidateValue = getSpecification(candidate, rule.specificationKey)
    const selectedValue = getSpecification(selected, rule.specificationKey)

    // 比較する規格値がどちらも未登録
    if (!candidateValue && !selectedValue) {
        return null
    }

    // 規格名と両側の値は、すべての判定結果で同じ形で表示用に添える
    const createDetails = (status: CompatibilityStatus): CompatibilityDetail[] => [{
        label: rule.label,
        status,
        specificationKey: rule.specificationKey,
        candidateValue,
        selectedValue,
    }]

    // 比較する規格値がどちらか未登録
    if (!candidateValue || !selectedValue) {
        // 登録漏れで未確認を出さない規格は、判定そのものを行わない
        if (rule.missingBehavior === "ignore") {
            return null
        }

        return {
            status: "unknown",
            reasons: [`${rule.label}が未確認です`],
            details: createDetails("unknown"),
        }
    }

    // 数値規格の表記ゆれを吸収した比較用の値（数値でなければnull）
    const candidateComparable = rule.numeric
        ? normalizeNumericSpecificationValue(candidateValue)
        : candidateValue
    const selectedComparable = rule.numeric
        ? normalizeNumericSpecificationValue(selectedValue)
        : selectedValue

    // 数値規格が数値でない
    if (candidateComparable === null || selectedComparable === null) {
        return {
            status: "unknown",
            reasons: [`${rule.label}が未確認です`],
            details: createDetails("unknown"),
        }
    }

    // 許容差つきの数値規格（チェーンラインなど、カンマ区切りの複数値に対応）
    if (rule.toleranceMm !== undefined) {
        // 両側の正の数値一覧（カンマ区切りを展開して数値化）
        const firstNumbers = parsePositiveNumericSpecificationList(candidateValue)
        const secondNumbers = parsePositiveNumericSpecificationList(selectedValue)

        // 空や非数値、0以下が含まれる場合は未確認として扱う
        if (firstNumbers === null || secondNumbers === null) {
            return {
                status: "unknown",
                reasons: [`${rule.label}が未確認です`],
                details: createDetails("unknown"),
            }
        }

        // 複数値の中で最も近い組み合わせの差（mm）
        let minDifference = Number.POSITIVE_INFINITY

        for (const firstNumber of firstNumbers) {
            for (const secondNumber of secondNumbers) {
                const diff = Math.abs(firstNumber - secondNumber)

                // より近い組み合わせが見つかれば最小差を更新
                if (diff < minDifference) {
                    minDifference = diff
                }
            }
        }

        // 差が許容範囲内なら適合（浮動小数点の丸め誤差を微小値で吸収）
        if (minDifference <= rule.toleranceMm + FLOAT_TOLERANCE_EPSILON) {
            return {
                status: "compatible",
                reasons: [
                    `${rule.label}が適合します（差${minDifference.toFixed(1)}mm）`,
                ],
                details: createDetails("compatible"),
            }
        }

        // 差が大きい場合の表示名
        const difference = minDifference.toFixed(1)
        // 許容差を超えた差を非互換として扱うか
        const beyondIsIncompatible = rule.beyondToleranceStatus === "incompatible"

        // 調整では吸収できない差として非互換にする
        if (beyondIsIncompatible) {
            return {
                status: "incompatible",
                reasons: [
                    `${rule.label}が合いません（差${difference}mm）。取付調整では吸収できません`,
                ],
                details: createDetails("incompatible"),
            }
        }

        // 差が大きい場合は調整範囲の確認を促す
        return {
            status: "unknown",
            reasons: [
                `${rule.label}が離れています（差${difference}mm）。調整範囲を確認してください`,
            ],
            details: createDetails("unknown"),
        }
    }

    // 比較する規格値が一致
    if (specificationValuesMatch(candidateComparable, selectedComparable)) {
        return {
            status: "compatible",
            reasons: [`${rule.label}が適合します`],
            details: createDetails("compatible"),
        }
    }

    // 表記が違っても同じ規格として扱う値（700Cと29インチなど）
    if (
        equivalentSpecificationValuesMatch(
            rule.specificationKey,
            candidateComparable,
            selectedComparable,
        )
    ) {
        return {
            status: "compatible",
            reasons: [`${rule.label}が同じ規格のため適合します`],
            details: createDetails("compatible"),
        }
    }

    // ハブ側の値がカセット側の値を受け入れる（片方向）
    const acceptance = rule.acceptance

    // 受入ルールを持つ規格だけ判定
    if (acceptance) {
        // 候補がハブ側で選択済みがカセット側か
        const candidateIsHub =
            candidateCategory === acceptance.hubCategory &&
            selectedCategory === acceptance.cassetteCategory
        // 候補がカセット側で選択済みがハブ側か
        const selectedIsHub =
            selectedCategory === acceptance.hubCategory &&
            candidateCategory === acceptance.cassetteCategory

        // ハブ側とカセット側が1つずつそろう場合だけ判定
        if (candidateIsHub || selectedIsHub) {
            // ハブ側の規格値（ドライバの規格）
            const hubValue = candidateIsHub ? candidateValue : selectedValue
            // カセット側の規格値（ドライバの要求）
            const cassetteValue = candidateIsHub ? selectedValue : candidateValue

            // ハブ側がカセット側の値を受け入れる
            if (acceptanceValuesMatch(acceptance, hubValue, cassetteValue)) {
                return {
                    status: "compatible",
                    reasons: [`${rule.label}が適合します（${acceptance.note}）`],
                    details: createDetails("compatible"),
                }
            }
        }
    }

    // 保護カテゴリーを維持したまま選べない
    if (
        rule.protectedCategory &&
        (
            candidateCategory === rule.protectedCategory ||
            selectedCategory === rule.protectedCategory
        )
    ) {
        return {
            status: "incompatible",
            reasons: [
                `${rule.label}が一致しないため、${rule.protectedCategoryLabel}を維持したまま選択できません`,
            ],
            details: createDetails("incompatible"),
        }
    }

    return {
        status: "incompatible",
        reasons: [`${rule.label}が一致しません`],
        details: createDetails("incompatible"),
    }
}

// 上限ルール1件分の判定。上限と実値のどちらも未登録ならnullを返す
function compareByLimitRule(
    rule: LimitRule,
    candidate: CompatibilityInput,
    candidateCategory: string,
    selected: CompatibilityInput,
): PairCompatibilityResult | null {
    // 候補側が上限値を持つか（持たなければ選択済み側が上限値を持つ）
    const candidateIsLimit = candidateCategory === rule.limitCategory
    // 上限値を持つパーツ
    const limitPart = candidateIsLimit ? candidate : selected
    // 実値を持つパーツ
    const actualPart = candidateIsLimit ? selected : candidate
    // 上限値の規格値
    const limitValueText = getSpecification(limitPart, rule.limitSpecificationKey)
    // 実値の規格値
    const actualValueText = getSpecification(actualPart, rule.actualSpecificationKey)

    // 上限と実値のどちらも未登録
    if (!limitValueText && !actualValueText) {
        return null
    }

    // 候補側の表示用規格値（候補が上限側なら上限値）
    const candidateValue = candidateIsLimit
        ? getSpecification(candidate, rule.limitSpecificationKey)
        : getSpecification(candidate, rule.actualSpecificationKey)
    // 選択済み側の表示用規格値（選択済みが上限側なら上限値）
    const selectedValue = candidateIsLimit
        ? getSpecification(selected, rule.actualSpecificationKey)
        : getSpecification(selected, rule.limitSpecificationKey)

    // 規格名と両側の値は、すべての判定結果で同じ形で表示用に添える
    const createDetails = (status: CompatibilityStatus): CompatibilityDetail[] => {
        // 上限と実値が同じ規格、または実値側の表示名が無い場合は1件にまとめる
        if (
            rule.limitSpecificationKey === rule.actualSpecificationKey ||
            rule.actualLabel === undefined
        ) {
            return [{
                label: rule.label,
                status,
                specificationKey: rule.limitSpecificationKey,
                candidateValue,
                selectedValue,
            }]
        }

        // 上限と実値が別の規格なら、それぞれの値を分けて示す
        const limitPart = candidateIsLimit ? candidate : selected
        const actualPart = candidateIsLimit ? selected : candidate

        return [
            {
                label: rule.label,
                status,
                specificationKey: rule.limitSpecificationKey,
                candidateValue: candidateIsLimit
                    ? getSpecification(limitPart, rule.limitSpecificationKey)
                    : undefined,
                selectedValue: candidateIsLimit
                    ? undefined
                    : getSpecification(limitPart, rule.limitSpecificationKey),
            },
            {
                label: rule.actualLabel ?? rule.label,
                status,
                specificationKey: rule.actualSpecificationKey,
                candidateValue: candidateIsLimit
                    ? undefined
                    : getSpecification(actualPart, rule.actualSpecificationKey),
                selectedValue: candidateIsLimit
                    ? getSpecification(actualPart, rule.actualSpecificationKey)
                    : undefined,
            },
        ]
    }

    // 任意の上限が未登録なら、この組み合わせは判定しない
    if (rule.optionalLimit && !limitValueText) {
        return null
    }

    // 上限と実値の片方だけ未登録
    if (!limitValueText || !actualValueText) {
        // 登録漏れで未確認を出さない規格は、判定そのものを行わない
        if (rule.missingBehavior === "ignore") {
            return null
        }

        return {
            status: "unknown",
            reasons: [`${rule.label}が未確認です`],
            details: createDetails("unknown"),
        }
    }

    // 上限値（正の数値として扱う）
    const limitValue = parsePositiveNumericSpecification(limitValueText)
    // 実値（正の数値として扱う）
    const actualValue = parsePositiveNumericSpecification(actualValueText)

    // 上限値か実値が正の数値でない
    if (limitValue === null || actualValue === null) {
        return {
            status: "unknown",
            reasons: [`${rule.label}が未確認です`],
            details: createDetails("unknown"),
        }
    }

    // 実値が上限以下
    if (actualValue <= limitValue) {
        return {
            status: "compatible",
            reasons: [`${rule.label}が適合します`],
            details: createDetails("compatible"),
        }
    }

    // 実値が上限を超える
    // 実値側の名前がある場合は、どちらが大きいかを読み違えない文にする
    const reason = rule.actualLabel
        ? `${rule.actualLabel}${actualValue}${rule.unit}が${rule.label}${limitValue}${rule.unit}を超えています${rule.note ? `（${rule.note}）` : ""}`
        : `${rule.label}が上限を超えています（上限${limitValue}${rule.unit} / 実値${actualValue}${rule.unit}${rule.note ? `・${rule.note}` : ""}）`

    return {
        status: "incompatible",
        reasons: [reason],
        details: createDetails("incompatible"),
    }
}

// フレームの前後別ローター径の規格と表示名
type FrameRotorPositionSpecification = {
    specificationKey: string // 規格のキー
    label: string // 規格の表示名
    positionLabel: string // 前輪・後輪の表示名
}

// フレームの対応ローター径（前後別が未登録のときに使う単一値）の規格キー
const FRAME_ROTOR_MAX_SPECIFICATION_KEY = "max_rotor_diameter_mm"

// フレームの最小対応ローター径の規格キー
const FRAME_ROTOR_MIN_SPECIFICATION_KEY = "min_rotor_diameter_mm"

// フレームの最小対応ローター径の表示名
const FRAME_ROTOR_MIN_LABEL = "対応ローター径（最小）"

// フレームの前輪・後輪それぞれの上限規格
// 前後で上限が異なるフレームがあるため、ローターの取付位置で使い分ける
const FRAME_ROTOR_MAX_BY_POSITION: Record<
    "front" | "rear",
    FrameRotorPositionSpecification
> = {
    front: {
        specificationKey: "max_rotor_diameter_front_mm",
        label: "対応ローター径（前輪）",
        positionLabel: "前輪",
    },
    rear: {
        specificationKey: "max_rotor_diameter_rear_mm",
        label: "対応ローター径（後輪）",
        positionLabel: "後輪",
    },
}

// フレームの前輪・後輪それぞれの最小径の規格
// 前輪だけ最小径が大きいフレームがあるため、ローターの取付位置で使い分ける
const FRAME_ROTOR_MIN_BY_POSITION: Record<
    "front" | "rear",
    FrameRotorPositionSpecification
> = {
    front: {
        specificationKey: "min_rotor_diameter_front_mm",
        label: "対応ローター径（最小・前輪）",
        positionLabel: "前輪",
    },
    rear: {
        specificationKey: "min_rotor_diameter_rear_mm",
        label: "対応ローター径（最小・後輪）",
        positionLabel: "後輪",
    },
}

// フレームとディスクローターの前後別上限・最小径を比較
// 前後別の規格が未登録なら単一値で判定し、どちらも無ければ判定しない
function compareFrameRotorLimit(
    frame: CompatibilityInput,
    rotor: CompatibilityInput,
    rotorSlotKey: string | undefined,
    frameIsCandidate: boolean,
): PairCompatibilityResult | null {
    // ローターの取付位置（前輪・後輪・単一）
    const position = rotorSlotKey ? partPositionFromSlotKey(rotorSlotKey) : "single"
    // 取付位置に対応する前後別上限（単一枠は前後別を使わない）
    const positionLimit = position === "single"
        ? undefined
        : FRAME_ROTOR_MAX_BY_POSITION[position]
    // 前後別上限の規格値
    const positionMaxText = positionLimit
        ? getSpecification(frame, positionLimit.specificationKey)
        : undefined
    // 前後別上限で判定するか（未登録なら単一値へ切り替える）
    const usesPositionLimit = Boolean(positionLimit && positionMaxText)
    // 上限に使う規格キー（前後別が登録済みなら前後別、無ければ単一値）
    const maxSpecificationKey = usesPositionLimit && positionLimit
        ? positionLimit.specificationKey
        : FRAME_ROTOR_MAX_SPECIFICATION_KEY
    // 上限の表示名（単一値のときは従来の表示名を保つ）
    const maxLabel = usesPositionLimit && positionLimit
        ? positionLimit.label
        : "直付け対応ローター径"
    // 上限値
    const maxValueText = getSpecification(frame, maxSpecificationKey)
    // 取付位置に対応する前後別最小径（単一枠は前後別を使わない）
    const positionMinLimit = position === "single"
        ? undefined
        : FRAME_ROTOR_MIN_BY_POSITION[position]
    // 前後別最小径の規格値
    const positionMinText = positionMinLimit
        ? getSpecification(frame, positionMinLimit.specificationKey)
        : undefined
    // 前後別最小径で判定するか（未登録なら単一値へ切り替える）
    const usesPositionMin = Boolean(positionMinLimit && positionMinText)
    // 最小径に使う規格キー（前後別が登録済みなら前後別、無ければ単一値）
    const minSpecificationKey = usesPositionMin && positionMinLimit
        ? positionMinLimit.specificationKey
        : FRAME_ROTOR_MIN_SPECIFICATION_KEY
    // 最小径の表示名（単一値のときは従来の表示名を保つ）
    const minLabel = usesPositionMin && positionMinLimit
        ? positionMinLimit.label
        : FRAME_ROTOR_MIN_LABEL
    // 最小径
    const minValueText = getSpecification(frame, minSpecificationKey)
    // ローター径
    const rotorValueText = getSpecification(rotor, "rotor_diameter_mm")
    // ローター径（正の数値として読めなければnull）
    const rotorValue = parsePositiveNumericSpecification(rotorValueText)

    // 上限も最小径も未登録
    if (!maxValueText && !minValueText) {
        return null
    }

    // フレーム側の規格値を引く
    const getFrameValue = (specificationKey: string) =>
        getSpecification(frame, specificationKey)
    // 候補側の値（フレームが候補ならフレームの規格値、そうでなければローター径）
    const getCandidateValue = (specificationKey: string) =>
        frameIsCandidate ? getFrameValue(specificationKey) : rotorValueText
    // 選択済み側の値（フレームが選択済みならフレームの規格値、そうでなければローター径）
    const getSelectedValue = (specificationKey: string) =>
        frameIsCandidate ? rotorValueText : getFrameValue(specificationKey)

    // 規格1件分の内訳。候補と選択済みの向きを取り違えないようにする
    const createDetail = (
        label: string,
        specificationKey: string,
        status: CompatibilityStatus,
    ): CompatibilityDetail => ({
        label,
        status,
        specificationKey,
        candidateValue: getCandidateValue(specificationKey),
        selectedValue: getSelectedValue(specificationKey),
    })

    // 判定結果の理由（画面・APIに表示する文章）
    const reasonEntries: {text: string; status: CompatibilityStatus}[] = []
    // 規格ごとの判定結果
    const details: CompatibilityDetail[] = []
    // 非互換の判定を含むか
    let hasIncompatible = false
    // 未確認の判定を含むか
    let hasUnknown = false

    // 上限が登録されている場合だけ比較
    if (maxValueText) {
        // 上限値（正の数値として読めなければnull）
        const maxValue = parsePositiveNumericSpecification(maxValueText)

        // 上限かローター径が正の数値でない
        if (maxValue === null || rotorValue === null) {
            hasUnknown = true
            reasonEntries.push({text: `${maxLabel}が未確認です`, status: "unknown"})
            details.push(createDetail(maxLabel, maxSpecificationKey, "unknown"))
        // ローター径が上限を超える
        } else if (rotorValue > maxValue) {
            hasIncompatible = true
            // 前後別の上限を使った場合は、どちらの位置の上限かを明記する
            if (usesPositionLimit && positionLimit) {
                reasonEntries.push({
                    text:
                        `${positionLimit.positionLabel}のローター径${rotorValueText}mmが` +
                        `フレームの${positionLimit.label}${maxValueText}mmを超えています（アダプター無し）`,
                    status: "incompatible",
                })
            } else {
                reasonEntries.push({
                    text:
                        `直付け対応ローター径が上限を超えています` +
                        `（上限${maxValueText}mm / 実値${rotorValueText}mm・アダプター無し）`,
                    status: "incompatible",
                })
            }
            details.push(createDetail(maxLabel, maxSpecificationKey, "incompatible"))
        // ローター径が上限以下
        } else {
            reasonEntries.push({
                text: usesPositionLimit && positionLimit
                    ? `ローター径${rotorValueText}mmはフレームの${positionLimit.label}${maxValueText}mm以内です`
                    : "直付け対応ローター径が適合します",
                status: "compatible",
            })
            details.push(createDetail(maxLabel, maxSpecificationKey, "compatible"))
        }
    }

    // 最小径が登録されている場合だけ比較
    if (minValueText) {
        // 最小径（正の数値として読めなければnull）
        const minValue = parsePositiveNumericSpecification(minValueText)

        // 最小径かローター径が正の数値でない
        if (minValue === null || rotorValue === null) {
            hasUnknown = true
            reasonEntries.push({text: `${minLabel}が未確認です`, status: "unknown"})
            details.push(createDetail(
                minLabel,
                minSpecificationKey,
                "unknown",
            ))
        // ローター径が最小径を下回る
        } else if (rotorValue < minValue) {
            hasIncompatible = true
            reasonEntries.push({
                text: `ローター径${rotorValueText}mmがフレームの${minLabel}${minValueText}mmを下回っています`,
                status: "incompatible",
            })
            details.push(createDetail(
                minLabel,
                minSpecificationKey,
                "incompatible",
            ))
        // ローター径が最小径以上
        } else {
            reasonEntries.push({
                text: `ローター径${rotorValueText}mmはフレームの${minLabel}${minValueText}mm以上です`,
                status: "compatible",
            })
            details.push(createDetail(
                minLabel,
                minSpecificationKey,
                "compatible",
            ))
        }
    }

    // 最も重い判定結果を採用
    const status: CompatibilityStatus = hasIncompatible
        ? "incompatible"
        : hasUnknown
            ? "unknown"
            : "compatible"
    // 最終結果が非互換・未確認なら、同時に成り立った「適合」の理由は表示しない
    const reasons = reasonEntries
        .filter((entry) => status === "compatible" || entry.status !== "compatible")
        .map((entry) => entry.text)
    // 非互換の判定だけの理由
    const incompatibleReasons = reasonEntries
        .filter((entry) => entry.status === "incompatible")
        .map((entry) => entry.text)

    return {status, reasons, incompatibleReasons, details}
}

// 範囲ルール1件分の判定。対応範囲と実値のどちらも未登録ならnullを返す
function compareByRangeRule(
    rule: RangeRule,
    candidate: CompatibilityInput,
    candidateCategory: string,
    selected: CompatibilityInput,
): PairCompatibilityResult | null {
    // 候補側が対応範囲を持つか（持たなければ選択済み側が対応範囲を持つ）
    const candidateIsRange = candidateCategory === rule.rangeCategory
    // 対応範囲を持つパーツ
    const rangePart = candidateIsRange ? candidate : selected
    // 実値を持つパーツ
    const actualPart = candidateIsRange ? selected : candidate
    // 対応範囲の下限
    const minValueText = getSpecification(rangePart, rule.minSpecificationKey)
    // 対応範囲の上限
    const maxValueText = getSpecification(rangePart, rule.maxSpecificationKey)
    // 実値
    const actualValueText = getSpecification(actualPart, rule.actualSpecificationKey)

    // 対応範囲と実値のどちらも未登録
    if (!minValueText && !maxValueText && !actualValueText) {
        return null
    }

    // 対応範囲を下限〜上限の1つの表示用の値にまとめる
    const rangeText = minValueText && maxValueText
        ? `${minValueText}〜${maxValueText}${rule.unit}`
        : undefined

    // 規格名と両側の値は、すべての判定結果で同じ形で表示用に添える
    const createDetails = (status: CompatibilityStatus): CompatibilityDetail[] => [
        {
            label: rule.actualLabel,
            status,
            specificationKey: rule.actualSpecificationKey,
            candidateValue: candidateIsRange ? undefined : actualValueText,
            selectedValue: candidateIsRange ? actualValueText : undefined,
        },
        {
            label: rule.label,
            status,
            candidateValue: candidateIsRange ? rangeText : undefined,
            selectedValue: candidateIsRange ? undefined : rangeText,
        },
    ]

    // 実値が未登録
    if (!actualValueText) {
        return createMissingResult(rule.missingBehavior, rule.actualLabel, createDetails)
    }

    // 対応範囲の下限・上限がそろっていない
    if (!minValueText || !maxValueText) {
        return createMissingResult(rule.missingBehavior, rule.label, createDetails)
    }

    const minValue = parsePositiveNumericSpecification(minValueText) // 対応範囲下限の正の数値
    const maxValue = parsePositiveNumericSpecification(maxValueText) // 対応範囲上限の正の数値
    const actualValue = parsePositiveNumericSpecification(actualValueText) // 実値の正の数値

    // 対応範囲か実値が正の数値でない
    if (minValue === null || maxValue === null || actualValue === null) {
        return {
            status: "unknown",
            reasons: [`${rule.label}が未確認です`],
            details: createDetails("unknown"),
        }
    }

    // 許容差を適用しない規格値か（フックレスなど安全側で厳密に見る場合）
    const excludesTolerance = rule.toleranceExcludedKey !== undefined &&
        rule.toleranceExcludedValues !== undefined &&
        rule.toleranceExcludedValues.includes(
            getSpecification(actualPart, rule.toleranceExcludedKey) ?? "",
        )
    // 許容する差（未指定・除外条件に該当する場合は0mm）
    const tolerance = excludesTolerance ? 0 : (rule.toleranceMm ?? 0)
    // 許容差を含めた下限・上限（浮動小数点の丸め誤差を微小値で吸収）
    const allowedMin = minValue - tolerance - FLOAT_TOLERANCE_EPSILON
    const allowedMax = maxValue + tolerance + FLOAT_TOLERANCE_EPSILON

    // 許容差を超えて対応範囲の外
    // 推奨範囲は目安で、実使用できる場合があるため非互換にはしない
    if (actualValue < allowedMin || actualValue > allowedMax) {
        // 範囲外の状態（フックレスは推奨外、それ以外は設定値に従う）
        const outsideStatus: CompatibilityStatus = excludesTolerance
            ? "advisory"
            : (rule.outsideRangeStatus ?? "unknown")
        // 範囲外であることを示す理由
        const outsideReason =
            `${rule.actualLabel}${actualValue}${rule.unit}は` +
            `${rule.label}${minValue}〜${maxValue}${rule.unit}の推奨範囲外です`
        // 理由の補足（適合扱いにする場合だけ注意書きを添える）
        const outsideSuffix = outsideStatus === "compatible" ? "（メーカー推奨外）" : ""
        // 範囲外の理由を添えて判定する
        return {
            status: outsideStatus,
            reasons: [`${outsideReason}${outsideSuffix}`],
            details: createDetails(outsideStatus),
        }
    }

    // 対応範囲の外だが許容差の内側（浮動小数点の丸め誤差を微小値で吸収）
    if (
        actualValue < minValue - FLOAT_TOLERANCE_EPSILON ||
        actualValue > maxValue + FLOAT_TOLERANCE_EPSILON
    ) {
        return {
            status: "compatible",
            reasons: [
                `${rule.actualLabel}${actualValue}${rule.unit}は${rule.label}${minValue}〜${maxValue}${rule.unit}から` +
                    `許容差${tolerance}${rule.unit}以内です`,
            ],
            details: createDetails("compatible"),
        }
    }

    return {
        status: "compatible",
        reasons: [
            `${rule.actualLabel}${actualValue}${rule.unit}は${rule.label}${minValue}〜${maxValue}${rule.unit}の範囲内です`,
        ],
        details: createDetails("compatible"),
    }
}

// 非互換の組み合わせ1件分の判定。どちらの規格も未登録ならnullを返す
function compareByIncompatibilityRule(
    rule: IncompatibilityRule,
    candidate: CompatibilityInput,
    candidateCategory: string,
    selected: CompatibilityInput,
): PairCompatibilityResult | null {
    // 候補側が1つ目の値を持つか（持たなければ選択済み側が1つ目の値を持つ）
    const candidateIsFirst = candidateCategory === rule.firstCategory
    // 1つ目の値を持つパーツ
    const firstPart = candidateIsFirst ? candidate : selected
    // 2つ目の値を持つパーツ
    const secondPart = candidateIsFirst ? selected : candidate
    // 1つ目の規格値
    const firstValueText = getSpecification(firstPart, rule.firstSpecificationKey)
    // 2つ目の規格値
    const secondValueText = getSpecification(secondPart, rule.secondSpecificationKey)

    // どちらの規格も未登録
    if (!firstValueText && !secondValueText) {
        return null
    }

    // 規格名と両側の値は、すべての判定結果で同じ形で表示用に添える
    const createDetails = (status: CompatibilityStatus): CompatibilityDetail[] => [
        {
            label: rule.firstLabel,
            status,
            specificationKey: rule.firstSpecificationKey,
            candidateValue: candidateIsFirst ? firstValueText : undefined,
            selectedValue: candidateIsFirst ? undefined : firstValueText,
        },
        {
            label: rule.secondLabel,
            status,
            specificationKey: rule.secondSpecificationKey,
            candidateValue: candidateIsFirst ? undefined : secondValueText,
            selectedValue: candidateIsFirst ? secondValueText : undefined,
        },
    ]

    // 1つ目の規格が未登録
    if (!firstValueText) {
        return {
            status: "unknown",
            reasons: [`${rule.firstLabel}が未確認です`],
            details: createDetails("unknown"),
        }
    }

    // 2つ目の規格が未登録
    if (!secondValueText) {
        return {
            status: "unknown",
            reasons: [`${rule.secondLabel}が未確認です`],
            details: createDetails("unknown"),
        }
    }

    // 両側のカンマ区切り複数値を展開して、全組み合わせが非互換に該当するか判定
    const firstValues = splitSpecificationValues(firstValueText)
    const secondValues = splitSpecificationValues(secondValueText)
    const ruleFirstValues = splitSpecificationValues(rule.firstValue)
    const ruleSecondValues = splitSpecificationValues(rule.secondValue)
    // 適合可能な組み合わせが1つも残らない場合だけ非互換にする
    const allPairsIncompatible =
        firstValues.length > 0 &&
        secondValues.length > 0 &&
        firstValues.every((firstValue) =>
            secondValues.every(
                (secondValue) =>
                    ruleFirstValues.includes(firstValue) &&
                    ruleSecondValues.includes(secondValue),
            ),
        )

    // 非互換になる値の組み合わせしか取れない場合
    if (allPairsIncompatible) {
        return {
            status: "incompatible",
            reasons: [rule.reason],
            details: createDetails("incompatible"),
        }
    }

    // 装着できる組み合わせは、この規格では判定しない（他のルールに委ねる）
    if (rule.skipWhenNotMatched) {
        return null
    }

    // 非互換の組み合わせ以外は適合
    return {
        status: "compatible",
        reasons: [`${rule.firstLabel}と${rule.secondLabel}が適合します`],
        details: createDetails("compatible"),
    }
}

// 規格ごとの詳細を持たない判定結果に、規格名だけの詳細を補う
// コックピットやカテゴリーの占有のように、値の一致では表せない判定で使う
function withSummaryDetail(
    result: PairCompatibilityResult,
    label: string,
): PairCompatibilityResult {
    // 内訳があればそのまま返す
    if (result.details && result.details.length > 0) {
        return result
    }

    return {
        ...result,
        details: [{label, status: result.status}],
    }
}

// 判定ルールが対象にするカテゴリーの組み合わせを返す
// 計測ツールが対象を手書きせず、実装と同じ組み合わせを測るために使う
export function getRuleCategoryPairs(): [string, string][] {
    // 重複を除いたカテゴリーの組み合わせ
    const pairs = new Map<string, [string, string]>()

    // 1組のカテゴリーを登録する
    const addPair = (categories: readonly [string, string]) => {
        // 同じ組み合わせを2回登録しないよう、順序をそろえたキーで判定する
        const key = [...categories].sort().join("|")
        // 既に登録済みなら何もしない
        if (pairs.has(key)) return
        pairs.set(key, [...categories] as [string, string])
    }

    // 一致・範囲・非互換のルールから組み合わせを集める
    for (const rule of [...EQUALITY_RULES, ...RANGE_RULES, ...INCOMPATIBILITY_RULES]) {
        addPair(rule.categories)
    }
    // 上限ルールから組み合わせを集める
    for (const rule of LIMIT_RULES) {
        addPair(rule.categories)
    }
    // 専用の判定を持つ組み合わせも対象に含める
    // コックピット・タイヤ・ローターはルール配列とは別の関数で判定する
    for (const pair of [
        ["frame", "disc_rotor"],
        ["frame", "handlebar"],
        ["frame", "stem"],
        ["stem", "handlebar"],
        ["frame", "tire"],
        ["tire", "inner_tube"],
        ["wheel", "inner_tube"],
    ] as [string, string][]) {
        addPair(pair)
    }

    return Array.from(pairs.values())
}

// 2パーツ間の規格判定。対象カテゴリーの組み合わせがなければnullを返す
// スロットキーは前後で規格を使い分ける判定（フレームのローター径）にだけ使う
export function compareParts(
    candidate: CompatibilityInput,
    candidateCategory: string,
    selected: CompatibilityInput,
    selectedCategory: string,
    candidateSlotKey?: string,
    selectedSlotKey?: string,
): PairCompatibilityResult | null {
    const candidateBlocksSelectedCategory = blocksCategory(candidate, selectedCategory)
    const selectedBlocksCandidateCategory = blocksCategory(selected, candidateCategory)

    // どちらかがカテゴリーを占有
    if (candidateBlocksSelectedCategory || selectedBlocksCandidateCategory) {
        // 一体型パーツや付属コックピットとの二重選択を拒否
        return {
            status: "incompatible",
            reasons: ["別の選択パーツが対象カテゴリーを占有するため同時に選択できません"],
            details: [{label: "カテゴリーの占有", status: "incompatible"}],
        }
    }

    const cockpitResult = compareCockpitParts(
        candidate,
        candidateCategory,
        selected,
        selectedCategory,
    )

    // コックピットの判定結果
    if (cockpitResult) {
        return withSummaryDetail(cockpitResult, "コックピット")
    }

    // ホイールとチューブの組み合わせ
    if (hasCategoryPair(candidateCategory, selectedCategory, ["wheel", "inner_tube"])) {
        const wheel = candidateCategory === "wheel" ? candidate : selected

        // フックレスリムはチューブレス専用のため、チューブを選べない
        if (getSpecification(wheel, "rim_tire_interface") === "hookless") {
            return {
                status: "incompatible",
                reasons: ["フックレスリムはチューブレス専用のため、チューブを選べません"],
                // 内訳に規格値は無いため、理由文をそのまま表示させる
                details: [{label: "チューブレス", status: "incompatible"}],
            }
        }

        return null
    }

    // タイヤとチューブの組み合わせ
    if (hasCategoryPair(candidateCategory, selectedCategory, ["tire", "inner_tube"])) {
        const tire = candidateCategory === "tire" ? candidate : selected
        const tube = candidateCategory === "inner_tube" ? candidate : selected

        return withSummaryDetail(
            compareTireAndTube(tire, tube, candidateCategory === "tire"),
            "タイヤサイズ",
        )
    }

    // フレームとタイヤの組み合わせ
    if (hasCategoryPair(candidateCategory, selectedCategory, ["frame", "tire"])) {
        const frame = candidateCategory === "frame" ? candidate : selected
        const tire = candidateCategory === "tire" ? candidate : selected

        const result = compareFrameAndTire(frame, tire)

        // 比較対象なし
        if (!result) {
            return null
        }

        // 値は単位つきで整形済みのため、規格キーを付けずに表示
        const tireWidth = getSpecification(tire, "tire_width_mm")
        const maxWidth = getSpecification(frame, "max_tire_width_mm")
        const tireValue = tireWidth ? `${tireWidth}mm` : undefined
        const frameValue = maxWidth ? `最大${maxWidth}mm` : undefined

        return {
            ...result,
            details: [{
                label: "タイヤ幅",
                status: result.status,
                candidateValue: candidateCategory === "tire" ? tireValue : frameValue,
                selectedValue: candidateCategory === "tire" ? frameValue : tireValue,
            }],
        }
    }

    // フレームとディスクローターの組み合わせ
    if (hasCategoryPair(candidateCategory, selectedCategory, ["frame", "disc_rotor"])) {
        // 候補側がフレームか
        const frameIsCandidate = candidateCategory === "frame"
        // フレーム側のパーツ
        const frame = frameIsCandidate ? candidate : selected
        // フレームと組むローター
        const rotor = frameIsCandidate ? selected : candidate
        // ローター側のスロットキー（前輪・後輪の上限を選ぶ）
        const rotorSlotKey = frameIsCandidate ? selectedSlotKey : candidateSlotKey
        // フレームの対応ローター径との判定結果
        const result = compareFrameRotorLimit(
            frame,
            rotor,
            rotorSlotKey,
            frameIsCandidate,
        )

        // 判定対象の規格が無ければnullを返す
        return result
    }

    // 同じカテゴリー同士はルール対象外のため早期に未判定へ返す
    if (candidateCategory === selectedCategory) {
        return combinePairResults([])
    }

    // 該当するカテゴリーペアのルール束だけを索引から取得
    const pairRules = RULES_BY_CATEGORY_PAIR.get(
        createCategoryPairKey(candidateCategory, selectedCategory),
    )

    // 定義済みルールが存在しないカテゴリーペアは走査せず返す
    if (!pairRules) {
        return combinePairResults([])
    }

    // 該当する一致ルールをすべて評価し、結果をまとめる
    const ruleResults: PairCompatibilityResult[] = []

    for (const rule of pairRules.equality) {
        // 機械式ブレーキには油種が無いため、フルードの比較をしない
        if (
            rule.specificationKey === "brake_fluid" &&
            isMechanicalBrakePair(candidate, selected)
        ) {
            continue
        }

        // キャリパーを同梱しないコンポセットは、パッド形状を持たないため比較しない
        // パッドの適合はキャリパー側のルールで判定する
        if (
            rule.specificationKey === "pad_family" &&
            isGroupsetPairWithoutCaliper(
                candidate,
                candidateCategory,
                selected,
                selectedCategory,
            )
        ) {
            continue
        }

        // ベアリングキットはフレーム規格を持たないため比較しない
        if (skipsBearingKitRule(rule, candidate, selected)) {
            continue
        }

        const result = compareByEqualityRule(
            rule,
            candidate,
            candidateCategory,
            selected,
            selectedCategory,
        )

        // 評価した結果を配列へ追加
        if (result) {
            ruleResults.push(result)
        }
    }

    // 該当する上限ルールをすべて評価し、一致ルールの結果へまとめる
    for (const rule of pairRules.limit) {
        // 上限ルール1件分の判定結果
        const result = compareByLimitRule(
            rule,
            candidate,
            candidateCategory,
            selected,
        )

        // 評価した結果を配列へ追加
        if (result) {
            ruleResults.push(result)
        }
    }

    // 該当する範囲ルールをすべて評価し、一致ルールの結果へまとめる
    for (const rule of pairRules.range) {
        // 範囲ルール1件分の判定結果
        const result = compareByRangeRule(
            rule,
            candidate,
            candidateCategory,
            selected,
        )

        // 評価した結果を配列へ追加
        if (result) {
            ruleResults.push(result)
        }
    }

    // 該当する非互換ルールをすべて評価し、一致ルールの結果へまとめる
    for (const rule of pairRules.incompatibility) {
        // 非互換ルール1件分の判定結果
        const result = compareByIncompatibilityRule(
            rule,
            candidate,
            candidateCategory,
            selected,
        )

        // 評価した結果を配列へ追加
        if (result) {
            ruleResults.push(result)
        }
    }

    return combinePairResults(ruleResults)
}



// どちらかが機械式ブレーキの組み合わせか判定する
function isMechanicalBrakePair(
    candidate: CompatibilityInput,
    selected: CompatibilityInput,
): boolean {
    // 片側でも機械式と分かれば油種の比較は不要
    return getSpecification(candidate, "brake_actuation") === "mechanical" ||
        getSpecification(selected, "brake_actuation") === "mechanical"
}

// キャリパーを同梱しないコンポセットとブレーキパッドの組み合わせか判定する

function isGroupsetPairWithoutCaliper(
    candidate: CompatibilityInput,
    candidateCategory: string,
    selected: CompatibilityInput,
    selectedCategory: string,
): boolean {
    // コンポセット側のパーツ
    const groupset = candidateCategory === "groupset"
        ? candidate
        : selectedCategory === "groupset"
            ? selected
            : null
    // パッド側のパーツ
    const pad = candidateCategory === "brake_pad"
        ? candidate
        : selectedCategory === "brake_pad"
            ? selected
            : null

    if (!groupset || !pad) {
        return false
    }

    // パッド形状を持つセットは従来どおり比較する
    if (getSpecification(groupset, "pad_family")) {
        return false
    }

    // キャリパーを同梱しないセットは、パッドとの比較対象外
    return !blocksCategory(groupset, "brake_caliper")
}

// 構成全体の非互換・未確認

export type CompatibilityIssue = {
    slotKeys: string[] // 問題が起きているスロットキー
    partIds: number[] // 問題が起きているパーツID
    reasons: string[] // 問題の理由（画面・APIに表示する文章）
    incompatibleReasons: string[] // 非互換の判定だけの理由（非互換でなければ空）
    status: "incompatible" | "unknown" // 問題の種類（非互換 | 未確認）
}

// スロットキーから取付位置を求める
function partPositionFromSlotKey(slotKey: string): "single" | "front" | "rear" {
    const position = slotKey.split(":")[1]

    return position === "front" || position === "rear"
        ? position
        : "single"
}

// スロットキーからカテゴリーを求める
function categoryKeyFromSlotKey(slotKey: string) {
    const separatorIndex = slotKey.indexOf(":")

    return separatorIndex === -1
        ? slotKey
        : slotKey.slice(0, separatorIndex)
}

// 前輪専用・後輪専用の有効な対応位置か判定
export function isRestrictedAllowedPosition(
    allowedPosition: string | null | undefined,
): allowedPosition is "front" | "rear" {
    return allowedPosition === "front" || allowedPosition === "rear"
}

// 対応位置(allowed_position)とスロット位置が食い違うか判定
// フロント選択・API保存・一括診断で同じ基準を使うために共通化
export function isAllowedPositionMismatch(
    allowedPosition: string | null | undefined,
    slotPosition: string | null | undefined,
): boolean {
    // 前輪専用・後輪専用以外の値は位置制限なしとして扱う
    if (!isRestrictedAllowedPosition(allowedPosition)) {
        return false
    }

    // 前後位置を持たない単一枠は位置の食い違いを判定しない
    if (slotPosition !== "front" && slotPosition !== "rear") {
        return false
    }

    return allowedPosition !== slotPosition
}

// 対応位置(allowed_position)とスロット位置の食い違い理由を返す
// 前輪・後輪専用パーツを反対側へ置けないようにするため、単一枠は判定しない
function findPositionMismatchReason(
    slotKey: string,
    part: CompatibilityInput,
): string | null {
    const allowedPosition = getSpecification(part, "allowed_position")
    const slotPosition = partPositionFromSlotKey(slotKey)

    // 前輪専用・後輪専用の食い違いが無ければ判定しない
    if (!isAllowedPositionMismatch(allowedPosition, slotPosition)) {
        return null
    }

    // 対応位置とスロット位置の表示名（前輪・後輪）
    const allowedLabel = allowedPosition === "front" ? "前輪" : "後輪"
    const slotLabel = slotPosition === "front" ? "前輪" : "後輪"

    return `${allowedLabel}専用の製品のため、${slotLabel}には取り付けられません`
}

// 前後位置の比較対象か判定
export function appliesToPosition(targetSlotKey: string, selectedSlotKey: string) {
    // 単一枠は前後共通、前後枠は同じ位置だけを比較
    const targetPosition = partPositionFromSlotKey(targetSlotKey)
    const selectedPosition = partPositionFromSlotKey(selectedSlotKey)

    return (
        targetPosition === "single" ||
        selectedPosition === "single" ||
        targetPosition === selectedPosition
    )
}

// 構成全体の規格不一致・規格未確認を、重複なしで一覧化
export function findCompatibilityIssues(
    parts: {slotKey: string; part: CompatibilityInput & {id: number}}[],
): CompatibilityIssue[] {
    const issues = new Map<string, CompatibilityIssue>()

    for (const {slotKey, part} of parts) {
        // 対応位置とスロット位置の食い違い理由（食い違いなしはnull）
        const positionMismatchReason = findPositionMismatchReason(slotKey, part)

        // 対応位置がスロット位置と合う
        if (!positionMismatchReason) {
            continue
        }

        // 同じスロット・理由の位置問題は一度だけ登録する
        issues.set(`${slotKey}::${positionMismatchReason}`, {
            slotKeys: [slotKey],
            partIds: [part.id],
            reasons: [positionMismatchReason],
            incompatibleReasons: [positionMismatchReason],
            status: "incompatible",
        })
    }

    for (const [index, candidate] of parts.entries()) {
        for (const selected of parts.slice(index + 1)) {
            // 前後位置が対象外
            if (!appliesToPosition(candidate.slotKey, selected.slotKey)) {
                continue
            }

            const result = compareParts(
                candidate.part,
                candidate.part.categoryKey ??
                    categoryKeyFromSlotKey(candidate.slotKey),
                selected.part,
                selected.part.categoryKey ??
                    categoryKeyFromSlotKey(selected.slotKey),
                candidate.slotKey,
                selected.slotKey,
            )

            // 適合、または判定が無い
            if (!result || result.status === "compatible") {
                continue
            }

            const pair = [candidate, selected].sort((first, second) =>
                first.slotKey.localeCompare(second.slotKey),
            )
            const slotKeys = pair.map((item) => item.slotKey)
            const reasons = Array.from(new Set(result.reasons)).sort()
            // 非互換の判定だけの理由（未確認なら空）
            const incompatibleReasons = Array.from(new Set(
                result.incompatibleReasons ??
                    (result.status === "incompatible" ? result.reasons : []),
            )).sort()
            const key = `${slotKeys.join("|")}::${reasons.join("|")}`
            const existing = issues.get(key)

            // 同じパーツ組み合わせの結果は、重要度の高い方を残す
            // 重い順: 非互換 > 未確認 > 推奨外
            const statusRank = {advisory: 1, unknown: 2, incompatible: 3} as const

            // 推奨外は保存を妨げないため、非互換・未確認の記録対象から外す
            const status = result.status
            if (status === "advisory") {
                continue
            }

            if (!existing || statusRank[status] > statusRank[existing.status]) {
                issues.set(key, {
                    slotKeys,
                    partIds: pair.map((item) => item.part.id),
                    reasons,
                    incompatibleReasons,
                    status,
                })
            }
        }
    }

    return Array.from(issues.values())
}
