import {afterEach, describe, expect, it, vi} from "vitest"

import {fetchSavedBuilds} from "@/api/savedBuilds"
import fixture from "../fixtures/saved-build-list.json"

// 保存構成APIの応答形式をフロントのパーサが受け付けることを保証
describe("保存構成の契約テスト", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    // APIの応答形式をフロントのパーサが受け付け、値を変えずに返す
    it("共有フィクスチャをパースできる", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            new Response(JSON.stringify(fixture), {
                status: 200,
                headers: {"content-type": "application/json"},
            }),
        ))

        await expect(fetchSavedBuilds()).resolves.toEqual(fixture)
    })

    // 契約から外れた応答(必須項目の欠落)は拒否
    it("必須項目が欠けた応答を拒否する", async () => {
        // 必須項目を1つ削除した壊れた応答
        const broken = JSON.parse(JSON.stringify(fixture)) as {
            parts: {price: unknown}[]
        }[]
        delete (broken[0] as {version?: unknown}).version

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            new Response(JSON.stringify(broken), {
                status: 200,
                headers: {"content-type": "application/json"},
            }),
        ))

        await expect(fetchSavedBuilds()).rejects.toThrow()
    })

    // サロゲートペアを含む構成名で50文字を受理し51文字を拒否することを保証
    it("絵文字50文字の構成名を受理し51文字の構成名を拒否する", async () => {
        // 絵文字50文字の構成名を持つ応答
        const accepted = JSON.parse(JSON.stringify(fixture)) as {name: string}[]
        accepted[0]!.name = "🚲".repeat(50)

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            new Response(JSON.stringify(accepted), {
                status: 200,
                headers: {"content-type": "application/json"},
            }),
        ))

        await expect(fetchSavedBuilds()).resolves.toEqual(accepted)

        // 絵文字51文字の構成名を持つ応答
        const rejected = JSON.parse(JSON.stringify(fixture)) as {name: string}[]
        rejected[0]!.name = "🚲".repeat(51)

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
            new Response(JSON.stringify(rejected), {
                status: 200,
                headers: {"content-type": "application/json"},
            }),
        ))

        await expect(fetchSavedBuilds()).rejects.toThrow()
    })
})
