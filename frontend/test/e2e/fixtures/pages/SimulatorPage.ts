import { expect, type Locator, type Page } from "@playwright/test"

// シミュレーター画面（トップページ）
export class SimulatorPage {
    readonly page: Page // 操作対象のページ
    readonly summaryRegion: Locator // 選択中の構成サマリー領域
    readonly activeConfigHeading: Locator // 選択中の構成名の見出し
    readonly selectedPartsTable: Locator // 選択済みパーツ一覧
    readonly candidatePartsTable: Locator // 候補パーツ一覧
    readonly candidatePartCards: Locator // 候補パーツ一覧の各カード
    readonly candidatePartButtons: Locator // 候補カード内の選択ボタン
    readonly disabledCandidatePartCards: Locator // 選択不可状態の候補カード
    readonly activeConfigCard: Locator // 選択中の構成カード
    readonly totalPriceCard: Locator // 合計金額カード
    readonly totalWeightCard: Locator // 完成重量カード
    readonly migrationDialog: Locator // ブラウザ構成をアカウントへ引き継ぐダイアログ
    readonly logoutSaveDialog: Locator // ログアウト時の構成保存ダイアログ

    // 画面内の要素をページから引く
    constructor(page: Page) {
        this.page = page
        this.summaryRegion = page.getByRole("region", {
            name: "選択中の構成サマリー",
        })
        this.activeConfigHeading = this.summaryRegion.getByRole("heading", {
            level: 1,
        })
        this.selectedPartsTable = page.getByRole("region", {
            name: "選択済みパーツ一覧",
        })
        this.candidatePartsTable = page.getByRole("region", {
            name: "候補パーツ一覧",
        })
        this.candidatePartCards = this.candidatePartsTable.locator(
            '[data-slot="candidate-part-card"]',
        )
        this.candidatePartButtons = this.candidatePartCards.locator(
            "button[aria-pressed]",
        )
        this.disabledCandidatePartCards = this.candidatePartCards.filter({
            has: page.locator("button[aria-pressed]:disabled"),
        })
        this.activeConfigCard = page.getByText("選択中の構成", { exact: true })
        this.totalPriceCard = page.getByText("合計金額", { exact: true })
        this.totalWeightCard = page.getByText("完成重量", { exact: true })
        this.migrationDialog = page.getByRole("dialog", {
            name: "構成をアカウントへ保存",
        })
        this.logoutSaveDialog = page.locator(
            '[role="dialog"][aria-labelledby="logout-save-title"]',
        )
    }

    // トップページを開く
    async goto(): Promise<void> {
        await this.page.goto("/")
    }

    // 見出し名から合計金額または完成重量のカードを取得
    summaryCard(title: "完成重量" | "合計金額"): Locator {
        return this.summaryRegion
            .getByRole("button", { name: `${title}カードを移動` })
            .locator("xpath=ancestor::div[.//number-flow-react][1]")
    }

    // カテゴリー名から選択済みパーツ一覧の行ボタンを取得
    selectedPartRow(category: string | RegExp): Locator {
        return this.selectedPartsTable
            .locator('[data-slot="selected-part-item"]')
            .filter({ hasText: category })
    }

    // 候補カード内のブランド名要素を取得
    candidateBrand(scope: Locator = this.candidatePartsTable): Locator {
        return scope.locator('[data-slot="candidate-brand"]')
    }

    // 候補カード内の重量要素を取得
    candidateWeight(scope: Locator = this.candidatePartsTable): Locator {
        return scope.locator('[data-slot="candidate-weight"]')
    }

    // 候補カード内の価格要素を取得
    candidatePrice(scope: Locator = this.candidatePartsTable): Locator {
        return scope.locator('[data-slot="candidate-price"]')
    }

    // 候補パーツ一覧に候補カードが表示されるまで待つ
    async waitForCandidateCards(): Promise<void> {
        // 読み込み中・空状態ではなく、候補カードが1件以上出るまで待つ
        await expect
            .poll(() => this.candidatePartCards.count())
            .toBeGreaterThan(0)
    }

    // 候補パーツ一覧の指定位置の候補をキーボードで選択
    async selectCandidateByKeyboard(index = 0): Promise<void> {
        // 候補カード内の選択ボタン
        const candidateButton = this.candidatePartButtons.nth(index)
        await expect(candidateButton).toBeVisible()
        // 一覧の再描画でフォーカスが外れる場合に備え、選択できるまでキー操作を繰り返す
        await expect(async () => {
            // カード内のバリエーション操作と競合しないよう、キーボードで選択
            await candidateButton.focus()
            await this.page.keyboard.press("Enter")
            await expect(candidateButton).toHaveAttribute(
                "aria-pressed",
                "true",
                { timeout: 1_000 },
            )
        }).toPass({ timeout: 10_000 })
    }
}
