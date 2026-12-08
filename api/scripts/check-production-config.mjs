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

// wrangler.jsoncの本文から本番D1のdatabase_id設定が有効か検証
export function validateProductionConfigText(configText) {
    // コメントを除去したJSONC本文
    const stripped = stripJsoncComments(configText)
    const databaseId = stripped.match(/"database_id"\s*:\s*"([^"]+)"/)?.[1]

    // 未設定・プレースホルダ・UUID形式不正は本番設定として拒否
    if (
        !databaseId ||
        databaseId === PLACEHOLDER_DATABASE_ID ||
        !UUID_PATTERN.test(databaseId)
    ) {
        return {
            ok: false,
            databaseId: databaseId ?? null,
            message:
                "wrangler.jsoncのdatabase_idを本番D1の有効なUUIDへ置き換えてください。",
        }
    }

    return {
        ok: true,
        databaseId,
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
