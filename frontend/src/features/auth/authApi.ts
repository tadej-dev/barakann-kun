// 認証APIのレスポンス型
// メールアドレスとプロフィール画像は保存していないため、IDと表示名だけを持つ。
export type AuthUser = {
    id: string
    displayName: string
}

// 認証済みか未認証かの組み合わせで表すセッション
export type AuthSession =
    | {
        authenticated: true
        user: AuthUser
    }
    | {
        authenticated: false
        user: null
    }

// Auth.jsのレスポンスを直接UIへ渡さず、必要なフィールドだけを型付けする。

// CSRFトークン取得APIのレスポンス
type CsrfResponse = {
    csrfToken?: unknown
}

// エラー応答の本文（codeとmessageを読む）
type ApiErrorPayload = {
    error?: {
        code?: unknown // サーバーが返したエラーコード
        message?: unknown // 画面表示用のエラーメッセージ
    }
}

// 取得したCSRFトークンと取得元
type CsrfTokenResult = {
    token: string // 送信用の文字列
    fromCache: boolean // キャッシュ由来か
}

// CSRFトークン付き変更API実行時のオプション
type ExecuteWithCsrfTokenOptions = {
    signal?: AbortSignal // 処理中断用シグナル
}

// CSRF再試行の対象となるエラーコード
const INVALID_CSRF_TOKEN_ERROR_CODE = "INVALID_CSRF_TOKEN"

let cachedCsrfToken: string | null = null // メモリに保持中のCSRFトークン（未取得はnull）
let inFlightCsrfTokenPromise: Promise<string> | null = null // 同時取得を1回へまとめる実行中のCSRF取得
let csrfCacheGeneration = 0 // 破棄後に古い取得結果が書き戻されないための世代番号

// ログイン開始APIが返す遷移先URL
type AuthRedirectPayload = {
    url?: unknown
}

// 認証API共通のエラー生成
function createAuthApiError(message: string): Error {
    return new Error(message)
}

// JSONレスポンスの取得
async function readJson(response: Response, message: string): Promise<unknown> {
    // 認証APIはエラー本文の形式が一定でないため、既定メッセージを先に用意する。
    if (!response.ok) {
        // 画面に返すエラーメッセージ（APIの文言で上書き）
        let responseMessage = message

        try {
            // エラー応答のJSON本文
            const payload = await response.json() as ApiErrorPayload

            // エラー本文のmessageが文字列ならAPIの文言を優先
            if (typeof payload.error?.message === "string") {
                responseMessage = payload.error.message
            }
        } catch {
            // エラー形式が異なる場合は呼び出し元のメッセージを使う
        }

        throw createAuthApiError(responseMessage)
    }

    try {
        return await response.json() as unknown
    } catch {
        throw createAuthApiError(message)
    }
}

// 認証状態の型判定
function parseAuthSession(payload: unknown): AuthSession {
    // authenticatedとuserの組み合わせを同時に確認し、片方だけの曖昧な状態を排除する。
    if (
        typeof payload !== "object" ||
        payload === null ||
        !("authenticated" in payload) ||
        !("user" in payload)
    ) {
        throw createAuthApiError("ログイン状態の取得に失敗しました")
    }

    // レスポンス本文をキーで読める形にした値
    const payloadRecord = payload as Record<string, unknown>
    // userキーの値（オブジェクト以外もあり得る）
    const userValue = payloadRecord.user

    // 未ログインの応答ならuserをnullに揃えて確定
    if (payloadRecord.authenticated === false && userValue === null) {
        // 未ログインはuserを必ずnullに揃え、前回のユーザー情報を残さない。
        return {
            authenticated: false,
            user: null,
        }
    }

    // ユーザー情報をキーで読める形にした値（オブジェクト以外はnull）
    const userRecord = typeof userValue === "object" && userValue !== null
        ? userValue as Record<string, unknown>
        : null

    // 認証済みの形式が揃わなければログイン状態の取得失敗
    if (
        payloadRecord.authenticated !== true ||
        !userRecord ||
        typeof userRecord.id !== "string" ||
        typeof userRecord.displayName !== "string"
    ) {
        throw createAuthApiError("ログイン状態の取得に失敗しました")
    }

    return {
        authenticated: true,
        user: {
            id: userRecord.id,
            displayName: userRecord.displayName,
        },
    }
}

// ローカル開発・E2E実行環境でHTTP遷移を許可するホスト名一覧
const LOCAL_HTTP_HOSTNAMES = new Set(["localhost", "127.0.0.1"])

// URL文字列にASCII制御文字（改行・タブ・NULL等）が含まれるか判定
function containsControlCharacter(value: string): boolean {
    for (let index = 0; index < value.length; index += 1) {
        const code = value.charCodeAt(index)

        // C0制御文字（0x00〜0x1F）またはDEL（0x7F）を検出
        if (code <= 0x1f || code === 0x7f) {
            return true
        }
    }

    return false
}

// ログイン遷移先URLが安全なスキームまたは同一オリジン相対パスかを検証
export function isSafeLoginRedirectUrl(
    url: string,
    currentLocation: Pick<Location, "protocol" | "hostname" | "origin"> = window.location,
): boolean {
    // 空文字・前後空白・制御文字を含むURLは不正とみなす
    if (url.length === 0 || url.trim() !== url || containsControlCharacter(url)) {
        return false
    }

    // プロトコル相対URL（//evil.example等）やバックスラッシュ始まりは拒否
    if (url.startsWith("//") || url.startsWith("/\\")) {
        return false
    }

    // 同一オリジン相対パスは解決後のオリジン一致を確認して許可
    if (url.startsWith("/")) {
        try {
            return new URL(url, currentLocation.origin).origin === currentLocation.origin
        } catch {
            // 相対パスとして解決できない文字列は拒否
            return false
        }
    }

    try {
        const parsed = new URL(url)

        // HTTPSスキームは本番OAuth認可画面として許可
        if (parsed.protocol === "https:") {
            return true
        }

        // HTTPスキームはローカルHTTP環境かつ遷移先もローカルホストの場合のみ許可
        if (
            parsed.protocol === "http:" &&
            currentLocation.protocol === "http:" &&
            LOCAL_HTTP_HOSTNAMES.has(currentLocation.hostname) &&
            LOCAL_HTTP_HOSTNAMES.has(parsed.hostname)
        ) {
            return true
        }

        return false
    } catch {
        // URLとして解釈できない文字列は拒否
        return false
    }
}

// 現在画面へ戻るための相対URL
export function getCurrentCallbackUrl(): string {
    // 外部プロバイダーから戻った後も、検索条件・ハッシュを含めて現在画面を復元する。
    return `${window.location.pathname}${window.location.search}${window.location.hash}`
}

// 現在のログイン状態を取得
export async function fetchAuthSession(
    signal?: AbortSignal,
): Promise<AuthSession> {
    // no-cacheを指定し、ログアウト直後に古いセッションを表示しない。
    // セッション取得APIの応答
    const response = await fetch("/api/auth/session", {
        signal,
        credentials: "same-origin",
        headers: {
            Accept: "application/json",
            "Cache-Control": "no-cache",
        },
    })
    // セッション取得APIのJSON本文
    const payload = await readJson(
        response,
        "ログイン状態の取得に失敗しました",
    )

    return parseAuthSession(payload)
}

// メモリに保持中のCSRFトークンキャッシュを破棄
export function clearCsrfTokenCache(): void {
    cachedCsrfToken = null
    inFlightCsrfTokenPromise = null
    csrfCacheGeneration += 1
}

// 失敗に使用したトークンがまだキャッシュされている場合だけ破棄
function invalidateCachedCsrfToken(token: string): void {
    // 並行する別リクエストが新しいトークンへ更新済みならキャッシュを消さない
    if (cachedCsrfToken === token) {
        clearCsrfTokenCache()
    }
}

// 中断済みシグナルに対応するAbortErrorを生成
function createAbortError(signal: AbortSignal): unknown {
    // シグナルに理由が設定されていれば優先して返す
    if (signal.reason !== undefined) {
        return signal.reason
    }

    return new DOMException("The operation was aborted.", "AbortError")
}

// サーバーから新しいCSRFトークンを取得
async function requestFreshCsrfToken(): Promise<string> {
    // CSRFトークン取得APIの応答
    const response = await fetch("/api/auth/csrf", {
        credentials: "same-origin",
        headers: {
            Accept: "application/json",
        },
    })
    // CSRFトークン取得APIのJSON本文
    const payload = await readJson(
        response,
        "変更操作の準備に失敗しました",
    ) as CsrfResponse

    // トークンが空・文字列以外なら変更操作を開始しない
    if (typeof payload.csrfToken !== "string" || payload.csrfToken.length === 0) {
        throw createAuthApiError("変更操作の準備に失敗しました")
    }

    return payload.csrfToken
}

// CSRFトークンとキャッシュ由来かどうかの情報を取得
async function resolveCsrfToken(): Promise<CsrfTokenResult> {
    // キャッシュ済みトークンがあればAPIを呼ばず再利用
    if (cachedCsrfToken !== null) {
        return {token: cachedCsrfToken, fromCache: true}
    }

    // 別の変更操作がCSRFトークンを取得中なら同じPromiseを共有
    if (inFlightCsrfTokenPromise !== null) {
        const token = await inFlightCsrfTokenPromise

        return {token, fromCache: false}
    }

    // 取得開始時点の世代番号（途中で破棄された場合の書き戻し防止用）
    const generation = csrfCacheGeneration
    // 実行中のCSRF取得Promise
    const requestPromise = requestFreshCsrfToken()
    inFlightCsrfTokenPromise = requestPromise

    try {
        const token = await requestPromise

        // 取得中にキャッシュが破棄されていなければメモリへ保持
        if (generation === csrfCacheGeneration) {
            cachedCsrfToken = token
        }

        return {token, fromCache: false}
    } finally {
        // 自身が登録したPromiseだけを実行中スロットから外す
        if (inFlightCsrfTokenPromise === requestPromise) {
            inFlightCsrfTokenPromise = null
        }
    }
}

// 403応答がCSRFトークン不一致エラーかを本文消費せずに判定
async function isInvalidCsrfResponse(response: Response): Promise<boolean> {
    // 403以外のステータスはCSRF不一致ではない
    if (response.status !== 403) {
        return false
    }

    try {
        // 呼び出し元のエラー読み取りを壊さないよう複製したレスポンスを読む
        const payload = await response.clone().json() as ApiErrorPayload

        return payload.error?.code === INVALID_CSRF_TOKEN_ERROR_CODE
    } catch {
        // JSONでない403はCSRFエラーとして再試行しない
        return false
    }
}

// Auth.jsの変更系APIで共通利用するCSRFトークンを取得
export async function fetchCsrfToken(): Promise<string> {
    const {token} = await resolveCsrfToken()

    return token
}

// キャッシュ済みCSRFトークンで変更APIを実行し、CSRF不一致の403時だけ1回再試行
export async function executeWithCsrfToken(
    execute: (csrfToken: string) => Promise<Response>,
    options: ExecuteWithCsrfTokenOptions = {},
): Promise<Response> {
    // 開始時点で既に中断されていればCSRF取得も行わず中断エラーを投げる
    if (options.signal?.aborted) {
        throw createAbortError(options.signal)
    }

    // 初回実行に使うCSRFトークンとキャッシュ由来フラグ
    const {token, fromCache} = await resolveCsrfToken()

    // CSRF取得待機中に中断されていれば本体リクエストを開始しない
    if (options.signal?.aborted) {
        throw createAbortError(options.signal)
    }

    // 初回のAPI応答
    const response = await execute(token)

    // CSRF不一致の403でなければ初回応答を呼び出し元へ返す
    if (!(await isInvalidCsrfResponse(response))) {
        return response
    }

    // 失敗に使ったトークンがまだキャッシュに残っている場合だけ破棄
    invalidateCachedCsrfToken(token)

    // 403判定待機中に中断されていればCSRFエラーではなく中断エラーを投げる
    if (options.signal?.aborted) {
        throw createAbortError(options.signal)
    }

    // キャッシュ経由でなければ再取得しても改善しないため初回応答を返す
    if (!fromCache) {
        return response
    }

    // 並行する再試行とPromiseを共有しつつ新しいCSRFトークンを取得
    const freshToken = await fetchCsrfToken()

    // 再取得待機中に中断されていれば再試行を開始しない
    if (options.signal?.aborted) {
        throw createAbortError(options.signal)
    }

    // 新しいトークンで1回だけ再実行した応答
    const retryResponse = await execute(freshToken)

    // 再試行後もCSRF不一致なら失敗トークンをキャッシュに残さない
    if (await isInvalidCsrfResponse(retryResponse)) {
        invalidateCachedCsrfToken(freshToken)
    }

    return retryResponse
}

// Auth.jsのプロバイダー指定ログインはCSRF付きPOSTで開始
export async function startGoogleLogin(callbackUrl: string): Promise<string> {
    // 認証状態が変わる操作のため既存キャッシュを破棄し、キャッシュへ書かずに取得
    clearCsrfTokenCache()

    try {
        const csrfToken = await requestFreshCsrfToken()
        // Googleログイン開始APIの応答
        const response = await fetch("/api/auth/signin/google", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/x-www-form-urlencoded",
                "X-Auth-Return-Redirect": "1",
            },
            body: new URLSearchParams({
                csrfToken,
                callbackUrl,
            }).toString(),
        })
        // Googleログイン開始APIのJSON本文
        const payload = await readJson(
            response,
            "Googleログインの開始に失敗しました",
        ) as AuthRedirectPayload

        // 遷移先URLが空・文字列以外ならログイン開始失敗
        if (typeof payload.url !== "string" || payload.url.length === 0) {
            throw createAuthApiError("Googleログインの開始に失敗しました")
        }

        return payload.url
    } finally {
        // 通信例外・失敗時も認証遷移前後のキャッシュを確実に破棄
        clearCsrfTokenCache()
    }
}

// CSRF検証付きログアウト
export async function logout(): Promise<void> {
    // Auth.jsのセッション終了はキャッシュへ書かずに最新トークンを取得し、完了後も破棄
    clearCsrfTokenCache()

    try {
        const csrfToken = await requestFreshCsrfToken()
        // ログアウトAPIの応答
        const response = await fetch("/api/auth/logout", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            // セッション削除後の遷移先をセッションAPIにして、画面遷移を発生させない
            body: new URLSearchParams({
                csrfToken,
                callbackUrl: "/api/auth/session",
            }).toString(),
        })

        // 成功応答以外はログアウト未完了としてエラーにする
        if (!response.ok) {
            throw createAuthApiError("ログアウトに失敗しました")
        }
    } finally {
        // 通信例外・失敗時もセッション終了前後のキャッシュを確実に破棄
        clearCsrfTokenCache()
    }
}

// CSRF検証付きで現在のユーザーと関連データを削除
export async function deleteAccount(): Promise<void> {
    // アカウント削除は破壊的操作のためキャッシュへ書かずに最新トークンを取得し、完了後も破棄
    clearCsrfTokenCache()

    try {
        const csrfToken = await requestFreshCsrfToken()
        // アカウント削除APIの応答
        const response = await fetch("/api/account", {
            method: "DELETE",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
            },
            body: JSON.stringify({csrfToken}),
        })

        // 失敗応答は共通のエラー読み取りで例外へ変換
        if (!response.ok) {
            await readJson(response, "アカウントの削除に失敗しました")
        }
    } finally {
        // 通信例外・失敗時もアカウント削除前後のキャッシュを確実に破棄
        clearCsrfTokenCache()
    }
}

// CSRF検証付きでログイン中のユーザーの表示名を変更し、保存された表示名を返す
export async function updateDisplayName(displayName: string): Promise<string> {
    // 表示名変更APIの応答（CSRF不一致403時のみトークン再取得して1回再試行）
    const response = await executeWithCsrfToken((csrfToken) =>
        fetch("/api/account", {
            method: "PATCH",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
            },
            body: JSON.stringify({csrfToken, displayName}),
        }),
    )
    // 表示名変更APIのJSON本文
    const payload = await readJson(
        response,
        "表示名の変更に失敗しました",
    ) as {displayName?: unknown}

    // サーバーが前後の空白を除いた値を返すため、画面にはその値を表示する
    if (typeof payload.displayName !== "string") {
        throw createAuthApiError("表示名の変更に失敗しました")
    }

    return payload.displayName
}
