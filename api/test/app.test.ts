import {readFileSync} from "node:fs"

import {beforeEach, describe, expect, it, vi} from "vitest"
import type {Adapter} from "@auth/core/adapters"

import {createApp} from "../src/app"
import type {
    AccountRepository,
    DeleteAccountResult,
    UpdateDisplayNameResult,
} from "../src/db/account-repository"
import type {CatalogRepository} from "../src/db/catalog-repository"
import {
    ConfigOrderMigrationRequiredError,
    InvalidConfigOrderError,
    type ConfigOrderRepository,
} from "../src/db/config-order-repository"
import {
    InvalidSavedBuildPartsError,
    MissingSavedBuildPartsError,
    SavedBuildLimitExceededError,
    type DeleteSavedBuildResult,
    type SavedBuild,
    type SavedBuildPartInput,
    type SavedBuildRepository,
    type RenameSavedBuildResult,
    type UpdateSavedBuildResult,
} from "../src/db/saved-build-repository"
import type {Category, Part} from "../src/types"
import type {Bindings} from "../src/types"

// APIレスポンスに使用するテスト用カテゴリー
const category: Category = {
    id: 1,
    key: "frame",
    displayName: "フレーム",
}

// APIレスポンスに使用するテスト用パーツ
const part: Part = {
    id: 1,
    name: "Test Frame",
    modelName: "Test Frame",
    variantName: null,
    modelYear: null,
    edition: null,
    brandName: "Test Brand",
    categoryKey: "frame",
    weight: 900,
    price: 300000,
    priceUpdatedAt: "2026-07-15 00:00:00",
    includedItems: [],
    blockedCategoryKeys: [],
    specifications: {},
}

// 呼び出し引数を記録するカタログRepositoryモック
type TestCatalogRepository = CatalogRepository & {
    lastPartIds: number[] | null // findPartsByIdsへ渡されたID一覧
}

// D1を使わずにルートの振る舞いを検証するRepositoryモック
function createRepository(): TestCatalogRepository {
    const repository: TestCatalogRepository = {
        lastPartIds: null,
        findCategories: async () => [category],
        findPartsByCategory: async (categoryKey) => (
            categoryKey === "frame" ? [part] : []
        ),
        findPartsByIds: async (ids) => {
            repository.lastPartIds = ids

            return ids.includes(part.id) ? [part] : []
        },
    }

    return repository
}

// 認証ライブラリ検証用のWorkers Bindings
function createAuthBindings(): Bindings {
    return {
        DB: {} as D1Database,
        AUTH_SECRET: "test-auth-secret-that-is-long-enough",
        ACCOUNT_ID_HASH_SECRET: "test-account-id-hash-secret-long-enough",
        GOOGLE_CLIENT_ID: "test-client-id",
        GOOGLE_CLIENT_SECRET: "test-client-secret",
    }
}

// D1へ接続せずに認証ルートを検証するAuth.jsアダプター
function createAuthAdapter(
    sessionToken = "test-session-token",
    deletedTokens: string[] = [],
    userId = "user-1",
): Adapter {
    return {
        createUser: async (user) => user,
        getUser: async () => null,
        getUserByEmail: async () => null,
        getUserByAccount: async () => null,
        updateUser: async (user) => ({
            id: user.id,
            name: user.name ?? "Test User",
            email: user.email ?? "test@example.com",
            emailVerified: null,
            image: user.image ?? null,
        }),
        linkAccount: async () => undefined,
        createSession: async (session) => session,
        getSessionAndUser: async (candidateToken) => (
            candidateToken === sessionToken
                ? {
                    session: {
                        sessionToken,
                        userId,
                        expires: new Date(Date.now() + 60 * 60 * 1000),
                    },
                    user: {
                        id: userId,
                        name: "Test User",
                        email: "test@example.com",
                        emailVerified: null,
                        image: null,
                    },
                }
                : null
        ),
        updateSession: async (session) => ({
            sessionToken: session.sessionToken,
            userId: session.userId ?? userId,
            expires: session.expires ?? new Date(Date.now() + 60 * 60 * 1000),
        }),
        deleteSession: async (candidateToken) => {
            deletedTokens.push(candidateToken)

            return null
        },
    }
}

// 保存構成APIのルート検証用リポジトリ
class TestSavedBuildRepository implements SavedBuildRepository {
    // 返す保存構成
    readonly builds: SavedBuild[] = [{
        id: "11111111-1111-4111-8111-111111111111",
        name: "テスト構成",
        version: 1,
        createdAt: "2026-08-05T00:00:00.000Z",
        updatedAt: "2026-08-05T00:00:00.000Z",
        parts: [{
            slotKey: "frame",
            partId: 1,
            price: 100000,
            weight: 1000,
        }],
    }]
    // 最後に受け取ったユーザーID
    lastUserId: string | null = null
    // listAllが呼ばれたときにallへ変わるテスト用フラグ
    lastListScope: "legacy" | "all" = "legacy"
    // 初期構成の作成処理が呼ばれたか
    ensuredInitialConfig = false
    // countAllが返す構成数
    allCount = 1
    // 最後に作成・更新へ渡されたパーツ
    lastParts: SavedBuildPartInput[] = []

    // user-1ならallCount、他は0を返す
    async countAll(userId: string): Promise<number> {
        this.lastUserId = userId

        return userId === "user-1" ? this.allCount : 0
    }

    // 全構成フラグを立てて構成一覧を返す
    async listAll(userId: string): Promise<SavedBuild[]> {
        this.lastUserId = userId
        this.lastListScope = "all"

        return userId === "user-1" ? this.builds : []
    }

    // 初期構成の作成済みフラグを立てる
    async ensureInitialConfig(userId: string): Promise<void> {
        this.lastUserId = userId
        this.ensuredInitialConfig = true
    }

    // user-1の構成からID一致する1件を返す
    async findById(userId: string, buildId: string): Promise<SavedBuild | null> {
        this.lastUserId = userId

        return userId === "user-1"
            ? this.builds.find((build) => build.id === buildId) ?? null
            : null
    }

    // 受け取ったパーツに価格と重量を付けて構成を作成
    async create(
        userId: string,
        name: string,
        parts: SavedBuildPartInput[],
    ): Promise<SavedBuild> {
        this.lastUserId = userId
        this.lastParts = parts

        return {
            id: "22222222-2222-4222-8222-222222222222",
            name,
            version: 1,
            createdAt: "2026-08-05T00:00:00.000Z",
            updatedAt: "2026-08-05T00:00:00.000Z",
            parts: parts.map((part) => ({
                ...part,
                price: 200000,
                weight: 2000,
            })),
        }
    }

    // versionを検証して構成とパーツを更新
    async update(
        userId: string,
        buildId: string,
        version: number,
        name: string,
        parts: SavedBuildPartInput[],
    ): Promise<UpdateSavedBuildResult> {
        this.lastUserId = userId
        this.lastParts = parts

        // ユーザーまたは構成IDが一致しなければnot_foundを返す
        if (userId !== "user-1" || buildId !== this.builds[0]?.id) {
            return {kind: "not_found"}
        }

        // versionが1以外なら競合としてconflictを返す
        if (version !== 1) {
            return {kind: "conflict"}
        }

        return {
            kind: "updated",
            build: {
                ...this.builds[0],
                name,
                version: 2,
                parts: parts.map((part) => ({
                    ...part,
                    price: 200000,
                    weight: 2000,
                })),
            },
        }
    }

    // versionを検証して構成名だけ変更
    async rename(
        userId: string,
        buildId: string,
        version: number,
        name: string,
    ): Promise<RenameSavedBuildResult> {
        this.lastUserId = userId

        // ユーザーまたは構成IDが一致しなければnot_foundを返す
        if (userId !== "user-1" || buildId !== this.builds[0]?.id) {
            return {kind: "not_found"}
        }

        // versionが1以外なら競合としてconflictを返す
        if (version !== 1) {
            return {kind: "conflict"}
        }

        return {
            kind: "updated",
            build: {
                ...this.builds[0],
                name,
                version: 2,
            },
        }
    }

    // versionを検証して構成を削除
    async delete(
        userId: string,
        buildId: string,
        version: number,
    ): Promise<DeleteSavedBuildResult> {
        this.lastUserId = userId

        // ユーザーまたは構成IDが一致しなければnot_foundを返す
        if (userId !== "user-1" || buildId !== this.builds[0]?.id) {
            return {kind: "not_found"}
        }

        return version === 1 ? {kind: "deleted"} : {kind: "conflict"}
    }
}

// アカウント削除・表示名変更APIのルート検証用リポジトリ
class TestAccountRepository implements AccountRepository {
    // 最後に受け取ったユーザーID
    lastUserId: string | null = null
    // deleteUserの結果
    result: DeleteAccountResult = {kind: "deleted"}
    // 最後に受け取った表示名
    lastDisplayName: string | null = null
    // updateDisplayNameの結果
    updateResult: "updated" | "not_found" = "updated"

    // ユーザーIDを記録し、設定済みの削除結果を返す
    async deleteUser(userId: string): Promise<DeleteAccountResult> {
        this.lastUserId = userId

        return this.result
    }

    // 表示名を記録し、設定済みの更新結果を返す
    async updateDisplayName(
        userId: string,
        displayName: string,
    ): Promise<UpdateDisplayNameResult> {
        this.lastUserId = userId
        this.lastDisplayName = displayName

        return this.updateResult === "updated"
            ? {kind: "updated", displayName}
            : {kind: "not_found"}
    }
}

// 構成表示順APIのルート検証用リポジトリ
class TestConfigOrderRepository implements ConfigOrderRepository {
    // 保存されている構成キーの並び
    order = ["config:1", "config:2", "config:3", "config:4"]
    // 最後に受け取ったユーザーID
    lastUserId: string | null = null

    // ユーザーIDを記録し、保存済みの表示順を返す
    async list(userId: string): Promise<string[]> {
        this.lastUserId = userId

        return userId === "user-1" ? this.order : []
    }

    // 受け取った表示順を保存して返す
    async save(userId: string, itemKeys: string[]): Promise<string[]> {
        this.lastUserId = userId

        // user-1の場合だけ表示順を更新
        if (userId === "user-1") {
            this.order = itemKeys
        }

        return itemKeys
    }
}

// 変更系APIテストで使うAuth.jsのCSRFトークンとセッションCookieを取得
async function getAuthenticatedCsrfRequest(
    app: ReturnType<typeof createApp>,
    bindings: Bindings,
) {
    const csrfResponse = await app.request(
        "/api/auth/csrf",
        {},
        bindings,
    )
    const csrfPayload = await csrfResponse.json() as {csrfToken: string}
    const csrfCookie = csrfResponse.headers.get("set-cookie")
        ?.split(";", 1)[0] ?? ""

    return {
        csrfToken: csrfPayload.csrfToken,
        cookie: `${csrfCookie}; authjs.session-token=test-session-token`,
    }
}

// カタログAPIのルートテスト
describe("catalog API", () => {
    let catalogRepository: TestCatalogRepository // 各テストで共有しないカタログモック
    let app: ReturnType<typeof createApp> // 各テストで初期化するアプリ

    // 各テスト前にモックを初期化
    beforeEach(() => {
        catalogRepository = createRepository()
        app = createApp({
            catalogRepository,
            authAdapter: createAuthAdapter(),
        })
    })

    it("returns health status with security headers", async () => {
        const response = await app.request("/api/health")

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({status: "ok"})
        expect(response.headers.get("x-content-type-options")).toBe("nosniff")
        expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN")
    })

    it("returns categories", async () => {
        const response = await app.request("/api/categories")

        expect(response.status).toBe(200)
        expect(response.headers.get("cache-control")).toBe("public, max-age=3600, stale-while-revalidate=86400")
        expect(await response.json()).toEqual([category])
    })

    it("returns parts by category", async () => {
        const response = await app.request("/api/parts?category=frame")

        expect(response.status).toBe(200)
        expect(response.headers.get("cache-control")).toBe("public, max-age=3600, stale-while-revalidate=86400")
        expect(await response.json()).toEqual([part])
    })

    it("rejects an invalid category", async () => {
        const response = await app.request("/api/parts?category=FRAME!")

        expect(response.status).toBe(400)
        expect(response.headers.get("cache-control")).toBeNull()
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_CATEGORY"},
        })
    })

    it("returns parts by unique IDs", async () => {
        const response = await app.request(
            "/api/parts/by-ids?ids=1&ids=1&ids=2",
        )

        expect(response.status).toBe(200)
        expect(response.headers.get("cache-control")).toBe("public, max-age=3600, stale-while-revalidate=86400")
        expect(await response.json()).toEqual([part])
        expect(catalogRepository.lastPartIds).toEqual([1, 2])
    })

    it("rejects invalid IDs", async () => {
        const response = await app.request("/api/parts/by-ids?ids=0&ids=text")

        expect(response.status).toBe(400)
        expect(response.headers.get("cache-control")).toBeNull()
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_PART_IDS"},
        })
    })

    it("rejects more than 100 IDs", async () => {
        const parameters = new URLSearchParams()

        for (let id = 1; id <= 101; id += 1) {
            parameters.append("ids", String(id))
        }

        const response = await app.request(`/api/parts/by-ids?${parameters}`)

        expect(response.status).toBe(400)
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_PART_IDS"},
        })
    })

    // カタログリポジトリが例外を送出した500応答にはCache-Controlを付与しない
    it("does not set Cache-Control on catalog 500 error responses", async () => {
        const errorApp = createApp({
            catalogRepository: {
                // カテゴリー取得で異常終了を再現
                findCategories: async () => {
                    throw new Error("D1 unavailable")
                },
                // カテゴリー別パーツ取得で異常終了を再現
                findPartsByCategory: async () => {
                    throw new Error("D1 unavailable")
                },
                // ID指定パーツ取得で異常終了を再現
                findPartsByIds: async () => {
                    throw new Error("D1 unavailable")
                },
            },
        })
        // 全3つの公開カタログエンドポイントで500時にキャッシュ指示が付かないことを確認
        for (const path of [
            "/api/categories",
            "/api/parts?category=frame",
            "/api/parts/by-ids?ids=1",
        ]) {
            const response = await errorApp.request(
                path,
                {},
                createAuthBindings(),
            )

            expect(response.status).toBe(500)
            expect(response.headers.get("cache-control")).toBeNull()
        }
    })

    it("returns a JSON 404 response", async () => {
        const response = await app.request("/api/unknown")

        expect(response.status).toBe(404)
        expect(await response.json()).toMatchObject({
            error: {code: "NOT_FOUND"},
        })
    })
})

// Auth.jsとD1セッションの接続検証
describe("authentication API", () => {
    const app = createApp({
        catalogRepository: createRepository(),
        authAdapter: createAuthAdapter(),
    })

    it("returns an explicit guest session", async () => {
        const response = await app.request(
            "/api/auth/session",
            {},
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({
            authenticated: false,
            user: null,
        })
    })

    it("returns the authenticated user from a database session", async () => {
        const response = await app.request(
            "/api/auth/session",
            {
                headers: {
                    cookie: "authjs.session-token=test-session-token",
                },
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({
            authenticated: true,
            user: {
                id: "user-1",
                displayName: "Test User",
            },
        })
    })

    it("provides a standard sign-in entry point for the Google login alias", async () => {
        const response = await app.request(
            "/api/auth/google?callbackUrl=%2Fsimulator",
            {},
            createAuthBindings(),
        )

        expect(response.status).toBe(302)
        expect(response.headers.get("location")).toBe(
            "http://localhost/api/auth/signin?callbackUrl=%2Fsimulator",
        )
    })

    it("returns to the simulator when the callback URL is omitted", async () => {
        const response = await app.request(
            "/api/auth/google",
            {},
            createAuthBindings(),
        )

        expect(response.status).toBe(302)
        expect(response.headers.get("location")).toBe(
            "http://localhost/api/auth/signin?callbackUrl=%2F",
        )
    })

    it("uses AUTH_URL for the Google login entry point", async () => {
        const response = await app.request(
            "/api/auth/google?callbackUrl=%2Fsimulator",
            {},
            {
                ...createAuthBindings(),
                AUTH_URL: "http://localhost:5173",
            },
        )

        expect(response.status).toBe(302)
        expect(response.headers.get("location")).toBe(
            "http://localhost:5173/api/auth/signin?callbackUrl=%2Fsimulator",
        )
    })

    it("falls back to the app root for an external callback URL", async () => {
        const response = await app.request(
            "/api/auth/google?callbackUrl=https%3A%2F%2Fevil.example%2Fsteal",
            {},
            {
                ...createAuthBindings(),
                AUTH_URL: "http://localhost:5173",
            },
        )

        expect(response.status).toBe(302)
        expect(response.headers.get("location")).toBe(
            "http://localhost:5173/api/auth/signin?callbackUrl=%2F",
        )
    })

    it("returns to the simulator with a retry message when Google login is cancelled", async () => {
        const response = await app.request(
            "/api/auth/callback/google?error=access_denied",
            {},
            {
                ...createAuthBindings(),
                AUTH_URL: "http://localhost:5173",
            },
        )

        expect(response.status).toBe(302)
        expect(response.headers.get("location")).toBe(
            "http://localhost:5173/?authError=google-cancelled",
        )
    })

    it("redirects to Google after the CSRF token is issued", async () => {
        const bindings = createAuthBindings()
        const csrfResponse = await app.request(
            "/api/auth/csrf",
            {},
            bindings,
        )
        const csrfPayload = await csrfResponse.json() as {csrfToken: string}
        const cookie = csrfResponse.headers.get("set-cookie")?.split(";", 1)[0]

        expect(csrfResponse.status).toBe(200)
        expect(csrfPayload.csrfToken).toEqual(expect.any(String))
        expect(cookie).toEqual(expect.any(String))

        const response = await app.request(
            "/api/auth/signin/google",
            {
                method: "POST",
                headers: {
                    "content-type": "application/x-www-form-urlencoded",
                    cookie: cookie ?? "",
                },
                body: new URLSearchParams({
                    csrfToken: csrfPayload.csrfToken,
                    callbackUrl: "/simulator",
                }).toString(),
            },
            bindings,
        )

        const location = response.headers.get("location") ?? ""

        expect(response.status).toBe(302)
        expect(location).toContain("accounts.google.com")
        expect(location).toContain("state=")
        expect(location).toContain("code_challenge_method=S256")
    })

    // AUTH_SECRET未設定時は内部パスや変数名を露出しない汎用503応答を返す
    it("reports missing AUTH_SECRET before handling auth", async () => {
        const response = await app.request(
            "/api/auth/session",
            {},
            {DB: {} as D1Database},
        )

        expect(response.status).toBe(503)
        const payload = await response.json() as {error: {code: string; message: string}}
        expect(payload).toEqual({
            error: {
                code: "AUTH_NOT_CONFIGURED",
                message:
                    "現在ログイン機能を利用できません。しばらくしてからもう一度お試しください。",
            },
        })
        expect(payload.error.message).not.toMatch(/dev\.vars|AUTH_SECRET/)
    })

    // Google認証情報未設定時は環境変数名を露出しない汎用503応答を返す
    it("reports missing Google credentials at the login entry point", async () => {
        const response = await app.request(
            "/api/auth/google?callbackUrl=%2Fsimulator",
            {},
            {
                ...createAuthBindings(),
                GOOGLE_CLIENT_ID: "",
                GOOGLE_CLIENT_SECRET: "",
            },
        )

        expect(response.status).toBe(503)
        const payload = await response.json() as {error: {code: string; message: string}}
        expect(payload).toEqual({
            error: {
                code: "AUTH_NOT_CONFIGURED",
                message:
                    "現在Googleログインを利用できません。しばらくしてからもう一度お試しください。",
            },
        })
        expect(payload.error.message).not.toMatch(/GOOGLE_CLIENT/)
    })

    it("deletes the database session through the logout alias", async () => {
        const deletedTokens: string[] = []
        const logoutApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter("test-session-token", deletedTokens),
        })
        const csrfResponse = await logoutApp.request(
            "/api/auth/csrf",
            {},
            createAuthBindings(),
        )
        const csrfPayload = await csrfResponse.json() as {csrfToken: string}
        const csrfCookie = csrfResponse.headers.get("set-cookie")
            ?.split(";", 1)[0] ?? ""

        const response = await logoutApp.request(
            "/api/auth/logout",
            {
                method: "POST",
                headers: {
                    "content-type": "application/x-www-form-urlencoded",
                    cookie: `${csrfCookie}; authjs.session-token=test-session-token`,
                },
                body: new URLSearchParams({
                    csrfToken: csrfPayload.csrfToken,
                    callbackUrl: "/simulator",
                }).toString(),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(302)
        expect(deletedTokens).toEqual(["test-session-token"])
    })
})

// 構成の表示順を保存・取得するAPI検証
describe("config order API", () => {
    let configOrderRepository: TestConfigOrderRepository // テストごとの表示順モック
    let app: ReturnType<typeof createApp> // テストごとのアプリ

    // 各テスト前に表示順モックを初期化
    beforeEach(() => {
        configOrderRepository = new TestConfigOrderRepository()
        app = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            configOrderRepository,
        })
    })

    it("returns the saved order for the authenticated user", async () => {
        const response = await app.request(
            "/api/config-order",
            {
                headers: {
                    cookie: "authjs.session-token=test-session-token",
                },
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({
            items: ["config:1", "config:2", "config:3", "config:4"],
        })
        expect(configOrderRepository.lastUserId).toBe("user-1")
    })

    it("saves the order with CSRF protection", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const nextOrder = [
            "config:3",
            "config:1",
            "config:4",
            "config:2",
            "build:custom-build",
        ]
        const response = await app.request(
            "/api/config-order",
            {
                method: "PUT",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    items: nextOrder,
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({items: nextOrder})
        expect(configOrderRepository.order).toEqual(nextOrder)
    })

    // 構成が1件でも表示順を保存できる(1〜20件のモデル)
    it("accepts an order with a single item", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const response = await app.request(
            "/api/config-order",
            {
                method: "PUT",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    items: ["config:1"],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({items: ["config:1"]})
    })

    it("rejects an order without a valid CSRF token", async () => {
        const response = await app.request(
            "/api/config-order",
            {
                method: "PUT",
                headers: {
                    cookie: "authjs.session-token=test-session-token",
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    items: ["config:1", "config:2", "config:3", "config:4"],
                }),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(403)
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_CSRF_TOKEN"},
        })
    })

    // 重複キーを含む並び順のスキーマ検証による400拒否
    it("rejects duplicate items with 400 INVALID_CONFIG_ORDER", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const saveSpy = vi.spyOn(configOrderRepository, "save")
        const response = await app.request(
            "/api/config-order",
            {
                method: "PUT",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    items: ["config:1", "config:1"],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(400)
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_CONFIG_ORDER"},
        })
        expect(saveSpy).not.toHaveBeenCalled()
    })

    // リポジトリが所有構成との不一致を検知した場合の400応答
    it("returns 400 INVALID_CONFIG_ORDER when repository rejects invalid order", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        vi.spyOn(configOrderRepository, "save").mockRejectedValueOnce(
            new InvalidConfigOrderError(),
        )
        const response = await app.request(
            "/api/config-order",
            {
                method: "PUT",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    items: ["config:1", "config:unknown"],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(400)
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_CONFIG_ORDER"},
        })
    })
})

// ログイン中ユーザーのアカウント削除API検証
describe("account API", () => {
    let accountRepository: TestAccountRepository // テストごとのアカウントモック
    let app: ReturnType<typeof createApp> // テストごとのアプリ

    // 各テスト前にアカウントモックを初期化
    beforeEach(() => {
        accountRepository = new TestAccountRepository()
        app = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            accountRepository,
        })
    })

    it("rejects unauthenticated account deletion", async () => {
        const response = await app.request(
            "/api/account",
            {
                method: "DELETE",
                headers: {"content-type": "application/json"},
                body: JSON.stringify({csrfToken: "invalid"}),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(401)
        expect(accountRepository.lastUserId).toBeNull()
    })

    it("rejects an invalid CSRF token", async () => {
        const response = await app.request(
            "/api/account",
            {
                method: "DELETE",
                headers: {
                    "content-type": "application/json",
                    cookie: "authjs.session-token=test-session-token",
                },
                body: JSON.stringify({csrfToken: "invalid"}),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(403)
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_CSRF_TOKEN"},
        })
        expect(accountRepository.lastUserId).toBeNull()
    })

    it("deletes only the authenticated user's account", async () => {
        const csrfResponse = await app.request(
            "/api/auth/csrf",
            {},
            createAuthBindings(),
        )
        const csrfPayload = await csrfResponse.json() as {csrfToken: string}
        const csrfCookie = csrfResponse.headers.get("set-cookie")
            ?.split(";", 1)[0] ?? ""

        const response = await app.request(
            "/api/account",
            {
                method: "DELETE",
                headers: {
                    "content-type": "application/json",
                    cookie: `${csrfCookie}; authjs.session-token=test-session-token`,
                },
                body: JSON.stringify({csrfToken: csrfPayload.csrfToken}),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(204)
        expect(accountRepository.lastUserId).toBe("user-1")
        const setCookies = response.headers.getSetCookie()
        // HTTP時はHttpOnly付きの接頭辞なしCookieのみ削除し、__Host-/__Secure-をSecureなしで出さない
        expect(setCookies).toEqual([
            "authjs.session-token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax",
        ])
    })

    // HTTPS時のアカウント削除でHttpOnlyかつSecure付きで3種のセッションCookieを削除することを確認
    it("emits HttpOnly and Secure session clear cookies on HTTPS account deletion", async () => {
        const csrfResponse = await app.request(
            "https://example.com/api/auth/csrf",
            {},
            {...createAuthBindings(), AUTH_URL: "https://example.com/api/auth"},
        )
        const csrfPayload = await csrfResponse.json() as {csrfToken: string}
        const csrfCookie = csrfResponse.headers.get("set-cookie")
            ?.split(";", 1)[0] ?? ""

        const response = await app.request(
            "https://example.com/api/account",
            {
                method: "DELETE",
                headers: {
                    "content-type": "application/json",
                    cookie: `${csrfCookie}; __Secure-authjs.session-token=test-session-token`,
                },
                body: JSON.stringify({csrfToken: csrfPayload.csrfToken}),
            },
            {...createAuthBindings(), AUTH_URL: "https://example.com/api/auth"},
        )

        expect(response.status).toBe(204)
        const setCookies = response.headers.getSetCookie()
        expect(setCookies).toEqual([
            "authjs.session-token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure",
            "__Host-authjs.session-token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure",
            "__Secure-authjs.session-token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure",
        ])
    })

    it("returns 404 when the authenticated account no longer exists", async () => {
        accountRepository.result = {kind: "not_found"}
        const csrfResponse = await app.request(
            "/api/auth/csrf",
            {},
            createAuthBindings(),
        )
        const csrfPayload = await csrfResponse.json() as {csrfToken: string}
        const csrfCookie = csrfResponse.headers.get("set-cookie")
            ?.split(";", 1)[0] ?? ""

        const response = await app.request(
            "/api/account",
            {
                method: "DELETE",
                headers: {
                    "content-type": "application/json",
                    cookie: `${csrfCookie}; authjs.session-token=test-session-token`,
                },
                body: JSON.stringify({csrfToken: csrfPayload.csrfToken}),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(404)
        expect(await response.json()).toMatchObject({
            error: {code: "ACCOUNT_NOT_FOUND"},
        })
    })
})

// ユーザーごとの保存構成API検証
describe("saved builds API", () => {
    let savedBuildRepository: TestSavedBuildRepository // テストごとの保存構成モック
    let app: ReturnType<typeof createApp> // テストごとのアプリ

    // 各テスト前に保存構成モックを初期化
    beforeEach(() => {
        savedBuildRepository = new TestSavedBuildRepository()
        app = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository,
        })
    })
    // ログイン済みセッションCookieを持つリクエスト
    const authenticatedRequest = {
        headers: {
            cookie: "authjs.session-token=test-session-token",
        },
    }

    it("rejects unauthenticated access", async () => {
        const response = await app.request(
            "/api/builds",
            {},
            createAuthBindings(),
        )

        expect(response.status).toBe(401)
        expect(await response.json()).toEqual({
            error: {
                code: "UNAUTHENTICATED",
                message: "ログインが必要です",
            },
        })
    })

    // 共有フィクスチャとAPIの応答が一致する(契約テスト)
    it("returns the shared saved-build fixture", async () => {
        const fixture = JSON.parse(readFileSync(
            new URL("../../frontend/test/fixtures/saved-build-list.json", import.meta.url),
            "utf8",
        )) as unknown

        // 偽リポジトリはフィクスチャとは独立した固定データを持つ
        const contractRepository = new TestSavedBuildRepository()
        const contractApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: contractRepository,
        })

        const response = await contractApp.request(
            "/api/builds",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual(fixture)
    })

    it("lists builds for the authenticated user", async () => {
        const response = await app.request(
            "/api/builds",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual(savedBuildRepository.builds)
        expect(savedBuildRepository.lastUserId).toBe("user-1")
    })

    // 既存の構成がある場合は全構成を返し、不要な初期構成作成を実行しない
    it("lists all configs with scope=all", async () => {
        savedBuildRepository.ensuredInitialConfig = false

        const response = await app.request(
            "/api/builds?scope=all",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual(savedBuildRepository.builds)
        expect(savedBuildRepository.ensuredInitialConfig).toBe(false)
        expect(savedBuildRepository.lastListScope).toBe("all")
    })

    // 既に構成があるユーザーでは初期構成作成の書き込みクエリを実行しないことを検証
    it("skips ensureInitialConfig when builds already exist", async () => {
        let ensureInitialCalls = 0 // ensureInitialConfigの呼び出し回数
        let listAllCalls = 0 // listAllの呼び出し回数
        const existingBuild: SavedBuild = { // 既存の保存構成
            id: "11111111-1111-4111-8111-111111111111",
            name: "構成1",
            version: 1,
            createdAt: "2026-08-10T00:00:00.000Z",
            updatedAt: "2026-08-10T00:00:00.000Z",
            parts: [],
        }
        const spyApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: {
                // 初期構成作成の呼び出し回数を記録
                ensureInitialConfig: async () => {
                    ensureInitialCalls += 1
                },
                // 既存構成一覧の取得回数を記録
                listAll: async () => {
                    listAllCalls += 1
                    return [existingBuild]
                },
            } as unknown as SavedBuildRepository,
        })
        const response = await spyApp.request(
            "/api/builds",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual([existingBuild])
        expect(ensureInitialCalls).toBe(0)
        expect(listAllCalls).toBe(1)
    })

    // 構成が0件のユーザーでは初期構成を作成して一覧を取り直すことを検証
    it("calls ensureInitialConfig and reloads when user has no builds", async () => {
        let ensureInitialCalls = 0 // ensureInitialConfigの呼び出し回数
        let listAllCalls = 0 // listAllの呼び出し回数
        const initialBuild: SavedBuild = { // 初期構成作成後に返る構成
            id: "22222222-2222-4222-8222-222222222222",
            name: "構成1",
            version: 1,
            createdAt: "2026-08-10T00:00:00.000Z",
            updatedAt: "2026-08-10T00:00:00.000Z",
            parts: [],
        }
        const spyApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: {
                // 初期構成作成の呼び出し回数を記録
                ensureInitialConfig: async () => {
                    ensureInitialCalls += 1
                },
                // 1回目は空配列、初期構成作成後は1件を返す
                listAll: async () => {
                    listAllCalls += 1
                    return ensureInitialCalls > 0 ? [initialBuild] : []
                },
            } as unknown as SavedBuildRepository,
        })
        const response = await spyApp.request(
            "/api/builds",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual([initialBuild])
        expect(ensureInitialCalls).toBe(1)
        expect(listAllCalls).toBe(2)
    })

    // 0件時のensureInitialConfigでスキーマ未適用エラーが出た場合も503を返す
    it("returns 503 when ensureInitialConfig fails due to missing schema", async () => {
        const migrationApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: {
                // 初期構成作成時のスキーマ不足を再現
                ensureInitialConfig: async () => {
                    throw new Error("D1_ERROR: no such table: saved_builds")
                },
                // 0件を返して初期構成作成分岐へ進める
                listAll: async () => [],
            } as unknown as SavedBuildRepository,
        })
        const response = await migrationApp.request(
            "/api/builds",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(503)
        expect(await response.json()).toMatchObject({
            error: {code: "SAVED_BUILD_MIGRATION_REQUIRED"},
        })
    })

    it("returns migration guidance when saved-build schema is unavailable", async () => {
        const migrationApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            // スキーマ未適用を再現するモックリポジトリ
            savedBuildRepository: {
                ensureInitialConfig: async () => {},
                listAll: async () => {
                    throw new Error("D1_ERROR: no such table: saved_builds")
                },
            } as unknown as SavedBuildRepository,
        })
        const response = await migrationApp.request(
            "/api/builds",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(503)
        const payload = await response.json() as {error: {code: string; message: string}}
        expect(payload).toEqual({
            error: {
                code: "SAVED_BUILD_MIGRATION_REQUIRED",
                message: "現在保存機能を利用できません。しばらくしてからもう一度お試しください",
            },
        })
        expect(payload.error.message).not.toMatch(/D1|マイグレーション|api/)
    })

    // ユーザー固有・認証APIの正常・エラー応答すべてにCache-Control: no-storeを付与
    it("sets Cache-Control: no-store on user-scoped and session endpoints", async () => {
        // 認証済みセッション・保存構成・表示順・未認証エラーの各応答を検証
        const sessionResponse = await app.request(
            "/api/auth/session",
            authenticatedRequest,
            createAuthBindings(),
        )
        const csrfResponse = await app.request(
            "/api/auth/csrf",
            {},
            createAuthBindings(),
        )
        const sessionErrorResponse = await app.request(
            "/api/auth/session",
            {},
            {DB: {} as D1Database},
        )
        const buildsResponse = await app.request(
            "/api/builds",
            authenticatedRequest,
            createAuthBindings(),
        )
        const orderApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            configOrderRepository: new TestConfigOrderRepository(),
        })
        const orderResponse = await orderApp.request(
            "/api/config-order",
            authenticatedRequest,
            createAuthBindings(),
        )
        const unauthAccountResponse = await app.request(
            "/api/account",
            {method: "PATCH"},
            createAuthBindings(),
        )

        expect(sessionResponse.status).toBe(200)
        expect(csrfResponse.status).toBe(200)
        expect(sessionErrorResponse.status).toBe(503)
        expect(buildsResponse.status).toBe(200)
        expect(orderResponse.status).toBe(200)
        expect(unauthAccountResponse.status).toBe(401)
        expect(sessionResponse.headers.get("cache-control")).toBe("no-store")
        expect(csrfResponse.headers.get("cache-control")).toBe("no-store")
        expect(sessionErrorResponse.headers.get("cache-control")).toBe("no-store")
        expect(buildsResponse.headers.get("cache-control")).toBe("no-store")
        expect(orderResponse.headers.get("cache-control")).toBe("no-store")
        expect(unauthAccountResponse.headers.get("cache-control")).toBe("no-store")
    })

    // 構成表示順スキーマ未適用時もDB名やマイグレーション手順を含まない汎用503応答を返す
    it("returns generic 503 without internal details when config-order schema is unavailable", async () => {
        const migrationOrderApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            configOrderRepository: {
                // 表示順取得時のスキーマ未適用を再現
                list: async () => {
                    throw new ConfigOrderMigrationRequiredError()
                },
                // 表示順保存時のスキーマ未適用を再現
                save: async () => {
                    throw new ConfigOrderMigrationRequiredError()
                },
            },
        })
        const response = await migrationOrderApp.request(
            "/api/config-order",
            authenticatedRequest,
            createAuthBindings(),
        )

        expect(response.status).toBe(503)
        expect(response.headers.get("cache-control")).toBe("no-store")
        const payload = await response.json() as {error: {code: string; message: string}}
        expect(payload).toEqual({
            error: {
                code: "CONFIG_ORDER_MIGRATION_REQUIRED",
                message: "現在並び順の保存機能を利用できません。しばらくしてからもう一度お試しください",
            },
        })
        expect(payload.error.message).not.toMatch(/D1|マイグレーション|api/)
    })

    // 変更系APIで64KBを超えるJSON本文をContent-Length有無にかかわらず413で拒否
    it("rejects oversized JSON bodies with 413 across mutating endpoints", async () => {
        const bindings = createAuthBindings()
        const prefix = '{"csrfToken":"dummy","padding":"' // 先頭JSON文字列
        const suffix = '"}' // 末尾JSON文字列
        // 上限（65,536バイト）をちょうど1バイト超える65,537バイトのJSON本文
        const oversizedBody = `${prefix}${"a".repeat(64 * 1024 + 1 - prefix.length - suffix.length)}${suffix}`
        // 事前宣言Content-Length超過だけで本文を読まず413拒否するリクエスト
        const declaredOversizedResponse = await app.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    ...authenticatedRequest.headers,
                    "content-type": "application/json",
                    "content-length": String(64 * 1024 + 1),
                },
                body: '{"small":true}',
            },
            bindings,
        )

        expect(declaredOversizedResponse.status).toBe(413)
        expect(declaredOversizedResponse.headers.get("cache-control")).toBe("no-store")
        expect(await declaredOversizedResponse.json()).toMatchObject({
            error: {code: "PAYLOAD_TOO_LARGE"},
        })

        // Content-Length未指定（チャンク転送相当）でもストリーム読み込み上限で413拒否
        const stream = new ReadableStream<Uint8Array>({
            // 64KB超のデータを複数チャンクで流す
            start(controller) {
                const bytes = new TextEncoder().encode(oversizedBody)
                controller.enqueue(bytes.subarray(0, 32 * 1024))
                controller.enqueue(bytes.subarray(32 * 1024))
                controller.close()
            },
        })
        const chunkedRequest = new Request("http://localhost/api/config-order", {
            method: "PUT",
            headers: {
                ...authenticatedRequest.headers,
                "content-type": "application/json",
            },
            body: stream,
            duplex: "half",
        } as RequestInit)
        const chunkedResponse = await app.request(chunkedRequest, {}, bindings)

        expect(chunkedResponse.status).toBe(413)
        expect(await chunkedResponse.json()).toMatchObject({
            error: {code: "PAYLOAD_TOO_LARGE"},
        })

        // アカウント変更APIでも上限超過は413で拒否
        const accountResponse = await app.request(
            "/api/account",
            {
                method: "PATCH",
                headers: {
                    ...authenticatedRequest.headers,
                    "content-type": "application/json",
                },
                body: oversizedBody,
            },
            bindings,
        )

        expect(accountResponse.status).toBe(413)
    })

    // ちょうど64KB（65,536バイト）のJSON本文は413にならず後段検証へ進む
    it("accepts JSON body up to exactly 64 KB without 413", async () => {
        const prefix = '{"csrfToken":"dummy","padding":"' // 先頭JSON文字列
        const suffix = '"}' // 末尾JSON文字列
        const paddingLength = 64 * 1024 - prefix.length - suffix.length // ちょうど64KBにする埋め草長
        const exactLimitBody = `${prefix}${"a".repeat(paddingLength)}${suffix}`
        const response = await app.request(
            "/api/account",
            {
                method: "PATCH",
                headers: {
                    ...authenticatedRequest.headers,
                    "content-type": "application/json",
                },
                body: exactLimitBody,
            },
            createAuthBindings(),
        )

        // サイズ上限通過後にCSRF検証へ進み403になる（413ではない）
        expect(response.status).toBe(403)
    })

    // 他ユーザーの構成IDを指定しても、存在有無を漏らさず404にする
    it("does not expose another user's build", async () => {
        const otherRepository = new TestSavedBuildRepository()
        const otherApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(
                "other-session-token",
                [],
                "user-2",
            ),
            savedBuildRepository: otherRepository,
        })
        const response = await otherApp.request(
            "/api/builds/11111111-1111-4111-8111-111111111111",
            {
                headers: {
                    cookie: "authjs.session-token=other-session-token",
                },
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(404)
        expect(await response.json()).toMatchObject({
            error: {code: "SAVED_BUILD_NOT_FOUND"},
        })
        expect(otherRepository.lastUserId).toBe("user-2")
    })

    it("creates a build with validated slots", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const response = await app.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "新しい構成",
                    parts: [{slotKey: "frame", partId: 10}],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(201)
        expect(savedBuildRepository.lastUserId).toBe("user-1")
        expect(savedBuildRepository.lastParts).toEqual([
            {slotKey: "frame", partId: 10},
        ])
        expect(await response.json()).toMatchObject({
            name: "新しい構成",
            version: 1,
        })
    })

    // 全構成数が上限の20件に達したユーザーの新規作成を409で拒否
    it("rejects a new build when the user reached the storage limit", async () => {
        const limitedRepository = new TestSavedBuildRepository()
        limitedRepository.allCount = 20
        const limitedApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: limitedRepository,
        })
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(limitedApp, bindings)
        const response = await limitedApp.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "上限超過",
                    parts: [],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(409)
        expect(await response.json()).toEqual({
            error: {
                code: "SAVED_BUILD_LIMIT_EXCEEDED",
                message: "保存できる構成は20件までです",
            },
        })
    })

    it("rejects state changes without a valid CSRF token", async () => {
        const response = await app.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    cookie: "authjs.session-token=test-session-token",
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "CSRFなし",
                    parts: [],
                }),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(403)
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_CSRF_TOKEN"},
        })
    })

    it("accepts front and rear slot keys", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const response = await app.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "前後スロット構成",
                    parts: [
                        {slotKey: "tire:front", partId: 10},
                        {slotKey: "tire:rear", partId: 11},
                    ],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(201)
        expect(savedBuildRepository.lastParts).toEqual([
            {slotKey: "tire:front", partId: 10},
            {slotKey: "tire:rear", partId: 11},
        ])
    })

    it("rejects duplicate slots before reaching the repository", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const response = await app.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "不正な構成",
                    parts: [
                        {slotKey: "frame", partId: 1},
                        {slotKey: "frame", partId: 2},
                    ],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(400)
        expect(await response.json()).toEqual({
            error: {
                code: "INVALID_SAVED_BUILD",
                message: "保存構成の入力内容が正しくありません",
            },
        })
    })

    it("updates a build with the expected version", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const response = await app.request(
            "/api/builds/11111111-1111-4111-8111-111111111111",
            {
                method: "PUT",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "更新した構成",
                    version: 1,
                    parts: [{slotKey: "frame", partId: 3}],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toMatchObject({
            name: "更新した構成",
            version: 2,
        })
    })

    // リポジトリがconflictを返したら、楽観ロックの競合として409へ変換
    it("returns 409 when the build version is stale", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const response = await app.request(
            "/api/builds/11111111-1111-4111-8111-111111111111",
            {
                method: "PUT",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "古い構成",
                    version: 2,
                    parts: [],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(409)
        expect(await response.json()).toEqual({
            error: {
                code: "SAVED_BUILD_CONFLICT",
                message: "保存構成が先に更新されています。最新状態を取得してください",
            },
        })
    })

    it("renames a build without replacing its parts", async () => {
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const originalParts = savedBuildRepository.builds[0]!.parts
        const response = await app.request(
            "/api/builds/11111111-1111-4111-8111-111111111111",
            {
                method: "PATCH",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "名称だけ変更",
                    version: 1,
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(200)
        expect(await response.json()).toMatchObject({
            name: "名称だけ変更",
            version: 2,
            parts: originalParts,
        })
        expect(savedBuildRepository.lastParts).toEqual([])
    })

    it("deletes a build with the expected version", async () => {
        // 2件ある状態で1件だけ削除
        const deleteRepository = new TestSavedBuildRepository()
        deleteRepository.builds.push({
            ...deleteRepository.builds[0]!,
            id: "33333333-3333-4333-8333-333333333333",
            name: "2件目",
        })
        const deleteApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: deleteRepository,
        })
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(deleteApp, bindings)
        const response = await deleteApp.request(
            "/api/builds/11111111-1111-4111-8111-111111111111",
            {
                method: "DELETE",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    version: 1,
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(204)
        expect(await response.text()).toBe("")
    })
})

// 表示名の変更APIと、アカウントID用の鍵の設定確認
describe("display name API", () => {
    let accountRepository: TestAccountRepository // テストごとのアカウントモック
    let app: ReturnType<typeof createApp> // テストごとのアプリ

    // 各テスト前にアカウントモックを初期化
    beforeEach(() => {
        accountRepository = new TestAccountRepository()
        app = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            accountRepository,
        })
    })

    // CSRFトークンとCookieを取得し、変更系リクエストに使えるようにする
    async function getCsrf() {
        const csrfResponse = await app.request("/api/auth/csrf", {}, createAuthBindings())
        const csrfPayload = await csrfResponse.json() as {csrfToken: string}
        const csrfCookie = csrfResponse.headers.get("set-cookie")?.split(";", 1)[0] ?? ""

        return {csrfToken: csrfPayload.csrfToken, csrfCookie}
    }

    // CSRFトークン付きで表示名の変更リクエストを送信
    async function patchDisplayName(displayName: unknown) {
        const {csrfToken, csrfCookie} = await getCsrf()

        return app.request(
            "/api/account",
            {
                method: "PATCH",
                headers: {
                    "content-type": "application/json",
                    cookie: `${csrfCookie}; authjs.session-token=test-session-token`,
                },
                body: JSON.stringify({csrfToken, displayName}),
            },
            createAuthBindings(),
        )
    }

    it("rejects an unauthenticated display name change", async () => {
        accountRepository.lastDisplayName = null
        const response = await app.request(
            "/api/account",
            {
                method: "PATCH",
                headers: {"content-type": "application/json"},
                body: JSON.stringify({csrfToken: "invalid", displayName: "名前"}),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(401)
        expect(accountRepository.lastDisplayName).toBeNull()
    })

    it("rejects a display name change without a valid CSRF token", async () => {
        accountRepository.lastDisplayName = null
        const response = await app.request(
            "/api/account",
            {
                method: "PATCH",
                headers: {
                    "content-type": "application/json",
                    cookie: "authjs.session-token=test-session-token",
                },
                body: JSON.stringify({csrfToken: "invalid", displayName: "名前"}),
            },
            createAuthBindings(),
        )

        expect(response.status).toBe(403)
        expect(accountRepository.lastDisplayName).toBeNull()
    })

    it("saves a trimmed display name for the authenticated user", async () => {
        const response = await patchDisplayName("  サイクリスト  ")

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({displayName: "サイクリスト"})
        expect(accountRepository.lastUserId).toBe("user-1")
        expect(accountRepository.lastDisplayName).toBe("サイクリスト")
    })

    it.each([
        ["空の名前", "   "],
        ["101文字の名前", "あ".repeat(101)],
        ["文字列ではない名前", 123],
    ])("rejects %s", async (_label, displayName) => {
        accountRepository.lastDisplayName = null
        const response = await patchDisplayName(displayName)

        expect(response.status).toBe(400)
        expect(await response.json()).toMatchObject({
            error: {code: "INVALID_DISPLAY_NAME"},
        })
        expect(accountRepository.lastDisplayName).toBeNull()
    })

    it("accepts a 100-character display name counted by characters", async () => {
        // 文字数はDBのlength()と同じ数え方
        const response = await patchDisplayName("🚲".repeat(100))

        expect(response.status).toBe(200)
    })

    it("returns 404 when the account no longer exists", async () => {
        accountRepository.updateResult = "not_found"
        const response = await patchDisplayName("名前")
        accountRepository.updateResult = "updated"

        expect(response.status).toBe(404)
    })

    // ACCOUNT_ID_HASH_SECRET未設定時も内部ファイル名や変数名を露出しない汎用503応答を返す
    it("reports missing ACCOUNT_ID_HASH_SECRET at the login entry point", async () => {
        const response = await app.request(
            "/api/auth/google?callbackUrl=%2Fsimulator",
            {},
            {
                ...createAuthBindings(),
                ACCOUNT_ID_HASH_SECRET: "",
            },
        )

        expect(response.status).toBe(503)
        const payload = await response.json() as {error: {code: string; message: string}}
        expect(payload).toEqual({
            error: {
                code: "AUTH_NOT_CONFIGURED",
                message:
                    "現在ログイン機能を利用できません。しばらくしてからもう一度お試しください。",
            },
        })
        expect(payload.error.message).not.toMatch(/dev\.vars|ACCOUNT_ID_HASH_SECRET/)
    })
})

// 保存構成APIがスロット不整合を400として返す
describe("saved builds API invalid slots", () => {
    it("returns 400 with the slot reason for invalid parts", async () => {
        // 不正スロットのエラーを返す保存構成リポジトリ
        const invalidRepository = new TestSavedBuildRepository()
        invalidRepository.create = async () => {
            throw new InvalidSavedBuildPartsError([{
                slotKey: "tire",
                partId: 10,
                reason: "missing-position",
                detail: "スロット「tire」は前輪・後輪を指定してください",
            }])
        }
        const invalidApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: invalidRepository,
        })
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(invalidApp, bindings)
        const response = await invalidApp.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "不正なスロット",
                    parts: [{slotKey: "tire", partId: 10}],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(400)
        expect(await response.json()).toEqual({
            error: {
                code: "INVALID_SAVED_BUILD_PARTS",
                message: "保存構成のパーツが互換性を満たしていません: スロット「tire」は前輪・後輪を指定してください",
                partIds: [10],
            },
        })
    })

    // Open Redirect攻撃パターン（プロトコル相対URL・バックスラッシュ）が安全にフォールバックされることを確認
    it.each([
        "//evil.example/phish",
        "/\\evil.example/phish",
        "javascript:alert(1)",
    ])("Open Redirect候補のcallbackUrl(%s)をルートへフォールバック", async (maliciousUrl) => {
        const securityApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: new TestSavedBuildRepository(),
            accountRepository: new TestAccountRepository(),
            configOrderRepository: new TestConfigOrderRepository(),
        })
        const response = await securityApp.request(
            `/api/auth/google?callbackUrl=${encodeURIComponent(maliciousUrl)}`,
            {},
            createAuthBindings(),
        )

        expect(response.status).toBe(302)
        const location = response.headers.get("location") ?? ""
        expect(location).not.toContain("evil.example")
        expect(location).not.toContain("javascript:")
        expect(location).toContain("callbackUrl=%2F")
    })

    // 変更系ルートでapplication/json-evilや壊れたJSONを拒否することを確認
    it("application/json-evilと壊れたJSON本文を拒否", async () => {
        const securityApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: new TestSavedBuildRepository(),
            accountRepository: new TestAccountRepository(),
            configOrderRepository: new TestConfigOrderRepository(),
        })
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(securityApp, bindings)

        // Content-Type前方一致偽装はCSRF検証で403拒否
        const evilContentTypeResponse = await securityApp.request(
            "/api/account",
            {
                method: "PATCH",
                headers: {
                    "content-type": "application/json-evil",
                    cookie: csrf.cookie,
                },
                body: JSON.stringify({
                    displayName: "テスト",
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )
        expect(evilContentTypeResponse.status).toBe(403)

        // 構文エラーのJSON本文はCSRFトークンを取り出せず403拒否
        const brokenJsonResponse = await securityApp.request(
            "/api/account",
            {
                method: "PATCH",
                headers: {
                    "content-type": "application/json",
                    cookie: csrf.cookie,
                },
                body: "{broken-json",
            },
            bindings,
        )
        expect(brokenJsonResponse.status).toBe(403)
    })

    // 不正UUID・存在しないIDをrename/deleteルートで正しく返すことを確認
    it("saved-buildsのrenameとdeleteで400・404を正しく返す", async () => {
        const securityApp = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository: new TestSavedBuildRepository(),
            accountRepository: new TestAccountRepository(),
            configOrderRepository: new TestConfigOrderRepository(),
        })
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(securityApp, bindings)
        const headers = {
            "content-type": "application/json",
            cookie: csrf.cookie,
        }

        // 不正UUIDは400
        const badIdResponse = await securityApp.request(
            "/api/builds/not-a-uuid",
            {
                method: "PATCH",
                headers,
                body: JSON.stringify({
                    name: "新名称",
                    version: 1,
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )
        expect(badIdResponse.status).toBe(400)

        // 存在しない構成の削除は404
        const notFoundDeleteResponse = await securityApp.request(
            "/api/builds/99999999-9999-4999-8999-999999999999",
            {
                method: "DELETE",
                headers,
                body: JSON.stringify({
                    version: 1,
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )
        expect(notFoundDeleteResponse.status).toBe(404)
    })
})

// 変更系ルートごとの未ログイン・CSRFトークン欠落・CSRFトークン不正の網羅検証
describe("all mutating and authenticated routes auth and CSRF matrix", () => {
    // テスト対象の変更系ルート定義
    type MutatingRouteCase = {
        method: "POST" | "PUT" | "PATCH" | "DELETE" // HTTPメソッド
        path: string // リクエスト先パス
        body: Record<string, unknown> // CSRF以外の正当なJSON本文
    }

    // 認証・CSRF拒否の検証パターン
    type AuthCsrfFailureCase = {
        label: string // テスト表示用の失敗種別
        mode: "unauthenticated" | "missing_csrf" | "invalid_csrf" // リクエスト構築モード
        expectedStatus: 401 | 403 // 期待するHTTPステータス
        expectedCode: "UNAUTHENTICATED" | "INVALID_CSRF_TOKEN" // 期待するエラーコード
    }

    // テスト用の既存保存構成ID（UUID形式）
    const existingBuildId = "11111111-1111-4111-8111-111111111111"

    // 全変更系APIルートの一覧
    const mutatingRoutes: MutatingRouteCase[] = [
        {
            method: "POST",
            path: "/api/builds",
            body: {name: "新規構成", parts: [{slotKey: "frame", partId: 1}]},
        },
        {
            method: "PUT",
            path: `/api/builds/${existingBuildId}`,
            body: {
                name: "更新構成",
                version: 1,
                parts: [{slotKey: "frame", partId: 1}],
            },
        },
        {
            method: "PATCH",
            path: `/api/builds/${existingBuildId}`,
            body: {name: "改名構成", version: 1},
        },
        {
            method: "DELETE",
            path: `/api/builds/${existingBuildId}`,
            body: {version: 1},
        },
        {
            method: "PUT",
            path: "/api/config-order",
            body: {items: ["config:1", "config:2", "config:3", "config:4"]},
        },
        {
            method: "PATCH",
            path: "/api/account",
            body: {displayName: "新しい表示名"},
        },
        {
            method: "DELETE",
            path: "/api/account",
            body: {},
        },
    ]

    // 各変更系ルートへ適用する3種類の失敗パターン
    const failureCases: AuthCsrfFailureCase[] = [
        {
            label: "未ログイン",
            mode: "unauthenticated",
            expectedStatus: 401,
            expectedCode: "UNAUTHENTICATED",
        },
        {
            label: "CSRFトークンなし",
            mode: "missing_csrf",
            expectedStatus: 403,
            expectedCode: "INVALID_CSRF_TOKEN",
        },
        {
            label: "CSRFトークン不正",
            mode: "invalid_csrf",
            expectedStatus: 403,
            expectedCode: "INVALID_CSRF_TOKEN",
        },
    ]

    // ルートと失敗パターンの全組み合わせ（7ルート×3パターン=21件）
    const mutatingMatrix = mutatingRoutes.flatMap((route) =>
        failureCases.map((failure) => ({
            name: `${route.method} ${route.path} (${failure.label})`,
            route,
            failure,
        })),
    )

    // 検証用のアプリ・リポジトリ群・変更系メソッドのスパイをまとめて生成
    function createSpiedSecurityContext() {
        const savedBuildRepository = new TestSavedBuildRepository()
        const accountRepository = new TestAccountRepository()
        const configOrderRepository = new TestConfigOrderRepository()
        const app = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository,
            accountRepository,
            configOrderRepository,
        })
        const mutatingSpies = [
            vi.spyOn(savedBuildRepository, "countAll"),
            vi.spyOn(savedBuildRepository, "create"),
            vi.spyOn(savedBuildRepository, "update"),
            vi.spyOn(savedBuildRepository, "rename"),
            vi.spyOn(savedBuildRepository, "delete"),
            vi.spyOn(configOrderRepository, "save"),
            vi.spyOn(accountRepository, "updateDisplayName"),
            vi.spyOn(accountRepository, "deleteUser"),
        ]
        const readSpies = [
            vi.spyOn(savedBuildRepository, "listAll"),
            vi.spyOn(savedBuildRepository, "ensureInitialConfig"),
            vi.spyOn(savedBuildRepository, "findById"),
            vi.spyOn(configOrderRepository, "list"),
        ]

        return {app, mutatingSpies, readSpies}
    }

    // 全変更系ルートで未ログイン・CSRF欠落・CSRF不正を拒否しリポジトリ未呼び出しを保証
    it.each(mutatingMatrix)(
        "$name は拒否されリポジトリを呼ばない",
        async ({route, failure}) => {
            const {app, mutatingSpies} = createSpiedSecurityContext()
            const bindings = createAuthBindings()
            const csrf = await getAuthenticatedCsrfRequest(app, bindings)
            const headers: Record<string, string> = {
                "content-type": "application/json",
            }
            const payload: Record<string, unknown> = {...route.body}

            // 未ログイン以外の失敗パターンでは認証済みセッションとCSRF Cookieを付与
            if (failure.mode !== "unauthenticated") {
                headers.cookie = csrf.cookie
            }

            // 未ログイン時は有効なCSRFトークンを本文に含めても401優先になることを確認
            if (failure.mode === "unauthenticated") {
                payload.csrfToken = csrf.csrfToken
            // 不正トークン検証では署名不一致のトークンを本文へ設定
            } else if (failure.mode === "invalid_csrf") {
                payload.csrfToken = "invalid-csrf-token"
            }

            const response = await app.request(
                route.path,
                {
                    method: route.method,
                    headers,
                    body: JSON.stringify(payload),
                },
                bindings,
            )

            expect(response.status).toBe(failure.expectedStatus)
            expect(await response.json()).toMatchObject({
                error: {code: failure.expectedCode},
            })

            for (const spy of mutatingSpies) {
                expect(spy).not.toHaveBeenCalled()
            }
        },
    )

    // 認証必須の取得系ルートで未ログインを401拒否しリポジトリ未呼び出しを保証
    it.each([
        "/api/builds",
        `/api/builds/${existingBuildId}`,
        "/api/config-order",
    ])(
        "GET %s は未ログインを401拒否しリポジトリを呼ばない",
        async (path) => {
            const {app, readSpies} = createSpiedSecurityContext()
            const response = await app.request(
                path,
                {method: "GET"},
                createAuthBindings(),
            )

            expect(response.status).toBe(401)
            expect(await response.json()).toMatchObject({
                error: {code: "UNAUTHENTICATED"},
            })

            for (const spy of readSpies) {
                expect(spy).not.toHaveBeenCalled()
            }
        },
    )

    // ちょうど65,537バイト（上限64KB+1バイト）のJSON本文を生成
    function createOversizedJsonBody(): string {
        const prefix = '{"pad":"' // JSON先頭
        const suffix = '"}' // JSON末尾
        const totalBytes = 65_537 // 上限64KBを1バイト超過するサイズ

        return `${prefix}${"a".repeat(totalBytes - prefix.length - suffix.length)}${suffix}`
    }

    // 認証→本文サイズ→CSRF→スキーマ検証の優先順位を全変更系ルートで固定
    it.each(mutatingRoutes)(
        "$method $path は未ログイン+65,537バイト本文で401を優先",
        async (route) => {
            const {app, mutatingSpies} = createSpiedSecurityContext()
            const oversizedBody = createOversizedJsonBody()
            const response = await app.request(
                route.path,
                {
                    method: route.method,
                    headers: {"content-type": "application/json"},
                    body: oversizedBody,
                },
                createAuthBindings(),
            )

            expect(new TextEncoder().encode(oversizedBody).byteLength).toBe(65_537)
            expect(response.status).toBe(401)
            expect(await response.json()).toMatchObject({
                error: {code: "UNAUTHENTICATED"},
            })

            for (const spy of mutatingSpies) {
                expect(spy).not.toHaveBeenCalled()
            }
        },
    )

    // ログイン済み+上限超過本文+CSRF欠落では本文サイズ制限の413をCSRFより優先
    it.each(mutatingRoutes)(
        "$method $path は認証済み+65,537バイト本文+CSRF欠落で413を優先",
        async (route) => {
            const {app, mutatingSpies} = createSpiedSecurityContext()
            const bindings = createAuthBindings()
            const csrf = await getAuthenticatedCsrfRequest(app, bindings)
            const response = await app.request(
                route.path,
                {
                    method: route.method,
                    headers: {
                        cookie: csrf.cookie,
                        "content-type": "application/json",
                    },
                    body: createOversizedJsonBody(),
                },
                bindings,
            )

            expect(response.status).toBe(413)
            expect(await response.json()).toMatchObject({
                error: {code: "PAYLOAD_TOO_LARGE"},
            })

            for (const spy of mutatingSpies) {
                expect(spy).not.toHaveBeenCalled()
            }
        },
    )

    // ログイン済み+許容サイズ+CSRF欠落+スキーマ不正ではCSRFの403をスキーマ検証より優先
    it.each(mutatingRoutes)(
        "$method $path は認証済み+CSRF欠落+不正本文で403を優先",
        async (route) => {
            const {app, mutatingSpies} = createSpiedSecurityContext()
            const bindings = createAuthBindings()
            const csrf = await getAuthenticatedCsrfRequest(app, bindings)
            const response = await app.request(
                route.path,
                {
                    method: route.method,
                    headers: {
                        cookie: csrf.cookie,
                        "content-type": "application/json",
                    },
                    body: JSON.stringify({
                        name: 123,
                        version: "invalid",
                        parts: "invalid",
                        items: "invalid",
                        displayName: 999,
                    }),
                },
                bindings,
            )

            expect(response.status).toBe(403)
            expect(await response.json()).toMatchObject({
                error: {code: "INVALID_CSRF_TOKEN"},
            })

            for (const spy of mutatingSpies) {
                expect(spy).not.toHaveBeenCalled()
            }
        },
    )
})

// 保存構成・並び順ルートの異常系組み合わせ（UUID不正・404・409・不存在パーツ・503）を検証
describe("saved builds and mutating routes error combinations", () => {
    const existingBuildId = "11111111-1111-4111-8111-111111111111" // 既存の保存構成UUID
    const missingBuildId = "99999999-9999-4999-8999-999999999999" // 存在しない保存構成UUID

    // 検証用のアプリ・リポジトリ群を生成
    function createErrorTestContext() {
        const savedBuildRepository = new TestSavedBuildRepository()
        const configOrderRepository = new TestConfigOrderRepository()
        const app = createApp({
            catalogRepository: createRepository(),
            authAdapter: createAuthAdapter(),
            savedBuildRepository,
            configOrderRepository,
        })

        return {app, savedBuildRepository, configOrderRepository}
    }

    // GET /api/builds/:id のUUID形式不正・不存在・スキーマ未適用を検証
    it("GET /api/builds/:id のUUID不正は400、不存在は404、スキーマ未適用は503を返す", async () => {
        const {app, savedBuildRepository} = createErrorTestContext()
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)

        const invalidIdResponse = await app.request(
            "/api/builds/not-a-uuid",
            {method: "GET", headers: {cookie: csrf.cookie}},
            bindings,
        )
        expect(invalidIdResponse.status).toBe(400)
        expect(await invalidIdResponse.json()).toMatchObject({
            error: {code: "INVALID_SAVED_BUILD_ID"},
        })

        const notFoundResponse = await app.request(
            `/api/builds/${missingBuildId}`,
            {method: "GET", headers: {cookie: csrf.cookie}},
            bindings,
        )
        expect(notFoundResponse.status).toBe(404)
        expect(await notFoundResponse.json()).toMatchObject({
            error: {code: "SAVED_BUILD_NOT_FOUND"},
        })

        vi.spyOn(savedBuildRepository, "findById").mockRejectedValueOnce(
            new Error("D1_ERROR: no such table: saved_builds"),
        )
        const schemaErrorResponse = await app.request(
            `/api/builds/${existingBuildId}`,
            {method: "GET", headers: {cookie: csrf.cookie}},
            bindings,
        )
        expect(schemaErrorResponse.status).toBe(503)
        expect(await schemaErrorResponse.json()).toMatchObject({
            error: {code: "SAVED_BUILD_MIGRATION_REQUIRED"},
        })
    })

    // PUT/PATCH/DELETE /api/builds/:id のUUID不正・不存在・競合の組み合わせを検証
    it.each([
        {
            method: "PUT" as const,
            validBody: {name: "更新構成", version: 1, parts: [{slotKey: "frame", partId: 1}]},
            staleBody: {name: "更新構成", version: 99, parts: [{slotKey: "frame", partId: 1}]},
        },
        {
            method: "PATCH" as const,
            validBody: {name: "名称変更", version: 1},
            staleBody: {name: "名称変更", version: 99},
        },
        {
            method: "DELETE" as const,
            validBody: {version: 1},
            staleBody: {version: 99},
        },
    ])(
        "$method /api/builds/:id はUUID不正で400、不存在で404、競合で409を返す",
        async ({method, validBody, staleBody}) => {
            const {app} = createErrorTestContext()
            const bindings = createAuthBindings()
            const csrf = await getAuthenticatedCsrfRequest(app, bindings)
            const headers = {
                cookie: csrf.cookie,
                "content-type": "application/json",
            }

            const invalidIdResponse = await app.request(
                "/api/builds/invalid-uuid",
                {
                    method,
                    headers,
                    body: JSON.stringify({...validBody, csrfToken: csrf.csrfToken}),
                },
                bindings,
            )
            expect(invalidIdResponse.status).toBe(400)
            expect(await invalidIdResponse.json()).toMatchObject({
                error: {code: "INVALID_SAVED_BUILD_ID"},
            })

            const notFoundResponse = await app.request(
                `/api/builds/${missingBuildId}`,
                {
                    method,
                    headers,
                    body: JSON.stringify({...validBody, csrfToken: csrf.csrfToken}),
                },
                bindings,
            )
            expect(notFoundResponse.status).toBe(404)
            expect(await notFoundResponse.json()).toMatchObject({
                error: {code: "SAVED_BUILD_NOT_FOUND"},
            })

            const conflictResponse = await app.request(
                `/api/builds/${existingBuildId}`,
                {
                    method,
                    headers,
                    body: JSON.stringify({...staleBody, csrfToken: csrf.csrfToken}),
                },
                bindings,
            )
            expect(conflictResponse.status).toBe(409)
            expect(await conflictResponse.json()).toMatchObject({
                error: {code: "SAVED_BUILD_CONFLICT"},
            })
        },
    )

    // 事前件数確認を通過した後に同時作成で上限超過エラーが発生した場合も409へ変換
    it("POST /api/builds の同時作成上限超過エラーを409へ変換", async () => {
        const {app, savedBuildRepository} = createErrorTestContext()
        savedBuildRepository.allCount = 19
        vi.spyOn(savedBuildRepository, "create").mockRejectedValueOnce(
            new SavedBuildLimitExceededError(),
        )
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)

        const response = await app.request(
            "/api/builds",
            {
                method: "POST",
                headers: {
                    cookie: csrf.cookie,
                    "content-type": "application/json",
                },
                body: JSON.stringify({
                    name: "同時作成構成",
                    parts: [{slotKey: "frame", partId: 1}],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )

        expect(response.status).toBe(409)
        expect(await response.json()).toMatchObject({
            error: {code: "SAVED_BUILD_LIMIT_EXCEEDED"},
        })
    })

    // 存在しないパーツIDを含む新規作成・更新を400 INVALID_SAVED_BUILD_PARTSへ変換
    it("POST/PUT /api/builds は不存在パーツIDエラーを400とpartIds付きで返す", async () => {
        const {app, savedBuildRepository} = createErrorTestContext()
        vi.spyOn(savedBuildRepository, "create").mockRejectedValueOnce(
            new MissingSavedBuildPartsError([999]),
        )
        vi.spyOn(savedBuildRepository, "update").mockRejectedValueOnce(
            new MissingSavedBuildPartsError([888, 999]),
        )
        const bindings = createAuthBindings()
        const csrf = await getAuthenticatedCsrfRequest(app, bindings)
        const headers = {
            cookie: csrf.cookie,
            "content-type": "application/json",
        }

        const createResponse = await app.request(
            "/api/builds",
            {
                method: "POST",
                headers,
                body: JSON.stringify({
                    name: "不存在パーツ構成",
                    parts: [{slotKey: "frame", partId: 999}],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )
        expect(createResponse.status).toBe(400)
        expect(await createResponse.json()).toMatchObject({
            error: {
                code: "INVALID_SAVED_BUILD_PARTS",
                partIds: [999],
            },
        })

        const updateResponse = await app.request(
            `/api/builds/${existingBuildId}`,
            {
                method: "PUT",
                headers,
                body: JSON.stringify({
                    name: "不存在パーツ更新",
                    version: 1,
                    parts: [{slotKey: "frame", partId: 888}],
                    csrfToken: csrf.csrfToken,
                }),
            },
            bindings,
        )
        expect(updateResponse.status).toBe(400)
        expect(await updateResponse.json()).toMatchObject({
            error: {
                code: "INVALID_SAVED_BUILD_PARTS",
                partIds: [888, 999],
            },
        })
    })

    // 変更系ルートでDBスキーマ未適用エラーが発生した場合に503へ変換
    it.each([
        {
            method: "POST" as const,
            path: "/api/builds",
            body: {name: "新規構成", parts: [{slotKey: "frame", partId: 1}]},
            expectedCode: "SAVED_BUILD_MIGRATION_REQUIRED",
            // 構成作成時にスキーマ未適用エラーを送出
            setup: (
                savedBuildRepository: TestSavedBuildRepository,
                _configOrderRepository: TestConfigOrderRepository,
            ) => {
                vi.spyOn(savedBuildRepository, "create").mockRejectedValueOnce(
                    new Error("D1_ERROR: no such table: saved_builds"),
                )
            },
        },
        {
            method: "PUT" as const,
            path: `/api/builds/${existingBuildId}`,
            body: {name: "更新構成", version: 1, parts: [{slotKey: "frame", partId: 1}]},
            expectedCode: "SAVED_BUILD_MIGRATION_REQUIRED",
            // 構成更新時にスキーマ未適用エラーを送出
            setup: (
                savedBuildRepository: TestSavedBuildRepository,
                _configOrderRepository: TestConfigOrderRepository,
            ) => {
                vi.spyOn(savedBuildRepository, "update").mockRejectedValueOnce(
                    new Error("D1_ERROR: no such table: saved_builds"),
                )
            },
        },
        {
            method: "PATCH" as const,
            path: `/api/builds/${existingBuildId}`,
            body: {name: "改名構成", version: 1},
            expectedCode: "SAVED_BUILD_MIGRATION_REQUIRED",
            // 構成名変更時にスキーマ未適用エラーを送出
            setup: (
                savedBuildRepository: TestSavedBuildRepository,
                _configOrderRepository: TestConfigOrderRepository,
            ) => {
                vi.spyOn(savedBuildRepository, "rename").mockRejectedValueOnce(
                    new Error("D1_ERROR: no such table: saved_builds"),
                )
            },
        },
        {
            method: "DELETE" as const,
            path: `/api/builds/${existingBuildId}`,
            body: {version: 1},
            expectedCode: "SAVED_BUILD_MIGRATION_REQUIRED",
            // 構成削除時にスキーマ未適用エラーを送出
            setup: (
                savedBuildRepository: TestSavedBuildRepository,
                _configOrderRepository: TestConfigOrderRepository,
            ) => {
                vi.spyOn(savedBuildRepository, "delete").mockRejectedValueOnce(
                    new Error("D1_ERROR: no such table: saved_builds"),
                )
            },
        },
        {
            method: "PUT" as const,
            path: "/api/config-order",
            body: {items: ["config:1"]},
            expectedCode: "CONFIG_ORDER_MIGRATION_REQUIRED",
            // 表示順保存時にスキーマ未適用エラーを送出
            setup: (
                _savedBuildRepository: TestSavedBuildRepository,
                configOrderRepository: TestConfigOrderRepository,
            ) => {
                vi.spyOn(configOrderRepository, "save").mockRejectedValueOnce(
                    new ConfigOrderMigrationRequiredError(),
                )
            },
        },
    ])(
        "$method $path はスキーマ未適用エラー時に503を返す",
        async ({method, path, body, expectedCode, setup}) => {
            const {app, savedBuildRepository, configOrderRepository} =
                createErrorTestContext()
            setup(savedBuildRepository, configOrderRepository)
            const bindings = createAuthBindings()
            const csrf = await getAuthenticatedCsrfRequest(app, bindings)

            const response = await app.request(
                path,
                {
                    method,
                    headers: {
                        cookie: csrf.cookie,
                        "content-type": "application/json",
                    },
                    body: JSON.stringify({...body, csrfToken: csrf.csrfToken}),
                },
                bindings,
            )

            expect(response.status).toBe(503)
            expect(await response.json()).toMatchObject({
                error: {code: expectedCode},
            })
        },
    )
})
