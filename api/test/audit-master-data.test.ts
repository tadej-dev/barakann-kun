import {afterAll, beforeAll, describe, expect, it} from "vitest"

import {EQUIVALENT_VALUE_GROUPS} from "../../shared/part-compatibility-core"
import {createMigratedSqliteD1, createSqliteD1} from "./support/sqlite-d1"

// @ts-expect-error 監査スクリプト(.mjs)は型定義ファイルを持たないため
import {AUDIT_QUERIES, CATEGORY_SPEC_KEYS, WHEEL_DIAMETER_VALUES, auditMasterData} from "../scripts/audit-master-data.mjs"

// テストで使うカテゴリーID(初期スキーマの並び)
const FRAME_CATEGORY_ID = 1 // フレーム
const GROUPSET_CATEGORY_ID = 2 // コンポセット
const SHIFT_BRAKE_LEVER_CATEGORY_ID = 3 // シフトレバー(ブレーキ一体型)
const FRONT_DERAILLEUR_CATEGORY_ID = 4 // フロントディレイラー
const REAR_DERAILLEUR_CATEGORY_ID = 5 // リアディレイラー
const CRANKSET_CATEGORY_ID = 6 // クランクセット
const CASSETTE_CATEGORY_ID = 7 // カセット
const CHAIN_CATEGORY_ID = 8 // チェーン
const BRAKE_PAD_CATEGORY_ID = 11 // ブレーキパッド
const HANDLEBAR_CATEGORY_ID = 16 // ハンドル
const STEM_CATEGORY_ID = 17 // ステム
const SEATPOST_CATEGORY_ID = 19 // シートポスト
const PEDAL_CATEGORY_ID = 21 // ペダル

// 監査に渡すパーツ行
type PartRow = {
    id: number // パーツID
    brand_id: number // ブランドID
    category_id: number // カテゴリーID
    name: string // パーツ名
    model_name: string | null // モデル名
    weight: number // 重量(g)
}

// 監査に渡すカテゴリー行
type CategoryRow = {
    id: number // カテゴリーID
    key: string // カテゴリーキー
}

// 監査に渡す占有行
type BlockedCategoryRow = {
    part_id: number // 占有するパーツのID
    category_id: number // 占有するカテゴリーID
}

// 監査に渡す同梱品行
type IncludedItemRow = {
    part_id: number // 同梱するパーツのID
    item_name: string // 同梱品名
    included_category_id: number | null // 同梱品のカテゴリーID
    weight: number | null // 同梱品の重量(g)
}

// 監査に渡す規格行
type SpecificationRow = {
    part_id: number // 規格を持つパーツのID
    spec_key: string // 規格キー
    spec_value: string // 規格値
}

// 監査に渡すマスターデータ一式
type AuditData = {
    parts: PartRow[] // パーツ本体
    categories: CategoryRow[] // カテゴリー
    brands: {id: number; name: string}[] // ブランド
    blockedCategories: BlockedCategoryRow[] // 専用パーツが占有するカテゴリー
    includedItems: IncludedItemRow[] // 同梱品
    specifications: SpecificationRow[] // 規格
}

// 監査結果(進捗は未登録のフレーム行)
type AuditResult = {
    failures: string[] // 失敗にする指摘
    notices: string[] // 通知だけにする指摘
    progress: {
        framesWithoutForkSpecs: PartRow[] // フロントフォークの規格が未登録のフレーム
        framesWithoutWeightScope: PartRow[] // 重量の範囲が未登録のフレーム
    }
}

// 型定義のない監査関数へ、テスト用の型を付ける
const audit = auditMasterData as (data: AuditData) => AuditResult

// 監査に渡すパーツ行を作る(名前・モデル名・重量は必要に応じて上書き)
function createPart(
    id: number,
    categoryId: number,
    overrides: Partial<Omit<PartRow, "id" | "category_id">> = {},
): PartRow {
    return {
        id,
        category_id: categoryId,
        brand_id: 1,
        name: `パーツ${id}`,
        model_name: null,
        weight: 1200,
        ...overrides,
    }
}

// テストで使う全カテゴリー(初期スキーマの並び)
const CATEGORIES: CategoryRow[] = [
    {id: FRAME_CATEGORY_ID, key: "frame"},
    {id: GROUPSET_CATEGORY_ID, key: "groupset"},
    {id: SHIFT_BRAKE_LEVER_CATEGORY_ID, key: "shift_brake_lever"},
    {id: FRONT_DERAILLEUR_CATEGORY_ID, key: "front_derailleur"},
    {id: REAR_DERAILLEUR_CATEGORY_ID, key: "rear_derailleur"},
    {id: CRANKSET_CATEGORY_ID, key: "crankset"},
    {id: CASSETTE_CATEGORY_ID, key: "cassette"},
    {id: CHAIN_CATEGORY_ID, key: "chain"},
    {id: 9, key: "bottom_bracket"},
    {id: 10, key: "brake_caliper"},
    {id: BRAKE_PAD_CATEGORY_ID, key: "brake_pad"},
    {id: 12, key: "disc_rotor"},
    {id: 13, key: "wheel"},
    {id: 14, key: "tire"},
    {id: 15, key: "inner_tube"},
    {id: HANDLEBAR_CATEGORY_ID, key: "handlebar"},
    {id: STEM_CATEGORY_ID, key: "stem"},
    {id: 18, key: "bar_tape"},
    {id: SEATPOST_CATEGORY_ID, key: "seatpost"},
    {id: 20, key: "saddle"},
    {id: PEDAL_CATEGORY_ID, key: "pedal"},
]

// フレームに登録する規格一式(必須・条件付き・任意・重量の内訳)
const FRAME_SPECS: Record<string, string> = {
    wheel_diameter: "700C",
    bb_standard: "bsa",
    brake_mount: "flat_mount",
    max_tire_width_mm: "32",
    cockpit_interface: "standard_1_1_8",
    cockpit_connection: "integrated_only",
    seatpost_diameter_mm: "27.2",
    steerer_standard: "tapered_1_1_8_1_5",
    max_rotor_diameter_mm: "160",
    cockpit_replaceable: "true",
    weight_scope: "frame_and_fork",
    frame_weight_g: "800",
    fork_weight_g: "400",
    weight_source: "official",
    front_axle: "12x100",
}

// 指定IDのフレームに規格一式を追加する(除外する規格キーを指定できる)
function addFrameSpecs(data: AuditData, partId: number, excludedKeys: string[] = []): void {
    for (const [specKey, specValue] of Object.entries(FRAME_SPECS)) {
        // 除外指定のある規格は追加しない
        if (excludedKeys.includes(specKey)) continue
        data.specifications.push({part_id: partId, spec_key: specKey, spec_value: specValue})
    }
}

// 失敗が無い最小の監査データ(フレーム1件)を作る
// 未使用のカテゴリー・ブランドは通知になるため、通知の検証では除外する
function createValidData(): AuditData {
    const data: AuditData = {
        parts: [createPart(1, FRAME_CATEGORY_ID)],
        categories: CATEGORIES.map((category) => ({...category})),
        brands: [{id: 1, name: "Test Brand"}],
        blockedCategories: [],
        includedItems: [],
        specifications: [],
    }
    addFrameSpecs(data, 1)
    return data
}

// 規格値の検査用に、指定カテゴリーのパーツと規格を追加する
function addPartWithSpecs(
    data: AuditData,
    categoryId: number,
    specs: Record<string, string>,
): void {
    // 既存のパーツと重ならないID
    const partId = 100
    data.parts.push(createPart(partId, categoryId))
    for (const [specKey, specValue] of Object.entries(specs)) {
        data.specifications.push({part_id: partId, spec_key: specKey, spec_value: specValue})
    }
}


// 名前を指定してパーツと規格を追加する
function addPartWithNameAndSpecs(
    data: AuditData,
    categoryId: number,
    name: string,
    specs: Record<string, string>,
): void {
    // 既存のパーツと重ならないID
    const partId = 100
    data.parts.push({...createPart(partId, categoryId), name})
    for (const [specKey, specValue] of Object.entries(specs)) {
        data.specifications.push({part_id: partId, spec_key: specKey, spec_value: specValue})
    }
}


// 最小データ固有の通知（使用していないカテゴリー・ブランド）を除く
function withoutFixtureNotices(notices: string[]): string[] {
    return notices.filter((notice) =>
        !notice.startsWith("[パーツの無いカテゴリー]") &&
        !notice.startsWith("[パーツの無いブランド]"),
    )
}

// 規格値の逸脱ケース(カテゴリー・規格キー・不正な値・期待する理由・補う規格)
type SpecValueCase = {
    categoryId: number // パーツのカテゴリーID
    specKey: string // 検査対象の規格キー
    value: string // 検査対象の不正な値
    reason: string // 期待する失敗理由
    requiredSpecs: Record<string, string> // 判定に必要な追加規格
}

// 規格値の逸脱ケースを作る
function specCase(
    categoryId: number,
    specKey: string,
    value: string,
    reason: string,
    requiredSpecs: Record<string, string> = {},
): SpecValueCase {
    return {categoryId, specKey, value, reason, requiredSpecs}
}

// 規格値の逸脱ケース(値域・語彙・正の数)
const SPEC_VALUE_CASES: SpecValueCase[] = [
    // 寸法(mm)は正の数だけを許可
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "abc", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "0", "正の数でない"),
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "-1", "正の数でない"),
    // 単一寸法(mm)は16進・指数・先頭プラス・先頭ゼロ埋め・カンマ区切りを拒否
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "0x44", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "1e2", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "+68", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "068", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "max_tire_width_mm", "32, 40", "数値でない"),
    // 複数寸法を許可するBBシェル幅でも要素の16進・指数・先頭プラス・先頭ゼロ埋めは拒否
    specCase(FRAME_CATEGORY_ID, "bb_shell_width_mm", "68, 0x44", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "bb_shell_width_mm", "68, 1e2", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "bb_shell_width_mm", "68, +73", "数値でない"),
    specCase(FRAME_CATEGORY_ID, "bb_shell_width_mm", "68, 073", "数値でない"),
    // フレームの重量(g)は正の整数だけを許可
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "abc", "整数でない"),
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "0", "正の整数でない"),
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "-1", "正の整数でない"),
    // 重量(g)も16進・指数・先頭プラス・先頭ゼロ埋め・カンマ区切りを拒否
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "0x44", "整数でない"),
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "1e2", "整数でない"),
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "+68", "整数でない"),
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "068", "整数でない"),
    specCase(FRAME_CATEGORY_ID, "frame_weight_g", "700, 800", "整数でない"),
    // フロントフォークの重量(g)は正の整数だけを許可
    specCase(FRAME_CATEGORY_ID, "fork_weight_g", "abc", "整数でない"),
    specCase(FRAME_CATEGORY_ID, "fork_weight_g", "0", "正の整数でない"),
    specCase(FRAME_CATEGORY_ID, "fork_weight_g", "-1", "正の整数でない"),
    // 歯数は正の整数だけを許可(フロントディレイラーはチェーンリング枚数が必須)
    specCase(
        FRONT_DERAILLEUR_CATEGORY_ID,
        "max_chainring_teeth",
        "abc",
        "整数でない",
        {chainring_count: "2"},
    ),
    specCase(
        FRONT_DERAILLEUR_CATEGORY_ID,
        "max_chainring_teeth",
        "0",
        "正の整数でない",
        {chainring_count: "2"},
    ),
    specCase(
        FRONT_DERAILLEUR_CATEGORY_ID,
        "max_chainring_teeth",
        "-1",
        "正の整数でない",
        {chainring_count: "2"},
    ),
    specCase(REAR_DERAILLEUR_CATEGORY_ID, "max_sprocket_teeth", "0", "正の整数でない"),
    // 対応段数は正の整数だけを許可
    specCase(CHAIN_CATEGORY_ID, "drivetrain_speed", "abc", "整数でない"),
    specCase(CHAIN_CATEGORY_ID, "drivetrain_speed", "0", "正の整数でない"),
    specCase(CHAIN_CATEGORY_ID, "drivetrain_speed", "-1", "正の整数でない"),
    // 対応段数の複数値でも16進・指数・先頭プラス・先頭ゼロ埋めは拒否
    specCase(CHAIN_CATEGORY_ID, "drivetrain_speed", "11, 0xc", "整数でない"),
    specCase(CHAIN_CATEGORY_ID, "drivetrain_speed", "11, 1e1", "整数でない"),
    specCase(CHAIN_CATEGORY_ID, "drivetrain_speed", "11, +12", "整数でない"),
    specCase(CHAIN_CATEGORY_ID, "drivetrain_speed", "11, 012", "整数でない"),
    // チェーンリング枚数は1〜3の単一整数だけを許可
    specCase(FRONT_DERAILLEUR_CATEGORY_ID, "chainring_count", "4", "1〜3の範囲外"),
    specCase(FRONT_DERAILLEUR_CATEGORY_ID, "chainring_count", "two", "整数でない"),
    specCase(FRONT_DERAILLEUR_CATEGORY_ID, "chainring_count", "1,2", "整数でない"),
    specCase(FRONT_DERAILLEUR_CATEGORY_ID, "chainring_count", "+2", "整数でない"),
    specCase(FRONT_DERAILLEUR_CATEGORY_ID, "chainring_count", "02", "整数でない"),
    specCase(FRONT_DERAILLEUR_CATEGORY_ID, "chainring_count", "0x2", "整数でない"),
    specCase(FRONT_DERAILLEUR_CATEGORY_ID, "chainring_count", "1e0", "整数でない"),
    // 語彙の定義済みキーは許可語彙だけを許可
    specCase(SHIFT_BRAKE_LEVER_CATEGORY_ID, "brake_actuation", "cable", "既知の語彙にない"),
    specCase(CASSETTE_CATEGORY_ID, "freehub_body", "shimano", "既知の語彙にない"),
    specCase(CHAIN_CATEGORY_ID, "chain_standard", "shimano_hg,unknown", "既知の語彙にない"),
    // 実データから起こした語彙も許可語彙だけを許可
    specCase(FRAME_CATEGORY_ID, "bb_standard", "bb999", "既知の語彙にない"),
    specCase(FRAME_CATEGORY_ID, "cockpit_interface", "standard_1_1_4", "既知の語彙にない"),
    specCase(FRAME_CATEGORY_ID, "cockpit_system", "standard_1_1_8,unknown", "既知の語彙にない"),
    specCase(BRAKE_PAD_CATEGORY_ID, "pad_family", "shimano_road", "既知の語彙にない"),
    specCase(PEDAL_CATEGORY_ID, "pedal_thread", "1_2_20tpi", "既知の語彙にない"),
    specCase(FRAME_CATEGORY_ID, "steerer_standard", "tapered_1_1_8", "既知の語彙にない"),
    specCase(FRAME_CATEGORY_ID, "front_axle", "12x100,boost_110", "既知の語彙にない"),
    specCase(FRAME_CATEGORY_ID, "rear_axle", "12x142x", "既知の語彙にない"),
    specCase(PEDAL_CATEGORY_ID, "cleat_system", "look_delta", "既知の語彙にない"),
]

// 監査の失敗・通知・正常系を検証
describe("マスターデータ監査", () => {
    // 問題のないデータは失敗も通知もない
    it("問題のないデータは失敗も実質的な通知もない", () => {
        const result = audit(createValidData())

        expect(result.failures).toEqual([])
        expect(withoutFixtureNotices(result.notices)).toEqual([])
        expect(result.progress.framesWithoutForkSpecs).toEqual([])
        expect(result.progress.framesWithoutWeightScope).toEqual([])
    })

    // 複数数値が仕様上許される規格（BBシェル幅・対応段数）のカンマ区切り値を通過
    it("複数数値を持つbb_shell_width_mmとdrivetrain_speedのカンマ区切りを許容", () => {
        const data = createValidData()
        data.specifications.push({
            part_id: 1,
            spec_key: "bb_shell_width_mm",
            spec_value: "68,73,86.5",
        })
        data.parts.push({
            id: 2,
            name: "11/12速チェーン",
            model_name: "11/12速チェーン",
            category_id: CHAIN_CATEGORY_ID,
            brand_id: 1,
            weight: 250,
        })
        data.specifications.push(
            {part_id: 2, spec_key: "drivetrain_speed", spec_value: "11,12"},
            {part_id: 2, spec_key: "chain_standard", spec_value: "shimano_hg"},
        )

        const result = audit(data)

        expect(result.failures).toEqual([])
    })

    // 存在しないIDを参照する規格・占有・同梱品は失敗になる
    it("存在しないパーツ・カテゴリーの参照を失敗として検出", () => {
        const data = createValidData()
        data.specifications.push({
            part_id: 99,
            spec_key: "brake_actuation",
            spec_value: "hydraulic",
        })
        data.blockedCategories.push(
            {part_id: 99, category_id: STEM_CATEGORY_ID},
            {part_id: 1, category_id: 99},
        )
        data.includedItems.push(
            {
                part_id: 99,
                item_name: "欠落パーツの付属品",
                included_category_id: STEM_CATEGORY_ID,
                weight: 100,
            },
            {
                part_id: 1,
                item_name: "欠落カテゴリの付属品",
                included_category_id: 99,
                weight: 100,
            },
        )

        const result = audit(data)

        expect(result.failures).toEqual(
            expect.arrayContaining([
                expect.stringContaining("[参照先なし] 規格 brake_actuation の part 99"),
                expect.stringContaining("[参照先なし] 占有行の part 99"),
                expect.stringContaining("[参照先なし] part 1 の占有カテゴリ 99"),
                expect.stringContaining(
                    "[参照先なし] 同梱品「欠落パーツの付属品」の part 99",
                ),
                expect.stringContaining(
                    "[参照先なし] part 1 の同梱品「欠落カテゴリの付属品」",
                ),
            ]),
        )
    })

    // 同じ規格キー・占有カテゴリーの行が2件以上あれば失敗になる
    it("同じ規格・占有の重複を失敗として検出", () => {
        const data = createValidData()
        data.specifications.push({
            part_id: 1,
            spec_key: "weight_source",
            spec_value: "reference",
        })
        data.blockedCategories.push(
            {part_id: 1, category_id: HANDLEBAR_CATEGORY_ID},
            {part_id: 1, category_id: HANDLEBAR_CATEGORY_ID},
        )
        data.includedItems.push({
            part_id: 1,
            item_name: "付属ハンドル",
            included_category_id: HANDLEBAR_CATEGORY_ID,
            weight: 300,
        })

        const result = audit(data)

        expect(result.failures).toEqual(
            expect.arrayContaining([
                expect.stringContaining("[規格の重複]"),
                expect.stringContaining("[占有の重複]"),
            ]),
        )
    })

    // 自身のカテゴリーを占有・同梱する自己参照は失敗になる
    it("自身のカテゴリーの占有・同梱を失敗として検出", () => {
        const data = createValidData()
        data.blockedCategories.push({part_id: 1, category_id: FRAME_CATEGORY_ID})
        data.includedItems.push({
            part_id: 1,
            item_name: "フレーム自身",
            included_category_id: FRAME_CATEGORY_ID,
            weight: 100,
        })

        const result = audit(data)

        expect(result.failures).toEqual(
            expect.arrayContaining([
                expect.stringContaining("が自身のカテゴリ 1 を占有"),
                expect.stringContaining("が自身のカテゴリ 1 を同梱"),
            ]),
        )
    })

    // フレームの同梱品の重量は0より大きい必要がある
    it("フレーム同梱品の重量0以下を失敗として検出", () => {
        const data = createValidData()
        data.includedItems.push(
            {
                part_id: 1,
                item_name: "重量0の付属品",
                included_category_id: HANDLEBAR_CATEGORY_ID,
                weight: 0,
            },
            {
                part_id: 1,
                item_name: "負の重量の付属品",
                included_category_id: GROUPSET_CATEGORY_ID,
                weight: -1,
            },
        )

        const result = audit(data)

        expect(result.failures).toEqual(
            expect.arrayContaining([
                expect.stringContaining("「重量0の付属品」の weight が 0"),
                expect.stringContaining("「負の重量の付属品」の weight が -1"),
            ]),
        )
    })

    // セット構成品などフレーム以外の同梱品の重量0は失敗にしない
    it("フレーム以外の同梱品の重量0は失敗にしない", () => {
        const data = createValidData()
        data.parts.push(createPart(2, HANDLEBAR_CATEGORY_ID))
        data.includedItems.push({
            part_id: 2,
            item_name: "ステム",
            included_category_id: STEM_CATEGORY_ID,
            weight: 0,
        })

        const result = audit(data)

        expect(result.failures).toEqual([])
    })

    // 規格キーごとの許可語彙・正の数・値域から外れた値は失敗になる
    it.each(SPEC_VALUE_CASES)("$specKey が $value なら失敗として検出", (testCase) => {
        const data = createValidData()
        const specs = {...testCase.requiredSpecs, [testCase.specKey]: testCase.value}
        addPartWithSpecs(data, testCase.categoryId, specs)

        const result = audit(data)

        expect(result.failures).toContain(
            `[規格値が不正] パーツ100(id 100) の ${testCase.specKey} が` +
                ` ${testCase.value}(${testCase.reason})`,
        )
    })

    // 追加したチェーン規格は監査を通過する
    it.each([
        ["sram_eagle"],
        ["sram_t_type"],
        ["shimano_linkglide"],
    ])("チェーン規格 %s は失敗にならない", (chainStandard) => {
        const data = createValidData()
        addPartWithSpecs(data, CHAIN_CATEGORY_ID, {
            chain_standard: chainStandard,
            drivetrain_speed: "12",
        })

        const result = audit(data)

        expect(result.failures).toEqual([])
    })

    // クランクのチェーン規格は許可しない
    it("クランクのチェーン規格は規格キーの逸脱として失敗になる", () => {
        const data = createValidData()
        addPartWithSpecs(data, CRANKSET_CATEGORY_ID, {
            chain_standard: "shimano_hg",
            chainring_count: "2",
        })

        const result = audit(data)

        expect(result.failures).toContain(
            "[規格キーの逸脱] パーツ100(id 100) の chain_standard はカテゴリ crankset では未定義",
        )
    })


    // カセット名の歯数範囲と最大歯数が一致していれば失敗にしない
    it("カセット名の歯数範囲と最大歯数が一致すれば失敗にしない", () => {
        const data = createValidData()
        addPartWithNameAndSpecs(data, CASSETTE_CATEGORY_ID, "Cassette 11-34T", {
            chain_standard: "shimano_hg",
            drivetrain_speed: "12",
            max_sprocket_teeth: "34",
        })

        const result = audit(data)

        expect(result.failures).toEqual([])
    })

    // カセット名の最大歯数と登録値が違えば失敗になる
    it("カセット名の最大歯数と登録値が違えば失敗になる", () => {
        const data = createValidData()
        addPartWithNameAndSpecs(data, CASSETTE_CATEGORY_ID, "Cassette 11-30T", {
            chain_standard: "shimano_hg",
            drivetrain_speed: "12",
            max_sprocket_teeth: "34",
        })

        const result = audit(data)

        expect(result.failures).toContain(
            "[最大歯数不一致] Cassette 11-30T(id 100) の名前は30Tだが、max_sprocket_teethは34",
        )
    })

    // カセット名に歯数範囲があるのに最大歯数が未登録なら失敗になる
    it("カセットの最大歯数が未登録なら失敗になる", () => {
        const data = createValidData()
        addPartWithNameAndSpecs(data, CASSETTE_CATEGORY_ID, "Cassette 11-34T", {
            chain_standard: "shimano_hg",
            drivetrain_speed: "12",
        })

        const result = audit(data)

        expect(result.failures).toContain(
            "[最大歯数なし] Cassette 11-34T(id 100) は名前に34Tを含むが、max_sprocket_teethが未登録",
        )
    })

    // 名前に歯数範囲が無いカセットは検査しない
    it("名前に歯数範囲が無いカセットは検査しない", () => {
        const data = createValidData()
        addPartWithNameAndSpecs(data, CASSETTE_CATEGORY_ID, "Cassette Sprocket", {
            chain_standard: "shimano_hg",
            drivetrain_speed: "12",
        })

        const result = audit(data)

        expect(result.failures).toEqual([])
    })


    // パーツの無いブランドは通知として集める
    it("パーツの無いブランドを通知する", () => {
        const data = createValidData()
        data.brands.push({id: 2, name: "Empty Brand"})

        const result = audit(data)

        expect(result.notices).toContain(
            "[パーツの無いブランド] 1件: Empty Brand",
        )
    })

    // パーツの無いカテゴリーは通知として集める
    it("パーツの無いカテゴリーを通知する", () => {
        const data = createValidData()

        const result = audit(data)

        expect(result.notices.some((notice) =>
            notice.startsWith("[パーツの無いカテゴリー]"))).toBe(true)
    })

    // どのカテゴリーでも許可していない規格キーは通知として集める
    it("どのカテゴリーでも許可していない規格キーを通知する", () => {
        const data = createValidData()
        data.specifications.push({
            part_id: 1,
            spec_key: "unknown_spec",
            spec_value: "x",
        })

        const result = audit(data)

        expect(result.notices).toContain(
            "[未使用の規格キー] unknown_spec はどのカテゴリーでも許可されていない",
        )
    })


    // 孤立ブランドが無ければ通知しない
    it("孤立ブランドが無ければ通知しない", () => {
        const data = createValidData()

        const result = audit(data)

        expect(result.notices.filter((notice) =>
            notice.startsWith("[パーツの無いブランド]"))).toEqual([])
    })

    // 孤立ブランドは件数と名前を1件にまとめて通知する
    it("孤立ブランドは件数と名前をまとめて通知する", () => {
        const data = createValidData()
        data.brands.push({id: 2, name: "A Brand"}, {id: 3, name: "B Brand"})

        const result = audit(data)

        expect(result.notices).toContain("[パーツの無いブランド] 2件: A Brand、B Brand")
    })

    // 空のカテゴリーはキーとIDを完全一致で通知する
    it("空のカテゴリーはキーとIDを通知する", () => {
        const data = createValidData()

        const result = audit(data)

        expect(result.notices).toContain("[パーツの無いカテゴリー] groupset(id 2)")
        expect(result.notices).toContain("[パーツの無いカテゴリー] saddle(id 20)")
    })

    // 未知の規格キーは重複を除いて通知する
    it("未知の規格キーは重複を除いて通知する", () => {
        const data = createValidData()
        data.specifications.push(
            {part_id: 1, spec_key: "unknown_a", spec_value: "x"},
            {part_id: 1, spec_key: "unknown_a", spec_value: "y"},
            {part_id: 1, spec_key: "unknown_b", spec_value: "z"},
        )

        const result = audit(data)
        const notices = result.notices.filter((notice) =>
            notice.startsWith("[未使用の規格キー]"))

        expect(notices).toEqual([
            "[未使用の規格キー] unknown_a はどのカテゴリーでも許可されていない",
            "[未使用の規格キー] unknown_b はどのカテゴリーでも許可されていない",
        ])
    })

    // 別カテゴリーで許可されているキーは未使用として通知しない
    it("別カテゴリーで許可されているキーは未使用として通知しない", () => {
        const data = createValidData()
        // フレームには許可されていないキーを、許可されるカテゴリーのパーツに付ける
        addPartWithSpecs(data, BRAKE_PAD_CATEGORY_ID, {
            pad_family: "shimano_road_flat_mount",
        })

        const result = audit(data)

        // 別カテゴリーでは許可されているため未使用の通知は出ない
        expect(result.notices.filter((notice) =>
            notice.startsWith("[未使用の規格キー]"))).toEqual([])
        // フレームへ付ければカテゴリー違いとして失敗する
        data.specifications.push({
            part_id: 1,
            spec_key: "pad_family",
            spec_value: "shimano_road_flat_mount",
        })
        expect(audit(data).failures).toContain(
            "[規格キーの逸脱] パーツ1(id 1) の pad_family はカテゴリ frame では未定義",
        )
    })

    // カテゴリーで許可していない規格キーは失敗になる
    it("カテゴリー違いの規格キーを失敗として検出", () => {
        const data = createValidData()
        data.specifications.push({
            part_id: 1,
            spec_key: "brake_actuation",
            spec_value: "hydraulic",
        })

        const result = audit(data)

        expect(result.failures).toContain(
            "[規格キーの逸脱] パーツ1(id 1) の brake_actuation はカテゴリ frame では未定義",
        )
    })

    // 判定に使う規格が未登録なら失敗になる
    it("判定に必要な規格の欠落を失敗として検出", () => {
        const data = createValidData()
        data.parts.push(createPart(2, CRANKSET_CATEGORY_ID))

        const result = audit(data)

        expect(result.failures).toEqual(
            expect.arrayContaining([
                expect.stringContaining(
                    "[判定用の規格なし] パーツ2(id 2) はチェーンリング枚数(chainring_count)が未登録",
                ),
            ]),
        )
    })

    // フレームの必須規格6種が未登録ならすべて失敗になる
    it("フレームの必須規格の欠落を失敗として検出", () => {
        const data = createValidData()
        const requiredKeys = [
            "wheel_diameter",
            "bb_standard",
            "brake_mount",
            "max_tire_width_mm",
            "cockpit_interface",
            "cockpit_connection",
        ]
        data.specifications = data.specifications.filter(
            (row) => !requiredKeys.includes(row.spec_key),
        )

        const result = audit(data)

        expect(result.failures).toEqual([
            "[フレームの必須規格なし] パーツ1(id 1) はホイール径(wheel_diameter)が未登録",
            "[フレームの必須規格なし] パーツ1(id 1) はBB規格(bb_standard)が未登録",
            "[フレームの必須規格なし] パーツ1(id 1) はブレーキマウント(brake_mount)が未登録",
            "[フレームの必須規格なし] パーツ1(id 1) は最大タイヤ幅(max_tire_width_mm)が未登録",
            "[フレームの必須規格なし] パーツ1(id 1) はコックピット接続規格(cockpit_interface)が" +
                "未登録",
            "[フレームの必須規格なし] パーツ1(id 1) はコックピット接続方式(cockpit_connection)が" +
                "未登録",
        ])
    })

    // シートポスト径が無く、シートポストも占有していなければ失敗になる
    it("シートポスト径の欠落を失敗として検出", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "seatpost_diameter_mm",
        )

        const result = audit(data)

        expect(result.failures).toContain(
            "[フレームの規格なし] パーツ1(id 1) はシートポスト径(seatpost_diameter_mm)が" +
                "未登録で、シートポストも占有していない",
        )
    })

    // ステアラ規格が無く、ステムも占有していなければ通知だけにする
    it("ステアラ規格の欠落は通知だけにする", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "steerer_standard",
        )

        const result = audit(data)

        expect(result.failures).toEqual([])
        expect(withoutFixtureNotices(result.notices)).toEqual([
            "[ステアラ規格なし] パーツ1(id 1) はステアラ規格(steerer_standard)が" +
                "未登録で、コラム径の適合を確認できない",
        ])
    })

    // 専用シートポストを占有していればシートポスト径の欠落を指摘しない
    it("専用シートポストを占有していればシートポスト径の欠落を指摘しない", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "seatpost_diameter_mm",
        )
        data.blockedCategories.push(
            {part_id: 1, category_id: SEATPOST_CATEGORY_ID},
        )
        data.includedItems.push({
            part_id: 1,
            item_name: "専用シートポスト",
            included_category_id: SEATPOST_CATEGORY_ID,
            weight: 200,
        })

        const result = audit(data)

        expect(result.failures).toEqual([])
    })

    // 専用ステムを占有していてもシートポスト径の欠落は失敗にする
    it("専用ステムを占有していてもシートポスト径の欠落は失敗にする", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "seatpost_diameter_mm",
        )
        data.blockedCategories.push({part_id: 1, category_id: STEM_CATEGORY_ID})
        data.includedItems.push({
            part_id: 1,
            item_name: "専用ステム",
            included_category_id: STEM_CATEGORY_ID,
            weight: 300,
        })

        const result = audit(data)

        expect(result.failures).toHaveLength(1)
        expect(result.failures[0]).toContain("seatpost_diameter_mm")
    })

    // 交換できない専用ステムを固定で同梱していればステアラ規格の欠落を通知しない
    it("交換できない専用ステムを同梱していればステアラ規格の欠落を通知しない", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) =>
                row.spec_key !== "steerer_standard" &&
                row.spec_key !== "cockpit_replaceable",
        )
        data.blockedCategories.push({part_id: 1, category_id: STEM_CATEGORY_ID})
        data.includedItems.push({
            part_id: 1,
            item_name: "専用ステム",
            included_category_id: STEM_CATEGORY_ID,
            weight: 300,
        })

        const result = audit(data)

        // ステアラ規格以外の通知（コックピット交換可否）は対象外
        expect(result.notices.filter((notice) =>
            notice.startsWith("[ステアラ規格なし]"))).toEqual([])
    })

    // 専用シートポストを占有していてもステアラ規格の欠落は通知する
    it("専用シートポストを占有していてもステアラ規格の欠落は通知する", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "steerer_standard",
        )
        data.blockedCategories.push(
            {part_id: 1, category_id: SEATPOST_CATEGORY_ID},
        )
        data.includedItems.push({
            part_id: 1,
            item_name: "専用シートポスト",
            included_category_id: SEATPOST_CATEGORY_ID,
            weight: 200,
        })

        const result = audit(data)

        expect(withoutFixtureNotices(result.notices)).toHaveLength(1)
        expect(withoutFixtureNotices(result.notices)[0]).toContain("steerer_standard")
    })

    // 専用ステムを同梱していても交換できるならステアラ規格の欠落を通知する
    it("交換できる専用ステムならステアラ規格の欠落を通知する", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "steerer_standard",
        )
        data.blockedCategories.push({part_id: 1, category_id: STEM_CATEGORY_ID})
        data.includedItems.push({
            part_id: 1,
            item_name: "専用ステム",
            included_category_id: STEM_CATEGORY_ID,
            weight: 300,
        })

        const result = audit(data)

        expect(result.notices.filter((notice) =>
            notice.startsWith("[ステアラ規格なし]"))).toHaveLength(1)
    })

    // 接続方式が一体型専用でなければ、専用ステムを同梱していても通知する
    it("一体型専用でないフレームはステアラ規格の欠落を通知する", () => {
        const data = createValidData()
        data.specifications = data.specifications
            .filter((row) => row.spec_key !== "steerer_standard")
            .map((row) => row.spec_key === "cockpit_connection"
                ? {...row, spec_value: "either"}
                : row)
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "cockpit_replaceable",
        )
        data.blockedCategories.push({part_id: 1, category_id: STEM_CATEGORY_ID})
        data.includedItems.push({
            part_id: 1,
            item_name: "専用ステム",
            included_category_id: STEM_CATEGORY_ID,
            weight: 300,
        })

        const result = audit(data)

        expect(result.notices.filter((notice) =>
            notice.startsWith("[ステアラ規格なし]"))).toHaveLength(1)
    })

    // 専用パーツを占有していれば規格の欠落を指摘しない
    it("専用パーツを占有していれば規格の欠落を指摘しない", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) =>
                row.spec_key !== "seatpost_diameter_mm" &&
                row.spec_key !== "steerer_standard" &&
                row.spec_key !== "cockpit_replaceable",
        )
        data.blockedCategories.push(
            {part_id: 1, category_id: SEATPOST_CATEGORY_ID},
            {part_id: 1, category_id: STEM_CATEGORY_ID},
        )
        data.includedItems.push(
            {
                part_id: 1,
                item_name: "専用シートポスト",
                included_category_id: SEATPOST_CATEGORY_ID,
                weight: 200,
            },
            {
                part_id: 1,
                item_name: "専用ステム",
                included_category_id: STEM_CATEGORY_ID,
                weight: 300,
            },
        )

        const result = audit(data)

        expect(result.failures).toEqual([])
        // ステム占有によりコックピット交換可否の通知だけが出る
        expect(result.notices.filter((notice) =>
            notice.startsWith("[ステアラ規格なし]") ||
            notice.startsWith("[シートポスト") ||
            notice.startsWith("[フレームの規格なし]"))).toEqual([])
    })

    // 最大ローター径は任意規格のため未登録でも通知だけにする
    it("最大ローター径の未登録は通知だけにする", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "max_rotor_diameter_mm",
        )

        const result = audit(data)

        expect(result.failures).toEqual([])
        expect(withoutFixtureNotices(result.notices)).toEqual([
            "[最大ローター径なし] パーツ1(id 1) は最大ローター径(max_rotor_diameter_mm)が" +
                "未登録（任意規格）",
        ])
    })

    // ステムを占有するフレームで交換可否が未登録なら通知だけにする
    it("ステム占有時のコックピット交換可否の未登録は通知だけにする", () => {
        const occupied = createValidData()
        occupied.specifications = occupied.specifications.filter(
            (row) => row.spec_key !== "cockpit_replaceable",
        )
        occupied.blockedCategories.push({part_id: 1, category_id: STEM_CATEGORY_ID})
        occupied.includedItems.push({
            part_id: 1,
            item_name: "専用ステム",
            included_category_id: STEM_CATEGORY_ID,
            weight: 300,
        })

        const occupiedResult = audit(occupied)

        expect(occupiedResult.failures).toEqual([])
        expect(withoutFixtureNotices(occupiedResult.notices)).toEqual([
            "[コックピット交換可否なし] パーツ1(id 1) はステムを占有するが、" +
                "cockpit_replaceable が未登録",
        ])

        const notOccupied = createValidData()
        notOccupied.specifications = notOccupied.specifications.filter(
            (row) => row.spec_key !== "cockpit_replaceable",
        )

        const notOccupiedResult = audit(notOccupied)

        // ステムを占有していなければ標準ステムを選べるため通知しない
        expect(withoutFixtureNotices(notOccupiedResult.notices)).toEqual([])
    })

    // フロントフォーク込みの重量で内訳の合計が一致しなければ失敗になる
    it("重量の内訳の合計が一致しない場合は失敗として検出", () => {
        const data = createValidData()
        data.parts[0]!.weight = 1300

        const result = audit(data)

        expect(result.failures).toEqual(
            expect.arrayContaining([expect.stringContaining("[内訳不一致]")]),
        )
    })

    // フロントフォーク込みの重量で内訳・出典が欠ければ失敗になる
    it("重量の内訳・出典の欠落を失敗として検出", () => {
        const data = createValidData()
        data.specifications = data.specifications.filter(
            (row) => row.spec_key !== "frame_weight_g" && row.spec_key !== "weight_source",
        )

        const result = audit(data)

        expect(result.failures).toEqual(
            expect.arrayContaining([
                expect.stringContaining("frame_weight_g が未登録"),
                expect.stringContaining("weight_source が未登録"),
            ]),
        )
    })

    // フレームの占有カテゴリーに対応する同梱品がなければ失敗になる
    it("フレームの付属品欠落を失敗として検出", () => {
        const data = createValidData()
        data.blockedCategories.push({part_id: 1, category_id: SEATPOST_CATEGORY_ID})

        const result = audit(data)

        expect(result.failures).toEqual([
            "[付属品なし] パーツ1(id 1) はカテゴリ 19 を占有するが、対応する同梱品がない",
        ])
        expect(withoutFixtureNotices(result.notices)).toEqual([])
    })

    // フレーム以外の占有カテゴリーに対応する同梱品がなければ通知だけにする
    it("フレーム以外の付属品欠落は通知だけにする", () => {
        const data = createValidData()
        data.parts.push(createPart(2, GROUPSET_CATEGORY_ID))
        data.specifications.push({
            part_id: 2,
            spec_key: "chainring_count",
            spec_value: "2",
        })
        data.blockedCategories.push({part_id: 2, category_id: CRANKSET_CATEGORY_ID})

        const result = audit(data)

        expect(result.failures).toEqual([])
        expect(withoutFixtureNotices(result.notices)).toEqual([
            "[付属品なし] パーツ2(id 2) はカテゴリ 6 を占有するが、対応する同梱品がない",
        ])
    })

    // ハンドルとステムはどちらかの同梱品で組の占有を満たす
    it("ハンドル・ステムの組はどちらかの同梱品で占有を満たす", () => {
        const stemIncluded = createValidData()
        stemIncluded.blockedCategories.push(
            {part_id: 1, category_id: HANDLEBAR_CATEGORY_ID},
            {part_id: 1, category_id: STEM_CATEGORY_ID},
        )
        stemIncluded.includedItems.push({
            part_id: 1,
            item_name: "一体型ステム",
            included_category_id: STEM_CATEGORY_ID,
            weight: 300,
        })

        const stemResult = audit(stemIncluded)

        expect(stemResult.failures).toEqual([])
        expect(withoutFixtureNotices(stemResult.notices)).toEqual([])

        const handlebarIncluded = createValidData()
        handlebarIncluded.blockedCategories.push(
            {part_id: 1, category_id: HANDLEBAR_CATEGORY_ID},
            {part_id: 1, category_id: STEM_CATEGORY_ID},
        )
        handlebarIncluded.includedItems.push({
            part_id: 1,
            item_name: "一体型ハンドル",
            included_category_id: HANDLEBAR_CATEGORY_ID,
            weight: 350,
        })

        const handlebarResult = audit(handlebarIncluded)

        expect(handlebarResult.failures).toEqual([])
        expect(withoutFixtureNotices(handlebarResult.notices)).toEqual([])
    })

    // 自身がハンドル・ステムのパーツは一体型として組の照合対象から外す
    it("自身がハンドル・ステムのパーツは組の照合対象から外す", () => {
        const data = createValidData()
        data.parts.push(createPart(2, HANDLEBAR_CATEGORY_ID))
        data.parts.push(createPart(3, STEM_CATEGORY_ID))
        data.blockedCategories.push(
            {part_id: 2, category_id: STEM_CATEGORY_ID},
            {part_id: 3, category_id: HANDLEBAR_CATEGORY_ID},
        )

        const result = audit(data)

        expect(result.failures).toEqual([])
        expect(withoutFixtureNotices(result.notices)).toEqual([])
    })

    // フロントフォーク規格・重量の範囲の未登録は進捗として通知に回す
    it("フロントフォーク規格と重量の範囲の未登録は通知として集める", () => {
        const data = createValidData()
        // 1台目はフロントアクスル規格だけを消す
        data.specifications = data.specifications.filter((row) => row.spec_key !== "front_axle")
        data.parts.push(createPart(2, FRAME_CATEGORY_ID, {model_name: "別モデル"}))
        // 2台目は重量の範囲と内訳を持たせない
        addFrameSpecs(data, 2, ["weight_scope", "frame_weight_g", "fork_weight_g", "weight_source"])

        const result = audit(data)

        expect(result.failures).toEqual([])
        expect(withoutFixtureNotices(result.notices)).toEqual([])
        expect(result.progress.framesWithoutForkSpecs).toHaveLength(1)
        expect(result.progress.framesWithoutWeightScope).toHaveLength(1)
    })

    // 同一プラットフォームで専用占有フレームの付属品有無が不揃いな場合を検出
    it("同一プラットフォームで専用占有フレームの付属品有無が不揃いなら失敗", () => {
        const data = createValidData()
        // 1台目と2台目を同じブランド・同じ先頭2語のプラットフォームへ揃える
        data.parts[0] = createPart(1, FRAME_CATEGORY_ID, {
            name: "Cannondale SuperSix EVO Hi-MOD",
            model_name: "Cannondale SuperSix EVO Hi-MOD",
        })
        data.parts.push(createPart(2, FRAME_CATEGORY_ID, {
            name: "Cannondale SuperSix EVO Carbon",
            model_name: "Cannondale SuperSix EVO Carbon",
        }))
        addFrameSpecs(data, 2)
        // 両フレームとも専用シートポストを占有し、1台目だけ付属品を登録
        data.blockedCategories.push(
            {part_id: 1, category_id: SEATPOST_CATEGORY_ID},
            {part_id: 2, category_id: SEATPOST_CATEGORY_ID},
        )
        data.includedItems.push({
            part_id: 1,
            item_name: "専用シートポスト",
            included_category_id: SEATPOST_CATEGORY_ID,
            weight: 180,
        })

        const result = audit(data)

        expect(result.failures).toContain(
            "[プラットフォーム不揃い] Cannondale SuperSix" +
                " で付属品がある機種と無い機種が混在: Cannondale SuperSix EVO Carbon(id 2)",
        )
    })

    // 付属品が揃う場合や占有無し・別ブランドのフレームはプラットフォーム不揃いにしない
    it("同一プラットフォームでも付属品が揃うか占有無しか別ブランドなら失敗しない", () => {
        const data = createValidData()
        data.brands.push({id: 2, name: "Other Brand"})
        data.parts[0] = createPart(1, FRAME_CATEGORY_ID, {
            brand_id: 1,
            name: "Cannondale SuperSix EVO Hi-MOD",
            model_name: "Cannondale SuperSix EVO Hi-MOD",
        })
        // 2台目は同一プラットフォームで付属品あり
        data.parts.push(createPart(2, FRAME_CATEGORY_ID, {
            brand_id: 1,
            name: "Cannondale SuperSix EVO Carbon",
            model_name: "Cannondale SuperSix EVO Carbon",
        }))
        // 3台目は同一プラットフォームだが専用占有無し(標準規格)のため比較対象外
        data.parts.push(createPart(3, FRAME_CATEGORY_ID, {
            brand_id: 1,
            name: "Cannondale SuperSix Standard",
            model_name: "Cannondale SuperSix Standard",
        }))
        // 4台目は先頭2語が同じでも別ブランドのため別グループ
        data.parts.push(createPart(4, FRAME_CATEGORY_ID, {
            brand_id: 2,
            name: "Cannondale SuperSix Clone",
            model_name: "Cannondale SuperSix Clone",
        }))
        addFrameSpecs(data, 2)
        addFrameSpecs(data, 3)
        addFrameSpecs(data, 4)
        data.blockedCategories.push(
            {part_id: 1, category_id: SEATPOST_CATEGORY_ID},
            {part_id: 2, category_id: SEATPOST_CATEGORY_ID},
            {part_id: 4, category_id: SEATPOST_CATEGORY_ID},
        )
        data.includedItems.push(
            {
                part_id: 1,
                item_name: "専用シートポスト",
                included_category_id: SEATPOST_CATEGORY_ID,
                weight: 180,
            },
            {
                part_id: 2,
                item_name: "専用シートポスト",
                included_category_id: SEATPOST_CATEGORY_ID,
                weight: 180,
            },
        )

        const result = audit(data)

        expect(
            result.failures.filter((message) => message.includes("[プラットフォーム不揃い]")),
        ).toEqual([])
    })
})

// マイグレーション適用済みのDBから監査データを読み込む
function loadAuditData(sqlite: ReturnType<typeof createSqliteD1>["sqlite"]): AuditData {
    return {
        parts: sqlite.prepare(AUDIT_QUERIES.parts).all() as PartRow[],
        categories: sqlite.prepare(AUDIT_QUERIES.categories).all() as CategoryRow[],
        brands: sqlite.prepare(AUDIT_QUERIES.brands).all() as {id: number; name: string}[],
        blockedCategories: sqlite
            .prepare(AUDIT_QUERIES.blockedCategories)
            .all() as BlockedCategoryRow[],
        includedItems: sqlite
            .prepare(AUDIT_QUERIES.includedItems)
            .all() as IncludedItemRow[],
        specifications: sqlite
            .prepare(AUDIT_QUERIES.specifications)
            .all() as SpecificationRow[],
    }
}

// マイグレーション適用済みの実データで監査が失敗しないことを検証
describe("マスターデータ監査(SQL結合)", () => {
    let sqlite: ReturnType<typeof createSqliteD1>["sqlite"] // マイグレーション適用済みSQLite
    let baseData: AuditData // 共通利用する基準の監査データ（破壊的テストはコピーして使う）
    let baseResult: ReturnType<typeof audit> // 基準データに対する監査結果

    // 全テスト共通の読み取り専用DBと基準監査結果を初期化
    beforeAll(() => {
        const created = createMigratedSqliteD1()
        sqlite = created.sqlite
        baseData = loadAuditData(sqlite)
        baseResult = audit(baseData)
    })

    // テスト終了時にSQLiteハンドルを確実に解放
    afterAll(() => {
        sqlite.close()
    })
    // 実データの規格・参照関係が監査を通過する
    it("マイグレーション後のデータは失敗の指摘がない", () => {
        expect(baseResult.failures).toEqual([])
    })

    // 実データでは付属品欠落の通知が出ない
    it("実データの付属品欠落の通知は無い", () => {
        // フレームの規格に関する通知と区別するため付属品の通知だけを抜き出す
        const notices = baseResult.notices.filter((notice) => notice.startsWith("[付属品なし]"))

        expect(notices).toEqual([])
    })

    // カセットの型番と最大歯数が公式の値と一致している
    it("カセットの型番と最大歯数は修正済みの値のまま", () => {
        // 398は11-30Tが公式に存在しないため削除済み
        expect(baseData.parts.some((part) => part.id === 398)).toBe(false)
        // 308はCS-R8101-12 11-34Tへ改名し、重量・価格・規格を修正済み
        const grx = baseData.parts.find((part) => part.id === 308)
        expect(grx?.name).toBe("Shimano Ultegra CS-R8101-12 11-34T Cassette")
        expect(grx?.model_name).toBe("Shimano Ultegra CS-R8101-12 Cassette")
        expect(grx?.weight).toBe(345)
        // 価格は監査の対象外のためDBから直接確認する
        const grxPrice = sqlite.prepare(
            "SELECT price FROM parts WHERE id = 308",
        ).get() as {price: number}
        expect(grxPrice.price).toBe(14884)
        const grxMax = baseData.specifications.find(
            (row) => row.part_id === 308 && row.spec_key === "max_sprocket_teeth",
        )
        expect(grxMax?.spec_value).toBe("34")
        const grxChain = baseData.specifications.find(
            (row) => row.part_id === 308 && row.spec_key === "chain_standard",
        )
        expect(grxChain?.spec_value).toBe("shimano_hg")
    })

    // 実データの孤立データ件数は既知の値のまま
    it("実データの孤立データは既知の件数のまま", () => {
        // パーツの無いブランドはまとめて1件の通知にする
        const brandNotices = baseResult.notices.filter((notice) =>
            notice.startsWith("[パーツの無いブランド]"))
        expect(brandNotices).toHaveLength(1)
        expect(brandNotices[0]).toContain("14件")
        // パーツの無いカテゴリーと未使用の規格キーは無い
        expect(baseResult.notices.filter((notice) =>
            notice.startsWith("[パーツの無いカテゴリー]"))).toEqual([])
        expect(baseResult.notices.filter((notice) =>
            notice.startsWith("[未使用の規格キー]"))).toEqual([])
    })

    // microSHIFTのブランド・パーツ・規格は削除済み
    it("microSHIFTのデータは削除されている", () => {
        const brandCount = sqlite.prepare(
            "SELECT COUNT(*) AS count FROM brands WHERE name = 'microSHIFT'",
        ).get() as {count: number}
        expect(brandCount.count).toBe(0)
        expect(baseData.parts.some((part) => part.id === 369)).toBe(false)
        expect(baseData.specifications.some((row) => row.part_id === 369)).toBe(false)
    })

    // 実データでフレームの付属品を欠落させると失敗になる
    it("フレームの付属品欠落は失敗になる", () => {
        // Cervelo S5(id 1)のシートポスト付属品だけを非破壊コピーから除外
        const data: AuditData = {
            ...baseData,
            includedItems: baseData.includedItems.filter(
                (row) => !(row.part_id === 1 && row.included_category_id === SEATPOST_CATEGORY_ID),
            ),
        }

        const result = audit(data)

        expect(result.failures).toContain(
            "[付属品なし] Cervelo S5(id 1) はカテゴリ 19 を占有するが、対応する同梱品がない",
        )
    })

    // 実データの規格と通知件数が既知の状態のまま
    it("実データの規格と通知件数は既知の値のまま", () => {
        const data = baseData
        const result = baseResult

        // 0083で364の最大ローター径を160として登録済み
        const frame364Rotor = data.specifications.find(
            (row) => row.part_id === 364 && row.spec_key === "max_rotor_diameter_mm",
        )
        expect(frame364Rotor?.spec_value).toBe("160")
        // フロント160固定のフレームは前後別の最小径を持つ
        const s5FrontMin = data.specifications.find(
            (row) => row.part_id === 1 && row.spec_key === "min_rotor_diameter_front_mm",
        )
        const s5RearMin = data.specifications.find(
            (row) => row.part_id === 1 && row.spec_key === "min_rotor_diameter_rear_mm",
        )
        expect(s5FrontMin?.spec_value).toBe("160")
        expect(s5RearMin?.spec_value).toBe("140")
        // クランクのチェーン規格は判定対象から外したため登録されていない
        const crankChainStandard = data.specifications.filter(
            (row) => row.spec_key === "chain_standard" &&
                data.categories.find((category) => category.id ===
                    data.parts.find((part) => part.id === row.part_id)?.category_id)?.key ===
                    "crankset",
        )
        expect(crankChainStandard).toEqual([])
        // Eagle規格のカセットが登録されている
        const eagleCassette = data.specifications.find(
            (row) => row.part_id === 549 && row.spec_key === "chain_standard",
        )
        expect(eagleCassette?.spec_value).toBe("sram_eagle")
        // 前後で最大径が異なるフレームは前後別の最大径を持つ
        const foilFrontMax = data.specifications.find(
            (row) => row.part_id === 9 && row.spec_key === "max_rotor_diameter_front_mm",
        )
        const foilRearMax = data.specifications.find(
            (row) => row.part_id === 9 && row.spec_key === "max_rotor_diameter_rear_mm",
        )
        expect(foilFrontMax?.spec_value).toBe("180")
        expect(foilRearMax?.spec_value).toBe("160")
        // 前後差3件の前後別最大径と最小径を固定する
        const rotorSpecs = (partId: number, specKey: string) =>
            data.specifications.find(
                (row) => row.part_id === partId && row.spec_key === specKey,
            )?.spec_value
        expect(rotorSpecs(9, "max_rotor_diameter_front_mm")).toBe("180")
        expect(rotorSpecs(9, "max_rotor_diameter_rear_mm")).toBe("160")
        expect(rotorSpecs(18, "max_rotor_diameter_front_mm")).toBe("180")
        expect(rotorSpecs(18, "max_rotor_diameter_rear_mm")).toBe("160")
        expect(rotorSpecs(23, "max_rotor_diameter_front_mm")).toBe("180")
        expect(rotorSpecs(23, "max_rotor_diameter_rear_mm")).toBe("160")
        expect(rotorSpecs(18, "min_rotor_diameter_front_mm")).toBe("160")
        expect(rotorSpecs(23, "min_rotor_diameter_front_mm")).toBe("160")
        expect(rotorSpecs(9, "min_rotor_diameter_front_mm")).toBeUndefined()
        // 前後とも140/160のフレームは前後別の最小径を持たない
        const symmetricFrontMin = data.specifications.find(
            (row) => row.part_id === 2 && row.spec_key === "min_rotor_diameter_front_mm",
        )
        expect(symmetricFrontMin).toBeUndefined()
        // 失敗は0件で、通知は既知の分類ごとの件数に一致する
        expect(result.failures).toEqual([])
        // 前後別の最大径を登録した3件が減り、V5Rsも前後別を登録したため9件のまま。Giant 2027の3件と0101のローター径なし3件(RP9/CAAD14/LOOK)で合計15件
        expect(result.notices.filter((notice) =>
            notice.startsWith("[最大ローター径なし]"))).toHaveLength(15)
        expect(result.notices.filter((notice) =>
            notice.startsWith("[ステアラ規格なし]"))).toHaveLength(5)
        // OMRは付属ステムを占有するため交換可否の通知が1件増える。Foil Ultimateも同様に増える
        expect(result.notices.filter((notice) =>
            notice.startsWith("[コックピット交換可否なし]"))).toHaveLength(10)
        // microSHIFTを削除したため付属品欠落の通知は無い
        expect(result.notices.filter((notice) =>
            notice.startsWith("[付属品なし]"))).toHaveLength(0)
    })

    // 実データのフレームから必須規格を消すと失敗として検出する
    it("フレームの必須規格を消すと失敗になる", () => {
        // Cervelo S5(id 1)のBB規格だけを非破壊コピーから除外
        const data: AuditData = {
            ...baseData,
            specifications: baseData.specifications.filter(
                (row) => !(row.part_id === 1 && row.spec_key === "bb_standard"),
            ),
        }

        const result = audit(data)

        expect(result.failures).toContain(
            "[フレームの必須規格なし] Cervelo S5(id 1) はBB規格(bb_standard)が未登録",
        )
    })

    // 実データのフレームから条件付き規格を消すと失敗として検出する
    it("シートポストを占有しないフレームの規格欠落は失敗になる", () => {
        // シートポストを占有せず、シートポスト径が登録済みのフレームを1件選ぶ
        const seatpostBlockedIds = new Set(
            baseData.blockedCategories
                .filter((row) => row.category_id === SEATPOST_CATEGORY_ID)
                .map((row) => row.part_id),
        )
        const frameIds = new Set(
            baseData.parts
                .filter((part) => part.category_id === FRAME_CATEGORY_ID)
                .map((part) => part.id),
        )
        const seatpostSpecIds = new Set(
            baseData.specifications
                .filter((row) => row.spec_key === "seatpost_diameter_mm")
                .map((row) => row.part_id),
        )
        const target = baseData.parts.find(
            (part) =>
                frameIds.has(part.id) &&
                !seatpostBlockedIds.has(part.id) &&
                seatpostSpecIds.has(part.id),
        )

        expect(target).toBeDefined()
        // 対象フレームのシートポスト径だけを非破壊コピーから除外
        const data: AuditData = {
            ...baseData,
            specifications: baseData.specifications.filter(
                (row) => !(row.part_id === target!.id && row.spec_key === "seatpost_diameter_mm"),
            ),
        }

        const result = audit(data)

        expect(result.failures).toContain(
            `[フレームの規格なし] ${target!.name}(id ${target!.id}) は` +
                "シートポスト径(seatpost_diameter_mm)が未登録で、シートポストも占有していない",
        )
    })

    // 0082の更新でフリーボディ規格が想定どおりになる
    it("0082適用後のフリーボディ規格が更新されている", () => {
        const rows = sqlite
            .prepare(
                "SELECT part_id, spec_value FROM part_specifications" +
                    " WHERE spec_key = 'freehub_body' AND part_id IN (96, 570, 571, 572)",
            )
            .all() as {part_id: number; spec_value: string}[]
        const freehubById = new Map(
            rows.map((row) => [row.part_id, row.spec_value.split(",")]),
        )

        expect(freehubById.get(96)).not.toContain("campagnolo_n3w")
        expect(freehubById.get(570)).toContain("campagnolo_n3w")
        expect(freehubById.get(571)).toContain("campagnolo_n3w")
        expect(freehubById.get(572)).toContain("campagnolo_n3w")
    })

    // カテゴリー別の許可リストが実データの全カテゴリーを網羅している
    it("カテゴリー別の許可リストが全21カテゴリーを網羅している", () => {
        const categories = sqlite
            .prepare(AUDIT_QUERIES.categories)
            .all() as CategoryRow[]

        expect([...CATEGORY_SPEC_KEYS.keys()].sort()).toEqual(
            categories.map((category) => category.key).sort(),
        )
    })
    // 実データの進捗表示（フォーク規格・重量の範囲）は既知の件数で固定する
    it("実データの進捗件数は既知の値のまま", () => {
        // コラム規格を登録できない6フレームが残るため6件、重量の範囲が未登録は0件
        expect(baseResult.progress.framesWithoutForkSpecs).toHaveLength(6)
        expect(baseResult.progress.framesWithoutWeightScope).toHaveLength(0)
        expect(baseResult.failures).toEqual([])
    })

    // 監査の口径語彙が等価ルールの対象と同じ値を持つ
    it("口径の語彙が等価ルールの対象と同じ値を持つ", () => {
        // 等価ルールの対象（コアの定義から引く）
        const equivalenceValues = new Set(
            EQUIVALENT_VALUE_GROUPS
                .filter((group) => group.specificationKey === "wheel_diameter")
                .flatMap((group) => group.values),
        )

        expect(new Set(WHEEL_DIAMETER_VALUES)).toEqual(equivalenceValues)
        // 28インチは622mmと635mmの両方があるため対象外
        expect(WHEEL_DIAMETER_VALUES).not.toContain("28")
    })

})
