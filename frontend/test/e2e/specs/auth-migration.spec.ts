import type { Page } from "@playwright/test"

import {
    addConfigFromCurrentParts,
    deleteAllServerBuilds,
    ensureInitialServerConfig,
    fetchServerBuilds,
} from "../fixtures/server"
import { expect, test } from "../fixtures/test"

// fixtureのauthと同じ形の認証操作
type AuthActions = {
    login: () => Promise<void> // ログインしてアカウント表示を待つ
    logout: () => Promise<void> // ログアウトしてログイン導線へ戻す
}

// ブラウザ保存の構成（移行判定に使う名前とパーツ数）
type LocalConfigSummary = {
    name: string // 構成名
    partsCount: number // 保存中のパーツ数
}

// localStorageから未ログイン時の構成一覧を読み取る
async function readLocalConfigs(page: Page): Promise<LocalConfigSummary[]> {
    return page.evaluate(() => {
        // localStorageに保存された構成一覧
        const raw = window.localStorage.getItem("barakann-config-collection-v2")

        // 未保存なら構成なし
        if (!raw) {
            return []
        }

        // 保存済みJSONのうち構成一覧だけを使う
        const stored = JSON.parse(raw) as { configs?: unknown }
        // 配列でない場合は構成なしとして扱う
        const configs = Array.isArray(stored.configs) ? stored.configs : []

        // 移行判定に必要な名前とパーツ数だけを取り出す
        return configs.map((config) => {
            // 構成1件分の保存内容
            const record = config as { name?: unknown; parts?: unknown }

            return {
                name: typeof record.name === "string" ? record.name : "",
                partsCount: Array.isArray(record.parts)
                    ? record.parts.length
                    : 0,
            }
        })
    })
}

// アカウントの保存構成を空にし、未ログイン状態へ戻す
async function resetAccountToLoggedOut(
    page: Page,
    auth: AuthActions,
): Promise<void> {
    // 前のテストが残した構成を削除するためログイン
    await auth.login()
    // アカウントの構成をすべて削除
    await deleteAllServerBuilds(page)
    // ログアウト時の処理が空の並び順を取得しないよう、初期構成を用意
    await ensureInitialServerConfig(page)
    // ログアウト時の保存で、空の初期構成だけをブラウザへ引き継ぐ
    await auth.logout()
}

// 指定した構成のパーツがlocalStorageへ保存されるまで待つ
async function waitForLocalConfigParts(
    page: Page,
    name: string,
    expectedCount: number,
): Promise<void> {
    await expect.poll(async () => {
        // localStorageの構成一覧
        const configs = await readLocalConfigs(page)

        return configs.find((config) => config.name === name)?.partsCount ?? 0
    }).toBe(expectedCount)
}

// スマホ幅の構成一覧シートを閉じ、ヘッダーを操作できる状態へ戻す
async function closeMobileSidebar(page: Page): Promise<void> {
    // シート内のフォーカスごとEscapeで閉じる（デスクトップでは影響なし）
    await page.keyboard.press("Escape")
}

// 未ログイン構成の引き継ぎと移行判定を確認
test.describe("構成の引き継ぎ", () => {
    // 選択した構成だけを保存し、重複表示と再表示されないことを確認
    test("未ログインの構成をアカウントへ引き継ぐ", async ({
        page,
        header,
        configList,
        simulatorPage,
        auth,
    }) => {
        // 複数回のログインと画面更新を含むため、上限時間を延ばす
        test.slow()
        await page.goto("/")
        await resetAccountToLoggedOut(page, auth)

        // 未ログインの初期構成が選択されるまで待つ
        await expect(simulatorPage.activeConfigHeading).toHaveText("構成1")

        // 初期構成へフレームを選び、ブラウザ保存を待つ
        await simulatorPage.selectCandidateByKeyboard()
        await waitForLocalConfigParts(page, "構成1", 1)

        // 現在の選択を複製して2件目の構成を作る
        await addConfigFromCurrentParts(page, configList, "構成2")
        await waitForLocalConfigParts(page, "構成2", 1)
        await closeMobileSidebar(page)

        // ログイン後の引き継ぎダイアログを待つ
        await auth.login()
        // ログイン後の再読み込みで移行判定をやり直す
        await page.reload()
        // 引き継ぎダイアログ
        const dialog = simulatorPage.migrationDialog
        await expect(dialog).toBeVisible({ timeout: 20_000 })

        // 空の初期構成の置き換えと、新規2件の判定を確認
        await expect(dialog.getByText(/保存できる残り枠: 20件/)).toBeVisible()
        await expect(
            dialog.getByText(/一致 0件.*新規 2件.*上限超過 0件/),
        ).toBeVisible()
        await expect(
            dialog.getByText("2件を選択中", { exact: true }),
        ).toBeVisible()

        // 構成1の選択を外すと選択件数が1件になる
        const config1Checkbox = dialog.getByRole("checkbox", {
            name: "構成1を引き継ぐ",
        })
        await config1Checkbox.click()
        await expect(
            dialog.getByText("1件を選択中", { exact: true }),
        ).toBeVisible()

        // 選択し直すと選択件数が2件へ戻る
        await config1Checkbox.click()
        await expect(
            dialog.getByText("2件を選択中", { exact: true }),
        ).toBeVisible()

        // 構成2だけを選択して保存
        await config1Checkbox.click()
        await dialog.getByRole("button", { name: "選択した構成を保存" }).click()
        await expect(dialog).toBeHidden()

        // アカウント側が選択した構成1件だけになる
        await configList.openIfMobile()
        await expect(configList.countBadge).toHaveText("1 / 20")
        await expect(configList.savedBuildButton("構成2")).toBeVisible()

        // 再読み込みすると、保存済みの構成2は重複として表示される
        await page.reload()
        await expect(dialog).toBeVisible({ timeout: 20_000 })
        await expect(
            dialog.getByText(/一致 1件.*新規 1件.*上限超過 0件/),
        ).toBeVisible()
        await expect(
            dialog.getByText("1件を選択中", { exact: true }),
        ).toBeVisible()
        // 重複した構成2のチェックは選ばれず、移行済みと表示される
        const duplicateCheckbox = dialog.getByRole("checkbox", {
            name: "構成2を引き継ぐ",
        })
        await expect(duplicateCheckbox).toHaveAttribute(
            "aria-checked",
            "false",
        )
        await expect(
            duplicateCheckbox.locator("xpath=ancestor::label")
                .getByText(/・移行済み/),
        ).toBeVisible()

        // 残る構成1を保存し、ダイアログを閉じる
        await dialog.getByRole("button", { name: "選択した構成を保存" }).click()
        await expect(dialog).toBeHidden()

        // 保存後の一覧再取得が終わってから、再読み込みで移行判定を確認
        await configList.openIfMobile()
        await expect(configList.countBadge).toHaveText("2 / 20")
        await closeMobileSidebar(page)

        // 再読み込み後に発行される保存構成一覧のGET応答を待つ
        const buildsResponsePromise = page.waitForResponse((response) => (
            new URL(response.url()).pathname === "/api/builds" &&
            response.request().method() === "GET" &&
            response.ok()
        ))
        await page.reload()
        await expect(header.accountMenuButton).toBeVisible({
            timeout: 20_000,
        })
        await buildsResponsePromise

        // 一覧表示と移行判定で共有する保存構成一覧が画面へ反映されるまで待つ
        await configList.openIfMobile()
        await expect(configList.countBadge).toHaveText("2 / 20")
        await expect(configList.savedBuildButton("構成1")).toBeVisible()
        await expect(configList.savedBuildButton("構成2")).toBeVisible()
        // すべて同じ構成のため引き継ぎダイアログは表示されない
        await expect(dialog).toBeHidden()

        // 次のテストのため、アカウントの構成を空に戻す
        await deleteAllServerBuilds(page)
    })

    // 「保存しない」で閉じるとアカウントの構成が増えないことを保証
    test("保存しないで引き継ぎダイアログを閉じる", async ({
        page,
        configList,
        simulatorPage,
        auth,
    }) => {
        // 複数回のログインと画面更新を含むため、上限時間を延ばす
        test.slow()
        await page.goto("/")
        await resetAccountToLoggedOut(page, auth)
        await expect(simulatorPage.activeConfigHeading).toHaveText("構成1")

        // 未ログインの構成を2件用意する
        await simulatorPage.selectCandidateByKeyboard()
        await waitForLocalConfigParts(page, "構成1", 1)
        await addConfigFromCurrentParts(page, configList, "構成2")
        await waitForLocalConfigParts(page, "構成2", 1)
        await closeMobileSidebar(page)

        await auth.login()
        // 引き継ぎダイアログ
        const dialog = simulatorPage.migrationDialog
        await expect(dialog).toBeVisible({ timeout: 20_000 })
        await expect(
            dialog.getByText("2件を選択中", { exact: true }),
        ).toBeVisible()

        // 保存せずダイアログを閉じる
        await dialog.getByRole("button", { name: "保存しない" }).click()
        await expect(dialog).toBeHidden()

        // アカウントには空の初期構成だけが残る
        const builds = await fetchServerBuilds(page)
        expect(builds.map((build) => build.name)).toEqual(["構成1"])
    })

})
