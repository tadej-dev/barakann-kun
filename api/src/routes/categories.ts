import {Hono} from "hono"

import type {AppEnv} from "../app-env"
import {PUBLIC_CATALOG_CACHE_CONTROL} from "./route-helpers"

// カテゴリー一覧API
export const categoriesRoute = new Hono<AppEnv>()

// カテゴリー一覧の取得
categoriesRoute.get("/", async (context) => {
    // Contextに登録されたリポジトリからカテゴリーを取得
    const categories = await context.var.catalogRepository.findCategories()

    // 公開マスターデータとしてブラウザキャッシュを許可し、認証情報を含めず一覧だけを返す
    context.header("Cache-Control", PUBLIC_CATALOG_CACHE_CONTROL)

    return context.json(categories)
})
