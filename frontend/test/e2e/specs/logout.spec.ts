import type { Page } from "@playwright/test"

import {
    addConfigFromCurrentParts,
    deleteAllServerBuilds,
    ensureInitialServerConfig,
} from "../fixtures/server"
import { expect, test } from "../fixtures/test"

// スマホ幅の構成一覧シートを閉じ、ヘッダーを操作できる状態へ戻す
async function closeMobileSidebar(page: Page): Promise<void> {
    // シート内のフォーカスごとEscapeで閉じる（デスクトップでは影響なし）
    await page.keyboard.press("Escape")
}

// localStorageに保存された構成のパーツ数を返す
async function readLocalPartCount(page: Page, name: string): Promise<number> {
    return page.evaluate((configName) => {
        // localStorageに保存された構成一覧
        const raw = window.localStorage.getItem("barakann-config-collection-v2")

        // 未保存ならパーツなし
        if (!raw) {
            return 0
        }

        // 保存済みJSONのうち構成一覧だけを使う
        const stored = JSON.parse(raw) as { configs?: unknown }
        // 配列でない場合は構成なしとして扱う
        const configs = Array.isArray(stored.configs) ? stored.configs : []
        // 対象の構成
        const config = configs.find((candidate) =>
            (candidate as { name?: unknown }).name === configName)

        // 構成が見つからない、またはパーツが配列でない場合は0
        if (!config || !Array.isArray(config.parts)) {
            return 0
        }

        return config.parts.length
    }, name)
}

// ログアウト時の構成保存と失敗時の復旧を確認
test.describe("ログアウト時の構成保存", () => {
    // 保存中の案内から完了まで表示し、未ログイン一覧への引き継ぎを保証
    test("構成を保存してログアウトする", async ({
        page,
        header,
        configList,
        simulatorPage,
        auth,
    }) => {
        // 画面更新と構成作成を含むため、上限時間を延ばす
        test.slow()
        await page.goto("/")
        await auth.login()

        // 前のテストの構成を消し、空の初期構成から始める
        await deleteAllServerBuilds(page)
        // 並び順の取得が空にならないよう、初期構成を用意
        await ensureInitialServerConfig(page)
        await page.reload()
        await expect(header.accountMenuButton).toBeVisible({
            timeout: 20_000,
        })
        await expect(simulatorPage.activeConfigHeading).toHaveText("構成1")

        // 選択したフレームが自動保存されるまで待つ
        const autoSaveResponse = page.waitForResponse((response) => {
            // 構成の上書きAPIの応答か
            return response.request().method() === "PUT" &&
                new URL(response.url()).pathname.startsWith("/api/builds/")
        })
        await simulatorPage.selectCandidateByKeyboard()
        await autoSaveResponse

        // 保存対象として構成を1件作る
        await addConfigFromCurrentParts(page, configList, "ログアウト構成")
        // サイドバーを閉じ、ヘッダーを操作できる状態へ戻す
        await closeMobileSidebar(page)

        // 保存中の表示を確認できるよう、一覧取得の応答を保留する
        let releaseBuildsResponse: (() => void) | undefined
        // 保留を解除するまで待つPromise
        const heldBuildsResponse = new Promise<void>((resolve) => {
            releaseBuildsResponse = resolve
        })
        await page.route("**/api/builds", async (route) => {
            // 一覧取得だけを保留する
            if (route.request().method() !== "GET") {
                await route.continue()
                return
            }

            await heldBuildsResponse
            await route.continue()
        })

        // アカウントメニューからログアウトを開始
        await header.openAccountMenu()
        await page.getByRole("menuitem", { name: "ログアウト" }).click()
        // 保存中ダイアログ
        const dialog = simulatorPage.logoutSaveDialog
        await expect(
            dialog.getByText("構成を保存しています", { exact: true }),
        ).toBeVisible()

        // 保留した一覧取得を再開すると保存が完了する
        releaseBuildsResponse?.()
        await expect(
            dialog.getByText("構成を保存しました", { exact: true }),
        ).toBeVisible()
        await dialog.getByRole("button", { name: "閉じる" }).click()
        // ログアウトしてログイン導線へ戻る
        await expect(header.loginButton).toBeVisible()

        // 未ログインの構成一覧へ、作成した構成が保存される
        await configList.openIfMobile()
        await expect(configList.countBadge).toHaveText("2 / 20")
        await expect(
            configList.savedBuildButton("ログアウト構成"),
        ).toBeVisible()
        // 構成のパーツ内容も引き継がれる
        await expect.poll(() => readLocalPartCount(page, "ログアウト構成"))
            .toBe(1)
    })

    // 保存失敗から再試行し、保存とログアウトを完了できることを保証
    test("保存に失敗しても再試行でログアウトできる", async ({
        page,
        header,
        simulatorPage,
        auth,
    }) => {
        await page.goto("/")
        await auth.login()

        // 前のテストの構成を消し、空の初期構成から始める
        await deleteAllServerBuilds(page)
        // 並び順の取得が空にならないよう、初期構成を用意
        await ensureInitialServerConfig(page)
        await page.reload()
        await expect(header.accountMenuButton).toBeVisible({
            timeout: 20_000,
        })
        await expect(simulatorPage.activeConfigHeading).toHaveText("構成1")

        // 自動保存の完了を待ち、ログアウト時の保存処理を安定させる
        const autoSaveResponse = page.waitForResponse((response) => {
            // 構成の上書きAPIの応答か
            return response.request().method() === "PUT" &&
                new URL(response.url()).pathname.startsWith("/api/builds/")
        })
        await simulatorPage.selectCandidateByKeyboard()
        await autoSaveResponse

        // ログアウト時の保存構成一覧取得を失敗させる
        await page.route("**/api/builds", async (route) => {
            // 一覧取得だけを失敗させる
            if (route.request().method() !== "GET") {
                await route.continue()
                return
            }

            await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({
                    error: {
                        code: "E2E_SAVE_FAILURE",
                        message: "E2Eテスト用の保存失敗",
                    },
                }),
            })
        })

        // ログアウトを開始すると保存失敗のダイアログが出る
        await header.openAccountMenu()
        await page.getByRole("menuitem", { name: "ログアウト" }).click()
        // 保存失敗ダイアログ
        const dialog = simulatorPage.logoutSaveDialog
        await expect(
            dialog.getByText("構成を保存できませんでした", { exact: true }),
        ).toBeVisible()
        // 再試行と保存せずログアウトの導線
        await expect(
            dialog.getByRole("button", { name: "再試行" }),
        ).toBeVisible()
        await expect(
            dialog.getByRole("button", { name: "保存せずログアウト" }),
        ).toBeVisible()

        // 通信を復旧して再試行すると保存とログアウトが完了する
        await page.unroute("**/api/builds")
        await dialog.getByRole("button", { name: "再試行" }).click()
        await expect(
            dialog.getByText("構成を保存しました", { exact: true }),
        ).toBeVisible()
        await dialog.getByRole("button", { name: "閉じる" }).click()
        await expect(header.loginButton).toBeVisible()
    })

    // 保存失敗時に保存せずログアウトできることを保証
    test("保存に失敗したら保存せずログアウトできる", async ({
        page,
        header,
        simulatorPage,
        auth,
    }) => {
        await page.goto("/")
        await auth.login()

        // 前のテストの構成を消し、空の初期構成から始める
        await deleteAllServerBuilds(page)
        // 並び順の取得が空にならないよう、初期構成を用意
        await ensureInitialServerConfig(page)
        await page.reload()
        await expect(header.accountMenuButton).toBeVisible({
            timeout: 20_000,
        })
        await expect(simulatorPage.activeConfigHeading).toHaveText("構成1")

        // 自動保存の完了を待ち、ログアウト時の保存処理を安定させる
        const autoSaveResponse = page.waitForResponse((response) => {
            // 構成の上書きAPIの応答か
            return response.request().method() === "PUT" &&
                new URL(response.url()).pathname.startsWith("/api/builds/")
        })
        await simulatorPage.selectCandidateByKeyboard()
        await autoSaveResponse

        // ログアウト時の保存構成一覧取得を失敗させる
        await page.route("**/api/builds", async (route) => {
            // 一覧取得だけを失敗させる
            if (route.request().method() !== "GET") {
                await route.continue()
                return
            }

            await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({
                    error: {
                        code: "E2E_SAVE_FAILURE",
                        message: "E2Eテスト用の保存失敗",
                    },
                }),
            })
        })

        // ログアウトを開始すると保存失敗のダイアログが出る
        await header.openAccountMenu()
        await page.getByRole("menuitem", { name: "ログアウト" }).click()
        // 保存失敗ダイアログ
        const dialog = simulatorPage.logoutSaveDialog
        await expect(
            dialog.getByText("構成を保存できませんでした", { exact: true }),
        ).toBeVisible()

        // 保存せずログアウトすると、ログイン導線へ戻る
        await dialog.getByRole("button", { name: "保存せずログアウト" }).click()
        await expect(header.loginButton).toBeVisible()
        await expect(dialog).toBeHidden()
    })
})
