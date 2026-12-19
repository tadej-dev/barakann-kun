import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import {
    cpSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    renameSync,
    rmSync,
} from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const E2E_PERSIST_TO = ".wrangler/e2e" // E2E専用D1の既定永続化先（apiディレクトリ基準）
const ALLOWED_PERSIST_DIRS = new Set([ // 誤削除を防ぐために許可する永続化先一覧
    ".wrangler/e2e",
    ".wrangler/e2e-prod",
])
const E2E_CACHE_DIR = ".wrangler/e2e-cache" // 初期化済みDBのキャッシュ保存先（api基準）
const FRONTEND_DIST = "../frontend/dist" // wrangler devが要求する空dist配置先
const HASH_LENGTH = 16 // キャッシュディレクトリ名に使うSHA-256先頭文字数

// 指定ディレクトリ配下に.sqliteファイルが1件以上あるか確認
export function hasSqliteFile(dirPath) {
    // 対象ディレクトリが存在しなければSQLiteファイルも無い
    if (!existsSync(dirPath)) {
        return false
    }

    // ディレクトリ直下のファイルとサブディレクトリ一覧
    const entries = readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
        const entryPath = path.join(dirPath, entry.name) // 探索対象の絶対パス

        // サブディレクトリは再帰的に探索
        if (entry.isDirectory()) {
            // 下位でSQLiteファイルが見つかれば探索を打ち切りtrue
            if (hasSqliteFile(entryPath)) {
                return true
            }
            continue
        }

        // .sqlite拡張子の実体ファイルが見つかれば利用可能
        if (entry.isFile() && entry.name.endsWith(".sqlite")) {
            return true
        }
    }

    return false
}

// マイグレーションSQL一覧とwrangler.jsoncから決定的なキャッシュキーを生成
export function computeE2eMigrationHash(apiDir) {
    const migrationsDir = path.join(apiDir, "migrations") // マイグレーションSQLの配置先
    const wranglerConfigPath = path.join(apiDir, "wrangler.jsonc") // D1定義を含む設定ファイル
    const hash = createHash("sha256") // キャッシュ判定用SHA-256生成器

    // ファイル順の違いでハッシュがぶれないよう通常ファイルのみ昇順に並べて読み込み
    const migrationFiles = readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
        .map((entry) => entry.name)
        .sort()

    for (const fileName of migrationFiles) {
        const filePath = path.join(migrationsDir, fileName) // 対象マイグレーションSQLのパス
        const content = readFileSync(filePath, "utf8") // マイグレーションSQL本文
        hash.update(`${fileName}\n${content}\n`)
    }

    // database_id等の設定変更でローカルSQLiteのファイル名が変わるため設定もハッシュに含める
    const wranglerConfig = readFileSync(wranglerConfigPath, "utf8")
    hash.update(`wrangler.jsonc\n${wranglerConfig}\n`)

    return hash.digest("hex").slice(0, HASH_LENGTH)
}

// 削除・複製先が許可済みのE2E専用ディレクトリと完全一致するか検証
function assertSafeE2ePaths(apiDir, persistTo) {
    const resolvedApiDir = path.resolve(apiDir) // 正規化後のapiディレクトリ絶対パス
    // api以外から実行された場合は、誤った場所を削除しないよう停止
    if (path.basename(resolvedApiDir) !== "api") {
        throw new Error(
            `E2E用DBの初期化はapiディレクトリから実行してください: ${apiDir}`,
        )
    }

    // 許可リスト外の永続化先は誤削除防止のため即停止
    if (!ALLOWED_PERSIST_DIRS.has(persistTo)) {
        throw new Error(`許可されていないE2E用DBの永続化先です: ${persistTo}`)
    }

    const persistDir = path.resolve(resolvedApiDir, persistTo) // 対象E2E専用D1ディレクトリ
    const expectedPersistDir = path.resolve(resolvedApiDir, ...persistTo.split("/")) // 期待する永続化先
    const cacheRootDir = path.resolve(resolvedApiDir, E2E_CACHE_DIR) // キャッシュ親ディレクトリ
    const expectedCacheRootDir = path.resolve(
        resolvedApiDir,
        ".wrangler",
        "e2e-cache",
    ) // 期待する親先

    // 永続化先がE2E専用ディレクトリ以外なら停止
    if (persistDir !== expectedPersistDir) {
        throw new Error(`E2E用DBの削除先が想定と異なります: ${persistDir}`)
    }

    // キャッシュ親先がE2E専用ディレクトリ以外なら停止
    if (cacheRootDir !== expectedCacheRootDir) {
        throw new Error(
            `E2E用DBキャッシュの保存先が想定と異なります: ${cacheRootDir}`,
        )
    }

    return { persistDir, cacheRootDir }
}

// 現在のハッシュ以外の古いキャッシュディレクトリを整理
function cleanupOldCaches(cacheRootDir, activeHash) {
    // キャッシュ親ディレクトリが無ければ整理対象も無い
    if (!existsSync(cacheRootDir)) {
        return
    }

    for (const entry of readdirSync(cacheRootDir, { withFileTypes: true })) {
        // 今回保存したキャッシュ自体は保持
        if (entry.name === activeHash) {
            continue
        }

        // 別プロセスの一時作成フォルダは誤削除を避けるため残す
        if (entry.name.startsWith(".tmp-")) {
            continue
        }

        rmSync(path.join(cacheRootDir, entry.name), {
            recursive: true,
            force: true,
        })
    }
}

// E2E専用D1をキャッシュ複製またはマイグレーション適用で準備
export function prepareE2eDatabase(
    apiDir = process.cwd(),
    { persistTo = E2E_PERSIST_TO, ensureEmptyDist = true } = {},
) {
    const { persistDir, cacheRootDir } = assertSafeE2ePaths(apiDir, persistTo) // 検証済みディレクトリ
    rmSync(persistDir, { recursive: true, force: true })

    // 通常E2Eではwrangler devが要求する空distを用意（本番スモークでは既存ビルド資産を維持）
    if (ensureEmptyDist) {
        mkdirSync(path.resolve(apiDir, FRONTEND_DIST), { recursive: true })
    }

    const hash = computeE2eMigrationHash(apiDir) // マイグレーション内容と設定のハッシュ
    const cacheDir = path.join(cacheRootDir, hash) // 今回のハッシュに対応するキャッシュ先

    // 有効なキャッシュが存在する場合はSQLiteを複製してマイグレーションを省略
    if (hasSqliteFile(cacheDir)) {
        cpSync(cacheDir, persistDir, { recursive: true })
        console.log(`[E2E] D1キャッシュから初期化: ${cacheDir} -> ${persistDir}`)
        return { cacheHit: true, hash }
    }

    console.log(`[E2E] D1の永続化先を初期化しマイグレーション適用: ${persistDir}`)
    const migrateResult = spawnSync(
        "npm",
        ["run", "db:migrate:local", "--", "--persist-to", persistTo],
        {
            cwd: apiDir,
            env: { ...process.env, CI: "1" },
            shell: process.platform === "win32",
            stdio: "inherit",
        },
    ) // 非対話でのマイグレーション実行結果

    // マイグレーション失敗時は破損キャッシュを作らないよう即停止
    if (migrateResult.status !== 0) {
        // 起動失敗など終了コードが無い場合はエラー詳細も残す
        const errorDetail = migrateResult.error
            ? `, error=${migrateResult.error.message}`
            : ""
        throw new Error(
            `E2E用D1のマイグレーションに失敗しました (exit=${migrateResult.status}${errorDetail})`,
        )
    }

    // 途中失敗による不完全キャッシュを避けるため一時先へ複製してからリネーム
    const tmpCacheDir = path.join(cacheRootDir, `.tmp-${hash}-${process.pid}`)
    mkdirSync(cacheRootDir, { recursive: true })
    rmSync(tmpCacheDir, { recursive: true, force: true })
    cpSync(persistDir, tmpCacheDir, { recursive: true })
    rmSync(cacheDir, { recursive: true, force: true })
    renameSync(tmpCacheDir, cacheDir)
    cleanupOldCaches(cacheRootDir, hash)
    console.log(`[E2E] D1キャッシュを保存: ${cacheDir}`)

    return { cacheHit: false, hash }
}

const currentFilePath = fileURLToPath(import.meta.url) // スクリプト自身の絶対パス
// CLIから直接実行された場合のみDB初期化処理を起動
if (process.argv[1] && path.resolve(process.argv[1]) === currentFilePath) {
    prepareE2eDatabase(process.cwd())
}
