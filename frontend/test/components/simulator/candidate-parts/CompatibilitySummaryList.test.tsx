// @vitest-environment jsdom
import {cleanup, render} from "@testing-library/react"
import {afterEach, describe, expect, it} from "vitest"

import {CompatibilitySummaryList} from "@/components/simulator/candidate-parts/CompatibilitySummaryList"

// テスト後にDOMを初期化
afterEach(cleanup)

// 適合判定の内訳表示
describe("CompatibilitySummaryList", () => {
    // 内訳が無いときは理由だけを並べる
    it("内訳が無ければ理由を1件1行で表示する", () => {
        const {container} = render(
            <CompatibilitySummaryList
                lines={[]}
                reasons={["前輪専用の製品です", "後輪には使えません"]}
            />,
        )

        // 見出しは出さず、理由を1件1行で表示する
        expect(
            container.querySelector(
                '[data-slot="compatibility-summary-label"]',
            ),
        ).toBeNull()
        const items = container.querySelectorAll(
            '[data-slot="compatibility-summary-item"]',
        )
        // 理由2件がそれぞれの行になる
        expect(items).toHaveLength(2)
        // 理由はバッジにせず、文字の行で表示する
        expect(items[0]?.className).not.toContain("rounded-full")
        expect(Array.from(items).map((item) => item.textContent)).toEqual([
            "前輪専用の製品です",
            "後輪には使えません",
        ])
    })

    // 見出しは項目の上、項目は縦に並べる
    it("見出しの下に内訳を縦に並べる", () => {
        const {container} = render(
            <CompatibilitySummaryList
                lines={[{
                    status: "incompatible",
                    label: "非互換",
                    items: [
                        {text: "シートポスト径（フレーム：31.6mm／27.2mm）", title: ""},
                        {text: "サドルレール（サドル：アロイ7mm／カーボン7×9mm）", title: ""},
                    ],
                }]}
                reasons={[]}
            />,
        )

        const line = container.querySelector(
            '[data-slot="compatibility-summary-line"]',
        )
        // 行の先頭が状態の見出し
        expect(
            line?.firstElementChild?.getAttribute("data-slot"),
        ).toBe("compatibility-summary-label")
        // 内訳は行の中で縦に積む
        expect(line?.className).toContain("flex-col")
        const items = line?.querySelectorAll(
            '[data-slot="compatibility-summary-item"]',
        )
        // 内訳は折り返しできる枠線のバッジで表示する
        expect(items).toHaveLength(2)
        expect(items?.[0]?.className.split(" ")).toEqual(
            expect.arrayContaining([
                "rounded-full",
                "border-border",
                "h-auto",
                "max-w-full",
                "whitespace-normal",
                "static",
                "[overflow-wrap:anywhere]",
            ]),
        )
        // カード全面のクリックを妨げないよう、位置指定は外す
        expect(items?.[0]?.classList.contains("relative")).toBe(false)
        // 空白の無い長い語も折り返すため、break-word 指定は使わない
        expect(items?.[0]?.className).not.toContain("break-words")
    })

    // 互換と非互換が両方あるときは、左から互換・非互換・その他の順に並べる
    it("互換と非互換が両方あるときは左から互換・非互換・その他の列に並べる", () => {
        const {container} = render(
            <CompatibilitySummaryList
                lines={[
                    {
                        status: "incompatible",
                        label: "非互換",
                        items: [{text: "シートポスト径", title: ""}],
                    },
                    {
                        status: "unknown",
                        label: "未確認",
                        items: [{text: "BB規格", title: ""}],
                    },
                    {
                        status: "advisory",
                        label: "推奨外",
                        items: [{text: "タイヤ幅", title: ""}],
                    },
                    {
                        status: "compatible",
                        label: "互換",
                        items: [{text: "ホイール径", title: ""}],
                    },
                ]}
                reasons={[]}
            />,
        )

        const summary = container.querySelector(
            '[data-slot="compatibility-summary"]',
        )
        // グリッドにして、md以上で3列、狭い画面で1列にする
        expect(summary?.classList.contains("grid")).toBe(true)
        expect(summary?.classList.contains("grid-cols-1")).toBe(true)
        expect(summary?.classList.contains("md:grid-cols-3")).toBe(true)

        const columns = container.querySelectorAll(
            '[data-slot="compatibility-summary-column"]',
        )
        // 未確認・推奨外も含めて3列になる
        expect(columns).toHaveLength(3)
        // 列ごとに互換／非互換／未確認・推奨外へ分かれる
        expect(
            Array.from(columns).map((column) =>
                Array.from(
                    column.querySelectorAll(
                        '[data-slot="compatibility-summary-label"]',
                    ),
                ).map((label) => label.textContent),
            ),
        ).toEqual([["互換"], ["非互換"], ["未確認", "推奨外"]])
        // 横並びでも各列に内訳を表示する
        expect(
            Array.from(columns).map((column) =>
                column.querySelectorAll(
                    '[data-slot="compatibility-summary-item"]',
                ).length,
            ),
        ).toEqual([1, 1, 2])
    })

    // 状態の見出しはカード上部と同じ配色のバッジで表示する
    it("状態の見出しを状態色のバッジで表示する", () => {
        const {container} = render(
            <CompatibilitySummaryList
                lines={[
                    {
                        status: "incompatible",
                        label: "非互換",
                        items: [],
                    },
                    {
                        status: "unknown",
                        label: "未確認",
                        items: [],
                    },
                    {
                        status: "advisory",
                        label: "推奨外",
                        items: [],
                    },
                    {
                        status: "compatible",
                        label: "互換",
                        items: [],
                    },
                ]}
                reasons={[]}
            />,
        )

        // 列に並ぶ見出しは互換・非互換・未確認・推奨外の順
        const labels = Array.from(
            container.querySelectorAll(
                '[data-slot="compatibility-summary-label"]',
            ),
        )
        // 状態ごとのバッジ配色（互換は緑、非互換は赤、未確認・推奨外は黄）
        expect(labels.map((label) => label.className)).toEqual([
            expect.stringContaining("bg-success/10"),
            expect.stringContaining("bg-destructive/10"),
            expect.stringContaining("bg-warning/10"),
            expect.stringContaining("bg-warning/10"),
        ])
        // 角丸のバッジとして表示する
        for (const label of labels) {
            expect(label.className).toContain("rounded-full")
            // カード全面のクリックを妨げないよう、位置指定は外す
            expect(label.classList.contains("relative")).toBe(false)
        }
    })

    // 互換と非互換だけなら2列に並べる
    it("互換と非互換だけなら2列に並べる", () => {
        const {container} = render(
            <CompatibilitySummaryList
                lines={[
                    {
                        status: "incompatible",
                        label: "非互換",
                        items: [{text: "シートポスト径", title: ""}],
                    },
                    {
                        status: "compatible",
                        label: "互換",
                        items: [{text: "ホイール径", title: ""}],
                    },
                ]}
                reasons={[]}
            />,
        )

        const summary = container.querySelector(
            '[data-slot="compatibility-summary"]',
        )
        // グリッドにして、md以上で2列にする
        expect(summary?.classList.contains("grid")).toBe(true)
        expect(summary?.classList.contains("grid-cols-1")).toBe(true)
        expect(summary?.classList.contains("md:grid-cols-2")).toBe(true)

        const columns = container.querySelectorAll(
            '[data-slot="compatibility-summary-column"]',
        )
        // 互換・非互換の2列になる
        expect(columns).toHaveLength(2)
        // 左から互換・非互換の順
        expect(
            Array.from(columns).map(
                (column) =>
                    column.querySelector(
                        '[data-slot="compatibility-summary-label"]',
                    )?.textContent,
            ),
        ).toEqual(["互換", "非互換"])
    })

    // 非互換だけで互換が無いときは列に分けず縦に並べる
    it("非互換だけで互換が無いときは列に分けない", () => {
        const {container} = render(
            <CompatibilitySummaryList
                lines={[
                    {
                        status: "incompatible",
                        label: "非互換",
                        items: [{text: "シートポスト径", title: ""}],
                    },
                    {
                        status: "unknown",
                        label: "未確認",
                        items: [{text: "BB規格", title: ""}],
                    },
                ]}
                reasons={[]}
            />,
        )

        const summary = container.querySelector(
            '[data-slot="compatibility-summary"]',
        )
        // グリッドにはせず、列の見出しも作らない
        expect(summary?.classList.contains("grid")).toBe(false)
        expect(summary?.classList.contains("md:grid-cols-2")).toBe(false)
        expect(summary?.classList.contains("md:grid-cols-3")).toBe(false)
        expect(
            container.querySelectorAll(
                '[data-slot="compatibility-summary-column"]',
            ),
        ).toHaveLength(0)
        // 見出しと内訳の行が入力順に並ぶ
        expect(
            Array.from(
                container.querySelectorAll(
                    '[data-slot="compatibility-summary-label"]',
                ),
            ).map((label) => label.textContent),
        ).toEqual(["非互換", "未確認"])
    })

    // 互換だけで非互換が無いときは列に分けず縦に並べる
    it("互換だけで非互換が無いときは列に分けない", () => {
        const {container} = render(
            <CompatibilitySummaryList
                lines={[
                    {
                        status: "compatible",
                        label: "互換",
                        items: [{text: "ホイール径", title: ""}],
                    },
                    {
                        status: "unknown",
                        label: "未確認",
                        items: [{text: "BB規格", title: ""}],
                    },
                ]}
                reasons={[]}
            />,
        )

        // 互換だけでは横並びにならない
        expect(
            container.querySelectorAll(
                '[data-slot="compatibility-summary-column"]',
            ),
        ).toHaveLength(0)
        // 見出しと内訳の行が入力順に並ぶ
        expect(
            Array.from(
                container.querySelectorAll(
                    '[data-slot="compatibility-summary-label"]',
                ),
            ).map((label) => label.textContent),
        ).toEqual(["互換", "未確認"])
    })
})
