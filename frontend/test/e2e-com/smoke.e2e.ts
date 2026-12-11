import {describe, test} from "@e2e-dev/web"
import {expect} from "e2e"

// e2e.comの動作確認用スモークテスト（APIキー不要の決定論的検証）
describe("e2e.com スモークテスト", () => {
    // トップページを開きシミュレーターの主要領域が表示されることを確認
    test("トップページを開いて主要領域を表示", async ({app, screen}) => {
        await app.open("/")

        await expect(screen.getByText("選択中の構成")).toBeVisible()
        await expect(
            screen.getByRole("region", {name: "選択済みパーツ一覧"}),
        ).toBeVisible()
        await expect(
            screen.getByRole("region", {name: "候補パーツ一覧"}),
        ).toBeVisible()
    })
})
