import type {Modifier} from "@dnd-kit/core"
import {
    Columns3,
    Ellipsis,
    Eraser,
    GripVertical,
    Layers,
    Pencil,
    Plus,
    Trash2,
} from "lucide-react"
import {lazy, Suspense, useState, type ReactNode} from "react"

import type {SavedBuild} from "@/api/savedBuilds"
import {ChunkErrorBoundary} from "@/components/common/ChunkErrorBoundary"
import {Badge} from "@/components/reui/badge"
import {
    Frame,
    FrameHeader,
    FramePanel,
    FrameTitle,
} from "@/components/reui/frame"
import {
    Sortable,
    SortableItem,
    SortableItemHandle,
} from "@/components/reui/sortable"
import type {ComparisonBuild} from "@/components/simulator/BuildComparisonDialog"
import {ConfigListDialogs} from "@/components/simulator/config-list/ConfigListDialogs"
import {ConfigListNotices} from "@/components/simulator/config-list/ConfigListNotices"
import {Button} from "@/components/ui/button"
import {Checkbox} from "@/components/ui/checkbox"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip"
import {configItemKey} from "@/features/saved-builds/configRules"
import {lockDragAxis} from "@/features/simulator/dragAxis"
import type {
    ConfigId,
    SelectedParts,
} from "@/features/simulator/simulatorTypes"
import type {ConfigCollection} from "@/features/simulator/useConfigCollection"
import {useConfigListController} from "@/features/simulator/useConfigListController"
import {cn} from "@/lib/utils"
import type {Category} from "@/types/category"

// 比較ダイアログはボタンを押したときだけ読み込んで初期バンドルを軽量化
const BuildComparisonDialog = lazy(() =>
    import("@/components/simulator/BuildComparisonDialog").then((module) => ({
        default: module.BuildComparisonDialog,
    })))

// 構成選択バーのプロパティ
type ConfigListProps = {
    categories: Category[] // 比較画面のスロット表示名
    collection: ConfigCollection // 構成データと保存処理
    activeConfigId: ConfigId // 選択中の構成ID
    selectedParts: SelectedParts // 現在選択中の構成のパーツ
    isConfigLoading: boolean // 構成の読み込み状態
    configErrorMessage: string // 構成の読み込みエラー
    onConfigChange: (configId: ConfigId) => void // 構成の選択
    onConfigSelect: (config: SavedBuild) => void | Promise<void> // 保存済み構成の読み込み
    onConfigPrefetch: (config: SavedBuild) => void // 構成の先読み
    onClearConfig: (configId: ConfigId) => void // 編集中の構成の初期化
    children?: ReactNode // 一覧の下に差し込む通知(自動保存の競合など)
}

// 構成カードのドラッグ移動を横1行の水平方向のみに制限
const horizontalAxisLockModifier: Modifier = ({transform}) =>
    lockDragAxis(transform, true)

// ReUI Frameで構成した横長デッキ型の構成選択バー
export function ConfigList({
    categories,
    collection,
    activeConfigId,
    selectedParts,
    isConfigLoading,
    configErrorMessage,
    onConfigChange,
    onConfigSelect,
    onConfigPrefetch,
    onClearConfig,
    children,
}: ConfigListProps) {
    const {
        isAuthLoading,
        isConfigListReady,
        isConfigsLoading,
        isLoadingConfigOrder,
        isSavingConfigOrder,
        orderedConfigs,
        totalSavedCount,
    } = collection
    const [isComparisonOpen, setIsComparisonOpen] = useState(false) // 比較ダイアログの開閉状態

    const controller = useConfigListController({
        collection,
        activeConfigId,
        selectedParts,
        isConfigLoading,
        onConfigChange,
        onClearConfig,
    })

    // 比較ダイアログに渡す並び順どおりの構成一覧
    const comparisonBuilds: ComparisonBuild[] = orderedConfigs.map(
        (config) => ({
            key: configItemKey(config.id),
            name: config.name,
            parts: config.parts,
        }),
    )

    const isReloading =
        isConfigListReady && (isConfigsLoading || isLoadingConfigOrder) // 一覧表示後の再読み込み中か
    const selectedDeleteCount = controller.selectedDeletableConfigs.length // 一括削除の対象件数
    const isRowBusy = controller.isOperating || isSavingConfigOrder // 行操作を一時停止中か

    return (
        <>
            <Frame
                spacing="sm"
                role="region"
                aria-label="構成選択"
                data-config-list=""
            >
                {/* 見出し・使用数・操作ボタンを横1列へ集約 */}
                <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                            <Layers className="size-4" aria-hidden="true" />
                        </span>
                        <FrameTitle className="text-base font-bold">
                            構成選択
                        </FrameTitle>
                        <Badge
                            variant="secondary"
                            size="default"
                            className="tabular-nums"
                            aria-label="構成数"
                            title="構成の使用数"
                        >
                            {isAuthLoading || isConfigsLoading
                                ? `… / ${collection.maxConfigs}`
                                : `${totalSavedCount} / ${collection.maxConfigs}`}
                        </Badge>
                        {isReloading && (
                            <span
                                className="text-xs text-muted-foreground"
                                role="status"
                            >
                                構成を読み込んでいます…
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            disabled={isAuthLoading || !controller.canCreate}
                            title="現在の選択パーツを新しい構成として保存"
                            aria-label="新しい構成を追加"
                            onClick={controller.openCreateDialog}
                        >
                            <Plus className="size-4" aria-hidden="true" />
                            追加
                        </Button>

                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="bg-card"
                            disabled={comparisonBuilds.length < 2}
                            title={comparisonBuilds.length < 2
                                ? "比較には2件以上の構成が必要です"
                                : "複数構成を比較"}
                            onClick={() => setIsComparisonOpen(true)}
                        >
                            <Columns3
                                className="size-4"
                                aria-hidden="true"
                            />
                            比較
                        </Button>

                        <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={
                                isAuthLoading ||
                                controller.isOperating ||
                                selectedDeleteCount === 0
                            }
                            title={
                                selectedDeleteCount > 0
                                    ? `選択した${selectedDeleteCount}件の追加構成を削除`
                                    : "削除する追加構成を選択してください"
                            }
                            aria-label={`選択した追加構成を一括削除（${selectedDeleteCount}件）`}
                            onClick={controller.openDeleteSelectedDialog}
                        >
                            <Trash2 className="size-4" aria-hidden="true" />
                            {selectedDeleteCount > 0
                                ? `一括削除 (${selectedDeleteCount})`
                                : "一括削除"}
                        </Button>
                    </div>
                </FrameHeader>

                {/* 保存済み構成カードの横1行一覧（横スクロール＆水平ドラッグ並び替え対応） */}
                <FramePanel className="space-y-3 bg-card px-3.5 py-3">
                    {!isConfigListReady && (
                        <div role="status" aria-label="構成を読み込んでいます">
                            <ul className="flex flex-nowrap gap-2 overflow-x-auto p-0">
                                <li className="h-11 w-48 shrink-0 animate-pulse rounded-lg border border-border bg-muted/60" />
                                <li className="h-11 w-48 shrink-0 animate-pulse rounded-lg border border-border bg-muted/60" />
                                <li className="h-11 w-48 shrink-0 animate-pulse rounded-lg border border-border bg-muted/60" />
                            </ul>
                        </div>
                    )}

                    {isConfigListReady && (
                        <Sortable
                            value={orderedConfigs}
                            onValueChange={controller.changeConfigOrder}
                            getItemValue={(config) => configItemKey(config.id)}
                            strategy="horizontal"
                            modifiers={[horizontalAxisLockModifier]}
                            render={
                                <ul className="flex flex-nowrap gap-2 overflow-x-auto p-0 pb-0.5" />
                            }
                        >
                            {orderedConfigs.map((config) => {
                                const isActive = config.id === activeConfigId // 選択中の構成か
                                const isChecked =
                                    controller.selectedConfigIds.includes(
                                        config.id,
                                    ) // 一括削除チェック済みか
                                const partCount = config.parts.length // 保存されているパーツ数

                                return (
                                    <SortableItem
                                        key={config.id}
                                        value={configItemKey(config.id)}
                                        render={
                                            <li
                                                className={cn(
                                                    "flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-all",
                                                    isActive
                                                        ? "border-blue-300 bg-blue-50/75 shadow-xs"
                                                        : "border-border bg-card hover:border-foreground/25 hover:bg-muted/40",
                                                )}
                                            />
                                        }
                                    >
                                        <div
                                            className="flex min-w-0 items-center gap-2"
                                            onMouseEnter={() =>
                                                onConfigPrefetch(config)
                                            }
                                            onFocusCapture={() =>
                                                onConfigPrefetch(config)
                                            }
                                        >
                                            <SortableItemHandle
                                                render={
                                                    <button
                                                        type="button"
                                                        aria-label={`${config.name}を並び替え`}
                                                    />
                                                }
                                                className="shrink-0 cursor-grab rounded p-0.5 text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
                                            >
                                                <GripVertical
                                                    className="size-4"
                                                    aria-hidden="true"
                                                />
                                            </SortableItemHandle>

                                            <Tooltip>
                                                <TooltipTrigger
                                                    render={
                                                        <button
                                                            type="button"
                                                            className="flex min-w-0 cursor-pointer items-center gap-2 text-left"
                                                            aria-label={`${config.name}を選択`}
                                                            aria-current={
                                                                isActive
                                                                    ? "true"
                                                                    : undefined
                                                            }
                                                            disabled={isRowBusy}
                                                            onClick={() =>
                                                                void onConfigSelect(
                                                                    config,
                                                                )
                                                            }
                                                        />
                                                    }
                                                >
                                                    <span
                                                        className={cn(
                                                            "max-w-52 truncate text-sm font-semibold",
                                                            isActive
                                                                ? "text-blue-700"
                                                                : "text-foreground",
                                                        )}
                                                    >
                                                        {config.name}
                                                    </span>
                                                </TooltipTrigger>
                                                <TooltipContent className="[overflow-wrap:anywhere]">
                                                    {config.name}
                                                </TooltipContent>
                                            </Tooltip>

                                            <Badge
                                                variant={
                                                    isActive
                                                        ? "info-light"
                                                        : "secondary"
                                                }
                                                size="sm"
                                                className="shrink-0 tabular-nums"
                                            >
                                                {partCount}パーツ
                                            </Badge>

                                            <div className="ml-0.5 flex shrink-0 items-center gap-1 border-l border-border/80 pl-1.5">
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger
                                                        render={
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon-xs"
                                                                className="text-muted-foreground hover:text-foreground"
                                                                aria-label={`${config.name}の操作メニュー`}
                                                            />
                                                        }
                                                        disabled={isRowBusy}
                                                    >
                                                        <Ellipsis className="size-4" />
                                                    </DropdownMenuTrigger>

                                                    <DropdownMenuContent
                                                        align="end"
                                                        className="w-40"
                                                    >
                                                        <DropdownMenuGroup>
                                                            <DropdownMenuItem
                                                                onClick={() =>
                                                                    controller.openRenameDialog(
                                                                        config,
                                                                    )
                                                                }
                                                            >
                                                                <Pencil />
                                                                名前変更
                                                            </DropdownMenuItem>
                                                            <DropdownMenuItem
                                                                disabled={
                                                                    isRowBusy
                                                                }
                                                                onClick={() =>
                                                                    controller.openClearDialog(
                                                                        config,
                                                                    )
                                                                }
                                                            >
                                                                <Eraser />
                                                                クリア
                                                            </DropdownMenuItem>
                                                            {controller.canDelete && (
                                                                <>
                                                                    <DropdownMenuSeparator />
                                                                    <DropdownMenuItem
                                                                        variant="destructive"
                                                                        onClick={() =>
                                                                            controller.openDeleteDialog(
                                                                                config,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Trash2 />
                                                                        削除
                                                                    </DropdownMenuItem>
                                                                </>
                                                            )}
                                                        </DropdownMenuGroup>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>

                                                {controller.canDelete && (
                                                    <Checkbox
                                                        checked={isChecked}
                                                        disabled={isRowBusy}
                                                        aria-label={`${config.name}を削除対象に選択`}
                                                        onCheckedChange={(
                                                            checked,
                                                        ) =>
                                                            controller.toggleConfigSelection(
                                                                config.id,
                                                                checked,
                                                            )
                                                        }
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    </SortableItem>
                                )
                            })}
                        </Sortable>
                    )}

                    <ConfigListNotices
                        configsErrorMessage={collection.configsErrorMessage}
                        configErrorMessage={configErrorMessage}
                        configOrderErrorMessage={
                            collection.configOrderErrorMessage
                        }
                        onReloadConfigs={() => void collection.reloadConfigs()}
                        onReloadConfigOrder={() =>
                            void collection.reloadConfigOrder()
                        }
                    />

                    {children}
                </FramePanel>
            </Frame>

            <ConfigListDialogs controller={controller} />

            {isComparisonOpen && (
                <ChunkErrorBoundary>
                    <Suspense fallback={null}>
                        <BuildComparisonDialog
                            builds={comparisonBuilds}
                            categories={categories}
                            defaultOpen
                            hideTrigger
                            onClose={() => setIsComparisonOpen(false)}
                        />
                    </Suspense>
                </ChunkErrorBoundary>
            )}
        </>
    )
}
