import { expect, test } from "@playwright/test"

// wrangler.jsoncの本番配信経路（frontend/dist静的配信・SPAフォールバック・/api優先）を確認
test.describe("本番配信経路のスモークテスト", () => {
    // ルートパスでビルド済みフロントエンドが配信され、APIと連携して描画されることを保証
    test("ルートパスが200を返しビルド済みシミュレーター画面を描画する", async ({
        page,
    }) => {
        // 画面実行中に発生した未処理エラーの収集先
        const pageErrors: Error[] = []
        page.on("pageerror", (error) => {
            pageErrors.push(error)
        })

        // wrangler devから静的アセットとして配信されるルートページを開く
        const response = await page.goto("/")

        expect(response?.status()).toBe(200)
        await expect(page).toHaveTitle("barakann-kun")
        // APIのカテゴリー取得後にシミュレーター本体が描画される
        await expect(
            page.getByText("選択中の構成", { exact: true }),
        ).toBeVisible()
        expect(pageErrors).toEqual([])
    })

    // /guideへの直接アクセスがSPAフォールバックで200になり、使い方ページを描画することを保証
    test("guideへの直接アクセスがSPAフォールバックで200を返し使い方ページを描画する", async ({
        page,
    }) => {
        // Viteを経由せずwrangler devのsingle-page-applicationフォールバックを通す
        const response = await page.goto("/guide")

        expect(response?.status()).toBe(200)
        await expect(page).toHaveURL(/\/guide$/)
        await expect(
            page.getByRole("heading", { name: "使い方", level: 1 }),
        ).toBeVisible()
    })

    // /api/categoriesがrun_worker_firstでWorkerへ到達し、200のJSON配列を返すことを保証
    test("api/categoriesがWorkerへ到達し200のカテゴリーJSONを返す", async ({
        request,
    }) => {
        // 静的アセットではなくWorker APIへ直接リクエスト
        const response = await request.get("/api/categories")

        expect(response.status()).toBe(200)
        expect(response.headers()["content-type"]).toContain("application/json")

        // カテゴリー一覧のJSON本文
        const categories = await response.json() as unknown
        expect(Array.isArray(categories)).toBe(true)
        expect((categories as unknown[]).length).toBeGreaterThan(0)
    })

    // 存在しない/api配下がSPAのHTMLへフォールバックせずWorkerの404を返すことを保証
    test("未定義のapiパスはSPAへフォールバックせず404を返す", async ({
        request,
    }) => {
        // run_worker_firstの対象パスとして未定義エンドポイントへリクエスト
        const response = await request.get("/api/non-existent-smoke-check")

        expect(response.status()).toBe(404)
        expect(response.headers()["content-type"] ?? "").not.toContain(
            "text/html",
        )
    })
})
