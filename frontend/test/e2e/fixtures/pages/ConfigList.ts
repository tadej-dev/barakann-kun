import type { Locator, Page } from "@playwright/test"

// シミュレーターの構成選択バー
export class ConfigList {
    readonly page: Page // 操作対象のページ
    readonly root: Locator // 構成選択領域全体
    readonly addButton: Locator // 新しい構成を追加するボタン
    readonly comparisonButton: Locator // 構成の比較を開くボタン
    readonly bulkDeleteButton: Locator // 選択した構成の一括削除ボタン
    readonly countBadge: Locator // 構成の使用数

    // 構成選択内の要素をページから引く
    constructor(page: Page) {
        this.page = page
        this.root = page.getByRole("region", { name: "構成選択" })
        this.addButton = this.root.getByRole("button", {
            name: "新しい構成を追加",
        })
        this.comparisonButton = this.root.getByRole("button", {
            name: "比較",
            exact: true,
        })
        this.bulkDeleteButton = this.root.getByRole("button", {
            name: /一括削除/,
        })
        this.countBadge = this.root.locator('[aria-label="構成数"]')
    }

    // 構成選択バーが表示されるまで待つ
    async openIfMobile(): Promise<void> {
        await this.root.waitFor({ state: "visible" })
    }

    // 名前から保存済み構成を選ぶボタン
    savedBuildButton(name: string): Locator {
        return this.root.getByRole("button", { name: `${name}を選択` })
    }
}
