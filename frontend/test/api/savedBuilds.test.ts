import {afterEach, describe, expect, it, vi} from "vitest"

import {
    createSavedBuild,
    deleteSavedBuild,
    fetchSavedBuilds,
    renameSavedBuild,
    SavedBuildApiError,
    updateSavedBuild,
} from "@/api/savedBuilds"

// 保存構成APIの検証に使うテスト用の構成
const BUILD = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "通勤車",
    version: 1,
    createdAt: "2026-08-10T00:00:00.000Z",
    updatedAt: "2026-08-10T00:00:00.000Z",
    parts: [{
        slotKey: "frame",
        partId: 1,
        price: 100000,
        weight: 1000,
    }],
}

// 任意のJSONとステータスを返すテスト用レスポンス
function jsonResponse(value: unknown, status = 200) {
    return new Response(JSON.stringify(value), {
        status,
        headers: {"content-type": "application/json"},
    })
}

// CSRFトークンだけを返すテスト用レスポンス
function csrfResponse() {
    return jsonResponse({csrfToken: "csrf-token"})
}

// 追加構成APIのCRUD、CSRF・version送信、上限・不正レスポンスの扱いを確認
describe("savedBuilds API", () => {
    afterEach(() => vi.unstubAllGlobals())

    // 一覧取得は、保存構成をカードに描画できる形へ検証して返す
    it("保存構成一覧のレスポンスを検証して返す", async () => {
        // 構成一覧を返す取得処理のモック
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse([BUILD]))
        vi.stubGlobal("fetch", fetchMock)

        await expect(fetchSavedBuilds()).resolves.toEqual([BUILD])
        expect(fetchMock).toHaveBeenCalledWith(
            "/api/builds",
            expect.objectContaining({credentials: "same-origin"}),
        )
    })

    // 名前変更ではCSRFと取得時versionを送り、別端末の更新を検出できるようにする
    it("名称変更はPATCHでversionとCSRFトークンを送る", async () => {
        // 名前変更後の構成
        const renamed = {...BUILD, name: "レース用", version: 2}
        // CSRF取得と名前変更の応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(csrfResponse())
            .mockResolvedValueOnce(jsonResponse(renamed))
        vi.stubGlobal("fetch", fetchMock)

        await expect(renameSavedBuild(BUILD.id, 1, "レース用"))
            .resolves.toEqual(renamed)
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            `/api/builds/${BUILD.id}`,
            expect.objectContaining({
                method: "PATCH",
                body: JSON.stringify({
                    name: "レース用",
                    version: 1,
                    csrfToken: "csrf-token",
                }),
            }),
        )
    })

    // 1〜20件の構成一覧を受け付ける
    it("20件の構成一覧を受け付ける", async () => {
        // 上限件数まで埋めた構成一覧
        const builds = Array.from({length: 20}, (_, index) => ({
            ...BUILD,
            id: `1111111${index}-1111-4111-8111-11111111111${index % 10}`,
        }))
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(builds)))

        await expect(fetchSavedBuilds()).resolves.toHaveLength(20)
    })

    // 200 OKで非JSON本文が返ったときに日本語エラーへ変換することを確認
    it("200 OKで非JSONレスポンスが返ったら解釈エラーを投げる", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            new Response("<html>error</html>", {
                status: 200,
                headers: {"content-type": "text/html"},
            }),
        ))

        await expect(fetchSavedBuilds()).rejects.toThrow(
            "保存構成一覧のレスポンスを解釈できませんでした",
        )
    })

    // 連続する上書き・削除ではCSRFトークンをキャッシュ再利用しつつ、競合検知用versionを送る
    it("上書きと削除にも競合検知用versionを送り、CSRFトークンを再利用する", async () => {
        // 初回CSRF取得・上書き・削除の応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(csrfResponse())
            .mockResolvedValueOnce(jsonResponse({...BUILD, version: 2}))
            .mockResolvedValueOnce(new Response(null, {status: 204}))
        vi.stubGlobal("fetch", fetchMock)

        await updateSavedBuild(
            BUILD.id,
            BUILD.version,
            BUILD.name,
            [{slotKey: "frame", partId: 2}],
        )
        await deleteSavedBuild(BUILD.id, 2)

        expect(fetchMock).toHaveBeenCalledTimes(3)
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            `/api/builds/${BUILD.id}`,
            expect.objectContaining({
                method: "PUT",
                body: JSON.stringify({
                    name: BUILD.name,
                    version: BUILD.version,
                    parts: [{slotKey: "frame", partId: 2}],
                    csrfToken: "csrf-token",
                }),
            }),
        )
        expect(fetchMock).toHaveBeenNthCalledWith(
            3,
            `/api/builds/${BUILD.id}`,
            expect.objectContaining({
                method: "DELETE",
                body: JSON.stringify({
                    version: 2,
                    csrfToken: "csrf-token",
                }),
            }),
        )
    })

    // キャッシュ済みCSRFが403 INVALID_CSRF_TOKENとなった場合は再取得して1回だけ上書きを再試行
    it("上書きでキャッシュ済みCSRFが403不一致のときは再取得して再試行する", async () => {
        // 更新後の構成
        const updated = {...BUILD, version: 3}
        // 1回目更新でキャッシュ作成・2回目403・CSRF再取得・再試行成功のモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(csrfResponse())
            .mockResolvedValueOnce(jsonResponse({...BUILD, version: 2}))
            .mockResolvedValueOnce(jsonResponse({
                error: {
                    code: "INVALID_CSRF_TOKEN",
                    message: "不正なリクエストです",
                },
            }, 403))
            .mockResolvedValueOnce(jsonResponse({csrfToken: "fresh-csrf"}))
            .mockResolvedValueOnce(jsonResponse(updated))
        vi.stubGlobal("fetch", fetchMock)

        await updateSavedBuild(BUILD.id, 1, BUILD.name, [])
        await expect(
            updateSavedBuild(BUILD.id, 2, BUILD.name, []),
        ).resolves.toEqual(updated)
        expect(fetchMock).toHaveBeenCalledTimes(5)
        expect(fetchMock).toHaveBeenNthCalledWith(
            5,
            `/api/builds/${BUILD.id}`,
            expect.objectContaining({
                method: "PUT",
                body: JSON.stringify({
                    name: BUILD.name,
                    version: 2,
                    parts: [],
                    csrfToken: "fresh-csrf",
                }),
            }),
        )
    })

    // 上限超過などの業務エラーコードを、一般的なHTTPエラーと区別して返す
    it("APIエラーコードを画面側で判定できる形にする", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({
            error: {
                code: "SAVED_BUILD_LIMIT_EXCEEDED",
                message: "保存できる構成は20件までです",
            },
        }, 409)))

        await expect(fetchSavedBuilds()).rejects.toMatchObject({
            code: "SAVED_BUILD_LIMIT_EXCEEDED",
            message: "保存できる構成は20件までです",
        })
    })

    // 不正な重量を復元すると合計重量が壊れるため、一覧レスポンス全体を拒否
    it("不正な重量を含む保存構成レスポンスを拒否する", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse([{
            ...BUILD,
            parts: [{...BUILD.parts[0], weight: null}],
        }])))

        await expect(fetchSavedBuilds()).rejects.toThrow(
            "保存構成のパーツ情報を解釈できませんでした",
        )
    })

    // 新規作成のPOSTで名前・パーツ・CSRFトークンを送信し、検証済み構成を取得
    it("新規作成はPOSTで名前・パーツ・CSRFトークンを送り構成を返す", async () => {
        // 中断通知用のAbortController
        const controller = new AbortController()
        // CSRF取得と構成作成の応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(csrfResponse())
            .mockResolvedValueOnce(jsonResponse(BUILD, 201))
        vi.stubGlobal("fetch", fetchMock)

        // 送信するパーツ一覧
        const parts = [{slotKey: "frame", partId: 1}]

        await expect(
            createSavedBuild(BUILD.name, parts, controller.signal),
        ).resolves.toEqual(BUILD)

        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            "/api/builds",
            expect.objectContaining({
                method: "POST",
                credentials: "same-origin",
                signal: controller.signal,
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    name: BUILD.name,
                    parts,
                    csrfToken: "csrf-token",
                }),
            }),
        )
    })

    // 新規作成でキャッシュ済みCSRFが403不一致のときは再取得して1回再試行
    it("新規作成でキャッシュ済みCSRFが403不一致のときは再取得して再試行する", async () => {
        // 2回目に作成される構成
        const secondBuild = {
            ...BUILD,
            id: "22222222-2222-4222-8222-222222222222",
            name: "ロングライド用",
        }
        // 1回目作成でキャッシュ作成・2回目403・CSRF再取得・再試行成功のモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(csrfResponse())
            .mockResolvedValueOnce(jsonResponse(BUILD, 201))
            .mockResolvedValueOnce(jsonResponse({
                error: {
                    code: "INVALID_CSRF_TOKEN",
                    message: "不正なリクエストです",
                },
            }, 403))
            .mockResolvedValueOnce(jsonResponse({csrfToken: "fresh-csrf"}))
            .mockResolvedValueOnce(jsonResponse(secondBuild, 201))
        vi.stubGlobal("fetch", fetchMock)

        await createSavedBuild(BUILD.name, [{slotKey: "frame", partId: 1}])
        await expect(
            createSavedBuild(secondBuild.name, [{slotKey: "frame", partId: 2}]),
        ).resolves.toEqual(secondBuild)

        expect(fetchMock).toHaveBeenCalledTimes(5)
        expect(fetchMock).toHaveBeenNthCalledWith(
            5,
            "/api/builds",
            expect.objectContaining({
                method: "POST",
                body: JSON.stringify({
                    name: secondBuild.name,
                    parts: [{slotKey: "frame", partId: 2}],
                    csrfToken: "fresh-csrf",
                }),
            }),
        )
    })

    // 新規作成の409・400エラーはエラーコード・メッセージ・partIdsを保持して例外化
    it("新規作成の409・400エラーをコードとパーツID付きで例外化する", async () => {
        // 409上限超過と400不正パーツIDを順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(csrfResponse())
            .mockResolvedValueOnce(jsonResponse({
                error: {
                    code: "SAVED_BUILD_LIMIT_EXCEEDED",
                    message: "保存できる構成は20件までです",
                },
            }, 409))
            .mockResolvedValueOnce(jsonResponse({
                error: {
                    code: "INVALID_PART_IDS",
                    message: "存在しないパーツが含まれています",
                    partIds: [999],
                },
            }, 400))
        vi.stubGlobal("fetch", fetchMock)

        await expect(createSavedBuild("上限超過", [])).rejects.toMatchObject({
            name: "SavedBuildApiError",
            code: "SAVED_BUILD_LIMIT_EXCEEDED",
            message: "保存できる構成は20件までです",
            partIds: [],
        })

        // 400応答で返される例外の検証
        const invalidPartsError = await createSavedBuild(
            "不正パーツ",
            [{slotKey: "frame", partId: 999}],
        ).catch((error: unknown) => error)

        expect(invalidPartsError).toBeInstanceOf(SavedBuildApiError)
        expect(invalidPartsError).toMatchObject({
            code: "INVALID_PART_IDS",
            message: "存在しないパーツが含まれています",
            partIds: [999],
        })
    })

    // 新規作成の500非JSON応答は既定メッセージのSavedBuildApiErrorへ変換
    it("新規作成の500非JSON応答は既定メッセージで例外化する", async () => {
        // CSRF取得と500非JSON応答を順に返すモック
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(csrfResponse())
            .mockResolvedValueOnce(new Response("Internal Server Error", {
                status: 500,
                headers: {"content-type": "text/plain"},
            }))
        vi.stubGlobal("fetch", fetchMock)

        await expect(createSavedBuild("障害時", [])).rejects.toMatchObject({
            name: "SavedBuildApiError",
            code: null,
            message: "構成の保存に失敗しました",
            partIds: [],
        })
    })

    // 一覧件数・パーツ件数・ID長・日時長・構成名文字数の上限境界を検証
    it("レスポンス検証の上限ちょうどを受理し上限+1を拒否する", async () => {
        // 一覧20件は受理し21件は上限超過として拒否
        const maxBuilds = Array.from({length: 20}, (_, index) => ({
            ...BUILD,
            id: `build-${index}`,
        }))
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(maxBuilds)))
        await expect(fetchSavedBuilds()).resolves.toHaveLength(20)

        const overBuilds = [
            ...maxBuilds,
            {...BUILD, id: "build-20"},
        ]
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(overBuilds)))
        await expect(fetchSavedBuilds()).rejects.toThrow(SavedBuildApiError)

        // パーツ100件は受理し101件は拒否
        const maxParts = Array.from({length: 100}, (_, index) => ({
            slotKey: `slot_${index}`,
            partId: index + 1,
            price: 1000,
            weight: 100,
        }))
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, parts: maxParts}]),
        ))
        await expect(fetchSavedBuilds()).resolves.toHaveLength(1)

        const overParts = [
            ...maxParts,
            {slotKey: "slot_100", partId: 101, price: 1000, weight: 100},
        ]
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, parts: overParts}]),
        ))
        await expect(fetchSavedBuilds()).rejects.toThrow(SavedBuildApiError)

        // ID長200文字は受理し201文字は拒否
        const maxId = "a".repeat(200)
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, id: maxId}]),
        ))
        await expect(fetchSavedBuilds()).resolves.toHaveLength(1)

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, id: "a".repeat(201)}]),
        ))
        await expect(fetchSavedBuilds()).rejects.toThrow(SavedBuildApiError)

        // 日時長64文字は受理し65文字は拒否
        const maxTimestamp = "2026-08-10T00:00:00.000Z".padEnd(64, "0")
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, createdAt: maxTimestamp, updatedAt: maxTimestamp}]),
        ))
        await expect(fetchSavedBuilds()).resolves.toHaveLength(1)

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, createdAt: `${maxTimestamp}0`}]),
        ))
        await expect(fetchSavedBuilds()).rejects.toThrow(SavedBuildApiError)

        // 構成名はBMP・絵文字ともに50文字を受理し51文字を拒否
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, name: "あ".repeat(50)}]),
        ))
        await expect(fetchSavedBuilds()).resolves.toHaveLength(1)

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, name: "あ".repeat(51)}]),
        ))
        await expect(fetchSavedBuilds()).rejects.toThrow(SavedBuildApiError)

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, name: "🚲".repeat(50)}]),
        ))
        await expect(fetchSavedBuilds()).resolves.toHaveLength(1)

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            jsonResponse([{...BUILD, name: "🚲".repeat(51)}]),
        ))
        await expect(fetchSavedBuilds()).rejects.toThrow(SavedBuildApiError)
    })
})
