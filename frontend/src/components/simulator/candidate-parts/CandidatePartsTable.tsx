import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    Layers,
    Lock,
    Search,
} from "lucide-react"
import {useMemo} from "react"

import {
    Alert,
    AlertAction,
    AlertDescription,
    AlertTitle,
} from "@/components/reui/alert"
import {Badge} from "@/components/reui/badge"
import {
    Frame,
    FrameDescription,
    FrameHeader,
    FramePanel,
    FrameTitle,
} from "@/components/reui/frame"
import {CandidatePartsFilterMenu} from "@/components/simulator/candidate-parts/CandidatePartsFilterMenu"
import {CandidatePartsSelectionDialog} from "@/components/simulator/candidate-parts/CandidatePartsSelectionDialog"
import {Button} from "@/components/ui/button"
import {
    Combobox,
    ComboboxContent,
    ComboboxInput,
    ComboboxItem,
} from "@/components/ui/combobox"
import {Input} from "@/components/ui/input"
import {ScrollArea} from "@/components/ui/scroll-area"
import {Tabs, TabsList, TabsTrigger} from "@/components/ui/tabs"
import {formatGrams, formatYen} from "@/features/simulator/buildSections"
import type {CandidateViewMode} from "@/features/simulator/candidatePartsFilter"
import {buildCompatibilitySummary} from "@/features/simulator/compatibilitySummary"
import {useCandidatePartsSelection} from "@/features/simulator/hooks/useCandidatePartsSelection"
import {
    useCandidatePartsTable,
    type CandidatePartsSortKey,
} from "@/features/simulator/hooks/useCandidatePartsTable"
import {
    evaluatePartCompatibility,
    getFrameCockpitBadge,
    getFrameWeightBadge,
    getPartPackageUnit,
    getSpecificationLabel,
    getSpecificationValueLabel,
    getWeightBreakdown,
    type CompatibilityCounterpart,
    type CompatibilityResult,
} from "@/features/simulator/partCompatibility"
import {
    getPartDisplayName,
    hasPartVariantColumn,
} from "@/features/simulator/partDisplay"
import {
    getPartSlotCategoryKey,
    getPartSlotPosition,
    getPartSlotPositionLabel,
    type PartSlot,
} from "@/features/simulator/partSlots"
import type {SelectedParts} from "@/features/simulator/simulatorTypes"
import {cn} from "@/lib/utils"
import type {Category} from "@/types/category"
import type {Part} from "@/types/part"

// 候補パーツ一覧のプロパティ
type CandidatePartsTableProps = {
    parts: Part[] // 選択中カテゴリーの候補パーツ一覧
    categories: Category[] // カテゴリー定義一覧
    activeSlot: PartSlot // 選択中の選択枠
    selectedParts: SelectedParts // 現在構成の選択済みパーツ
    selectedPart?: Part // 選択中枠に入っているパーツ
    isLoading: boolean // API読み込み中フラグ
    errorMessage: string // API取得エラーメッセージ
    blockedMessage?: string // 占有時の案内メッセージ
    blockingCategoryNames: string[] // 占有元カテゴリー名一覧
    blockingPartNames: string[] // 占有元パーツ名一覧
    slotPositionLabel?: string | null // 前後スロットの表示名
    frameSelected: boolean // フレーム選択済みかどうか
    onSelectFrame: () => void // フレーム枠へ戻る処理
    onSlotChange?: (slot: PartSlot) => void // 前後スロットを切り替える処理
    onSelect: (
        part: Part,
        slotKeys?: string[],
        removeSlotKeys?: string[],
    ) => void // パーツ選択処理
    onRemoveBlockingParts: () => void // 占有元パーツを解除する処理
}

// 適合状態ごとのReUIバッジ配色バリアント
const COMPATIBILITY_BADGE_VARIANTS = {
    compatible: "success-light",
    advisory: "warning-light",
    unknown: "warning-light",
    incompatible: "destructive-light",
} as const

// 適合状態ごとの日本語ラベル
const COMPATIBILITY_LABELS = {
    compatible: "互換",
    advisory: "推奨外",
    unknown: "規格未確認",
    incompatible: "非互換",
} as const

// 適合判定サマリー行の見出し文字色
const COMPATIBILITY_SUMMARY_COLORS = {
    incompatible: "text-red-700",
    advisory: "text-amber-700",
    unknown: "text-amber-700",
    compatible: "text-emerald-700",
} as const

// 表示モード切替チップの選択肢一覧
const VIEW_MODE_OPTIONS: readonly {value: CandidateViewMode; label: string}[] = [
    {value: "all", label: "すべて表示"},
    {value: "excludeIncompatible", label: "非互換を除外"},
    {value: "compatibleOnly", label: "適合のみ"},
]

// 適合相手パーツを「カテゴリ（前後）「製品名」」形式へ整形
function formatCounterpartLabel(
    counterpart: CompatibilityCounterpart,
    categoryDisplayNames: Record<string, string>,
): string {
    const categoryKey = getPartSlotCategoryKey(counterpart.slotKey) // 相手スロットのカテゴリーキー
    const categoryName = categoryDisplayNames[categoryKey] ?? categoryKey // カテゴリーの表示名
    const positionLabel = getPartSlotPositionLabel(
        getPartSlotPosition(counterpart.slotKey),
    ) // 前後位置の表示名

    return positionLabel
        ? `${categoryName}（${positionLabel}）「${counterpart.partName}」`
        : `${categoryName}「${counterpart.partName}」`
}

// 並び替え列のアイコンを描画
function renderSortIcon(
    activeColumn: CandidatePartsSortKey,
    direction: "ascending" | "descending",
    column: CandidatePartsSortKey,
) {
    // 並び替え対象外の列は中立アイコンを表示
    if (activeColumn !== column) {
        return (
            <ArrowUpDown
                className="size-3.5 text-muted-foreground/70"
                aria-hidden="true"
            />
        )
    }

    // 昇順なら上矢印、降順なら下矢印を表示
    if (direction === "ascending") {
        return (
            <ArrowUp className="size-3.5 text-foreground" aria-hidden="true" />
        )
    }

    return (
        <ArrowDown className="size-3.5 text-foreground" aria-hidden="true" />
    )
}

// ReUI Frame・Alert・Badgeと立体カード一覧で構成した候補パーツ選定パネル
export function CandidatePartsTable({
    parts,
    categories,
    activeSlot,
    selectedParts,
    selectedPart,
    isLoading,
    errorMessage,
    blockedMessage,
    blockingCategoryNames,
    blockingPartNames,
    slotPositionLabel,
    frameSelected,
    onSelectFrame,
    onSlotChange,
    onSelect,
    onRemoveBlockingParts,
}: CandidatePartsTableProps) {
    // 全候補パーツに対する適合判定結果を事前計算
    const compatibilityByPartId = useMemo(() => {
        const result = new Map<number, CompatibilityResult | null>()

        for (const part of parts) {
            result.set(
                part.id,
                evaluatePartCompatibility(part, activeSlot, selectedParts),
            )
        }

        return result
    }, [activeSlot, parts, selectedParts])

    const {
        brands,
        candidateRows,
        changeSort,
        changeVariant,
        filters,
        hasActiveFilters,
        searchQuery,
        setFilters,
        setSearchQuery,
        cockpitStatuses,
        modelYears,
        showIntegratedHandlebarFilter,
        showViewFilter,
        sortDescriptor,
        specFilters,
    } = useCandidatePartsTable(
        parts,
        compatibilityByPartId,
        selectedPart?.id,
        activeSlot.categoryKey,
    )

    const {
        cancelPendingSelection,
        categorySlots,
        confirmPendingSelection,
        pendingSelection,
        replacementNotice,
        requestSelection,
        requestSelectionBoth,
    } = useCandidatePartsSelection(activeSlot, selectedParts, onSelect)

    // カテゴリーキーから日本語表示名を引く辞書
    const categoryDisplayNames = useMemo(
        () =>
            Object.fromEntries(
                categories.map((category) => [
                    category.key,
                    category.displayName,
                ]),
            ),
        [categories],
    )

    const activeCategoryName =
        categoryDisplayNames[activeSlot.categoryKey] ?? activeSlot.categoryKey // 選択中カテゴリーの日本語名
    const showVariantColumn = hasPartVariantColumn(parts) // サイズ・バリアント列を表示するか
    const supportsFrontRearSelection = categorySlots.length === 2 // 前輪・後輪の2枠を持つカテゴリーか
    const selectedFrame = selectedParts.frame // 基準フレーム

    // 前輪・後輪タブ切替で対象スロットへ移動
    function handleSwitchSlotPosition(nextPosition: string) {
        // スロット切替コールバックが無ければ何もしない
        if (!onSlotChange) {
            return
        }

        const nextSlot = categorySlots.find(
            (slot) => slot.position === nextPosition,
        )

        // 対応する前後スロットが見つかれば選択枠を切り替え
        if (nextSlot) {
            onSlotChange(nextSlot)
        }
    }

    return (
        <Frame
            spacing="sm"
            role="region"
            aria-label="候補パーツ一覧"
            className="min-w-0 xl:sticky xl:top-20"
        >
            <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                        <Layers className="size-4" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                        <FrameTitle className="shrink-0 text-base font-bold">
                            {activeCategoryName}
                            {slotPositionLabel ? `（${slotPositionLabel}）` : ""}
                        </FrameTitle>
                        <Badge
                            variant="secondary"
                            size="default"
                            className="shrink-0 tabular-nums"
                        >
                            {!frameSelected &&
                            activeSlot.categoryKey !== "frame"
                                ? "フレーム未選択"
                                : blockedMessage
                                  ? "セット占有"
                                  : isLoading
                                    ? "読込中"
                                    : `${candidateRows.length}件`}
                        </Badge>
                        {activeSlot.categoryKey !== "frame" && (
                            <FrameDescription className="min-w-0 text-sm">
                                {selectedFrame
                                    ? `基準フレーム: ${getPartDisplayName(selectedFrame)}（差分は現在選択中パーツ比）`
                                    : "先にフレームを選択してください"}
                            </FrameDescription>
                        )}
                    </div>
                </div>

                {supportsFrontRearSelection && onSlotChange && (
                    <Tabs
                        value={activeSlot.position}
                        onValueChange={(value) =>
                            handleSwitchSlotPosition(String(value))
                        }
                    >
                        <TabsList>
                            <TabsTrigger
                                value="front"
                                className="px-3 text-sm text-muted-foreground"
                            >
                                前輪
                            </TabsTrigger>
                            <TabsTrigger
                                value="rear"
                                className="px-3 text-sm text-muted-foreground"
                            >
                                後輪
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>
                )}
            </FrameHeader>

            <FramePanel className="p-0">
                {/* 置換で自動解除されたパーツの案内 */}
                {replacementNotice && (
                    <div className="border-b border-border p-3">
                        <Alert variant="warning">
                            <AlertTriangle
                                className="size-4"
                                aria-hidden="true"
                            />
                            <AlertTitle className="line-clamp-none text-sm">
                                {replacementNotice}
                            </AlertTitle>
                        </Alert>
                    </div>
                )}

                {!frameSelected && activeSlot.categoryKey !== "frame" ? (
                    <div className="p-5">
                        <Alert variant="warning">
                            <AlertTriangle
                                className="size-4"
                                aria-hidden="true"
                            />
                            <AlertTitle className="line-clamp-none text-base">
                                規格の基準となるフレームを先に選択してください
                            </AlertTitle>
                            <AlertDescription className="text-sm">
                                フレームのBB規格・ブレーキ台座・最大タイヤ幅をもとに、
                                {activeCategoryName}の適合判定を行います。
                            </AlertDescription>
                            <AlertAction>
                                <Button
                                    type="button"
                                    size="default"
                                    onClick={onSelectFrame}
                                >
                                    フレームを選択
                                </Button>
                            </AlertAction>
                        </Alert>
                    </div>
                ) : blockedMessage ? (
                    <div className="p-5">
                        <Alert variant="info">
                            <Lock className="size-4" aria-hidden="true" />
                            <AlertTitle className="line-clamp-none text-base">
                                {blockedMessage}
                            </AlertTitle>
                            <AlertDescription className="space-y-2 text-sm">
                                {blockingPartNames.length > 0 && (
                                    <p>
                                        占有中のパーツ:{" "}
                                        {blockingPartNames.join("、")}
                                        {blockingCategoryNames.length > 0
                                            ? `（${blockingCategoryNames.join("・")}）`
                                            : ""}
                                    </p>
                                )}
                                <div className="pt-1">
                                    <Button
                                        type="button"
                                        size="default"
                                        variant="destructive"
                                        onClick={onRemoveBlockingParts}
                                    >
                                        占有パーツを解除して選ぶ
                                    </Button>
                                </div>
                            </AlertDescription>
                        </Alert>
                    </div>
                ) : isLoading ? (
                    <div className="py-16 text-center text-sm text-muted-foreground">
                        パーツを読み込んでいます...
                    </div>
                ) : errorMessage ? (
                    <div className="p-5">
                        <Alert variant="destructive">
                            <AlertTriangle
                                className="size-4"
                                aria-hidden="true"
                            />
                            <AlertTitle className="line-clamp-none text-base">
                                候補パーツの読み込みに失敗しました
                            </AlertTitle>
                            <AlertDescription className="text-sm">
                                {errorMessage}
                            </AlertDescription>
                        </Alert>
                    </div>
                ) : (
                    <>
                        {/* 検索・絞り込みメニュー・互換クイック切替 */}
                        <div className="space-y-3 border-b border-border p-4">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <CandidatePartsFilterMenu
                                    filters={filters}
                                    brands={brands}
                                    specFilters={specFilters}
                                    showViewFilter={showViewFilter}
                                    cockpitStatuses={cockpitStatuses}
                                    modelYears={modelYears}
                                    showIntegratedHandlebarFilter={
                                        showIntegratedHandlebarFilter
                                    }
                                    onFiltersChange={setFilters}
                                />

                                <div className="relative min-w-56 flex-1">
                                    <Search
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        type="search"
                                        aria-label="検索"
                                        placeholder="メーカー・製品名・仕様で検索..."
                                        value={searchQuery}
                                        onChange={(event) =>
                                            setSearchQuery(event.target.value)
                                        }
                                        className="h-9 pl-9 text-sm"
                                    />
                                </div>
                            </div>

                            {showViewFilter && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {VIEW_MODE_OPTIONS.map((option) => {
                                        // 選択中の表示モードか
                                        const isActiveMode =
                                            filters.viewMode === option.value

                                        return (
                                            <Badge
                                                key={option.value}
                                                render={
                                                    <button
                                                        type="button"
                                                        aria-pressed={
                                                            isActiveMode
                                                        }
                                                    />
                                                }
                                                variant={
                                                    isActiveMode
                                                        ? "invert"
                                                        : "outline"
                                                }
                                                size="lg"
                                                className="cursor-pointer px-2.5"
                                                onClick={() =>
                                                    setFilters({
                                                        ...filters,
                                                        viewMode: option.value,
                                                    })
                                                }
                                            >
                                                {option.label}
                                            </Badge>
                                        )
                                    })}
                                </div>
                            )}
                        </div>

                        {/* ソート可能なヘッダー（スマホ幅は折り返し、md以上は12列） */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2 text-xs font-semibold text-muted-foreground md:grid md:grid-cols-12 md:gap-4 md:py-2.5">
                            <div
                                className={cn(
                                    "flex items-center gap-4",
                                    showVariantColumn
                                        ? "md:col-span-5"
                                        : "md:col-span-7",
                                )}
                            >
                                <button
                                    type="button"
                                    onClick={() => changeSort("brand")}
                                    className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
                                >
                                    ブランド
                                    {renderSortIcon(
                                        sortDescriptor.column,
                                        sortDescriptor.direction,
                                        "brand",
                                    )}
                                </button>
                            </div>

                            {showVariantColumn && (
                                <div className="hidden md:col-span-3 md:block">
                                    サイズ・仕様・規格
                                </div>
                            )}

                            <div className="flex justify-end md:col-span-2">
                                <button
                                    type="button"
                                    onClick={() => changeSort("weight")}
                                    className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
                                >
                                    重量（差分）
                                    {renderSortIcon(
                                        sortDescriptor.column,
                                        sortDescriptor.direction,
                                        "weight",
                                    )}
                                </button>
                            </div>

                            <div
                                className={cn(
                                    "flex justify-end",
                                    showVariantColumn
                                        ? "md:col-span-2"
                                        : "md:col-span-3",
                                )}
                            >
                                <button
                                    type="button"
                                    onClick={() => changeSort("price")}
                                    className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
                                >
                                    価格（差額）
                                    {renderSortIcon(
                                        sortDescriptor.column,
                                        sortDescriptor.direction,
                                        "price",
                                    )}
                                </button>
                            </div>
                        </div>

                        {/* 候補パーツカード一覧（全面クリック可能かつ入れ子対話要素を避けた構造） */}
                        <ScrollArea className="h-[calc(100svh-29rem)] min-h-[380px] bg-background/55">
                            {candidateRows.length === 0 ? (
                                <div className="py-14 text-center text-sm text-muted-foreground">
                                    {hasActiveFilters || searchQuery.trim() !== ""
                                        ? "検索条件に一致するパーツがありません"
                                        : "表示できるパーツがありません"}
                                </div>
                            ) : (
                                <div className="space-y-2.5 p-3.5">
                                    {candidateRows.map((row) => {
                                        const part = row.activePart // 表示中のバリアントパーツ
                                        const compatibility =
                                            compatibilityByPartId.get(
                                                part.id,
                                            ) ?? null // 適合判定結果
                                        const isSelected =
                                            selectedPart?.id === part.id // 現在枠で選択中か
                                        const isSelectionBlocked =
                                            compatibility?.selectionBlocked ??
                                            false // 規格不一致で選択不可か
                                        const isFrame =
                                            part.categoryKey === "frame" // フレーム候補か
                                        const frameCockpitBadge =
                                            getFrameCockpitBadge(part) // コックピット状態バッジ
                                        const frameWeightBadge =
                                            getFrameWeightBadge(part) // フォーク込み重量バッジ
                                        const weightBreakdown =
                                            getWeightBreakdown(part) // 重量内訳表記
                                        const includedItems =
                                            part.includedItems ?? [] // 同梱付属品一覧
                                        const specifications = Object.entries(
                                            part.specifications ?? {},
                                        ) // 規格キーと値の一覧
                                        const counterparts =
                                            compatibility?.counterparts ?? [] // 適合比較の相手一覧
                                        const compatibilitySummary =
                                            buildCompatibilitySummary(
                                                counterparts,
                                                categoryDisplayNames,
                                            ) // 適合結果の要約行
                                        const counterpartTooltip = counterparts
                                            .map(
                                                (counterpart) =>
                                                    `${formatCounterpartLabel(counterpart, categoryDisplayNames)}：` +
                                                    `${COMPATIBILITY_LABELS[counterpart.status]}（${counterpart.reasons.join("、")}）`,
                                            )
                                            .join("\n") // ホバー詳細テキスト
                                        const canSelectBoth =
                                            supportsFrontRearSelection &&
                                            !part.specifications
                                                ?.allowed_position &&
                                            getPartPackageUnit(part) !== "pair" // 前後一括選択できるか
                                        const weightDiff =
                                            selectedPart && !isSelected
                                                ? part.weight -
                                                  selectedPart.weight
                                                : 0 // 選択中パーツとの重量差(g)
                                        const priceDiff =
                                            selectedPart && !isSelected
                                                ? part.price -
                                                  selectedPart.price
                                                : 0 // 選択中パーツとの価格差(円)
                                        const variantOptions = row.variants.map(
                                            (variant) => ({
                                                value: variant.id,
                                                label:
                                                    variant.variantName ??
                                                    variant.name,
                                            }),
                                        ) // サイズ・バリアント選択肢
                                        const activeVariantOption =
                                            variantOptions.find(
                                                (option) =>
                                                    option.value === part.id,
                                            ) ?? null // 選択中バリアント

                                        return (
                                            <div
                                                key={row.key}
                                                data-slot="candidate-part-card"
                                                data-selected={
                                                    isSelected
                                                        ? "true"
                                                        : undefined
                                                }
                                                data-disabled={
                                                    isSelectionBlocked
                                                        ? "true"
                                                        : undefined
                                                }
                                                className={cn(
                                                    "relative grid grid-cols-12 items-center gap-4 rounded-xl border px-4 py-3.5 shadow-xs transition-all",
                                                    isSelected
                                                        ? "border-blue-300 bg-blue-50/60"
                                                        : "border-border bg-card",
                                                    isSelectionBlocked
                                                        ? "border-border/80 bg-muted/45 text-muted-foreground"
                                                        : !isSelected &&
                                                              "hover:border-foreground/25 hover:shadow-sm",
                                                )}
                                            >
                                                {/* モデル名・バッジ・適合理由（::after全面オーバーレイでカード全体をクリック選択可能にする） */}
                                                <button
                                                    type="button"
                                                    disabled={isSelectionBlocked}
                                                    aria-pressed={isSelected}
                                                    onClick={() =>
                                                        requestSelection(part)
                                                    }
                                                    className={cn(
                                                        "col-span-12 space-y-1.5 text-left outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring",
                                                        showVariantColumn
                                                            ? "md:col-span-5"
                                                            : "md:col-span-7",
                                                        isSelectionBlocked
                                                            ? "cursor-not-allowed"
                                                            : "cursor-pointer",
                                                    )}
                                                >
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span
                                                            data-slot="candidate-brand"
                                                            className="text-sm font-medium text-muted-foreground"
                                                        >
                                                            {part.brandName ??
                                                                "-"}
                                                        </span>

                                                        {part.modelYear !=
                                                            null && (
                                                            <Badge
                                                                variant="outline"
                                                                size="sm"
                                                                className="tabular-nums"
                                                            >
                                                                {part.modelYear}
                                                            </Badge>
                                                        )}

                                                        {part.edition && (
                                                            <Badge
                                                                variant="outline"
                                                                size="sm"
                                                            >
                                                                {part.edition}
                                                            </Badge>
                                                        )}

                                                        {(
                                                            part.blockedCategoryKeys ??
                                                            []
                                                        ).includes("stem") && (
                                                            <Badge
                                                                variant="info-light"
                                                                size="sm"
                                                            >
                                                                ステム一体型
                                                            </Badge>
                                                        )}

                                                        {frameCockpitBadge && (
                                                            <Badge
                                                                variant="outline"
                                                                size="sm"
                                                                className={
                                                                    frameCockpitBadge.className
                                                                }
                                                            >
                                                                {
                                                                    frameCockpitBadge.label
                                                                }
                                                            </Badge>
                                                        )}

                                                        {frameWeightBadge && (
                                                            <Badge
                                                                variant="outline"
                                                                size="sm"
                                                                className={
                                                                    frameWeightBadge.className
                                                                }
                                                                title="重量はフレーム＋フロントフォークの合計です"
                                                            >
                                                                {
                                                                    frameWeightBadge.label
                                                                }
                                                            </Badge>
                                                        )}

                                                        {getPartPackageUnit(
                                                            part,
                                                        ) === "pair" && (
                                                            <Badge
                                                                variant="secondary"
                                                                size="sm"
                                                            >
                                                                前後セット
                                                            </Badge>
                                                        )}

                                                        {!isFrame &&
                                                            compatibility && (
                                                                <Badge
                                                                    variant={
                                                                        COMPATIBILITY_BADGE_VARIANTS[
                                                                            compatibility
                                                                                .status
                                                                        ]
                                                                    }
                                                                    size="sm"
                                                                    radius="full"
                                                                    title={
                                                                        counterpartTooltip ||
                                                                        compatibility.reasons.join(
                                                                            "\n",
                                                                        )
                                                                    }
                                                                >
                                                                    {
                                                                        COMPATIBILITY_LABELS[
                                                                            compatibility
                                                                                .status
                                                                        ]
                                                                    }
                                                                </Badge>
                                                            )}

                                                        {isSelected && (
                                                            <Badge
                                                                size="sm"
                                                                radius="full"
                                                                className="bg-blue-600 text-white"
                                                            >
                                                                選択中
                                                            </Badge>
                                                        )}
                                                    </div>

                                                    <div className="text-base font-bold text-foreground break-words [overflow-wrap:anywhere]">
                                                        {getPartDisplayName(part)}
                                                    </div>

                                                    {includedItems.length > 0 && (
                                                        <p className="text-xs text-muted-foreground break-words [overflow-wrap:anywhere]">
                                                            付属品・構成品:{" "}
                                                            {includedItems
                                                                .map(
                                                                    (item) =>
                                                                        `${item.name} ×${item.quantity}`,
                                                                )
                                                                .join("、")}
                                                        </p>
                                                    )}

                                                    {!isFrame &&
                                                        compatibility &&
                                                        (compatibilitySummary.length >
                                                            0 ||
                                                            compatibility.reasons
                                                                .length > 0) && (
                                                            <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                                                                {compatibilitySummary.length >
                                                                0 ? (
                                                                    compatibilitySummary.map(
                                                                        (line) => (
                                                                            <span
                                                                                key={
                                                                                    line.status
                                                                                }
                                                                                className="break-words [overflow-wrap:anywhere]"
                                                                            >
                                                                                <span
                                                                                    className={cn(
                                                                                        "font-semibold",
                                                                                        COMPATIBILITY_SUMMARY_COLORS[
                                                                                            line
                                                                                                .status
                                                                                        ],
                                                                                    )}
                                                                                >
                                                                                    {
                                                                                        line.label
                                                                                    }
                                                                                    ：
                                                                                </span>
                                                                                {line.items.map(
                                                                                    (
                                                                                        item,
                                                                                        index,
                                                                                    ) => (
                                                                                        <span
                                                                                            key={
                                                                                                item.text
                                                                                            }
                                                                                            title={
                                                                                                item.title
                                                                                            }
                                                                                        >
                                                                                            {index >
                                                                                                0 &&
                                                                                                "\u3000"}
                                                                                            {
                                                                                                item.text
                                                                                            }
                                                                                        </span>
                                                                                    ),
                                                                                )}
                                                                            </span>
                                                                        ),
                                                                    )
                                                                ) : (
                                                                    <span className="break-words [overflow-wrap:anywhere]">
                                                                        {compatibility.reasons.join(
                                                                            "、",
                                                                        )}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                </button>

                                                {/* サイズ・バリアントと規格一覧列（オーバーレイより前面に配置） */}
                                                {showVariantColumn && (
                                                    <div className="relative z-10 col-span-12 space-y-1.5 md:col-span-3">
                                                        {row.variants.length >
                                                        1 ? (
                                                            <Combobox
                                                                items={
                                                                    variantOptions
                                                                }
                                                                value={
                                                                    activeVariantOption
                                                                }
                                                                onValueChange={(
                                                                    option,
                                                                ) => {
                                                                    // バリアントが選ばれた場合のみ差し替え
                                                                    if (option) {
                                                                        changeVariant(
                                                                            row.key,
                                                                            option.value,
                                                                        )
                                                                    }
                                                                }}
                                                            >
                                                                <ComboboxInput
                                                                    aria-label="サイズ・バリアント"
                                                                    placeholder="サイズを選択"
                                                                />
                                                                <ComboboxContent emptyMessage="該当するサイズがありません">
                                                                    {variantOptions.map(
                                                                        (
                                                                            option,
                                                                        ) => (
                                                                            <ComboboxItem
                                                                                key={
                                                                                    option.value
                                                                                }
                                                                                value={
                                                                                    option
                                                                                }
                                                                            >
                                                                                {
                                                                                    option.label
                                                                                }
                                                                            </ComboboxItem>
                                                                        ),
                                                                    )}
                                                                </ComboboxContent>
                                                            </Combobox>
                                                        ) : part.variantName ? (
                                                            <Badge
                                                                variant="secondary"
                                                                size="default"
                                                            >
                                                                {
                                                                    part.variantName
                                                                }
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-sm text-muted-foreground">
                                                                -
                                                            </span>
                                                        )}

                                                        {specifications.length >
                                                            0 && (
                                                            <div className="flex flex-wrap gap-1">
                                                                {specifications.map(
                                                                    ([
                                                                        key,
                                                                        value,
                                                                    ]) => (
                                                                        <Badge
                                                                            key={
                                                                                key
                                                                            }
                                                                            variant="outline"
                                                                            size="sm"
                                                                            className="font-normal text-muted-foreground"
                                                                        >
                                                                            {getSpecificationLabel(
                                                                                key,
                                                                            )}
                                                                            :{" "}
                                                                            {getSpecificationValueLabel(
                                                                                key,
                                                                                value,
                                                                            )}
                                                                        </Badge>
                                                                    ),
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                {/* 重量＋差分列 */}
                                                <div className="col-span-6 text-left tabular-nums md:col-span-2 md:text-right">
                                                    <div
                                                        data-slot="candidate-weight"
                                                        className="text-base font-extrabold text-foreground"
                                                    >
                                                        {formatGrams(
                                                            part.weight,
                                                        )}
                                                    </div>
                                                    {weightBreakdown && (
                                                        <div className="text-xs text-muted-foreground">
                                                            ({weightBreakdown})
                                                        </div>
                                                    )}
                                                    {weightDiff !== 0 && (
                                                        <div className="mt-1">
                                                            <Badge
                                                                variant={
                                                                    weightDiff < 0
                                                                        ? "success-light"
                                                                        : "secondary"
                                                                }
                                                                size="sm"
                                                            >
                                                                {weightDiff > 0
                                                                    ? "+"
                                                                    : ""}
                                                                {weightDiff.toLocaleString(
                                                                    "ja-JP",
                                                                )}
                                                                g
                                                            </Badge>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* 価格＋差額＋前後一括選択列 */}
                                                <div
                                                    className={cn(
                                                        "col-span-6 flex flex-col items-end gap-1.5 tabular-nums",
                                                        showVariantColumn
                                                            ? "md:col-span-2"
                                                            : "md:col-span-3",
                                                    )}
                                                >
                                                    <div
                                                        data-slot="candidate-price"
                                                        className="text-base font-bold text-foreground"
                                                    >
                                                        {formatYen(part.price)}
                                                    </div>
                                                    {priceDiff !== 0 && (
                                                        <span
                                                            className={cn(
                                                                "text-xs font-medium",
                                                                priceDiff < 0
                                                                    ? "text-emerald-700"
                                                                    : "text-muted-foreground",
                                                            )}
                                                        >
                                                            {priceDiff > 0
                                                                ? "+"
                                                                : "-"}
                                                            {formatYen(
                                                                Math.abs(
                                                                    priceDiff,
                                                                ),
                                                            )}
                                                        </span>
                                                    )}
                                                    {canSelectBoth && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={
                                                                isSelectionBlocked
                                                            }
                                                            className="relative z-10 bg-card"
                                                            onClick={() =>
                                                                requestSelectionBoth(
                                                                    part,
                                                                )
                                                            }
                                                        >
                                                            前後に選択
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </ScrollArea>
                    </>
                )}
            </FramePanel>

            <CandidatePartsSelectionDialog
                selection={pendingSelection}
                onConfirm={confirmPendingSelection}
                onCancel={cancelPendingSelection}
            />
        </Frame>
    )
}
