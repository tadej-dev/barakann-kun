// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from "vitest"
import {cleanup, fireEvent, render, screen} from "@testing-library/react"

import {CandidatePartsSelectionDialog} from "@/components/simulator/candidate-parts/CandidatePartsSelectionDialog"
import type {Part} from "@/types/part"

// テストごとに描画したDOMを破棄
afterEach(cleanup)

// ダイアログ表示検証用のパーツ
const samplePart: Part = {
    id: 1,
    name: "Dura-Ace Groupset",
    brandName: "Shimano",
    categoryKey: "groupset",
    price: 450000,
    weight: 2400,
    blockedCategoryKeys: ["crankset"],
}

// パーツ置換・規格未確認の確認ダイアログの確定とキャンセル動作を保証
describe("CandidatePartsSelectionDialog", () => {
    // 確定ボタン押下時はonConfirmのみ実行され、onCancelが誤発火しないことを確認
    it("確定ボタンを押すとonConfirmのみ呼び出しonCancelは呼ばない", () => {
        const onConfirm = vi.fn() // 確定コールバック
        const onCancel = vi.fn() // キャンセルコールバック

        render(
            <CandidatePartsSelectionDialog
                selection={{
                    part: samplePart,
                    removedPartNames: ["クランクセット"],
                    unknownReasons: [],
                }}
                onConfirm={onConfirm}
                onCancel={onCancel}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: "置き換える"}))

        expect(onConfirm).toHaveBeenCalledTimes(1)
        expect(onCancel).not.toHaveBeenCalled()
    })

    // キャンセルボタン押下時はonCancelのみ実行されることを確認
    it("キャンセルボタンを押すとonCancelのみ呼び出す", () => {
        const onConfirm = vi.fn() // 確定コールバック
        const onCancel = vi.fn() // キャンセルコールバック

        render(
            <CandidatePartsSelectionDialog
                selection={{
                    part: samplePart,
                    removedPartNames: [],
                    unknownReasons: ["BB規格が未登録です"],
                }}
                onConfirm={onConfirm}
                onCancel={onCancel}
            />,
        )

        fireEvent.click(screen.getByRole("button", {name: "キャンセル"}))

        expect(onCancel).toHaveBeenCalled()
        expect(onConfirm).not.toHaveBeenCalled()
    })

    // 規格未確認パーツのみの確認では専用タイトル・理由一覧・選択ボタンを表示することを検証
    it("規格未確認パーツでは未確認タイトルと理由一覧を表示し選択するボタンで確定", () => {
        const onConfirm = vi.fn() // 確定コールバック
        const onCancel = vi.fn() // キャンセルコールバック
        const unknownReasons = [
            "BB規格が未登録です",
            "コラム径が未登録です",
        ] // 表示対象の未確認理由一覧

        render(
            <CandidatePartsSelectionDialog
                selection={{
                    part: samplePart,
                    removedPartNames: [],
                    unknownReasons,
                }}
                onConfirm={onConfirm}
                onCancel={onCancel}
            />,
        )

        screen.getByRole("heading", {name: "規格未確認のパーツを選択しますか？"})
        screen.getByText("次の規格を確認できないため、適合を保証できません。")
        expect(
            screen.getAllByRole("listitem").map((item) => item.textContent),
        ).toEqual(unknownReasons)

        fireEvent.click(screen.getByRole("button", {name: "選択する"}))

        expect(onConfirm).toHaveBeenCalledTimes(1)
        expect(onCancel).not.toHaveBeenCalled()
    })
})
