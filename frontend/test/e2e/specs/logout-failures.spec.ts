import type { Locator, Page, Route } from "@playwright/test"

import type { Header } from "../fixtures/pages/Header"
import type { SimulatorPage } from "../fixtures/pages/SimulatorPage"
import {
    deleteAllServerBuilds,
    prepareInitialServerConfig,
} from "../fixtures/server"
import { expect, test } from "../fixtures/test"

// fixtureのauthと同じ形のログイン操作
type LoginAction = {
    login: () => Promise<void> // ログインしてアカウント表示を待つ
}

// ログインして空の初期構成を表示
async function openLoggedInWithInitialConfig(
    page: Page,
    header: Header,
    simulatorPage: SimulatorPage,
    auth: LoginAction,
): Promise<void> {
    await page.goto("/")
    await auth.login()
    await prepareInitialServerConfig(page)
    await page.reload()
    await expect(header.accountMenuButton).toBeVisible()
    await expect(simulatorPage.activeConfigHeading).toHaveText("構成1")
}

// 500のJSON応答を返し、画面の失敗表示を再現
async function fulfillServerError(route: Route, code: string): Promise<void> {
    await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
            error: {
                code,
                message: "E2Eテスト用のサーバーエラー",
            },
        }),
    })
}

// ログアウトを開始し、構成保存ダイアログを返す
async function startLogout(
    page: Page,
    header: Header,
    simulatorPage: SimulatorPage,
): Promise<Locator> {
    await header.openAccountMenu()
    await page.getByRole("menuitem", {
        name: "ログアウト",
        exact: true,
    }).click()

    return simulatorPage.logoutSaveDialog
}

// ログアウト成功後に再ログインし、アカウント構成を空へ戻す
async function clearAccountAfterLogout(
    page: Page,
    simulatorPage: SimulatorPage,
    auth: LoginAction,
): Promise<void> {
    // ログアウト保存の構成を再ログインの引き継ぎ判定に使わない
    await page.evaluate(() => {
        window.localStorage.clear()
    })
    await auth.login()
    // 一覧取得の完了を、選択中構成名の表示で待つ
    await expect(simulatorPage.activeConfigHeading).toHaveText("構成1")
    await deleteAllServerBuilds(page)
}

// ログアウトの失敗種別ごとの表示と復旧を確認
test.describe("ログアウト失敗時の表示と復旧", () => {
    // ログアウトだけ失敗した場合に、再試行で完了できることを保証
    test("ログアウトAPIの失敗は再試行で復旧できる", async ({
        page,
        header,
        simulatorPage,
        auth,
    }) => {
        // 保存と再試行を含むため、上限時間を延ばす
        test.slow()
        await openLoggedInWithInitialConfig(page, header, simulatorPage, auth)

        // ログアウトAPIだけを500にする
        await page.route("**/api/auth/logout", (route) =>
            fulfillServerError(route, "E2E_LOGOUT_FAILURE"))

        // ログアウト保存ダイアログ
        const dialog = await startLogout(page, header, simulatorPage)
        // 構成の保存は成功し、ログアウトだけが失敗する
        await expect(
            dialog.getByText("ログアウトできませんでした", { exact: true }),
        ).toBeVisible()
        await expect(dialog.getByRole("alert")).toContainText(
            "ログアウトに失敗しました",
        )
        // 構成の保存は成功している
        await expect(dialog.getByText(
            /構成は保存しましたが、ログアウトに失敗しました/,
        )).toBeVisible()
        // ログイン状態が残る
        await expect(header.accountMenuButton).toBeVisible()

        // 通信を復旧して再試行
        await page.unroute("**/api/auth/logout")
        await dialog.getByRole("button", { name: "再試行" }).click()
        await expect(header.loginButton).toBeVisible()
        await expect(dialog).toBeHidden()

        // 次のテストのため、アカウントの構成を空に戻す
        await clearAccountAfterLogout(page, simulatorPage, auth)
    })

    // 保存せずログアウトも失敗したときのエラー維持を保証
    test("保存せずログアウトも失敗したらエラーを維持する", async ({
        page,
        header,
        simulatorPage,
        auth,
    }) => {
        // 保存失敗とログアウト失敗を含むため、上限時間を延ばす
        test.slow()
        await openLoggedInWithInitialConfig(page, header, simulatorPage, auth)

        // ログアウト時の構成一覧取得とログアウトAPIを500にする
        await page.route("**/api/builds", async (route) => {
            // 一覧取得だけを失敗させる
            if (route.request().method() !== "GET") {
                await route.continue()
                return
            }

            await fulfillServerError(route, "E2E_SAVE_FAILURE")
        })
        await page.route("**/api/auth/logout", (route) =>
            fulfillServerError(route, "E2E_LOGOUT_FAILURE"))

        // ログアウト保存ダイアログ
        const dialog = await startLogout(page, header, simulatorPage)
        // 保存失敗の表示
        await expect(
            dialog.getByText("構成を保存できませんでした", { exact: true }),
        ).toBeVisible()
        await expect(dialog.getByRole("alert")).toContainText(
            "E2Eテスト用のサーバーエラー",
        )

        // 保存せずログアウトも失敗する
        await dialog.getByRole("button", {
            name: "保存せずログアウト",
        }).click()
        await expect(
            dialog.getByText("ログアウトできませんでした", { exact: true }),
        ).toBeVisible()
        await expect(dialog.getByRole("alert")).toContainText(
            "ログアウトに失敗しました",
        )
        // 保存せずログアウトの失敗であることを表示
        await expect(dialog.getByText(
            /構成を保存せずにログアウトしようとしましたが、失敗しました/,
        )).toBeVisible()
        // ダイアログとログイン状態が残る
        await expect(dialog).toBeVisible()
        await expect(header.accountMenuButton).toBeVisible()

        // 通信とダイアログを戻し、アカウントの構成を空に戻す
        await page.unroute("**/api/builds")
        await page.unroute("**/api/auth/logout")
        await dialog.getByRole("button", { name: "キャンセル" }).click()
        await expect(dialog).toBeHidden()
        await deleteAllServerBuilds(page)
    })

    // 自動保存の失敗直後のログアウトも再試行で完了できることを保証
    test("自動保存の失敗直後のログアウトは再試行で完了できる", async ({
        page,
        header,
        auth,
        simulatorPage,
    }) => {
        // 保存と再試行を含むため、上限時間を延ばす
        test.slow()
        await openLoggedInWithInitialConfig(page, header, simulatorPage, auth)

        // 自動保存の上書きAPIだけを500にする
        await page.route("**/api/builds/*", async (route) => {
            // 上書き以外の通信は変更せず通す
            if (route.request().method() !== "PUT") {
                await route.continue()
                return
            }

            await fulfillServerError(route, "E2E_AUTOSAVE_FAILURE")
        })

        // 候補の先頭フレームを選び、自動保存の対象を作る
        await simulatorPage.selectCandidateByKeyboard()

        // 自動保存の待ち時間を待たずにログアウトを開始
        const dialog = await startLogout(page, header, simulatorPage)
        // 確定できなかった自動保存の失敗表示
        await expect(
            dialog.getByText("構成を保存できませんでした", { exact: true }),
        ).toBeVisible()
        await expect(dialog.getByRole("alert")).toContainText(
            "自動保存を確定できませんでした",
        )

        // 通信を復旧して再試行
        await page.unroute("**/api/builds/*")
        await dialog.getByRole("button", { name: "再試行" }).click()
        await expect(
            dialog.getByText("構成を保存しました", { exact: true }),
        ).toBeVisible()
        await dialog.getByRole("button", { name: "閉じる" }).click()
        await expect(header.loginButton).toBeVisible()

        // 次のテストのため、アカウントの構成を空に戻す
        await clearAccountAfterLogout(page, simulatorPage, auth)
    })

    // localStorageへ保存できない場合に、保存失敗を表示することを保証
    test("ブラウザ保存の失敗を表示する", async ({
        page,
        header,
        simulatorPage,
        auth,
    }) => {
        // ログインと保存失敗の確認を含むため、上限時間を延ばす
        test.slow()
        await openLoggedInWithInitialConfig(page, header, simulatorPage, auth)

        // localStorageへの保存を容量超過として失敗させる
        await page.evaluate(() => {
            // 元の保存処理（後片付けで戻す）
            const originalSetItem = Storage.prototype.setItem
            // 元の保存処理を退避するwindow
            const e2eWindow = window as unknown as {
                __e2eSetItem?: typeof Storage.prototype.setItem
            }
            e2eWindow.__e2eSetItem = originalSetItem
            // localStorageへの保存をすべて失敗させる
            Storage.prototype.setItem = () => {
                throw new DOMException(
                    "保存領域が不足しています",
                    "QuotaExceededError",
                )
            }
        })

        // ログアウト保存ダイアログ
        const dialog = await startLogout(page, header, simulatorPage)
        // ブラウザ保存失敗の表示
        await expect(
            dialog.getByText("構成を保存できませんでした", { exact: true }),
        ).toBeVisible()
        await expect(dialog.getByRole("alert")).toContainText(
            "ブラウザに構成を保存できませんでした",
        )
        // 保存失敗時の再試行導線
        await expect(
            dialog.getByRole("button", { name: "再試行" }),
        ).toBeVisible()

        // 保存処理を戻してから、アカウントの構成を空に戻す
        await dialog.getByRole("button", { name: "キャンセル" }).click()
        await expect(dialog).toBeHidden()
        await page.evaluate(() => {
            // 退避した元の保存処理
            const e2eWindow = window as unknown as {
                __e2eSetItem?: typeof Storage.prototype.setItem
            }

            // 退避値が無い場合は復元できない
            if (!e2eWindow.__e2eSetItem) {
                throw new Error("元の保存処理を復元できませんでした")
            }

            Storage.prototype.setItem = e2eWindow.__e2eSetItem
        })
        await deleteAllServerBuilds(page)
    })
})
