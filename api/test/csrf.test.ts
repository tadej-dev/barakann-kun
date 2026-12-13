import {describe, expect, it} from "vitest"

import {
    parseCsrfToken,
    timingSafeEqualStrings,
    verifyCsrfToken,
} from "../src/auth/csrf"
import {isJsonContentType} from "../src/routes/route-helpers"

// CSRFハッシュの計算に使うテスト用の秘密鍵
const SECRET = "test-secret"
// リクエスト本文とCookieに含めるテスト用トークン
const TOKEN = "csrf-token-value"

// Auth.jsと同じ手順で、Cookieへ保存される「トークン|ハッシュ」を作る
async function createCookieValue(token: string, secret: string) {
    const data = new TextEncoder().encode(`${token}${secret}`)
    const digest = await crypto.subtle.digest("SHA-256", data)
    const hash = Array.from(
        new Uint8Array(digest),
        (byte) => byte.toString(16).padStart(2, "0"),
    ).join("")

    return `${token}|${hash}`
}

// Cookieヘッダーだけを持つリクエストを作成
function createRequest(url: string, cookies: string[]) {
    return new Request(url, {
        headers: {cookie: cookies.join("; ")},
    })
}

// HTTPSとHTTPで読み分けるCSRF Cookieと本文トークンの照合
describe("verifyCsrfToken", () => {
    it("HTTPSでは__Host- Cookieで検証する", async () => {
        const value = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("https://example.com/api/saved-builds", [
            `__Host-authjs.csrf-token=${encodeURIComponent(value)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(true)
    })

    // サブドメインから差し込める接頭辞なしCookieを、HTTPSで読んではならない
    it("HTTPSでは接頭辞なしCookieを読まない", async () => {
        const value = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("https://example.com/api/saved-builds", [
            `authjs.csrf-token=${encodeURIComponent(value)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(false)
    })

    it("HTTPSでは__Host- Cookieを接頭辞なしCookieより優先する", async () => {
        const validValue = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("https://example.com/api/saved-builds", [
            `authjs.csrf-token=${encodeURIComponent("injected|invalid")}`,
            `__Host-authjs.csrf-token=${encodeURIComponent(validValue)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(true)
    })

    // __Secure- は接頭辞だけでは発行元を制限できないため候補にしない
    it("HTTPSでは__Secure- Cookieを読まない", async () => {
        const value = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("https://example.com/api/saved-builds", [
            `__Secure-authjs.csrf-token=${encodeURIComponent(value)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(false)
    })

    it("HTTPでは接頭辞なしCookieで検証する", async () => {
        const value = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("http://localhost:8787/api/saved-builds", [
            `authjs.csrf-token=${encodeURIComponent(value)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(true)
    })

    it("HTTPでは__Host- Cookieを読まない", async () => {
        const value = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("http://localhost:8787/api/saved-builds", [
            `__Host-authjs.csrf-token=${encodeURIComponent(value)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(false)
    })

    it("本文のトークンがCookieと違えば失敗する", async () => {
        const value = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("https://example.com/api/saved-builds", [
            `__Host-authjs.csrf-token=${encodeURIComponent(value)}`,
        ])

        await expect(
            verifyCsrfToken(request, SECRET, "another-token"),
        ).resolves.toBe(false)
    })

    // ハッシュ改ざんを検知できることを確認
    it("トークンが一致してもハッシュが改ざんされていれば失敗する", async () => {
        const tamperedValue = `${TOKEN}|${"0".repeat(64)}`
        const request = createRequest("https://example.com/api/saved-builds", [
            `__Host-authjs.csrf-token=${encodeURIComponent(tamperedValue)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(false)
    })

    // 異なる秘密鍵で生成されたCookieを受け入れないことを確認
    it("別の秘密鍵で計算されたCookieでは失敗する", async () => {
        const value = await createCookieValue(TOKEN, "another-secret")
        const request = createRequest("https://example.com/api/saved-builds", [
            `__Host-authjs.csrf-token=${encodeURIComponent(value)}`,
        ])

        await expect(verifyCsrfToken(request, SECRET, TOKEN)).resolves.toBe(false)
    })

    // 区切り文字欠落や不正エンコードのCookieを安全に拒否することを確認
    it("形式不正やデコード不能なCookieでは失敗する", async () => {
        const missingSeparatorRequest = createRequest(
            "https://example.com/api/saved-builds",
            [`__Host-authjs.csrf-token=${encodeURIComponent(TOKEN)}`],
        )
        const invalidEncodingRequest = createRequest(
            "https://example.com/api/saved-builds",
            ["__Host-authjs.csrf-token=%E0%A4%A"],
        )

        await expect(
            verifyCsrfToken(missingSeparatorRequest, SECRET, TOKEN),
        ).resolves.toBe(false)
        await expect(
            verifyCsrfToken(invalidEncodingRequest, SECRET, TOKEN),
        ).resolves.toBe(false)
    })

    // 秘密鍵が空文字や未設定の場合に、該当値で計算したCookieでも拒否されることを確認
    it("秘密鍵が無ければ計算済みCookieでも失敗する", async () => {
        const emptySecretValue = await createCookieValue(TOKEN, "")
        const undefinedSecretValue = await createCookieValue(TOKEN, "undefined")
        const emptySecretRequest = createRequest(
            "https://example.com/api/saved-builds",
            [`__Host-authjs.csrf-token=${encodeURIComponent(emptySecretValue)}`],
        )
        const undefinedSecretRequest = createRequest(
            "https://example.com/api/saved-builds",
            [`__Host-authjs.csrf-token=${encodeURIComponent(undefinedSecretValue)}`],
        )

        await expect(
            verifyCsrfToken(emptySecretRequest, "", TOKEN),
        ).resolves.toBe(false)
        await expect(
            verifyCsrfToken(undefinedSecretRequest, undefined, TOKEN),
        ).resolves.toBe(false)
    })
})

// リクエスト本文からCSRFトークンを抽出する検証
describe("parseCsrfToken", () => {
    // 非空文字列のcsrfTokenのみ取り出すことを確認
    it("有効なcsrfToken文字列を取り出す", () => {
        expect(parseCsrfToken({csrfToken: TOKEN})).toBe(TOKEN)
    })

    // 非オブジェクトや空文字・非文字列を拒否することを確認
    it("不正な本文や空文字のcsrfTokenはnullを返す", () => {
        expect(parseCsrfToken(null)).toBeNull()
        expect(parseCsrfToken("text")).toBeNull()
        expect(parseCsrfToken({})).toBeNull()
        expect(parseCsrfToken({csrfToken: ""})).toBeNull()
        expect(parseCsrfToken({csrfToken: 123})).toBeNull()
    })
})

// JSONのContent-Typeだけを受け付ける判定
describe("isJsonContentType", () => {
    it("application/jsonとcharset付きを受け付ける", () => {
        expect(isJsonContentType("application/json")).toBe(true)
        expect(isJsonContentType("Application/JSON; charset=utf-8")).toBe(true)
    })

    // フォーム送信・text/plain・前方一致偽装はクロスサイト防御のため受け付けない
    it("JSON以外のContent-Typeや前方一致偽装は受け付けない", () => {
        expect(isJsonContentType("application/x-www-form-urlencoded")).toBe(false)
        expect(isJsonContentType("multipart/form-data; boundary=x")).toBe(false)
        expect(isJsonContentType("text/plain")).toBe(false)
        expect(isJsonContentType("application/json-evil")).toBe(false)
        expect(isJsonContentType("application/json+patch")).toBe(false)
        expect(isJsonContentType(null)).toBe(false)
    })

    // CSRF Cookieに余分なパイプ区切り要素が含まれる場合は改ざんとして拒否
    it("CSRF Cookieに3要素目が付いている場合は拒否", async () => {
        const validCookie = await createCookieValue(TOKEN, SECRET)
        const request = createRequest("http://localhost:8787/api/saved-builds", [
            `authjs.csrf-token=${encodeURIComponent(`${validCookie}|extra`)}`,
        ])

        expect(await verifyCsrfToken(request, SECRET, TOKEN)).toBe(false)
    })
})

// 定時間文字列比較が一致・不一致・長さ違いを正しく判定することを検証
describe("timingSafeEqualStrings", () => {
    // 同一文字列のみtrueを返すことを確認
    it("完全一致する文字列をtrueと判定", () => {
        expect(timingSafeEqualStrings("abcdef0123", "abcdef0123")).toBe(true)
        expect(timingSafeEqualStrings("", "")).toBe(true)
    })

    // 1文字違い・長さ違い・空文字比較はすべてfalseを返すことを確認
    it("不一致や長さの異なる文字列をfalseと判定", () => {
        expect(timingSafeEqualStrings("abcdef0123", "abcdef0124")).toBe(false)
        expect(timingSafeEqualStrings("abcdef0123", "bbcdef0123")).toBe(false)
        expect(timingSafeEqualStrings("abcdef", "abcde")).toBe(false)
        expect(timingSafeEqualStrings("abc", "")).toBe(false)
    })
})
