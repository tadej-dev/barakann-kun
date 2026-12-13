import {afterEach, describe, expect, it, vi} from "vitest"

import {
    fetchConfigOrder,
    saveConfigOrder,
} from "@/api/configOrder"

// 表示順APIの取得・保存と、重複した順序の拒否を確認
describe("configOrder API", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    // アカウントに保存されたキーの順番を、Sortableの初期値として返す
    it("ログインユーザーの構成表示順を取得する", async () => {
        // 保存済みの表示順を返す取得処理のモック
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({
            items: ["config:2", "config:1", "config:3", "config:4"],
        }), {
            headers: {"content-type": "application/json"},
        }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(fetchConfigOrder()).resolves.toEqual([
            "config:2",
            "config:1",
            "config:3",
            "config:4",
        ])
        expect(fetchMock).toHaveBeenCalledWith(
            "/api/config-order",
            expect.objectContaining({credentials: "same-origin"}),
        )
    })

    // 並び替えの保存ではCSRFトークンを先に取得し、同じ順序をPUT
    it("CSRFトークン付きで構成表示順を保存する", async () => {
        // CSRF取得と表示順保存の応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-token",
            }), {
                headers: {"content-type": "application/json"},
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                items: ["config:4", "config:2", "config:1", "config:3"],
            }), {
                headers: {"content-type": "application/json"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(saveConfigOrder([
            "config:4",
            "config:2",
            "config:1",
            "config:3",
        ])).resolves.toEqual([
            "config:4",
            "config:2",
            "config:1",
            "config:3",
        ])
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            "/api/config-order",
            expect.objectContaining({
                method: "PUT",
                body: JSON.stringify({
                    items: ["config:4", "config:2", "config:1", "config:3"],
                    csrfToken: "csrf-token",
                }),
            }),
        )
    })

    // 同じキーが複数ある順序は表示の不定化につながるため受け付けない
    it("重複した表示順レスポンスを拒否する", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
            items: ["config:1", "config:1", "config:3", "config:4"],
        }), {
            headers: {"content-type": "application/json"},
        })))

        await expect(fetchConfigOrder()).rejects.toThrow(
            "構成の並び順レスポンスを解釈できませんでした",
        )
    })

    // 200 OKで非JSON本文が返ったときに日本語エラーへ変換することを確認
    it("200 OKで非JSONレスポンスが返ったら解釈エラーを投げる", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => new Response("not-json", {
            status: 200,
            headers: {"content-type": "text/plain"},
        })))

        await expect(fetchConfigOrder()).rejects.toThrow(
            "構成表示順のレスポンスを解釈できませんでした",
        )
    })

    // 連続保存ではCSRFトークンを再利用し、403 CSRF不一致時だけ再取得して再試行
    it("連続保存でCSRFトークンを再利用し、403不一致時のみ再取得して再試行する", async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-1",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                items: ["config:1", "config:2"],
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                error: {
                    code: "INVALID_CSRF_TOKEN",
                    message: "不正なリクエストです",
                },
            }), {status: 403, headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                csrfToken: "csrf-2",
            }), {headers: {"content-type": "application/json"}}))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                items: ["config:2", "config:1"],
            }), {headers: {"content-type": "application/json"}}))
        vi.stubGlobal("fetch", fetchMock)

        await expect(saveConfigOrder(["config:1", "config:2"]))
            .resolves.toEqual(["config:1", "config:2"])
        await expect(saveConfigOrder(["config:2", "config:1"]))
            .resolves.toEqual(["config:2", "config:1"])
        expect(fetchMock).toHaveBeenCalledTimes(5)
        expect(fetchMock).toHaveBeenNthCalledWith(
            5,
            "/api/config-order",
            expect.objectContaining({
                method: "PUT",
                body: JSON.stringify({
                    items: ["config:2", "config:1"],
                    csrfToken: "csrf-2",
                }),
            }),
        )
    })
})
