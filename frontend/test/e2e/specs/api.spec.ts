import { expect, test } from "../fixtures/test"

// カテゴリーAPIが返すカテゴリーの最小項目
type CategoryResponse = {
    id: number // カテゴリーID
    displayName: string // 画面表示名
    key: string // カテゴリーキー
}

// パーツAPIが返すパーツの最小項目
type PartResponse = {
    id: number // パーツID
    name: string // パーツ名
    price: number // 価格（円）
    weight: number // 重量（g）
    categoryKey: string // 所属カテゴリーキー
}

// APIのエラー本文
type ApiErrorResponse = {
    error: {
        code: string // 画面側の分岐に使うエラーコード
        message: string // 利用者へ表示するメッセージ
    }
}

// E2Eプロキシと実D1を経由したAPI疎通・認証境界を確認
test.describe("API", () => {
    // ヘルスチェックが稼働中の応答を返すことを保証
    test("ヘルスチェックが成功を返す", async ({ request }) => {
        // ヘルスチェックの応答
        const response = await request.get("/api/health")

        expect(response.status()).toBe(200)
        expect(await response.json()).toEqual({ status: "ok" })
    })

    // 公開マスターデータAPIが実D1からカテゴリー・パーツ・ID指定取得できることを保証
    test("公開マスターデータAPIがD1から取得できる", async ({ request }) => {
        // カテゴリー一覧の応答
        const categoriesResponse = await request.get("/api/categories")
        expect(categoriesResponse.status()).toBe(200)
        // 検証対象のカテゴリー一覧
        const categories = await categoriesResponse.json() as CategoryResponse[]
        expect(categories.length).toBeGreaterThan(0)
        expect(categories.some((category) => category.key === "frame")).toBe(
            true,
        )

        // フレーム候補の応答
        const partsResponse = await request.get("/api/parts?category=frame")
        expect(partsResponse.status()).toBe(200)
        // 検証対象のフレーム候補
        const parts = await partsResponse.json() as PartResponse[]
        expect(parts.length).toBeGreaterThan(0)
        // 先頭のフレームパーツ
        const firstPart = parts[0]
        expect(firstPart.categoryKey).toBe("frame")
        expect(firstPart.id).toBeGreaterThan(0)
        expect(firstPart.name.length).toBeGreaterThan(0)

        // パーツIDを指定した取得の応答
        const byIdsResponse = await request.get(
            `/api/parts/by-ids?ids=${firstPart.id}`,
        )
        expect(byIdsResponse.status()).toBe(200)
        // 指定したIDのパーツ
        const found = await byIdsResponse.json() as PartResponse[]
        expect(found.map((part) => part.id)).toEqual([firstPart.id])
    })

    // 未ログインでは保護APIが401を返すことを保証
    test("未ログインの保護APIは401を返す", async ({ request }) => {
        // 保存構成一覧の応答
        const buildsResponse = await request.get("/api/builds")
        expect(buildsResponse.status()).toBe(401)
        // 保存構成一覧のエラー本文
        const buildsError = await buildsResponse.json() as ApiErrorResponse
        expect(buildsError.error.code).toBe("UNAUTHENTICATED")
    })
})
