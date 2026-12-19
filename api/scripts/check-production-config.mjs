import {readFileSync} from "node:fs"
import {resolve} from "node:path"
import {fileURLToPath} from "node:url"

// D1のdatabase_idとして有効なUUID形式
const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// プレースホルダのオールゼロUUID
const PLACEHOLDER_DATABASE_ID = "00000000-0000-0000-0000-000000000000"

// JSONC文字列から文字列リテラルを保ったままコメントを除去
export function stripJsoncComments(text) {
    let result = "" // コメント除去後の文字列
    let inString = false // 文字列リテラル内か
    let escaped = false // バックスラッシュ直後か

    for (let index = 0; index < text.length; index += 1) {
        const current = text[index]
        const next = text[index + 1]

        // 文字列リテラル内はそのまま出力し、エスケープと終端だけ追跡
        if (inString) {
            result += current

            // 直前がエスケープなら今回の文字を通常文字として扱う
            if (escaped) {
                escaped = false
            // バックスラッシュで次の文字をエスケープ
            } else if (current === "\\") {
                escaped = true
            // 文字列リテラルの終端
            } else if (current === "\"") {
                inString = false
            }

            continue
        }

        // 文字列リテラルの開始
        if (current === "\"") {
            inString = true
            result += current
            continue
        }

        // 行コメントを行末まで読み飛ばす
        if (current === "/" && next === "/") {
            index += 1

            while (index + 1 < text.length && text[index + 1] !== "\n") {
                index += 1
            }

            continue
        }

        // ブロックコメントを閉鎖記号まで読み飛ばす
        if (current === "/" && next === "*") {
            index += 1

            while (
                index + 1 < text.length &&
                !(text[index + 1] === "*" && text[index + 2] === "/")
            ) {
                index += 1
            }

            index += 2
            continue
        }

        result += current
    }

    return result
}

// JSONC文字列から文字列リテラルを保ったまま末尾カンマを除去
export function stripJsoncTrailingCommas(text) {
    let result = "" // 末尾カンマ除去後の文字列
    let inString = false // 文字列リテラル内か
    let escaped = false // バックスラッシュ直後か

    for (let index = 0; index < text.length; index += 1) {
        const current = text[index]

        // 文字列リテラル内はそのまま出力し、エスケープと終端だけ追跡
        if (inString) {
            result += current

            // 直前がエスケープなら今回の文字を通常文字として扱う
            if (escaped) {
                escaped = false
            // バックスラッシュで次の文字をエスケープ
            } else if (current === "\\") {
                escaped = true
            // 文字列リテラルの終端
            } else if (current === "\"") {
                inString = false
            }

            continue
        }

        // 文字列リテラルの開始
        if (current === "\"") {
            inString = true
            result += current
            continue
        }

        // 閉じ括弧直前の末尾カンマだけをスキップ
        if (current === ",") {
            let lookahead = index + 1 // 空白を読み飛ばす先読み位置

            while (lookahead < text.length && /\s/.test(text[lookahead])) {
                lookahead += 1
            }

            // 次に来る非空白文字が閉じ波括弧または閉じ角括弧なら末尾カンマとして除去
            if (text[lookahead] === "}" || text[lookahead] === "]") {
                continue
            }
        }

        result += current
    }

    return result
}

// wrangler.jsoncの本文をJSONCとして解析し全d1_databasesのdatabase_idを検証
export function validateProductionConfigText(configText) {
    // コメントと末尾カンマを除去したJSON文字列
    const normalized = stripJsoncTrailingCommas(stripJsoncComments(configText))
    let parsed // 解析済みのwrangler設定オブジェクト

    try {
        parsed = JSON.parse(normalized)
    } catch {
        return {
            ok: false,
            databaseId: null,
            message: "wrangler.jsoncのJSONC形式が不正です。",
        }
    }

    // ルート要素がオブジェクトでない設定は拒否
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return {
            ok: false,
            databaseId: null,
            message: "wrangler.jsoncのJSONC形式が不正です。",
        }
    }

    const databases = parsed.d1_databases // 本番D1データベース設定の配列

    // d1_databasesが未定義または空配列の設定は拒否
    if (!Array.isArray(databases) || databases.length === 0) {
        return {
            ok: false,
            databaseId: null,
            message:
                "wrangler.jsoncのdatabase_idを本番D1の有効なUUIDへ置き換えてください。",
        }
    }

    for (const entry of databases) {
        // 配列要素がオブジェクトでない場合は設定不備として拒否
        if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
            return {
                ok: false,
                databaseId: null,
                message:
                    "wrangler.jsoncのdatabase_idを本番D1の有効なUUIDへ置き換えてください。",
            }
        }

        const databaseId =
            typeof entry.database_id === "string" ? entry.database_id : null

        // 未設定・プレースホルダ・UUID形式不正が1件でもあれば本番設定として拒否
        if (
            !databaseId ||
            databaseId === PLACEHOLDER_DATABASE_ID ||
            !UUID_PATTERN.test(databaseId)
        ) {
            return {
                ok: false,
                databaseId,
                message:
                    "wrangler.jsoncのdatabase_idを本番D1の有効なUUIDへ置き換えてください。",
            }
        }
    }

    return {
        ok: true,
        databaseId: databases[0].database_id,
        message: "本番D1設定を確認しました。",
    }
}

// スクリプト直接実行時のみwrangler.jsoncを検証
function main() {
    const configPath = fileURLToPath(
        new URL("../wrangler.jsonc", import.meta.url),
    )
    const configText = readFileSync(configPath, "utf8")
    const result = validateProductionConfigText(configText)

    // 設定不備があればエラー終了
    if (!result.ok) {
        console.error(result.message)
        process.exitCode = 1
        return
    }

    console.log(result.message)
}

// テストから関数だけを読み込めるよう、直接実行されたときだけ動かす
if (
    process.argv[1] &&
    resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    main()
}
