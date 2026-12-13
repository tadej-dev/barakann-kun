import {readFileSync} from "node:fs"

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import {createD1AuthAdapter} from "../src/auth/d1-auth-adapter"
import {D1ConfigOrderRepository} from "../src/db/config-order-repository"
import {D1AccountRepository} from "../src/db/d1-account-repository"
import {D1CatalogRepository} from "../src/db/d1-catalog-repository"
import {D1SavedBuildRepository} from "../src/db/d1-saved-build-repository"
import {
    SavedBuildLimitExceededError,
    isMissingSavedBuildSchemaError,
} from "../src/db/saved-build-repository"
import {applyMigrations, createSqliteD1} from "./support/sqlite-d1"

// テストで使うログイン済みユーザーのID
const USER_ID = "user-integration"

// フロントとAPIで共有する契約フィクスチャ
const fixture = JSON.parse(readFileSync(
    new URL("../../frontend/test/fixtures/saved-build-list.json", import.meta.url),
    "utf8",
)) as {parts: Record<string, unknown>[]}[]

// マイグレーション適用済みのSQLiteとD1互換のデータベース、テストユーザーを用意
function createDatabase() {
    const {database, sqlite} = createSqliteD1()

    applyMigrations(sqlite)
    sqlite.prepare(
        `INSERT INTO users (id, display_name, created_at, updated_at)
         VALUES (?, ?, ?, ?)`,
    ).run(
        USER_ID,
        "テスト",
        "2026-01-01T00:00:00.000Z",
        "2026-01-01T00:00:00.000Z",
    )

    return {database, sqlite}
}

// フレームのカテゴリー・ブランド・パーツを1件ずつ用意
function seedFramePart(sqlite: ReturnType<typeof createDatabase>["sqlite"]) {
    const now = "2026-01-01T00:00:00.000Z"

    sqlite.prepare(
        "INSERT OR IGNORE INTO categories (key, display_name) VALUES ('frame', 'フレーム')",
    ).run()
    sqlite.prepare(
        "INSERT OR IGNORE INTO brands (name, created_at, updated_at) VALUES (?, ?, ?)",
    ).run("テストブランド", now, now)

    const category = sqlite.prepare(
        "SELECT id FROM categories WHERE key = 'frame'",
    ).get() as {id: number}
    const brand = sqlite.prepare(
        "SELECT id FROM brands WHERE name = 'テストブランド'",
    ).get() as {id: number}

    const result = sqlite.prepare(
        `INSERT INTO parts (
             category_id, brand_id, name, price, weight, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(category.id, brand.id, "テストフレーム", 100000, 1000, now, now)

    return Number(result.lastInsertRowid)
}

// マイグレーション後のSQLiteで保存構成・表示順リポジトリのSQLを検証
describe("SQL結合テスト", () => {
    // テストごとに作り直すデータベースと接続
    let context: ReturnType<typeof createDatabase>

    beforeEach(() => {
        context = createDatabase()
    })

    afterEach(() => {
        // 失敗しても次のテストへ時刻固定を持ち越さない
        vi.useRealTimers()
        context?.sqlite.close()
    })

    // マイグレーション後のスキーマが最新の形になっている
    it("マイグレーション後のスキーマに旧列が無い", () => {
        const columns = context.sqlite
            .prepare("SELECT name FROM pragma_table_info('saved_builds')")
            .all() as {name: string}[]
        const names = columns.map((column) => column.name)

        expect(names).not.toContain("config_slot")
        expect(names).not.toContain("is_default")
        expect(names).toContain("user_id")
        expect(names).toContain("update_token")

        // 子テーブル2件も存在
        const tables = context.sqlite
            .prepare(
                `SELECT name FROM sqlite_master
                 WHERE type = 'table' AND name IN (?, ?)`,
            )
            .all("saved_build_parts", "saved_build_orders") as {name: string}[]

        expect(tables.map((table) => table.name).sort()).toEqual([
            "saved_build_orders",
            "saved_build_parts",
        ])
    })

    // 初期構成は構成が0件のときだけ作られる
    it("初期構成は0件のときだけ作成される", async () => {
        const repository = new D1SavedBuildRepository(context.database)

        await repository.ensureInitialConfig(USER_ID)

        const first = await repository.listAll(USER_ID)

        expect(first).toHaveLength(1)
        expect(first[0]?.name).toBe("構成1")

        // 2回目は作成されない
        await repository.ensureInitialConfig(USER_ID)

        expect(await repository.listAll(USER_ID)).toHaveLength(1)
    })

    // 作成・一覧・名前変更・削除が実SQLで成立
    it("構成の作成・名前変更・削除が実SQLで成立する", async () => {
        const repository = new D1SavedBuildRepository(context.database)

        await repository.ensureInitialConfig(USER_ID)

        const created = await repository.create(USER_ID, "通勤用", [])

        expect(created.name).toBe("通勤用")
        expect(await repository.listAll(USER_ID)).toHaveLength(2)

        const renamed = await repository.rename(
            USER_ID,
            created.id,
            created.version,
            "レース用",
        )

        expect(renamed.kind).toBe("updated")

        // 名前変更結果がupdated以外なら例外を投げる
        if (renamed.kind !== "updated") {
            throw new Error("名前変更に失敗しました")
        }

        expect(renamed.build.version).toBe(created.version + 1)
        expect((await repository.findById(USER_ID, created.id))?.name)
            .toBe("レース用")

        // 最後の1件まで削除できる
        const removed = await repository.delete(
            USER_ID,
            renamed.build.id,
            renamed.build.version,
        )

        expect(removed.kind).toBe("deleted")
        expect(await repository.listAll(USER_ID)).toHaveLength(1)

        const initial = (await repository.listAll(USER_ID))[0]!
        const removedInitial = await repository.delete(
            USER_ID,
            initial.id,
            initial.version,
        )

        expect(removedInitial.kind).toBe("deleted")
        expect(await repository.listAll(USER_ID)).toHaveLength(0)
    })

    // 表示順の保存と取得が実SQLで成立
    it("表示順の保存と取得が実SQLで成立する", async () => {
        const builds = new D1SavedBuildRepository(context.database)
        const order = new D1ConfigOrderRepository(context.database)

        await builds.ensureInitialConfig(USER_ID)
        await builds.create(USER_ID, "通勤用", [])

        const current = await order.list(USER_ID)

        expect(current).toHaveLength(2)

        const reversed = [...current].reverse()

        expect(await order.save(USER_ID, reversed)).toEqual(reversed)
        expect(await order.list(USER_ID)).toEqual(reversed)
    })

    // パーツ付きの作成では、保存時点の価格・重量を保存
    it("パーツ付きの作成でスナップショットを保存する", async () => {
        const repository = new D1SavedBuildRepository(context.database)
        const partId = seedFramePart(context.sqlite)

        await repository.ensureInitialConfig(USER_ID)
        const created = await repository.create(USER_ID, "パーツ付き", [
            {slotKey: "frame", partId},
        ])

        // 実リポジトリの出力キーが、共有フィクスチャの契約と一致
        expect(Object.keys(created).sort())
            .toEqual(Object.keys(fixture[0]!).sort())
        expect(Object.keys(created.parts[0]!).sort())
            .toEqual(Object.keys(fixture[0]!.parts[0]!).sort())
        expect(created.parts).toEqual([{
            slotKey: "frame",
            partId,
            price: 100000,
            weight: 1000,
        }])

        const listed = await repository.findById(USER_ID, created.id)

        expect(listed?.parts).toHaveLength(1)

        // パーツを外す更新も実SQLで反映される
        const updated = await repository.update(
            USER_ID,
            created.id,
            created.version,
            "更新後",
            [],
        )

        expect(updated.kind).toBe("updated")

        // パーツを外す更新がupdated以外なら例外を投げる
        if (updated.kind !== "updated") {
            throw new Error("更新に失敗しました")
        }

        expect(updated.build.name).toBe("更新後")
        expect(updated.build.parts).toEqual([])
    })

    // 更新でパーツを追加でき、スナップショットとversion加算が反映される
    it("更新でパーツを追加できる", async () => {
        const repository = new D1SavedBuildRepository(context.database)
        const partId = seedFramePart(context.sqlite)

        await repository.ensureInitialConfig(USER_ID)
        const created = await repository.create(USER_ID, "パーツなし", [])

        expect(created.parts).toEqual([])

        const updated = await repository.update(
            USER_ID,
            created.id,
            created.version,
            "パーツあり",
            [{slotKey: "frame", partId}],
        )

        expect(updated.kind).toBe("updated")

        // パーツを追加する更新がupdated以外なら例外を投げる
        if (updated.kind !== "updated") {
            throw new Error("更新に失敗しました")
        }

        // パーツのINSERT経路とスナップショット、version加算を確認
        expect(updated.build.version).toBe(created.version + 1)
        expect(updated.build.parts).toEqual([{
            slotKey: "frame",
            partId,
            price: 100000,
            weight: 1000,
        }])

        const current = await repository.findById(USER_ID, created.id)

        expect(current?.name).toBe("パーツあり")
        expect(current?.parts).toHaveLength(1)
    })

    // 同じミリ秒に競合した更新があっても、保存済みのパーツを消さない
    it("同じミリ秒の競合した更新でもパーツを保持する", async () => {
        const repository = new D1SavedBuildRepository(context.database)
        const partId = seedFramePart(context.sqlite)

        await repository.ensureInitialConfig(USER_ID)
        const created = await repository.create(USER_ID, "パーツ付き", [
            {slotKey: "frame", partId},
        ])

        // 更新時刻を固定し、同一ミリ秒の競合を再現
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-08-05T00:00:00.000Z"))

        const updated = await repository.update(
            USER_ID,
            created.id,
            created.version,
            "更新後",
            [{slotKey: "frame", partId}],
        )

        expect(updated.kind).toBe("updated")

        // 古いversionの更新は競合し、パーツは変わらない
        const conflicted = await repository.update(
            USER_ID,
            created.id,
            created.version,
            "競合する更新",
            [],
        )

        expect(conflicted.kind).toBe("conflict")

        const current = await repository.findById(USER_ID, created.id)

        expect(current?.name).toBe("更新後")
        expect(current?.parts).toHaveLength(1)
    })

    // 競合した更新では、パーツの追加も行われない
    it("競合した更新ではパーツを追加しない", async () => {
        const repository = new D1SavedBuildRepository(context.database)
        const partId = seedFramePart(context.sqlite)

        await repository.ensureInitialConfig(USER_ID)
        const created = await repository.create(USER_ID, "パーツ付き", [
            {slotKey: "frame", partId},
        ])

        // パーツを空にして更新
        const cleared = await repository.update(
            USER_ID,
            created.id,
            created.version,
            "パーツなし",
            [],
        )

        expect(cleared.kind).toBe("updated")

        // 古いversionでパーツを追加しようとしても、競合して追加されない
        const conflicted = await repository.update(
            USER_ID,
            created.id,
            created.version,
            "競合する追加",
            [{slotKey: "frame", partId}],
        )

        expect(conflicted.kind).toBe("conflict")

        const current = await repository.findById(USER_ID, created.id)

        expect(current?.name).toBe("パーツなし")
        expect(current?.parts).toEqual([])
    })

    // 重複スロットの作成は、構成本体も含めて取り消される(バッチのトランザクション)
    it("重複スロットの作成は全体を取り消す", async () => {
        const repository = new D1SavedBuildRepository(context.database)
        const partId = seedFramePart(context.sqlite)

        await repository.ensureInitialConfig(USER_ID)

        await expect(repository.create(USER_ID, "重複", [
            {slotKey: "frame", partId},
            {slotKey: "frame", partId},
        ])).rejects.toThrow()

        // 構成本体も残っていない
        expect(await repository.listAll(USER_ID)).toHaveLength(1)

        const parts = context.sqlite
            .prepare("SELECT count(*) AS count FROM saved_build_parts")
            .get() as {count: number}

        expect(parts.count).toBe(0)
    })

    // パーツ保存SQLがバッチ途中で失敗した場合に、構成本体のINSERTもロールバックされることを確認
    it("バッチ途中のSQL失敗で構成本体の作成も取り消す", async () => {
        const repository = new D1SavedBuildRepository(context.database)
        const partId = seedFramePart(context.sqlite)

        await repository.ensureInitialConfig(USER_ID)
        // saved_build_partsへのINSERTだけを失敗させ、saved_builds側のロールバックを検証
        context.sqlite.exec(`
            CREATE TRIGGER fail_saved_build_parts_insert
            BEFORE INSERT ON saved_build_parts
            BEGIN
                SELECT RAISE(ABORT, 'forced batch failure');
            END;
        `)

        await expect(repository.create(USER_ID, "ロールバック対象", [
            {slotKey: "frame", partId},
        ])).rejects.toThrow("forced batch failure")

        // 先に実行されたsaved_buildsへのINSERTが取り消されている
        expect(await repository.listAll(USER_ID)).toHaveLength(1)
        const parts = context.sqlite
            .prepare("SELECT count(*) AS count FROM saved_build_parts")
            .get() as {count: number}
        expect(parts.count).toBe(0)
    })

    // 上限(20件)を超える作成は拒否される
    it("上限を超える作成を拒否する", async () => {
        const repository = new D1SavedBuildRepository(context.database)

        await repository.ensureInitialConfig(USER_ID)

        for (let index = 0; index < 19; index += 1) {
            await repository.create(USER_ID, `構成${index + 2}`, [])
        }

        await expect(repository.create(USER_ID, "超過", []))
            .rejects.toBeInstanceOf(SavedBuildLimitExceededError)
    })

    // 古いversionの変更・削除は競合として拒否される
    it("古いversionの変更と削除は競合になる", async () => {
        const repository = new D1SavedBuildRepository(context.database)

        await repository.ensureInitialConfig(USER_ID)
        const created = await repository.create(USER_ID, "通勤用", [])

        await expect(repository.rename(USER_ID, created.id, 999, "改名"))
            .resolves.toEqual({kind: "conflict"})
        await expect(repository.delete(USER_ID, created.id, 999))
            .resolves.toEqual({kind: "conflict"})
        await expect(repository.rename(USER_ID, "missing-id", 1, "改名"))
            .resolves.toEqual({kind: "not_found"})
    })

    // 外部キー違反はSQLite側で拒否される
    it("存在しないユーザーの構成は作成できない", () => {
        expect(() => context.sqlite.prepare(
            `INSERT INTO saved_builds (
                 id, user_id, name, version, created_at, updated_at
             ) VALUES (?, ?, ?, 1, ?, ?)`,
        ).run(
            "11111111-1111-4111-8111-111111111111",
            "missing-user",
            "構成1",
            "2026-01-01T00:00:00.000Z",
            "2026-01-01T00:00:00.000Z",
        )).toThrow()
    })

    // 外部キーの整合性が保たれている
    it("外部キーの整合性が保たれている", async () => {
        const repository = new D1SavedBuildRepository(context.database)

        await repository.ensureInitialConfig(USER_ID)
        await repository.create(USER_ID, "通勤用", [])

        const violations = context.sqlite
            .prepare("SELECT count(*) AS count FROM pragma_foreign_key_check")
            .get() as {count: number}

        expect(violations.count).toBe(0)
    })

    // 別ユーザーの保存構成・表示順・アカウントを閲覧・更新・削除できないことを実SQLiteで検証
    it("別ユーザー間のデータ分離が保存構成・表示順・アカウント削除で保たれる", async () => {
        const otherUserId = "user-other"
        const now = "2026-01-01T00:00:00.000Z"
        context.sqlite.prepare(
            `INSERT INTO users (id, display_name, created_at, updated_at)
             VALUES (?, ?, ?, ?)`,
        ).run(otherUserId, "別ユーザー", now, now)

        const buildRepository = new D1SavedBuildRepository(context.database)
        const orderRepository = new D1ConfigOrderRepository(context.database)
        const accountRepository = new D1AccountRepository(context.database)
        const frameId = seedFramePart(context.sqlite)

        const created = await buildRepository.create(USER_ID, "本人構成", [
            {slotKey: "frame", partId: frameId},
        ])
        const otherBuild = await buildRepository.create(otherUserId, "他者構成", [
            {slotKey: "frame", partId: frameId},
        ])
        await orderRepository.save(USER_ID, [`config:${created.id}`])
        await orderRepository.save(otherUserId, [`config:${otherBuild.id}`])

        // 別ユーザーの構成IDを表示順へ保存しようとすると拒否される
        await expect(
            orderRepository.save(otherUserId, [`config:${created.id}`]),
        ).rejects.toThrow()

        // 別ユーザーは本人の保存構成を取得・更新・名称変更・削除できない
        expect(await buildRepository.findById(otherUserId, created.id)).toBeNull()
        const otherBuilds = await buildRepository.listAll(otherUserId)
        expect(otherBuilds.map((item) => item.id)).toEqual([otherBuild.id])
        expect(
            await buildRepository.update(otherUserId, created.id, created.version, "改ざん", []),
        ).toEqual({kind: "not_found"})
        expect(
            await buildRepository.rename(otherUserId, created.id, created.version, "改ざん"),
        ).toEqual({kind: "not_found"})
        expect(
            await buildRepository.delete(otherUserId, created.id, created.version),
        ).toEqual({kind: "not_found"})

        // 本人の表示名変更と別ユーザー削除が互いに影響しない
        expect(
            await accountRepository.updateDisplayName(USER_ID, "更新後の名前"),
        ).toEqual({kind: "updated", displayName: "更新後の名前"})
        expect(await accountRepository.deleteUser(otherUserId)).toEqual({
            kind: "deleted",
        })

        // 本人の構成・表示順・ユーザー行はすべて残っている
        expect(await buildRepository.findById(USER_ID, created.id)).not.toBeNull()
        expect(await orderRepository.list(USER_ID)).toEqual([
            `config:${created.id}`,
        ])
        expect(await orderRepository.list(otherUserId)).toEqual([])
        expect(
            await accountRepository.updateDisplayName(otherUserId, "存在しない"),
        ).toEqual({kind: "not_found"})
    })

    // D1CatalogRepositoryが実SQLiteからカテゴリー順・規格・付属品・占有カテゴリーを復元することを検証
    it("D1CatalogRepositoryがカテゴリー・パーツ・関連テーブルを正しく取得", async () => {
        const now = "2026-01-01T00:00:00.000Z"
        const frameId = seedFramePart(context.sqlite)
        context.sqlite.prepare(
            "INSERT OR IGNORE INTO categories (key, display_name, sort_order) VALUES ('stem', 'ステム', 20)",
        ).run()
        const stemCategory = context.sqlite.prepare(
            "SELECT id FROM categories WHERE key = 'stem'",
        ).get() as {id: number}

        context.sqlite.prepare(
            `INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
             VALUES (?, 'bb_standard', 'bsa', ?, ?)`,
        ).run(frameId, now, now)
        context.sqlite.prepare(
            `INSERT INTO part_included_items (part_id, item_name, quantity, included_category_id, weight, price, is_set_component, created_at, updated_at)
             VALUES (?, '専用ステム', 1, ?, 150, 0, 1, ?, ?)`,
        ).run(frameId, stemCategory.id, now, now)
        context.sqlite.prepare(
            `INSERT INTO part_blocked_categories (part_id, category_id)
             VALUES (?, ?)`,
        ).run(frameId, stemCategory.id)

        const catalog = new D1CatalogRepository(context.database)
        const categories = await catalog.findCategories()
        expect(categories.some((category) => category.key === "frame")).toBe(true)

        const frames = await catalog.findPartsByCategory("frame")
        const loaded = frames.find((item) => item.id === frameId)
        expect(loaded?.specifications?.bb_standard).toBe("bsa")
        expect(loaded?.blockedCategoryKeys).toContain("stem")
        expect(loaded?.includedItems).toEqual([
            {
                name: "専用ステム",
                quantity: 1,
                categoryKey: "stem",
                weight: 150,
                price: 0,
                isSetComponent: true,
            },
        ])

        expect(await catalog.findPartsByIds([])).toEqual([])
        const byIds = await catalog.findPartsByIds([frameId, 9999999])
        expect(byIds.map((item) => item.id)).toEqual([frameId])
    })

    // createD1AuthAdapterのユーザー・セッション・平文アカウントID自動ハッシュ移行を実SQLiteで検証
    it("createD1AuthAdapterがセッション管理と平文アカウントIDのハッシュ移行を実行", async () => {
        const hashSecret = "test-account-id-hash-secret-32-chars!!"
        const adapter = createD1AuthAdapter(context.database, hashSecret)
        const createdUser = await adapter.createUser!({
            id: "",
            email: "unused@example.com",
            emailVerified: null,
            name: "Google Name",
            image: "https://example.com/avatar.png",
        })

        // 個人情報は保存せず仮の表示名になる
        expect(createdUser.name).toBe("ユーザー")
        expect(createdUser.email).toBe("")

        // 旧形式の平文provider_account_idを直接登録し、取得時にハッシュへ移行されることを確認
        const accountCreatedAt = "2026-01-01T00:00:00.000Z"
        context.sqlite.prepare(
            `INSERT INTO auth_accounts (user_id, provider, provider_account_id, created_at, updated_at)
             VALUES (?, 'google', 'plain-google-sub-123', ?, ?)`,
        ).run(createdUser.id, accountCreatedAt, accountCreatedAt)

        const foundByAccount = await adapter.getUserByAccount!({
            provider: "google",
            providerAccountId: "plain-google-sub-123",
        })
        expect(foundByAccount?.id).toBe(createdUser.id)

        const storedAccount = context.sqlite.prepare(
            "SELECT provider_account_id FROM auth_accounts WHERE user_id = ?",
        ).get(createdUser.id) as {provider_account_id: string}
        expect(storedAccount.provider_account_id).toMatch(/^[0-9a-f]{64}$/)

        // セッションの作成・取得・更新・削除
        const expires = new Date("2027-01-01T00:00:00.000Z")
        await adapter.createSession!({
            sessionToken: "raw-session-token",
            userId: createdUser.id,
            expires,
        })
        const sessionAndUser = await adapter.getSessionAndUser!("raw-session-token")
        expect(sessionAndUser?.user.id).toBe(createdUser.id)

        const extended = new Date("2027-02-01T00:00:00.000Z")
        const updatedSession = await adapter.updateSession!({
            sessionToken: "raw-session-token",
            expires: extended,
        })
        expect(updatedSession?.expires.toISOString()).toBe(extended.toISOString())

        await adapter.deleteSession!("raw-session-token")
        expect(await adapter.getSessionAndUser!("raw-session-token")).toBeNull()

        // 新規セッション作成時に同一ユーザーの期限切れセッションだけを掃除し、他行は残す
        const otherUser = await adapter.createUser!({
            id: "",
            name: null,
            email: "",
            emailVerified: null,
            image: null,
        })
        const pastExpires = new Date("2020-01-01T00:00:00.000Z") // 期限切れ日時
        const futureExpires = new Date("2099-01-01T00:00:00.000Z") // 有効期限内の日時
        await adapter.createSession!({
            sessionToken: "user-expired-token",
            userId: createdUser.id,
            expires: pastExpires,
        })
        await adapter.createSession!({
            sessionToken: "user-active-token",
            userId: createdUser.id,
            expires: futureExpires,
        })
        await adapter.createSession!({
            sessionToken: "other-user-expired-token",
            userId: otherUser.id,
            expires: pastExpires,
        })

        // createdUserの新しいセッションを作成すると、同一ユーザーの期限切れ行のみ削除される
        await adapter.createSession!({
            sessionToken: "user-new-token",
            userId: createdUser.id,
            expires: futureExpires,
        })

        // createdUserには有効セッション2件のみが残り、期限切れ1件は削除されている
        const createdUserCount = context.sqlite.prepare(
            "SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?",
        ).get(createdUser.id) as {count: number}
        expect(createdUserCount.count).toBe(2)

        // 別ユーザーの期限切れセッションは誤って削除されない
        const otherUserCount = context.sqlite.prepare(
            "SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?",
        ).get(otherUser.id) as {count: number}
        expect(otherUserCount.count).toBe(1)
    })

    // isMissingSavedBuildSchemaErrorが0069のupdate_token列不足も検知できることを確認
    it("isMissingSavedBuildSchemaErrorがupdate_token列不足を直接・cause経由ともに検知", () => {
        expect(
            isMissingSavedBuildSchemaError(new Error("no such column: update_token")),
        ).toBe(true)
        expect(
            isMissingSavedBuildSchemaError(
                new Error("D1_ERROR", {
                    cause: new Error("SQLITE_ERROR: no such column: saved_builds.update_token"),
                }),
            ),
        ).toBe(true)
        expect(
            isMissingSavedBuildSchemaError(new Error("no such column: unrelated_column")),
        ).toBe(false)
    })
})
