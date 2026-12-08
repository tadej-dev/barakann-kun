// hash-account-ids.mjs の型定義
// アプリと同じハッシュ値になることを、テストから確かめるために使う。
// コマンドライン引数の解析結果
export type HashAccountIdsOptions = {
    remote: boolean // 本番D1対象フラグ
    dryRun: boolean // 更新抑止フラグ
    persistTo: string | null // 作業用ローカルD1保存先
}

// コマンドライン引数を解析してオプションへ変換
export function parseArgs(argv: string[]): HashAccountIdsOptions
// wrangler d1 executeへ渡す接続先引数を組み立て
export function targetArgs(options: HashAccountIdsOptions): string[]
// アプリ本体と同じHMAC-SHA256でアカウントIDをハッシュ化
export function hashProviderAccountId(
    secret: string,
    provider: string,
    providerAccountId: string,
): string
