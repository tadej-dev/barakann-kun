import {
    parseCategories,
    readCatalogJson,
} from "@/api/catalogResponse"
import type {Category} from "@/types/category"

// パーツカテゴリーの一覧を取得
export async function fetchCategories(signal?: AbortSignal): Promise<Category[]> {
    // 画面離脱時の中断とJSON応答の明示をparts.tsと揃える
    const response = await fetch("/api/categories", {
        signal,
        headers: {Accept: "application/json"},
    })

    // カテゴリーは初期表示に必要なため、HTTPエラーを画面側へ伝える
    if (!response.ok) {
        throw new Error("カテゴリーの取得に失敗しました")
    }

    return parseCategories(await readCatalogJson(
        response,
        "カテゴリー一覧のレスポンスを解釈できませんでした",
    ))
}
