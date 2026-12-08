// 未確認の件数を数える共通処理
// CLI(compat-report.mjs)とテスト(compat-report.test.ts)の両方から使い、
// 実装前の予測と実装後の確認を同じ条件で行えるようにする
import {
    blocksCategory,
    compareParts,
    getRuleCategoryPairs,
} from "../../shared/part-compatibility-core.ts"

// パーツ1行（DBから読み込む列）
type PartRow = {id: number; category_key: string}
// 規格1行
type SpecificationRow = {part_id: number; spec_key: string; spec_value: string}
// 占有カテゴリー1行
type BlockedCategoryRow = {part_id: number; category_key: string}
// 集計に渡すデータ
type ReportSource = {
    parts: PartRow[] // パーツ
    specifications: SpecificationRow[] // 規格
    blockedCategories: BlockedCategoryRow[] // 占有カテゴリー
}
// 組み合わせごとの集計
type PairReport = {pair: string; missing: number; advisory: number}
// 集計結果
export type CompatReport = {
    total: number // 未確認の合計
    compatible: number // 適合の件数
    incompatible: number // 非互換の件数
    missing: number // 未登録の件数
    advisory: number // 注意表示の件数
    byPair: PairReport[] // 組み合わせごとの内訳
}

// 1件のパーツを判定用の入力へ変換する
function createInput(
    part: PartRow,
    specifications: Record<string, string>,
    blockedCategoryKeys: string[],
) {
    return {
        categoryKey: part.category_key,
        blockedCategoryKeys,
        specifications,
    }
}

// 判定結果を集計する
// parts・specifications・blockedCategoriesはDBから読み込んだ行をそのまま渡す
export function buildCompatReport(
    {parts, specifications, blockedCategories}: ReportSource,
): CompatReport {
    // パーツIDごとの規格
    const specsByPart = new Map<number, Record<string, string>>()
    // パーツIDごとの占有カテゴリー
    const blockedByPart = new Map<number, string[]>()

    // 規格をパーツIDごとにまとめる
    for (const row of specifications) {
        // 既存の規格へ追記する
        const specs = specsByPart.get(row.part_id) ?? {}
        specs[row.spec_key] = row.spec_value
        specsByPart.set(row.part_id, specs)
    }

    // 占有カテゴリーをパーツIDごとにまとめる
    for (const row of blockedCategories) {
        // 既存の一覧へ追記する
        const keys = blockedByPart.get(row.part_id) ?? []
        keys.push(row.category_key)
        blockedByPart.set(row.part_id, keys)
    }

    // 判定用の入力を組み立てる
    const inputs = parts.map((part) =>
        createInput(
            part,
            specsByPart.get(part.id) ?? {},
            blockedByPart.get(part.id) ?? [],
        ))

    // カテゴリーごとのパーツ一覧
    const byCategory = new Map<string, ReturnType<typeof createInput>[]>()
    for (const [index, part] of parts.entries()) {
        // 既存の一覧へ追記する
        const list = byCategory.get(part.category_key) ?? []
        list.push(inputs[index] as ReturnType<typeof createInput>)
        byCategory.set(part.category_key, list)
    }

    // 組み合わせごとの集計
    const byPair: PairReport[] = []
    // 全体の集計
    const totals = {compatible: 0, incompatible: 0, missing: 0, advisory: 0}

    // 判定ルールが対象にする組み合わせを1回ずつ数える
    for (const [firstCategory, secondCategory] of getRuleCategoryPairs()) {
        // 1つ目のカテゴリーのパーツ
        const firstParts = byCategory.get(firstCategory) ?? []
        // 2つ目のカテゴリーのパーツ
        const secondParts = byCategory.get(secondCategory) ?? []
        // 組み合わせごとの集計
        const pair: PairReport = {
            pair: `${firstCategory}×${secondCategory}`,
            missing: 0,
            advisory: 0,
        }

        for (const first of firstParts) {
            for (const second of secondParts) {
                // 占有により選択できない組み合わせは対象外
                if (
                    blocksCategory(first, secondCategory) ||
                    blocksCategory(second, firstCategory)
                ) {
                    continue
                }

                // 判定結果
                const result = compareParts(first, firstCategory, second, secondCategory)
                // 判定対象外の組み合わせは数えない
                if (!result) continue

                // 推奨外は未確認と別に数える
                if (result.status === "advisory") {
                    pair.advisory += 1
                    totals.advisory += 1
                // 未確認は未登録として数える
                } else if (result.status === "unknown") {
                    pair.missing += 1
                    totals.missing += 1
                // 判定できた件数
                } else if (result.status === "compatible") {
                    totals.compatible += 1
                } else {
                    totals.incompatible += 1
                }
            }
        }

        // 未確認がある組み合わせだけ残す
        if (pair.missing > 0 || pair.advisory > 0) {
            byPair.push(pair)
        }
    }

    return {
        total: totals.missing,
        ...totals,
        byPair,
    }
}
