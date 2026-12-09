import {Layers, X} from "lucide-react"
import {useMemo, useState} from "react"

import {Badge} from "@/components/reui/badge"
import {
    Frame,
    FrameHeader,
    FramePanel,
    FrameTitle,
} from "@/components/reui/frame"
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion"
import {ScrollArea} from "@/components/ui/scroll-area"
import {Tabs, TabsList, TabsTrigger} from "@/components/ui/tabs"
import {
    calculateBuildSectionMetrics,
    formatGrams,
    formatYen,
    groupCategoriesIntoSections,
    type BuildSectionMetrics,
    type GroupedBuildSection,
} from "@/features/simulator/buildSections"
import {
    getFrameCockpitBadge,
    getFrameWeightBadge,
    getWeightBreakdown,
} from "@/features/simulator/partCompatibility"
import {
    findBlockedSlotItem,
    getPartDisplayName,
} from "@/features/simulator/partDisplay"
import {
    getPartSlotPositionLabel,
    type PartSlot,
} from "@/features/simulator/partSlots"
import type {SelectedParts} from "@/features/simulator/simulatorTypes"
import {cn} from "@/lib/utils"
import type {Category} from "@/types/category"

// 選択済みパーツ一覧の表示絞り込み種別（全件・未選択のみ）
type SlotFilterMode = "all" | "empty"

// 選択済みパーツ一覧コンポーネントのプロパティ
type SelectedPartsTableProps = {
    categories: Category[] // カテゴリー一覧
    activeSlotKey: string // 現在選択中のスロットキー
    selectedParts: SelectedParts // 選択中のパーツ一覧
    blockedCategoryKeys: ReadonlySet<string> // 他パーツに占有されているカテゴリーキー集合
    sections?: GroupedBuildSection[] // 部位別に分類済みのカテゴリー・スロット一覧（省略時は自動算出）
    sectionMetrics?: BuildSectionMetrics // 部位別重量とスロット完了数（省略時は自動算出）
    onSlotChange: (slot: PartSlot) => void // 選択スロット切り替え処理
    onRemovePart: (slotKey: string) => void // 指定スロットのパーツを解除する処理
}

// ReUI FrameとAccordionで構成した選択済みパーツ一覧
export function SelectedPartsTable({
    categories,
    activeSlotKey,
    selectedParts,
    blockedCategoryKeys,
    sections: providedSections,
    sectionMetrics: providedMetrics,
    onSlotChange,
    onRemovePart,
}: SelectedPartsTableProps) {
    const [slotFilterMode, setSlotFilterMode] =
        useState<SlotFilterMode>("all") // 表示スロットの絞り込み状態

    // 親から渡されない場合はカテゴリーから部位セクションを算出
    const sections = useMemo(
        () => providedSections ?? groupCategoriesIntoSections(categories),
        [categories, providedSections],
    )

    // 親から渡されない場合は部位別重量と完了数を算出
    const sectionMetrics = useMemo(
        () =>
            providedMetrics ??
            calculateBuildSectionMetrics(
                sections,
                selectedParts,
                blockedCategoryKeys,
            ),
        [blockedCategoryKeys, providedMetrics, sections, selectedParts],
    )

    const defaultOpenSections = sections.map((section) => section.id) // 初期状態で展開する全セクションID
    const emptySlotCount =
        sectionMetrics.totalSlots - sectionMetrics.filledSlots // 未選択のスロット件数

    return (
        <Frame
            spacing="sm"
            role="region"
            aria-label="選択済みパーツ一覧"
            className="min-w-0"
        >
            <FrameHeader className="flex-row flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                        <Layers className="size-4" aria-hidden="true" />
                    </span>
                    <FrameTitle className="text-base font-bold">
                        構成パーツ一覧
                    </FrameTitle>
                    <Badge
                        variant="outline"
                        size="default"
                        className="tabular-nums"
                    >
                        {sectionMetrics.filledSlots} / {sectionMetrics.totalSlots}枠
                    </Badge>
                </div>

                <Tabs
                    value={slotFilterMode}
                    onValueChange={(value) => {
                        // 絞り込み種別が有効な値の場合のみ反映
                        if (value === "all" || value === "empty") {
                            setSlotFilterMode(value)
                        }
                    }}
                >
                    <TabsList>
                        <TabsTrigger
                            value="all"
                            className="px-3 text-sm text-muted-foreground"
                        >
                            すべて
                        </TabsTrigger>
                        <TabsTrigger
                            value="empty"
                            className="px-3 text-sm text-muted-foreground"
                        >
                            未選択
                            <Badge
                                variant="secondary"
                                size="sm"
                                className="tabular-nums"
                            >
                                {emptySlotCount}
                            </Badge>
                        </TabsTrigger>
                    </TabsList>
                </Tabs>
            </FrameHeader>

            {/* 横幅を活かした列見出し */}
            <div className="hidden grid-cols-12 items-center gap-3 px-4 py-1.5 text-xs font-semibold text-muted-foreground sm:grid">
                <div className="col-span-3">カテゴリ</div>
                <div className="col-span-5">選択中のパーツ</div>
                <div className="col-span-2 text-right">重量</div>
                <div className="col-span-2 text-right">価格</div>
            </div>

            <ScrollArea className="h-[calc(100svh-23rem)] min-h-[460px]">
                <Accordion
                    multiple
                    defaultValue={defaultOpenSections}
                    className="space-y-2 pr-2"
                >
                    {sections.map((section) => {
                        // セクション内で選択または占有済みのスロット数
                        const filledInSection = section.entries.filter(
                            ({category, slot}) =>
                                blockedCategoryKeys.has(category.key) ||
                                Boolean(selectedParts[slot.key]),
                        ).length
                        // タブ絞り込み後の表示スロット一覧
                        const visibleEntries = section.entries.filter(
                            ({category, slot}) => {
                                // 全件表示時はすべての枠を表示
                                if (slotFilterMode === "all") {
                                    return true
                                }

                                return (
                                    !blockedCategoryKeys.has(category.key) &&
                                    !selectedParts[slot.key]
                                )
                            },
                        )

                        return (
                            <AccordionItem key={section.id} value={section.id}>
                                <FramePanel className="p-0">
                                    <AccordionTrigger className="bg-muted/55 px-4 py-3 hover:bg-muted/85">
                                        <div className="flex min-w-0 flex-1 items-center justify-between gap-3 pr-1">
                                            <div className="flex items-center gap-2.5">
                                                <span
                                                    className={cn(
                                                        "size-3 rounded-xs",
                                                        section.barColorClass,
                                                    )}
                                                />
                                                <span className="text-sm font-bold text-foreground">
                                                    {section.label}
                                                </span>
                                                <Badge
                                                    variant="secondary"
                                                    size="default"
                                                    className="tabular-nums"
                                                >
                                                    {filledInSection}/
                                                    {section.entries.length}
                                                </Badge>
                                            </div>

                                            <span className="text-sm font-bold text-muted-foreground tabular-nums">
                                                {formatGrams(
                                                    sectionMetrics
                                                        .sectionWeights[
                                                        section.id
                                                    ],
                                                )}
                                            </span>
                                        </div>
                                    </AccordionTrigger>

                                    <AccordionContent>
                                        <div className="divide-y divide-border border-t border-border">
                                            {visibleEntries.length === 0 ? (
                                                <p className="px-4 py-4 text-sm text-muted-foreground">
                                                    未選択のスロットはありません
                                                </p>
                                            ) : (
                                                visibleEntries.map(
                                                    ({category, slot}) => {
                                                        const part =
                                                            selectedParts[
                                                                slot.key
                                                            ] // 選択中パーツ
                                                        const positionLabel =
                                                            getPartSlotPositionLabel(
                                                                slot.position,
                                                            ) // 前輪・後輪ラベル
                                                        const isActive =
                                                            slot.key ===
                                                            activeSlotKey // 選択中の枠か
                                                        const isBlocked =
                                                            blockedCategoryKeys.has(
                                                                category.key,
                                                            ) // 他パーツで占有中か
                                                        const blockedItem =
                                                            isBlocked
                                                                ? findBlockedSlotItem(
                                                                      selectedParts,
                                                                      category.key,
                                                                  )
                                                                : null // 占有元の付属品情報
                                                        const blockedItemWeight =
                                                            blockedItem
                                                                ? blockedItem.quantity *
                                                                  blockedItem.weight
                                                                : 0 // 付属品重量(g)
                                                        const blockedItemPrice =
                                                            blockedItem?.price !=
                                                            null
                                                                ? blockedItem.quantity *
                                                                  blockedItem.price
                                                                : null // 付属品の参考価格(円)
                                                        const frameCockpitBadge =
                                                            part
                                                                ? getFrameCockpitBadge(
                                                                      part,
                                                                  )
                                                                : null // フレームコックピットバッジ
                                                        const frameWeightBadge =
                                                            part
                                                                ? getFrameWeightBadge(
                                                                      part,
                                                                  )
                                                                : null // フレーム重量範囲バッジ
                                                        const weightBreakdown =
                                                            part
                                                                ? getWeightBreakdown(
                                                                      part,
                                                                  )
                                                                : null // フレームとフォークの重量内訳
                                                        const canRemovePart =
                                                            Boolean(part) &&
                                                            !isBlocked // 解除ボタンを出せる選択済み行か
                                                        const removeButtonLabel =
                                                            `${category.displayName}${positionLabel ? `（${positionLabel}）` : ""}を解除` // 解除ボタンの読み上げ名

                                                        return (
                                                            <div
                                                                key={slot.key}
                                                                className="relative"
                                                            >
                                                                <button
                                                                    type="button"
                                                                    data-slot="selected-part-item"
                                                                    data-slot-key={
                                                                        slot.key
                                                                    }
                                                                    aria-current={
                                                                        isActive
                                                                            ? "true"
                                                                            : undefined
                                                                    }
                                                                    onClick={() =>
                                                                        onSlotChange(
                                                                            slot,
                                                                        )
                                                                    }
                                                                    className={cn(
                                                                        "relative grid w-full cursor-pointer grid-cols-12 items-center gap-3 py-3 pl-5 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                                                                        canRemovePart
                                                                            ? "pr-12"
                                                                            : "pr-4",
                                                                        isActive &&
                                                                            section.activeRowClass,
                                                                        isBlocked &&
                                                                            !isActive &&
                                                                            "bg-muted/35",
                                                                    )}
                                                                >
                                                                {/* 選択中行の左端縦線（FramePanel角丸で下端が削れないよう上下左に余白を確保） */}
                                                                {isActive && (
                                                                    <span
                                                                        aria-hidden="true"
                                                                        className={cn(
                                                                            "pointer-events-none absolute inset-y-2 left-1.5 w-1 rounded-full",
                                                                            section.barColorClass,
                                                                        )}
                                                                    />
                                                                )}

                                                                {/* カテゴリ列 */}
                                                                <div className="col-span-5 sm:col-span-3">
                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                        <span
                                                                            className={cn(
                                                                                "text-sm font-semibold",
                                                                                isActive
                                                                                    ? section.activeTextClass
                                                                                    : "text-foreground",
                                                                            )}
                                                                        >
                                                                            {
                                                                                category.displayName
                                                                            }
                                                                        </span>
                                                                        {positionLabel && (
                                                                            <Badge
                                                                                variant="secondary"
                                                                                size="sm"
                                                                            >
                                                                                {
                                                                                    positionLabel
                                                                                }
                                                                            </Badge>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                {/* 選択中パーツ列 */}
                                                                <div className="col-span-7 min-w-0 sm:col-span-5">
                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                        {!isBlocked &&
                                                                        !part ? (
                                                                            <Badge
                                                                                variant="outline"
                                                                                size="default"
                                                                                className="border-dashed text-muted-foreground"
                                                                            >
                                                                                + パーツを選ぶ
                                                                            </Badge>
                                                                        ) : (
                                                                            <span
                                                                                className={cn(
                                                                                    "min-w-0 text-sm break-words [overflow-wrap:anywhere]",
                                                                                    part &&
                                                                                        !isBlocked
                                                                                        ? "font-semibold text-foreground"
                                                                                        : "font-medium text-muted-foreground",
                                                                                )}
                                                                            >
                                                                                {isBlocked
                                                                                    ? blockedItem?.name ??
                                                                                      "解除して選択できます"
                                                                                    : part
                                                                                      ? getPartDisplayName(
                                                                                            part,
                                                                                        )
                                                                                      : "未選択"}
                                                                            </span>
                                                                        )}

                                                                        {isBlocked &&
                                                                            blockedItem && (
                                                                                <Badge
                                                                                    variant="outline"
                                                                                    size="sm"
                                                                                >
                                                                                    {blockedItem.isSetComponent
                                                                                        ? "構成品"
                                                                                        : "付属品"}
                                                                                </Badge>
                                                                            )}

                                                                        {part &&
                                                                            !isBlocked &&
                                                                            (
                                                                                part.blockedCategoryKeys ??
                                                                                []
                                                                            ).includes(
                                                                                "stem",
                                                                            ) && (
                                                                                <Badge
                                                                                    variant="info-light"
                                                                                    size="sm"
                                                                                >
                                                                                    ステム一体型
                                                                                </Badge>
                                                                            )}

                                                                        {part &&
                                                                            !isBlocked &&
                                                                            frameCockpitBadge && (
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

                                                                        {part &&
                                                                            !isBlocked &&
                                                                            frameWeightBadge && (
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

                                                                        {part &&
                                                                            !isBlocked &&
                                                                            part.edition && (
                                                                                <Badge
                                                                                    variant="outline"
                                                                                    size="sm"
                                                                                >
                                                                                    {
                                                                                        part.edition
                                                                                    }
                                                                                </Badge>
                                                                            )}

                                                                        {part &&
                                                                            !isBlocked &&
                                                                            part.variantName && (
                                                                                <Badge
                                                                                    variant="secondary"
                                                                                    size="sm"
                                                                                >
                                                                                    {
                                                                                        part.variantName
                                                                                    }
                                                                                </Badge>
                                                                            )}
                                                                    </div>
                                                                </div>

                                                                {/* 重量列 */}
                                                                <div className="col-span-6 text-left tabular-nums sm:col-span-2 sm:text-right">
                                                                    {part &&
                                                                    !isBlocked ? (
                                                                        <div className="text-sm font-bold text-foreground">
                                                                            {formatGrams(
                                                                                part.weight,
                                                                            )}
                                                                        </div>
                                                                    ) : isBlocked &&
                                                                      blockedItemWeight >
                                                                          0 ? (
                                                                        <div className="text-sm font-semibold text-muted-foreground">
                                                                            {formatGrams(
                                                                                blockedItemWeight,
                                                                            )}
                                                                        </div>
                                                                    ) : (
                                                                        <div className="text-sm text-muted-foreground">
                                                                            -
                                                                        </div>
                                                                    )}

                                                                    {part &&
                                                                        !isBlocked &&
                                                                        weightBreakdown && (
                                                                            <div className="text-xs text-muted-foreground">
                                                                                (
                                                                                {
                                                                                    weightBreakdown
                                                                                }
                                                                                )
                                                                            </div>
                                                                        )}
                                                                </div>

                                                                {/* 価格列 */}
                                                                <div className="col-span-6 text-right tabular-nums sm:col-span-2">
                                                                    {part &&
                                                                    !isBlocked ? (
                                                                        <span className="text-sm font-semibold text-foreground">
                                                                            {formatYen(
                                                                                part.price,
                                                                            )}
                                                                        </span>
                                                                    ) : isBlocked &&
                                                                      blockedItemPrice !==
                                                                          null ? (
                                                                        <span
                                                                            className="text-xs text-muted-foreground"
                                                                            title="単品のメーカー希望小売価格（参考）。合計金額には含みません"
                                                                        >
                                                                            参考{" "}
                                                                            {formatYen(
                                                                                blockedItemPrice,
                                                                            )}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-sm text-muted-foreground">
                                                                            -
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                </button>

                                                                {/* 選択済みパーツを1枠だけ解除するボタン */}
                                                                {canRemovePart && (
                                                                    <button
                                                                        type="button"
                                                                        data-slot="remove-part-button"
                                                                        aria-label={
                                                                            removeButtonLabel
                                                                        }
                                                                        title="選択を解除"
                                                                        onClick={() =>
                                                                            onRemovePart(
                                                                                slot.key,
                                                                            )
                                                                        }
                                                                        className="absolute top-1/2 right-2 z-10 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                                                                    >
                                                                        <X
                                                                            className="size-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        )
                                                    },
                                                )
                                            )}
                                        </div>
                                    </AccordionContent>
                                </FramePanel>
                            </AccordionItem>
                        )
                    })}
                </Accordion>
            </ScrollArea>
        </Frame>
    )
}
