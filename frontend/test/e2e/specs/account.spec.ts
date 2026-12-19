import { deleteE2eUserDataById } from "../fixtures/database"
import type { MockGoogleProfile } from "../fixtures/multiuser"
import { resetBrowserState } from "../fixtures/storage"
import { expect, test } from "../fixtures/test"

// アカウント変更・削除テスト専用の独立プロフィール（他specのユーザーと競合させない）
const ACCOUNT_SPEC_PROFILE: MockGoogleProfile = {
    sub: "e2e-account-spec-user",
    name: "Account Spec User",
    email: "e2e-account-spec@example.com",
}

// 現在のセッションAPIからログイン中のユーザーIDを取得
async function fetchCurrentUserId(page: import("@playwright/test").Page): Promise<string> {
    const session = await page.evaluate(async () => {
        const response = await fetch("/api/auth/session")
        return response.json() as Promise<{ user?: { id?: string } | null }>
    })

    // ユーザーIDが取れなければテスト対象だけを特定できないため停止
    if (!session.user?.id) {
        throw new Error("ログイン中ユーザーのIDを取得できませんでした")
    }

    return session.user.id
}

// 表示名変更とアカウント削除の実実行フローを検証
test.describe("アカウント設定（表示名変更・アカウント削除）", () => {
    let createdUserId: string | null = null // afterEachで削除する対象ユーザーID

    // 各テスト後にブラウザ状態と対象ユーザーのデータだけを確実に初期化
    test.afterEach(async ({ page }) => {
        const targetUserId = createdUserId
        createdUserId = null

        try {
            await resetBrowserState(page)
        } finally {
            // ログイン成功済みの対象ユーザーのみを削除して他テストへの干渉を防止
            if (targetUserId) {
                deleteE2eUserDataById(targetUserId)
            }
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
        createdUserId = await fetchCurrentUserId(page)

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
        createdUserId = await fetchCurrentUserId(page)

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
