import {useEffect, useMemo, useRef} from "react"

import {CandidatePartsTable} from "@/components/simulator/candidate-parts/CandidatePartsTable"
import {ConfigList} from "@/components/simulator/ConfigList"
import {SelectedPartsTable} from "@/components/simulator/SelectedPartsTable"
import {SimulatorNotices} from "@/components/simulator/SimulatorNotices"
import {SummaryCards} from "@/components/simulator/SummaryCards"
import {
    calculateBuildSectionMetrics,
    groupCategoriesIntoSections,
} from "@/features/simulator/buildSections"
import {useConfigAutoSave} from "@/features/simulator/useConfigAutoSave"
import {useConfigCollection} from "@/features/simulator/useConfigCollection"
import {
    useSimulatorController,
    type UseSimulatorControllerProps,
} from "@/features/simulator/useSimulatorController"
import type {Category} from "@/types/category"

// シミュレーター画面のプロパティ
type SimulatorProps = {
    categories: Category[] // APIから取得したカテゴリー一覧
    savedBuildsReloadKey?: number // 保存構成一覧の再取得トリガーキー
    autoSaveEnabled?: boolean // 自動保存を有効にするか
}

// ReUIベースの新デザインを採用したシミュレーター画面本体
export function Simulator({
    categories,
    savedBuildsReloadKey = 0,
    autoSaveEnabled = true,
}: SimulatorProps) {
    const controllerProps: UseSimulatorControllerProps = {
        categories,
        autoSaveEnabled,
    }
    const controller = useSimulatorController(controllerProps)

    const collection = useConfigCollection({
        savedBuildsReloadKey,
        activeConfigId: controller.activeConfigId,
        onConfigChange: controller.changeConfig,
    })

    const activeConfig = collection.orderedConfigs.find(
        (config) => config.id === controller.activeConfigId,
    ) // 選択中の保存済み構成
    const isActiveConfigLoaded = controller.isConfigLoaded(
        controller.activeConfigId,
    ) // 選択中構成を読み込み済みか
    const selectConfig = controller.selectConfig // 構成読み込み関数（毎レンダーのオブジェクト生成による再実行を防ぐ）
    const attemptedLoadConfigIdRef = useRef<string | null>(null) // 自動復元を試行済みの構成ID（失敗時の無限リトライ防止）

    useEffect(() => {
        // 読み込み完了または構成未選択になったら試行記録をリセット
        if (isActiveConfigLoaded || !activeConfig) {
            attemptedLoadConfigIdRef.current = null
            return
        }

        // 一覧準備前または対象構成の自動復元を試行済みなら再実行しない
        if (
            !collection.isConfigListReady ||
            attemptedLoadConfigIdRef.current === activeConfig.id
        ) {
            return
        }

        attemptedLoadConfigIdRef.current = activeConfig.id
        void selectConfig(activeConfig)
    }, [
        activeConfig,
        collection.isConfigListReady,
        isActiveConfigLoaded,
        selectConfig,
    ])

    // 選択中のパーツと保存内容を自動同期
    useConfigAutoSave({
        collection,
        selectedParts: controller.selectedParts,
        activeConfigId: controller.activeConfigId,
        isConfigLoading: controller.isConfigLoading,
        isActiveConfigLoaded,
        autoSaveEnabled: controller.autoSaveEnabled,
    })

    // APIカテゴリーを4つの部位セクションへ分類
    const sections = useMemo(
        () => groupCategoriesIntoSections(categories),
        [categories],
    )

    // 部位別重量とスロット完了数を算出
    const sectionMetrics = useMemo(
        () =>
            calculateBuildSectionMetrics(
                sections,
                controller.selectedParts,
                controller.blockedCategoryKeys,
            ),
        [controller.blockedCategoryKeys, controller.selectedParts, sections],
    )

    return (
        <main className="simulator-theme min-h-[calc(100svh-4rem)] w-full bg-background px-4 py-4 text-foreground sm:px-6">
            <div className="flex min-w-0 flex-1 flex-col gap-4">
                <ConfigList
                    categories={categories}
                    collection={collection}
                    activeConfigId={controller.activeConfigId}
                    selectedParts={controller.selectedParts}
                    isConfigLoading={controller.isConfigLoading}
                    configErrorMessage={controller.savedBuildError}
                    onConfigChange={controller.changeConfig}
                    onConfigSelect={controller.selectConfig}
                    onConfigPrefetch={controller.prefetchConfig}
                    onClearConfig={controller.clearConfig}
                />

                <SummaryCards
                    totalsBreakdown={controller.totalsBreakdown}
                    activeConfigName={collection.activeConfigName}
                    selectedParts={controller.selectedParts}
                    sectionMetrics={sectionMetrics}
                    onSelectFrame={() => controller.changeCategory("frame")}
                />

                <SimulatorNotices
                    restoreError={controller.restoreError}
                    restoreWarning={controller.restoreWarning}
                />

                <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-12">
                    <div className="min-w-0 xl:col-span-5">
                        <SelectedPartsTable
                            categories={categories}
                            sections={sections}
                            sectionMetrics={sectionMetrics}
                            activeSlotKey={controller.activeSlot.key}
                            selectedParts={controller.selectedParts}
                            blockedCategoryKeys={controller.blockedCategoryKeys}
                            onSlotChange={controller.changeSlot}
                            onRemovePart={controller.onRemovePart}
                        />
                    </div>

                    <div className="min-w-0 xl:col-span-7">
                        <CandidatePartsTable
                            key={controller.activeSlot.key}
                            parts={controller.activeParts}
                            categories={categories}
                            activeSlot={controller.activeSlot}
                            selectedParts={controller.selectedParts}
                            selectedPart={controller.selectedPart}
                            isLoading={controller.isLoadingParts}
                            errorMessage={controller.partsError}
                            blockedMessage={controller.blockedMessage}
                            blockingCategoryNames={
                                controller.blockingCategoryNames
                            }
                            blockingPartNames={controller.blockingPartNames}
                            slotPositionLabel={controller.slotPositionLabel}
                            frameSelected={Boolean(
                                controller.selectedParts.frame,
                            )}
                            onSelectFrame={() =>
                                controller.changeCategory("frame")
                            }
                            onSlotChange={controller.changeSlot}
                            onSelect={controller.onSelectPart}
                            onRemoveBlockingParts={
                                controller.onRemoveBlockingParts
                            }
                        />
                    </div>
                </div>
            </div>
        </main>
    )
}
