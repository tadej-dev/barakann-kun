// @vitest-environment jsdom
import {afterEach, describe, expect, it} from "vitest"
import {cleanup, fireEvent, render, screen, within} from "@testing-library/react"

import {SummaryCards} from "@/components/simulator/SummaryCards"
import {lockDragAxis} from "@/features/simulator/dragAxis"
import type {TotalsBreakdown} from "@/features/simulator/partCompatibility"

// テストごとに描画したDOMを破棄し、次のテストへ持ち越さない
afterEach(cleanup)

// テスト用の合計内訳を作る
function createBreakdown(
    overrides: Partial<TotalsBreakdown> = {},
): TotalsBreakdown {
    return {
        totalPrice: 0,
        totalWeight: 0,
        basePrice: 0,
        baseWeight: 0,
        includedItems: [],
        setComponents: [],
        excludedItems: [],
        referencePrices: [],
        ...overrides,
    }
}

// 合計金額・完成重量・選択中構成名の表示を保証
describe("SummaryCards", () => {
    // 金額と重量は、どちらのカードの値か分かる形で桁区切り付きで表示
    it("金額と重量を桁区切り付きで表示する", () => {
        render(
            <SummaryCards
                totalsBreakdown={createBreakdown({
                    totalPrice: 1234567,
                    totalWeight: 7450,
                })}
                activeConfigName="構成1"
            />,
        )

        // 値は必ず該当するカードの中に出る（金額と重量の取り違えを検出する）
        expect(
            screen
                .getByText("合計金額")
                .closest('[data-slot="frame-panel"]')?.textContent,
        ).toContain("1,234,567")
        expect(
            screen
                .getByText("完成重量")
                .closest('[data-slot="frame-panel"]')?.textContent,
        ).toContain("7,450")
    })

    // 金額・重量がどの構成の値か分かるよう、構成名も並べる
    it("選択中の構成名を表示する", () => {
        render(
            <SummaryCards
                totalsBreakdown={createBreakdown()}
                activeConfigName="通勤用"
            />,
        )

        screen.getByText("通勤用")
    })

    // カード自体をボタンにせず、並べ替えはカード内のボタンだけで受ける
    it("カードをボタンにせず、カード内の並べ替えボタンで操作する", () => {
        const {container} = render(
            <SummaryCards
                totalsBreakdown={createBreakdown()}
                activeConfigName="構成1"
            />,
        )

        // 並べ替え対象の最初のカード（選択中の構成）
        const item = container.querySelector<HTMLElement>(
            '[data-slot="sortable-item"]',
        ) as HTMLElement

        expect(item.getAttribute("role")).toBeNull()
        expect(item.hasAttribute("tabindex")).toBe(false)
        expect(within(item).getAllByRole("button")).toHaveLength(1)
        within(item).getByRole("button", {
            name: "選択中の構成カードを移動",
        })
    })

    // 合計金額のⓘから遅延読み込みの内訳ダイアログを開ける
    it("ⓘから合計の内訳を開く", async () => {
        render(
            <SummaryCards
                totalsBreakdown={createBreakdown({
                    totalPrice: 1000,
                    totalWeight: 2000,
                    basePrice: 1000,
                    baseWeight: 2000,
                })}
                activeConfigName="構成1"
            />,
        )

        const infoButton = screen.getByRole("button", {
            name: "合計金額の内訳を表示",
        })

        expect(infoButton.getAttribute("aria-haspopup")).toBe("dialog")
        fireEvent.click(infoButton)

        await screen.findByText("合計金額の内訳")
        screen.getByText("パーツ本体")
    })

    // 負の重量が渡されても未計測表示となりバー幅が負値にならないことを確認
    it("負の重量でも未計測として扱いバー幅を0以上に保つ", () => {
        render(
            <SummaryCards
                totalsBreakdown={{
                    totalPrice: 0,
                    totalWeight: -100,
                    basePrice: 0,
                    baseWeight: -100,
                    includedItems: [],
                    setComponents: [],
                    excludedItems: [],
                    referencePrices: [],
                }}
                activeConfigName="構成1"
                selectedParts={{}}
                sectionMetrics={{
                    sectionWeights: {
                        frame_group: 0,
                        drivetrain_group: 0,
                        wheel_group: 0,
                        cockpit_group: 0,
                    },
                    filledSlots: 0,
                    totalSlots: 10,
                }}
            />,
        )

        screen.getByText("未計測")
        expect(screen.queryByText(/UCI 6\.8kg未満/)).toBeNull()
        const barTrack = screen.getByTitle("赤線はUCI最低重量規定 6.8kg")
        const barFill = barTrack.firstElementChild as HTMLElement | null
        expect(barFill?.style.width).toBe("0%")
    })

    // 3列表示は横方向、1列表示は縦方向にだけ動かす
    it("ドラッグの移動軸を固定する", () => {
        const transform = {x: 10, y: 20, scaleX: 1, scaleY: 1}

        expect(lockDragAxis(transform, true)).toEqual({
            x: 10,
            y: 0,
            scaleX: 1,
            scaleY: 1,
        })
        expect(lockDragAxis(transform, false)).toEqual({
            x: 0,
            y: 20,
            scaleX: 1,
            scaleY: 1,
        })
    })

    // UCI最低重量・レース帯・重量バー上限の境界値表示を検証
    it("UCI重量ステータスと重量バー幅の境界値を正しく表示する", () => {
        // 境界値ごとの期待ラベルとバー幅
        const cases = [
            {weight: 0, label: "未計測", barPercent: 0},
            {weight: 6799, label: "UCI 6.8kg未満 (-1g)", barPercent: 67.99},
            {weight: 6800, label: "軽量レース圏内", barPercent: 68},
            {weight: 7300, label: "軽量レース圏内", barPercent: 73},
            {weight: 7301, label: "オールラウンド重量", barPercent: 73.01},
            {weight: 10000, label: "オールラウンド重量", barPercent: 100},
            {weight: 10001, label: "オールラウンド重量", barPercent: 100},
        ]

        const {rerender} = render(
            <SummaryCards
                totalsBreakdown={createBreakdown({totalWeight: 0})}
                activeConfigName="境界確認"
            />,
        )

        for (const item of cases) {
            rerender(
                <SummaryCards
                    totalsBreakdown={createBreakdown({totalWeight: item.weight})}
                    activeConfigName="境界確認"
                />,
            )

            screen.getByText(item.label)
            const barTrack = screen.getByTitle("赤線はUCI最低重量規定 6.8kg")
            const barFill = barTrack.firstElementChild as HTMLElement | null
            expect(barFill?.style.width.endsWith("%")).toBe(true)
            expect(Number.parseFloat(barFill?.style.width ?? "")).toBeCloseTo(
                item.barPercent,
                5,
            )
        }
    })
})
