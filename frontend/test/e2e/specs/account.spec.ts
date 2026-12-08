import { resetE2eUserData } from "../fixtures/database"
import type { MockGoogleProfile } from "../fixtures/multiuser"
import { resetBrowserState } from "../fixtures/storage"
import { expect, test } from "../fixtures/test"

// アカウント変更・削除テスト専用の独立プロフィール（他specのユーザーと競合させない）
const ACCOUNT_SPEC_PROFILE: MockGoogleProfile = {
    sub: "e2e-account-spec-user",
    name: "Account Spec User",
    email: "e2e-account-spec@example.com",
}

// 表示名変更とアカウント削除の実実行フローを検証
test.describe("アカウント設定（表示名変更・アカウント削除）", () => {
    // 各テスト後にブラウザ状態とテスト用D1ユーザーデータを確実に初期化
    test.afterEach(async ({ page }) => {
        try {
            await resetBrowserState(page)
        } finally {
            resetE2eUserData()
        }
    })

    // 表示名変更ダイアログで名前を保存し、再読み込み後も反映されていることを確認
    test("表示名を変更してページ再読み込み後も維持される", async ({
        page,
        header,
        auth,
    }) => {
        await page.goto("/")
        await auth.loginAs(ACCOUNT_SPEC_PROFILE)

        // アカウントメニューから表示名変更ダイアログを開く
        await header.openAccountMenu()
        await page.getByRole("menuitem", { name: "表示名を変更" }).click()

        const dialog = page.getByRole("dialog")
        await expect(dialog).toBeVisible()

        // 新しい表示名を入力して保存
        const input = dialog.getByRole("textbox")
        await input.fill("テストライダー")
        await dialog.getByRole("button", { name: "変更する" }).click()
        await expect(dialog).toBeHidden()

        // ページ再読み込み後も変更後の表示名が維持されることを確認
        await page.reload()
        await expect(header.accountMenuButton).toBeVisible()
        await header.openAccountMenu()
        await expect(page.getByRole("menu").getByText("テストライダー")).toBeVisible()
    })

    // アカウント削除ダイアログから削除を実行し、未ログイン状態へ戻ることを確認
    test("アカウントを削除すると未ログイン状態へ戻る", async ({
        page,
        header,
        auth,
    }) => {
        await page.goto("/")
        await auth.loginAs(ACCOUNT_SPEC_PROFILE)

        // アカウントメニューから削除確認ダイアログを開く
        await header.openAccountMenu()
        await page.getByRole("menuitem", { name: "アカウントを削除" }).click()

        const deleteDialog = page.getByRole("alertdialog")
        await expect(deleteDialog).toBeVisible()

        // 削除を実行して未ログインのログインボタン表示へ戻ることを確認
        await deleteDialog.getByRole("button", { name: "アカウントを削除" }).click()
        await expect(deleteDialog).toBeHidden()
        await expect(header.loginButton).toBeVisible({ timeout: 20_000 })
    })
})
