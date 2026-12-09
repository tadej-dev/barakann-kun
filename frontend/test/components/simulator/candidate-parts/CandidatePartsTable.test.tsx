// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, within} from "@testing-library/react"
import {afterEach, describe, expect, it, vi} from "vitest"

import {CandidatePartsTable} from "@/components/simulator/candidate-parts/CandidatePartsTable"
import type {PartSlot} from "@/features/simulator/partSlots"
import type {Category} from "@/types/category"
import type {Part} from "@/types/part"

// テスト後にDOMを初期化
afterEach(cleanup)

// テスト用のカテゴリー一覧
const CATEGORIES: Category[] = [
    {id: 1, key: "frame", displayName: "フレーム"},
    {id: 2, key: "bottom_bracket", displayName: "ボトムブラケット"},
    {id: 3, key: "tire", displayName: "タイヤ"},
    {id: 4, key: "seatpost", displayName: "シートポスト"},
    {id: 5, key: "saddle", displayName: "サドル"},
]

// テスト用の最小パーツを作成
function createPart(overrides: Partial<Part> & {id: number; categoryKey: string}): Part {
    return {
        id: overrides.id,
        name: overrides.name ?? `Part ${overrides.id}`,
        brandName: overrides.brandName ?? "TestBrand",
        categoryKey: overrides.categoryKey,
        weight: overrides.weight ?? 200,
        price: overrides.price ?? 10000,
        specifications: overrides.specifications ?? {},
        includedItems: overrides.includedItems ?? [],
        blockedCategoryKeys: overrides.blockedCategoryKeys ?? [],
    }
}

// 候補パーツ一覧パネルの読み込み・エラー・占有・互換表示・選択操作を検証
describe("CandidatePartsTable", () => {
    // 読み込み中とAPIエラー時の表示を検証
    it("読み込み中とAPI取得エラー時の案内を表示", () => {
        const slot: PartSlot = {
            key: "frame",
            categoryKey: "frame",
            position: "single",
        }
        const {rerender} = render(
            <CandidatePartsTable
                parts={[]}
                categories={CATEGORIES}
                activeSlot={slot}
                selectedParts={{}}
                isLoading={true}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={false}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        expect(screen.getByText("パーツを読み込んでいます...")).toBeTruthy()

        rerender(
            <CandidatePartsTable
                parts={[]}
                categories={CATEGORIES}
                activeSlot={slot}
                selectedParts={{}}
                isLoading={false}
                errorMessage="パーツの取得に失敗しました"
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={false}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        expect(screen.getByText("パーツの取得に失敗しました")).toBeTruthy()
    })

    // 占有カテゴリーの案内メッセージと解除ボタンの呼び出しを検証
    it("占有されている枠では案内と占有パーツ解除ボタンを表示", () => {
        const onRemoveBlockingParts = vi.fn()
        const slot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }

        render(
            <CandidatePartsTable
                parts={[]}
                categories={CATEGORIES}
                activeSlot={slot}
                selectedParts={{}}
                isLoading={false}
                errorMessage=""
                blockedMessage="コンポセットに含まれているため選択できません"
                blockingCategoryNames={["コンポセット"]}
                blockingPartNames={["Dura-Ace セット"]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={onRemoveBlockingParts}
            />,
        )

        expect(
            screen.getByText("コンポセットに含まれているため選択できません"),
        ).toBeTruthy()
        fireEvent.click(screen.getByRole("button", {name: /解除/}))
        expect(onRemoveBlockingParts).toHaveBeenCalledTimes(1)
    })

    // 互換バッジ表示・選択操作・前後一括選択を検証
    it("候補パーツの互換判定を表示し、選択および前後に選択でonSelectを呼ぶ", () => {
        const onSelect = vi.fn()
        const frame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {bb_standard: "bsa"},
        })
        const compatibleBb = createPart({
            id: 2,
            categoryKey: "bottom_bracket",
            name: "BSA BB",
            specifications: {bb_standard: "bsa"},
        })
        const incompatibleBb = createPart({
            id: 3,
            categoryKey: "bottom_bracket",
            name: "BB86 BB",
            specifications: {bb_standard: "bb86"},
        })
        const bbSlot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }

        const {rerender} = render(
            <CandidatePartsTable
                parts={[compatibleBb, incompatibleBb]}
                categories={CATEGORIES}
                activeSlot={bbSlot}
                selectedParts={{frame}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={onSelect}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        expect(screen.getByText("BSA BB")).toBeTruthy()
        expect(screen.getByText("BB86 BB")).toBeTruthy()
        // バッジとサマリー見出しの両方に状態名が出る
        expect(screen.getAllByText("互換").length).toBeGreaterThan(0)
        expect(screen.getAllByText("非互換").length).toBeGreaterThan(0)

        // 非互換候補を押下しても選択されない
        fireEvent.click(screen.getByText("BB86 BB"))
        expect(onSelect).not.toHaveBeenCalled()

        // 適合候補カードを押下して選択
        fireEvent.click(screen.getByText("BSA BB"))
        expect(onSelect).toHaveBeenCalledWith(compatibleBb, ["bottom_bracket"])

        // 前後スロットの「前後に選択」
        const tire = createPart({id: 10, categoryKey: "tire", name: "GP5000"})
        const wheel = createPart({id: 9, categoryKey: "wheel"})
        const tireSlot: PartSlot = {
            key: "tire:front",
            categoryKey: "tire",
            position: "front",
        }
        rerender(
            <CandidatePartsTable
                parts={[tire]}
                categories={CATEGORIES}
                activeSlot={tireSlot}
                selectedParts={{frame, wheel}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                slotPositionLabel="前輪"
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSlotChange={vi.fn()}
                onSelect={onSelect}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: "前後に選択"}))
        expect(onSelect).toHaveBeenCalledWith(tire, ["tire:front", "tire:rear"])
    })

    // サイズも規格も無い候補のサイズ欄に「-」を残さない
    it("サイズと規格が無い候補はサイズ欄に記号を表示しない", () => {
        const frame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {bb_standard: "bsa"},
        })
        const plainBb = createPart({
            id: 2,
            categoryKey: "bottom_bracket",
            name: "Plain BB",
        })
        const specBb = createPart({
            id: 3,
            categoryKey: "bottom_bracket",
            name: "BSA BB",
            specifications: {bb_standard: "bsa"},
        })
        const bbSlot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }

        render(
            <CandidatePartsTable
                parts={[plainBb, specBb]}
                categories={CATEGORIES}
                activeSlot={bbSlot}
                selectedParts={{frame}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        // 規格を持つ候補が並ぶため、サイズ欄自体は表示される
        expect(screen.getByText("サイズ・仕様・規格")).toBeTruthy()

        // サイズ欄を持つ候補カード
        const plainCard = screen
            .getByText("Plain BB")
            .closest('[data-slot="candidate-part-card"]') as HTMLElement

        // 未登録を示す記号を出さず、空欄のままにする
        expect(within(plainCard).queryByText("-")).toBeNull()

        // 規格だけを持つ候補も、サイズ欄には規格バッジだけを並べる
        const specCard = screen
            .getByText("BSA BB")
            .closest('[data-slot="candidate-part-card"]') as HTMLElement

        expect(within(specCard).queryByText("-")).toBeNull()
        expect(within(specCard).getAllByText(/BB規格/).length).toBeGreaterThan(0)
    })

    // 適合の内訳を「規格名: 値」の1件1行で表示する
    it("適合の内訳は候補側の値を1件1行で表示する", () => {
        const frame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {
                bb_standard: "bsa",
                bb_shell_width_mm: "68",
            },
        })
        const bb = createPart({
            id: 2,
            categoryKey: "bottom_bracket",
            name: "BSA BB",
            specifications: {
                bb_standard: "bsa",
                bb_shell_width_mm: "68",
            },
        })
        const bbSlot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }

        const {container} = render(
            <CandidatePartsTable
                parts={[bb]}
                categories={CATEGORIES}
                activeSlot={bbSlot}
                selectedParts={{frame}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        // 適合の内訳1件分
        const summaryItems = Array.from(
            container.querySelectorAll(
                '[data-slot="compatibility-summary-item"]',
            ),
        )

        // 内訳はカード全幅の行に出す（選択ボタンの内側に置かない）
        const summary = container.querySelector(
            '[data-slot="compatibility-summary"]',
        )
        expect(summary?.className).toContain("col-span-12")
        expect(summary?.closest("button")).toBeNull()
        // カードの直下に置き、全幅の2段目として表示する
        expect(
            summary?.parentElement?.getAttribute("data-slot"),
        ).toBe("candidate-part-card")
        expect(summary?.parentElement?.className).toContain("grid-cols-12")

        // 見出しは項目の上に別要素で出す（行の先頭がラベル）
        const compatibleLine = container.querySelector(
            '[data-slot="compatibility-summary-line"]',
        )
        expect(
            compatibleLine?.firstElementChild?.getAttribute("data-slot"),
        ).toBe("compatibility-summary-label")
        expect(
            compatibleLine?.querySelector(
                '[data-slot="compatibility-summary-label"]',
            )?.textContent,
        ).toBe("互換")
        expect(summaryItems.map((item) => item.textContent)).toEqual([
            "BB規格: BSA（ねじ切り）",
            "BBシェル幅: 68mm",
        ])
        // 各項目を折り返しできるバッジで表示する
        for (const item of summaryItems) {
            expect(item.className).toContain("rounded-full")
            expect(item.className).toContain("whitespace-normal")
        }
    })

    // 非互換の理由と相手パーツも1件1行で表示する
    it("非互換の理由と相手パーツを1件1行で表示する", () => {
        const frame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {seatpost_diameter_mm: "27.2"},
        })
        const saddle = createPart({
            id: 2,
            categoryKey: "saddle",
            specifications: {saddle_rail: "carbon_7x9"},
        })
        const seatpost = createPart({
            id: 3,
            categoryKey: "seatpost",
            name: "Seatpost",
            specifications: {
                seatpost_diameter_mm: "31.6",
                saddle_rail: "alloy_7mm",
            },
        })
        const seatpostSlot: PartSlot = {
            key: "seatpost",
            categoryKey: "seatpost",
            position: "single",
        }

        const {container} = render(
            <CandidatePartsTable
                parts={[seatpost]}
                categories={CATEGORIES}
                activeSlot={seatpostSlot}
                selectedParts={{frame, saddle}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        // 非互換の内訳1件分
        const summaryItems = Array.from(
            container.querySelectorAll(
                '[data-slot="compatibility-summary-item"]',
            ),
        )

        // 見出しは項目の上に別要素で出す（行の先頭がラベル）
        const incompatibleLine = container.querySelector(
            '[data-slot="compatibility-summary-line"]',
        )
        expect(
            incompatibleLine?.firstElementChild?.getAttribute("data-slot"),
        ).toBe("compatibility-summary-label")
        expect(
            incompatibleLine?.querySelector(
                '[data-slot="compatibility-summary-label"]',
            )?.textContent,
        ).toBe("非互換")
        expect(summaryItems.map((item) => item.textContent)).toEqual([
            "シートポスト径（フレーム：31.6mm／27.2mm）",
            "サドルレール（サドル：アロイ 7mm／カーボン 7×9mm）",
        ])
        // 各項目を折り返しできるバッジで表示する
        for (const item of summaryItems) {
            expect(item.className).toContain("rounded-full")
            expect(item.className).toContain("whitespace-normal")
        }
    })

    // 表示モードの選択肢をすべて表示と適合のみの2件だけにする
    it("表示モードの選択肢をすべてと適合のみの2件だけにする", () => {
        const frame = createPart({
            id: 1,
            categoryKey: "frame",
            specifications: {bb_standard: "bsa"},
        })
        const compatibleBb = createPart({
            id: 2,
            categoryKey: "bottom_bracket",
            name: "BSA BB",
            specifications: {bb_standard: "bsa"},
        })
        const bbSlot: PartSlot = {
            key: "bottom_bracket",
            categoryKey: "bottom_bracket",
            position: "single",
        }

        render(
            <CandidatePartsTable
                parts={[compatibleBb]}
                categories={CATEGORIES}
                activeSlot={bbSlot}
                selectedParts={{frame}}
                isLoading={false}
                errorMessage=""
                blockingCategoryNames={[]}
                blockingPartNames={[]}
                frameSelected={true}
                onSelectFrame={vi.fn()}
                onSelect={vi.fn()}
                onRemoveBlockingParts={vi.fn()}
            />,
        )

        // 表示モード切替チップ
        expect(screen.getByRole("button", {name: "すべて"})).toBeTruthy()
        expect(screen.getByRole("button", {name: "適合のみ"})).toBeTruthy()
        expect(screen.queryByText("非互換を除外")).toBeNull()
    })

    // ホイール未選択ではタイヤ候補を選べないことを検証
    it("ホイール未選択ではタイヤの候補カードを選択不可にする", () => {
        const onSelect = vi.fn()
        const frame = createPart({id: 1, categoryKey: "frame"})
        const wheel = createPart({id: 9, categoryKey: "wheel"})
        const tire = createPart({id: 10, categoryKey: "tire", name: "GP5000"})
        const tireSlot: PartSlot = {
            key: "tire:front",
            categoryKey: "tire",
            position: "front",
        }

        // 選択済みパーツを差し替えて候補表を描画
        function renderTable(selectedParts: Record<string, Part>) {
            return (
                <CandidatePartsTable
                    parts={[tire]}
                    categories={CATEGORIES}
                    activeSlot={tireSlot}
                    selectedParts={selectedParts}
                    isLoading={false}
                    errorMessage=""
                    blockingCategoryNames={[]}
                    blockingPartNames={[]}
                    slotPositionLabel="前輪"
                    frameSelected={true}
                    onSelectFrame={vi.fn()}
                    onSlotChange={vi.fn()}
                    onSelect={onSelect}
                    onRemoveBlockingParts={vi.fn()}
                />
            )
        }

        const {container, rerender} = render(renderTable({frame}))
        // タイヤ候補カードの選択ボタン
        const blockedButton = container.querySelector(
            '[data-slot="candidate-part-card"] button[aria-pressed]',
        ) as HTMLButtonElement
        // タイヤ候補カード
        const blockedCard = blockedButton.closest(
            '[data-slot="candidate-part-card"]',
        )

        expect(blockedCard?.getAttribute("data-disabled")).toBe("true")
        expect(blockedButton.disabled).toBe(true)
        fireEvent.click(blockedButton)
        expect(onSelect).not.toHaveBeenCalled()

        // 前提が無いときは「前後に選択」も押せない
        const blockedSelectBoth = screen.getByRole("button", {name: "前後に選択"})
        expect((blockedSelectBoth as HTMLButtonElement).disabled).toBe(true)

        // ホイールを選択すると同じタイヤ候補を選べる
        rerender(renderTable({frame, wheel}))
        const enabledButton = container.querySelector(
            '[data-slot="candidate-part-card"] button[aria-pressed]',
        ) as HTMLButtonElement

        expect(enabledButton.disabled).toBe(false)
        fireEvent.click(enabledButton)
        expect(onSelect).toHaveBeenCalledWith(tire, ["tire:front"])
    })

    // チューブは同じ位置のタイヤが選択済みのときだけ選べることを検証
    it("同位置のタイヤ未選択ではチューブの候補カードを選択不可にする", () => {
        const onSelect = vi.fn()
        const frame = createPart({id: 1, categoryKey: "frame"})
        const wheel = createPart({id: 9, categoryKey: "wheel"})
        const frontTire = createPart({
            id: 11,
            categoryKey: "tire",
            specifications: {wheel_diameter: "700C", tire_width_mm: "28"},
        })
        const rearTire = createPart({
            id: 12,
            categoryKey: "tire",
            specifications: {wheel_diameter: "700C", tire_width_mm: "28"},
        })
        const tube = createPart({
            id: 20,
            categoryKey: "inner_tube",
            name: "Tube",
            specifications: {
                wheel_diameter: "700C",
                min_tire_width_mm: "25",
                max_tire_width_mm: "32",
            },
        })
        const tubeSlot: PartSlot = {
            key: "inner_tube:front",
            categoryKey: "inner_tube",
            position: "front",
        }

        // 選択済みパーツを差し替えて候補表を描画
        function renderTable(selectedParts: Record<string, Part>) {
            return (
                <CandidatePartsTable
                    parts={[tube]}
                    categories={CATEGORIES}
                    activeSlot={tubeSlot}
                    selectedParts={selectedParts}
                    isLoading={false}
                    errorMessage=""
                    blockingCategoryNames={[]}
                    blockingPartNames={[]}
                    slotPositionLabel="前輪"
                    frameSelected={true}
                    onSelectFrame={vi.fn()}
                    onSlotChange={vi.fn()}
                    onSelect={onSelect}
                    onRemoveBlockingParts={vi.fn()}
                />
            )
        }

        // 後輪タイヤだけ選択済みなら前輪チューブは選択不可
        const {container, rerender} = render(renderTable({
            frame,
            wheel,
            "tire:rear": rearTire,
        }))
        const blockedButton = container.querySelector(
            '[data-slot="candidate-part-card"] button[aria-pressed]',
        ) as HTMLButtonElement

        expect(blockedButton.disabled).toBe(true)
        fireEvent.click(blockedButton)
        expect(onSelect).not.toHaveBeenCalled()

        // 前輪タイヤだけ選択した状態では、前輪チューブは選べるが前後まとめては選べない
        rerender(renderTable({
            frame,
            wheel,
            "tire:front": frontTire,
        }))
        const frontOnlyButton = container.querySelector(
            '[data-slot="candidate-part-card"] button[aria-pressed]',
        ) as HTMLButtonElement
        const pairButton = screen.getByRole("button", {name: "前後に選択"})

        expect(frontOnlyButton.disabled).toBe(false)
        // 後輪タイヤの前提が欠けるため、前後まとめての選択は無効
        expect((pairButton as HTMLButtonElement).disabled).toBe(true)

        // 前輪タイヤも選択済みならチューブを選べる
        rerender(renderTable({
            frame,
            wheel,
            "tire:front": frontTire,
            "tire:rear": rearTire,
        }))
        const enabledButton = container.querySelector(
            '[data-slot="candidate-part-card"] button[aria-pressed]',
        ) as HTMLButtonElement

        expect(enabledButton.disabled).toBe(false)
        fireEvent.click(enabledButton)
        expect(onSelect).toHaveBeenCalledWith(tube, ["inner_tube:front"])
    })
})
