import type {Modifier} from "@dnd-kit/core"
import NumberFlow from "@number-flow/react"
import {GripVertical, Info} from "lucide-react"
import {lazy, Suspense, useMemo, useState} from "react"

import {ChunkErrorBoundary} from "@/components/common/ChunkErrorBoundary"
import {Badge} from "@/components/reui/badge"
import {Frame, FramePanel} from "@/components/reui/frame"
import {
    Sortable,
    SortableItem,
    SortableItemHandle,
} from "@/components/reui/sortable"
import type {TotalsBreakdownMetric} from "@/components/simulator/TotalsBreakdownDialog"
import {Button} from "@/components/ui/button"
import {
    Progress,
    ProgressLabel,
    ProgressValue,
} from "@/components/ui/progress"
import {Tooltip, TooltipContent, TooltipTrigger} from "@/components/ui/tooltip"
import {
    BUILD_SECTION_DEFINITIONS,
    formatGrams,
    type BuildSectionMetrics,
} from "@/features/simulator/buildSections"
import {lockDragAxis} from "@/features/simulator/dragAxis"
import {
    getFrameCockpitBadge,
    getSpecificationValueLabel,
    type TotalsBreakdown,
} from "@/features/simulator/partCompatibility"
import {getPartDisplayName} from "@/features/simulator/partDisplay"
import type {SelectedParts} from "@/features/simulator/simulatorTypes"
import {cn} from "@/lib/utils"

// 内訳ダイアログは開かれたときだけ読み込んで初期バンドルを軽量化
const TotalsBreakdownDialog = lazy(() =>
    import("@/components/simulator/TotalsBreakdownDialog").then((module) => ({
        default: module.TotalsBreakdownDialog,
    })))

// サマリーカード3枚の並び替え識別子（構成名・完成重量・合計金額）
type SummaryCardId = "config" | "weight" | "price"

// サマリーコンポーネントのプロパティ
type SummaryCardsProps = {
    totalsBreakdown: TotalsBreakdown // 合計金額・完成重量と内訳
    activeConfigName: string // 選択中の構成名
    selectedParts?: SelectedParts // 選択中の構成パーツ
    sectionMetrics?: BuildSectionMetrics // 部位別重量とスロット完了数
    onSelectFrame?: () => void // フレーム選択枠へ移動する処理
}

// 初期カード表示順
const INITIAL_CARD_ORDER: SummaryCardId[] = ["config", "weight", "price"]

// 部位集計が省略された場合の既定値
const EMPTY_SECTION_METRICS: BuildSectionMetrics = {
    sectionWeights: {
        frame_group: 0,
        drivetrain_group: 0,
        wheel_group: 0,
        cockpit_group: 0,
    },
    filledSlots: 0,
    totalSlots: 0,
}

// UCI最低重量規定の基準値(g)
const UCI_MIN_WEIGHT_GRAMS = 6800

// 部位別重量バーの最大表示スケール(g)
const WEIGHT_BAR_MAX_GRAMS = 10000

// ドラッグ中にポータル描画されたカードでも崩れない純白カードの共通スタイル
const SUMMARY_PANEL_CLASS =
    "flex h-full flex-col justify-between gap-4 rounded-xl border border-border bg-card px-5 py-4 text-card-foreground shadow-xs"

// ワイド幅では横方向、狭い幅では縦方向にカード移動を制限
const axisLockModifier: Modifier = ({transform}) => {
    // 3列表示かどうか（テスト環境ではmatchMediaが無いため縦扱い）
    const isWide =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(min-width: 1024px)").matches

    return lockDragAxis(transform, isWide)
}

// 選択中の構成・完成重量・合計金額のReUIサマリーカード群
export function SummaryCards({
    totalsBreakdown,
    activeConfigName,
    selectedParts = {},
    sectionMetrics = EMPTY_SECTION_METRICS,
    onSelectFrame,
}: SummaryCardsProps) {
    const [cardOrder, setCardOrder] =
        useState<SummaryCardId[]>(INITIAL_CARD_ORDER) // カードの表示順
    const [isBreakdownOpen, setIsBreakdownOpen] = useState(false) // 内訳ダイアログの開閉状態
    const [breakdownMetric, setBreakdownMetric] =
        useState<TotalsBreakdownMetric>("weight") // 内訳ダイアログの表示対象

    const selectedFrame = selectedParts.frame // 基準フレーム
    const frameCockpitBadge = selectedFrame
        ? getFrameCockpitBadge(selectedFrame)
        : null // フレームのコックピット状態バッジ
    const totalPrice = totalsBreakdown.totalPrice // 合計金額(円)
    const totalWeight = totalsBreakdown.totalWeight // 完成重量(g)
    const remainingSlots =
        sectionMetrics.totalSlots - sectionMetrics.filledSlots // 未選択のスロット件数
    const completionPercent =
        sectionMetrics.totalSlots > 0
            ? Math.round(
                  (sectionMetrics.filledSlots / sectionMetrics.totalSlots) * 100,
              )
            : 0 // 構成完了率(0〜100%)
    const totalWeightBarPercent = Math.min(
        100,
        Math.max(0, (totalWeight / WEIGHT_BAR_MAX_GRAMS) * 100),
    ) // 部位別重量バーの全体幅(0〜100%)

    // 基準フレームから抽出した主要規格チップ一覧
    const frameSpecBadges = useMemo(() => {
        // フレーム未選択時は規格チップを出さない
        if (!selectedFrame) {
            return []
        }

        const specs = selectedFrame.specifications ?? {}
        const result: {key: string; label: string}[] = []

        // BB規格が登録されていれば表示
        if (specs.bb_standard) {
            result.push({
                key: "bb_standard",
                label: `BB: ${getSpecificationValueLabel("bb_standard", specs.bb_standard)}`,
            })
        }

        // ブレーキ台座規格が登録されていれば表示
        if (specs.brake_mount) {
            result.push({
                key: "brake_mount",
                label: getSpecificationValueLabel(
                    "brake_mount",
                    specs.brake_mount,
                ),
            })
        }

        // 最大タイヤ幅が登録されていれば表示
        if (specs.max_tire_width_mm) {
            result.push({
                key: "max_tire_width_mm",
                label: `最大タイヤ ${specs.max_tire_width_mm}mm`,
            })
        }

        return result
    }, [selectedFrame])

    // UCI 6.8kg基準に対する重量ステータス表示
    const uciStatus = useMemo(() => {
        // 重量が0g以下の未構成状態
        if (totalWeight <= 0) {
            return {label: "未計測", variant: "secondary" as const}
        }

        // UCI最低重量6.8kg未満の超軽量構成
        if (totalWeight < UCI_MIN_WEIGHT_GRAMS) {
            // UCI基準との差分(g)
            const diff = UCI_MIN_WEIGHT_GRAMS - totalWeight

            return {
                label: `UCI 6.8kg未満 (-${diff}g)`,
                variant: "warning-light" as const,
            }
        }

        // 7.3kg以下の軽量レース帯
        if (totalWeight <= 7300) {
            return {label: "軽量レース圏内", variant: "success-light" as const}
        }

        return {label: "オールラウンド重量", variant: "secondary" as const}
    }, [totalWeight])

    // 指定指標で内訳ダイアログを開く
    function openBreakdown(metric: TotalsBreakdownMetric) {
        setBreakdownMetric(metric)
        setIsBreakdownOpen(true)
    }

    // 3枚のサマリーカードを描画
    function renderCard(cardId: SummaryCardId) {
        // 選択中の構成名と基準フレーム規格のカード
        if (cardId === "config") {
            return (
                <SortableItem key={cardId} value={cardId} className="h-full">
                    <FramePanel className={SUMMARY_PANEL_CLASS}>
                        <div>
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <span className="size-2 rounded-full bg-blue-600" />
                                    <span className="text-sm font-bold text-muted-foreground">
                                        選択中の構成
                                    </span>
                                </div>
                                <SortableItemHandle
                                    render={
                                        <button
                                            type="button"
                                            aria-label="選択中の構成カードを移動"
                                        />
                                    }
                                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                >
                                    <GripVertical className="size-4" />
                                </SortableItemHandle>
                            </div>

                            <h1
                                className="mt-2 line-clamp-2 text-2xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere]"
                                title={activeConfigName}
                            >
                                {activeConfigName}
                            </h1>
                        </div>

                        {selectedFrame ? (
                            <div className="space-y-2 rounded-lg border border-border bg-muted/50 px-3.5 py-2.5">
                                <div className="flex flex-col gap-0.5">
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        基準フレーム
                                    </span>
                                    <span className="text-sm font-bold text-foreground break-words [overflow-wrap:anywhere]">
                                        {getPartDisplayName(selectedFrame)}
                                    </span>
                                </div>

                                {(frameSpecBadges.length > 0 ||
                                    frameCockpitBadge) && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {frameSpecBadges.map((spec) => (
                                            <Badge
                                                key={spec.key}
                                                variant="outline"
                                                size="default"
                                                className="bg-card tabular-nums"
                                            >
                                                {spec.label}
                                            </Badge>
                                        ))}
                                        {frameCockpitBadge && (
                                            <Badge
                                                variant="outline"
                                                size="default"
                                                className={
                                                    frameCockpitBadge.className
                                                }
                                            >
                                                {frameCockpitBadge.label}
                                            </Badge>
                                        )}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-muted/35 px-3.5 py-2.5">
                                <span className="text-sm text-muted-foreground">
                                    基準フレームが未選択です
                                </span>
                                {onSelectFrame && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        className="bg-blue-600 text-white hover:bg-blue-700"
                                        onClick={onSelectFrame}
                                    >
                                        フレームを選ぶ
                                    </Button>
                                )}
                            </div>
                        )}
                    </FramePanel>
                </SortableItem>
            )
        }

        // 完成重量・UCI 6.8kgゲージ・部位別重量バーのカード
        if (cardId === "weight") {
            return (
                <SortableItem key={cardId} value={cardId} className="h-full">
                    <FramePanel className={SUMMARY_PANEL_CLASS}>
                        <div className="flex items-start justify-between gap-2">
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className="size-2 rounded-full bg-blue-600" />
                                    <span className="text-sm font-bold text-muted-foreground">
                                        完成重量
                                    </span>
                                </div>

                                <div className="mt-1.5">
                                    <NumberFlow
                                        value={totalWeight}
                                        locales="ja-JP"
                                        format={{maximumFractionDigits: 0}}
                                        suffix=" g"
                                        isolate
                                        className="text-4xl font-extrabold tracking-tight text-foreground tabular-nums"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center gap-1">
                                <Tooltip>
                                    <TooltipTrigger
                                        render={
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                aria-label="完成重量の内訳を表示"
                                                aria-haspopup="dialog"
                                                onClick={() =>
                                                    openBreakdown("weight")
                                                }
                                            />
                                        }
                                    >
                                        <Info className="size-4" />
                                        内訳
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom" align="end">
                                        完成重量：パーツ重量＋加算される付属品重量。セット構成品はセット本体に含まれるため別途加算しません。
                                    </TooltipContent>
                                </Tooltip>

                                <SortableItemHandle
                                    render={
                                        <button
                                            type="button"
                                            aria-label="完成重量カードを移動"
                                        />
                                    }
                                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                >
                                    <GripVertical className="size-4" />
                                </SortableItemHandle>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <div
                                className="relative h-2.5 w-full rounded-full bg-muted"
                                title="赤線はUCI最低重量規定 6.8kg"
                            >
                                <div
                                    className="flex h-full overflow-hidden rounded-full transition-all duration-300"
                                    style={{width: `${totalWeightBarPercent}%`}}
                                >
                                    {totalWeight > 0 &&
                                        BUILD_SECTION_DEFINITIONS.map(
                                            (section) => {
                                                // 部位の小計重量(g)
                                                const sectionWeight =
                                                    sectionMetrics
                                                        .sectionWeights[
                                                        section.id
                                                    ]
                                                // 完成重量に対する部位割合(%)
                                                const ratio =
                                                    (sectionWeight /
                                                        totalWeight) *
                                                    100

                                                return (
                                                    <div
                                                        key={section.id}
                                                        className={
                                                            section.barColorClass
                                                        }
                                                        style={{
                                                            width: `${ratio}%`,
                                                        }}
                                                        title={`${section.label}: ${formatGrams(sectionWeight)}`}
                                                    />
                                                )
                                            },
                                        )}
                                </div>
                                <div
                                    className="absolute -top-1 -bottom-1 w-0.5 bg-rose-500"
                                    style={{left: "68%"}}
                                />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    {BUILD_SECTION_DEFINITIONS.map(
                                        (section) => (
                                            <span
                                                key={section.id}
                                                className="inline-flex items-center gap-1.5"
                                            >
                                                <span
                                                    className={cn(
                                                        "size-2.5 rounded-full",
                                                        section.barColorClass,
                                                    )}
                                                />
                                                <span>
                                                    {section.shortLabel}
                                                </span>
                                                <span className="font-semibold text-foreground tabular-nums">
                                                    {formatGrams(
                                                        sectionMetrics
                                                            .sectionWeights[
                                                            section.id
                                                        ],
                                                    )}
                                                </span>
                                            </span>
                                        ),
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Badge
                                        variant={uciStatus.variant}
                                        size="sm"
                                        radius="full"
                                    >
                                        {uciStatus.label}
                                    </Badge>
                                    <span className="font-bold text-rose-600 tabular-nums">
                                        ▲ UCI 6.8kg
                                    </span>
                                </div>
                            </div>
                        </div>
                    </FramePanel>
                </SortableItem>
            )
        }

        // 合計金額と構成進捗プログレスバーのカード
        return (
            <SortableItem key={cardId} value={cardId} className="h-full">
                <FramePanel className={SUMMARY_PANEL_CLASS}>
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="size-2 rounded-full bg-blue-600" />
                                <span className="text-sm font-bold text-muted-foreground">
                                    合計金額
                                </span>
                            </div>
                            <div className="mt-1.5">
                                <NumberFlow
                                    value={totalPrice}
                                    locales="ja-JP"
                                    format={{
                                        style: "currency",
                                        currency: "JPY",
                                        maximumFractionDigits: 0,
                                    }}
                                    isolate
                                    className="text-4xl font-extrabold tracking-tight text-foreground tabular-nums"
                                />
                            </div>
                        </div>

                        <div className="flex items-center gap-1">
                            <Tooltip>
                                <TooltipTrigger
                                    render={
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            aria-label="合計金額の内訳を表示"
                                            aria-haspopup="dialog"
                                            onClick={() =>
                                                openBreakdown("price")
                                            }
                                        />
                                    }
                                >
                                    <Info className="size-4" />
                                    内訳
                                </TooltipTrigger>
                                <TooltipContent side="bottom" align="end">
                                    合計金額：パーツ価格＋セット価格。付属品の参考価格は含みません。
                                </TooltipContent>
                            </Tooltip>

                            <SortableItemHandle
                                render={
                                    <button
                                        type="button"
                                        aria-label="合計金額カードを移動"
                                    />
                                }
                                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                                <GripVertical className="size-4" />
                            </SortableItemHandle>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Progress
                            value={completionPercent}
                            className={cn(
                                "gap-2 [&_[data-slot=progress-track]]:order-first [&_[data-slot=progress-track]]:h-2.5",
                                remainingSlots === 0 &&
                                    sectionMetrics.totalSlots > 0
                                    ? "[&_[data-slot=progress-indicator]]:bg-emerald-600"
                                    : "[&_[data-slot=progress-indicator]]:bg-blue-600",
                            )}
                        >
                            <ProgressLabel className="text-sm font-medium text-muted-foreground">
                                構成の完成度
                            </ProgressLabel>
                            <ProgressValue className="text-sm font-bold text-foreground tabular-nums">
                                {() =>
                                    `${completionPercent}%（${sectionMetrics.filledSlots} / ${sectionMetrics.totalSlots} スロット）`
                                }
                            </ProgressValue>
                        </Progress>
                    </div>
                </FramePanel>
            </SortableItem>
        )
    }

    return (
        <>
            <Frame
                spacing="sm"
                role="region"
                aria-label="選択中の構成サマリー"
            >
                <Sortable
                    value={cardOrder}
                    onValueChange={setCardOrder}
                    getItemValue={(cardId) => cardId}
                    strategy="grid"
                    modifiers={[axisLockModifier]}
                    className="grid grid-cols-1 items-stretch gap-2 lg:grid-cols-3"
                >
                    {cardOrder.map((cardId) => renderCard(cardId))}
                </Sortable>
            </Frame>

            {isBreakdownOpen && (
                <ChunkErrorBoundary>
                    <Suspense fallback={null}>
                        <TotalsBreakdownDialog
                            open={isBreakdownOpen}
                            metric={breakdownMetric}
                            breakdown={totalsBreakdown}
                            onOpenChange={setIsBreakdownOpen}
                        />
                    </Suspense>
                </ChunkErrorBoundary>
            )}
        </>
    )
}
