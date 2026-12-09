import type { Locator, Page } from "@playwright/test"

import { resetBrowserState } from "../fixtures/storage"
import { expect, test } from "../fixtures/test"

// localStorageへ入れる構成のパーツ（保存形式はlib/simulator-storage.tsと同じ）
type SeedPart = {
    slotKey: string // 選択枠のキー
    partId: number // パーツID
    price: number // 保存時点の価格（円）
    weight: number // 保存時点の重量（g）
}

// localStorageへ入れる構成
type SeedConfig = {
    id: string // 構成ID
    name: string // 構成名
    parts: SeedPart[] // 構成内のパーツ
}

const COLLECTION_STORAGE_KEY = "barakann-config-collection-v2" // 構成一覧の保存キー
const INITIAL_CONFIG_NAME = "はじめての構成" // 初期表示で確認する構成名
const SECOND_CONFIG_NAME = "レース用" // 構成の切り替えで選ぶ2件目の構成名
const SECOND_CONFIG_PART_NAME = "WH-RS710-C46-TL" // 2件目の構成のホイール名の一部

// NumberFlowが描画に使う値（合計金額・重量の読み取り用）
type NumberFlowData = {
    _data?: {
        value?: number // 描画中の数値
    }
}

// 見出し名から上部のサマリーカードを取得
function summaryCard(page: Page, title: string): Locator {
    return page.locator('[data-slot="frame-panel"]').filter({ hasText: title })
}

// 合計金額・完成重量カードが表示している数値を読む
async function readSummaryNumber(card: Locator): Promise<number> {
    // NumberFlowは数字を影DOMへ分けて描画するため、描画元の値を使う
    const value = await card.locator("number-flow-react").evaluate(
        (element) => (element as unknown as NumberFlowData)._data?.value,
    )

    return typeof value === "number" ? value : Number.NaN
}

// 構成をlocalStorageへ保存し、テスト開始時の状態を用意
async function seedConfigCollection(
    page: Page,
    configs: SeedConfig[],
): Promise<void> {
    // 前のテストのセッションCookieを消して未ログイン状態にする
    await page.context().clearCookies()
    await page.addInitScript(
        (seed) => {
            // 前のテストの保存内容を消してから構成一覧を入れる
            window.localStorage.clear()
            window.sessionStorage.clear()
            window.localStorage.setItem(seed.key, JSON.stringify({
                configs: seed.configs,
                order: seed.configs.map((config) => `config:${config.id}`),
            }))
        },
        { key: COLLECTION_STORAGE_KEY, configs },
    )
}

// 候補パーツ一覧に候補カードが出るまで待つ
async function waitForCandidateRows(table: Locator): Promise<void> {
    // 読み込み中・空状態ではなく、候補カードが1件以上出るまで待つ
    await expect.poll(
        () => table.locator('[data-slot="candidate-part-card"]').count(),
    ).toBeGreaterThan(0)
}

// 候補一覧の各カードのブランド名を読む
async function readBrands(table: Locator): Promise<string[]> {
    return await table
        .locator('[data-slot="candidate-brand"]')
        .evaluateAll((elements) =>
            elements.map((element) => element.textContent?.trim() ?? ""))
}

// 候補一覧の各カードの重量表記を読む
async function readWeights(table: Locator): Promise<string[]> {
    return await table
        .locator('[data-slot="candidate-weight"]')
        .evaluateAll((elements) =>
            elements.map((element) => element.textContent?.trim() ?? ""))
}

// 「1,137g」のような重量表示から数値を取り出す
function parseWeight(text: string): number {
    // 桁区切りを含む重量の数値部分
    const match = text.match(/([\d,]+)g/)

    return match ? Number(match[1].replaceAll(",", "")) : Number.NaN
}

// 「￥670,000」のような価格表示から数値を取り出す
function parsePrice(text: string): number {
    // 通貨記号と桁区切りを除いた数値部分
    const digits = text.replace(/[^\d]/g, "")

    return digits ? Number(digits) : Number.NaN
}

// 数値が昇順に並んでいるか判定
function isAscending(values: number[]): boolean {
    return values.every((value, index) =>
        index === 0 || values[index - 1] <= value)
}

// 数値が降順に並んでいるか判定
function isDescending(values: number[]): boolean {
    return values.every((value, index) =>
        index === 0 || values[index - 1] >= value)
}

// 候補一覧の先頭カードの選択ボタンを押して選択
async function selectFirstCandidate(table: Locator): Promise<void> {
    await table
        .locator('[data-slot="candidate-part-card"] button[aria-pressed]')
        .first()
        .click()
}

// シミュレーター画面の表示・絞り込み・選択・構成切り替えを確認
test.describe("シミュレーター画面", () => {
    // トップ表示・構成名・合計金額・完成重量の初期値を保証
    test("初期表示を確認する", async ({ page, simulatorPage }) => {
        // 空の構成を1件だけ用意し、構成名の初期表示を固定
        await seedConfigCollection(page, [{
            id: "e2e-initial",
            name: INITIAL_CONFIG_NAME,
            parts: [],
        }])
        await simulatorPage.goto()

        // ページタイトル
        await expect(page).toHaveTitle("barakann-kun")

        // 選択中の構成カードに保存した構成名が出る
        const configCard = summaryCard(page, "選択中の構成")
        await expect(configCard).toBeVisible()
        await expect(configCard.getByText(INITIAL_CONFIG_NAME)).toBeVisible()

        // 合計金額・完成重量は未選択のため0
        const priceCard = summaryCard(page, "合計金額")
        const weightCard = summaryCard(page, "完成重量")
        await expect(priceCard).toBeVisible()
        await expect(weightCard).toBeVisible()
        await expect.poll(() => readSummaryNumber(priceCard)).toBe(0)
        await expect.poll(() => readSummaryNumber(weightCard)).toBe(0)

        // ⓘの説明と、合計の内訳ダイアログ
        const priceInfo = page.getByRole("button", {
            name: "合計金額の内訳を表示",
        })
        await priceInfo.focus()
        await expect(page.getByText(/パーツ価格＋セット価格/)).toBeVisible()
        await priceInfo.click()
        const breakdownDialog = page.getByRole("dialog").filter({
            hasText: "合計金額の内訳",
        })
        await expect(breakdownDialog).toBeVisible()
        await expect(breakdownDialog.getByText("パーツ本体")).toBeVisible()
        await breakdownDialog.getByRole("button", {name: "閉じる", exact: true}).click()
        await expect(breakdownDialog).toBeHidden()

        // 重量のⓘは重量用の内訳を開く
        await page.getByRole("button", {
            name: "完成重量の内訳を表示",
        }).click()
        const weightDialog = page.getByRole("dialog").filter({
            hasText: "完成重量の内訳",
        })
        await expect(weightDialog).toBeVisible()
        await expect(weightDialog.getByText("合計金額の内訳")).toHaveCount(0)
        await weightDialog.getByRole("button", {
            name: "閉じる",
            exact: true,
        }).click()

        // 選択済み・候補のパーツ一覧
        await expect(simulatorPage.selectedPartsTable).toBeVisible()
        await expect(simulatorPage.candidatePartsTable).toBeVisible()
    })

    // フレーム候補をブランドで絞り込み、重量で並び替えて選択できることを保証
    test("フレーム候補を絞り込み・並び替えして選択する", async ({
        page,
        simulatorPage,
    }) => {
        // Cookieと保存領域を消し、未ログインの初期状態から始める
        await resetBrowserState(page)
        await simulatorPage.goto()
        // 候補パーツ表
        const table = simulatorPage.candidatePartsTable
        await waitForCandidateRows(table)

        const initialBrands = await readBrands(table) // 絞り込み前のブランド一覧
        const initialCount = initialBrands.length // 絞り込み前の候補数
        const targetBrand = initialBrands[0] // 絞り込み対象のブランド

        // 絞り込みメニューからメーカーのサブメニューを開く
        await page.getByRole("button", { name: "絞り込み" }).click()
        await page.getByRole("menuitem", { name: "メーカー" }).hover()
        // 先頭行と同じブランドだけに絞る
        const brandOption = page.getByRole("menuitemcheckbox", {
            name: targetBrand,
            exact: true,
        })
        await expect(brandOption).toBeVisible()
        await brandOption.click()

        // 絞り込み後は全行が選んだブランドになり、件数も減る
        await expect.poll(async () =>
            (await readBrands(table)).every((brand) => brand === targetBrand),
        ).toBe(true)
        await expect.poll(async () => (await readBrands(table)).length)
            .toBeLessThan(initialCount)

        // 同じブランドをもう一度押して絞り込みを解除
        await brandOption.click()
        await expect.poll(async () => (await readBrands(table)).length)
            .toBe(initialCount)
        // 開いたままのメニューを閉じ、次の並び替え操作を妨げない
        await page.keyboard.press("Escape")
        await page.keyboard.press("Escape")
        await expect(page.getByRole("menu")).toHaveCount(0)

        // 重量の並び替えボタン
        const weightHeader = table.getByRole("button", {
            name: "重量（差分）",
        })

        // 1回目の押下で重量の昇順に並ぶ
        await weightHeader.click()
        await expect.poll(async () => {
            // 現在の並びの重量一覧
            const weights = (await readWeights(table)).map(parseWeight)

            return isAscending(weights)
        }).toBe(true)

        // 2回目の押下で重量の降順に並ぶ
        await weightHeader.click()
        await expect.poll(async () => {
            // 現在の並びの重量一覧
            const weights = (await readWeights(table)).map(parseWeight)

            return isDescending(weights)
        }).toBe(true)

        // 先頭のフレームを選び、合計金額・完成重量が0より大きくなる
        await selectFirstCandidate(table)
        await expect(table.locator('[data-slot="candidate-part-card"]').first())
            .toHaveAttribute("data-selected", "true")
        await expect.poll(() =>
            readSummaryNumber(summaryCard(page, "合計金額")),
        ).toBeGreaterThan(0)
        await expect.poll(() =>
            readSummaryNumber(summaryCard(page, "完成重量")),
        ).toBeGreaterThan(0)
    })

    // 合計金額・重量が候補カードの価格・重量の合計と一致することを保証
    test("パーツ選択で合計金額・重量が更新される", async ({
        page,
        simulatorPage,
    }) => {
        // Cookieと保存領域を消し、未ログインの初期状態から始める
        await resetBrowserState(page)
        await simulatorPage.goto()
        // 候補パーツ一覧
        const table = simulatorPage.candidatePartsTable
        await waitForCandidateRows(table)

        // 重量加算する付属品が無いフレームに絞り、カードの表示値を期待値に使う
        await page.getByRole("searchbox", { name: "検索" }).fill("Cannondale")
        // 絞り込んだフレームの候補カード
        const frameCard = table.locator('[data-slot="candidate-part-card"]')
            .filter({ hasText: "Cannondale" })
            .first()
        await expect(frameCard).toBeVisible()

        // フレームの候補カードから読んだ価格
        const framePrice = parsePrice(
            await frameCard.locator('[data-slot="candidate-price"]').innerText(),
        )

        // フレームを選択し、合計金額が候補カードの価格と一致することを確認
        await frameCard.locator("button[aria-pressed]").click()
        await expect(table.locator('[data-slot="candidate-part-card"]').first())
            .toHaveAttribute("data-selected", "true")
        const priceCard = summaryCard(page, "合計金額") // 合計金額カード
        const weightCard = summaryCard(page, "完成重量") // 完成重量カード
        await expect.poll(() => readSummaryNumber(priceCard)).toBe(framePrice)
        // 付属品の重量を含む、フレーム選択直後の合計重量
        const frameTotalWeight = await readSummaryNumber(weightCard)
        // 付属品の価格を含む、フレーム選択直後の合計金額
        const frameTotalPrice = await readSummaryNumber(priceCard)

        // 選択済み一覧のサドル枠へ選択枠を移す
        const saddleRow = simulatorPage.selectedPartsTable
            .locator('[data-slot="selected-part-item"]')
            .filter({ hasText: /サドル/ })
        await saddleRow.click()
        await expect(saddleRow).toHaveAttribute("aria-current", "true")
        await waitForCandidateRows(table)

        const saddleCandidateCard = table
            .locator('[data-slot="candidate-part-card"]')
            .first() // 先頭のサドル候補カード
        const saddlePrice = parsePrice(
            await saddleCandidateCard
                .locator('[data-slot="candidate-price"]')
                .innerText(),
        ) // サドルの価格
        const saddleWeight = parseWeight(
            await saddleCandidateCard
                .locator('[data-slot="candidate-weight"]')
                .innerText(),
        ) // サドルの重量

        // サドル選択後の合計が、フレームとサドルの合計と一致することを確認
        await selectFirstCandidate(table)
        await expect.poll(() => readSummaryNumber(priceCard))
            .toBe(frameTotalPrice + saddlePrice)
        await expect.poll(() => readSummaryNumber(weightCard))
            .toBe(frameTotalWeight + saddleWeight)
        await expect(saddleRow.getByText("+ パーツを選ぶ")).toHaveCount(0)
    })

    // フレームと規格が合わないパーツへ非互換の警告が出ることを保証
    test("非互換の組み合わせに警告を表示する", async ({
        page,
        simulatorPage,
    }) => {
        // Cookieと保存領域を消し、未ログインの初期状態から始める
        await resetBrowserState(page)
        await simulatorPage.goto()
        // 候補パーツ一覧
        const table = simulatorPage.candidatePartsTable
        await waitForCandidateRows(table)

        // 検索でBB規格を持つフレームを1件に絞る
        await page.getByRole("searchbox", { name: "検索" }).fill("Cervelo")
        await expect(table.locator('[data-slot="candidate-part-card"]').first())
            .toContainText("Cervelo")
        await selectFirstCandidate(table)
        await expect(table.locator('[data-slot="candidate-part-card"]').first())
            .toHaveAttribute("data-selected", "true")

        // 選択済み一覧のボトムブラケット枠へ選択枠を移す
        const bottomBracketRow = simulatorPage.selectedPartsTable
            .locator('[data-slot="selected-part-item"]')
            .filter({ hasText: /ボトムブラケット/ })
        await bottomBracketRow.click()
        await expect(bottomBracketRow).toHaveAttribute("aria-current", "true")
        await waitForCandidateRows(table)

        // フレームのBB規格と合わない候補カード
        const incompatibleCards = table.locator(
            '[data-slot="candidate-part-card"][data-disabled="true"]',
        )
        // 非互換カードが表示されるまで待つ
        await expect.poll(() => incompatibleCards.count()).toBeGreaterThan(0)
        // 非互換カードの件数
        const incompatibleCount = await incompatibleCards.count()

        // 非互換カードは、同じカードで選択不可とBB規格の理由を持つ
        for (let index = 0; index < incompatibleCount; index++) {
            // 非互換の候補カード
            const card = incompatibleCards.nth(index)
            await expect(card).toHaveAttribute("data-disabled", "true")
            await expect(card.locator("button[aria-pressed]")).toBeDisabled()
            // バッジとサマリー見出しの両方に非互換と出る
            await expect(
                card.getByText("非互換", { exact: true }),
            ).toHaveCount(2)
            await expect(
                card.locator('[data-slot="compatibility-summary-label"]').first(),
            ).toHaveText("非互換")
            await expect(card).toContainText(/BB規格（フレーム：/)
        }
    })

    // 構成選択バーから構成を切り替えると構成名と選択内容が変わることを保証
    test("構成選択バーから構成を選ぶ", async ({
        page,
        configList,
        simulatorPage,
    }) => {
        // パーツ構成が異なる2件の構成を用意
        await seedConfigCollection(page, [
            {
                id: "e2e-config-a",
                name: "通勤用",
                parts: [{
                    slotKey: "handlebar",
                    partId: 48,
                    price: 6660,
                    weight: 304,
                }],
            },
            {
                id: "e2e-config-b",
                name: SECOND_CONFIG_NAME,
                parts: [{
                    slotKey: "wheel",
                    partId: 93,
                    price: 129000,
                    weight: 1612,
                }],
            },
        ])
        await simulatorPage.goto()
        await expect(simulatorPage.activeConfigCard).toBeVisible()

        // 構成選択バーの表示を待つ
        await configList.openIfMobile()

        // 2件目の構成を選ぶ
        const secondBuildButton = configList.savedBuildButton(SECOND_CONFIG_NAME)
        await expect(secondBuildButton).toBeVisible()
        await secondBuildButton.click()

        // 上部カードの構成名が切り替わる
        await expect(
            summaryCard(page, "選択中の構成").getByText(SECOND_CONFIG_NAME),
        ).toBeVisible()
        await expect(secondBuildButton).toHaveAttribute("aria-current", "true")

        // 保存されていたホイールが選択済み一覧へ復元される
        const selectedWheelRow = simulatorPage.selectedPartsTable
            .locator('[data-slot="selected-part-item"]')
            .filter({ hasText: /ホイール/ })
        await selectedWheelRow.scrollIntoViewIfNeeded()
        await expect(selectedWheelRow).toBeVisible()
        await expect(selectedWheelRow).toContainText(SECOND_CONFIG_PART_NAME)
        // 合計金額・完成重量も選択内容に合わせて更新される
        await expect.poll(() =>
            readSummaryNumber(summaryCard(page, "合計金額")),
        ).toBeGreaterThan(0)
        await expect.poll(() =>
            readSummaryNumber(summaryCard(page, "完成重量")),
        ).toBeGreaterThan(0)
    })
})
