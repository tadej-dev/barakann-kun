import {useQuery, useQueryClient} from "@tanstack/react-query"
import {
    useCallback,
    useMemo,
    useReducer,
    useRef,
    useState,
} from "react"

import {fetchParts, fetchPartsByIds} from "@/api/parts"
import type {SavedBuild} from "@/api/savedBuilds"
import {useAuth} from "@/features/auth/useAuth"
import {blocksCategory} from "../../../../shared/part-compatibility-core"
import {
    evaluateSelectedPartsCompatibility,
    getTotalsBreakdown,
    type TotalsBreakdown,
} from "@/features/simulator/partCompatibility"
import {getPartDisplayName} from "@/features/simulator/partDisplay"
import {
    getPartSlotCategoryKey,
    getPartSlotPositionLabel,
    getPartSlots,
    type PartSlot,
} from "@/features/simulator/partSlots"
import {
    type ConfigId,
    type ConfigStates,
    type SelectedParts,
    type SimulatorState,
} from "@/features/simulator/simulatorTypes"
import {
    createInitialSimulatorState,
    simulatorReducer,
    type SimulatorAction,
} from "@/features/simulator/simulatorReducer"
import {usePersistSimulatorState} from "@/features/simulator/hooks/usePersistSimulatorState"
import {loadSimulatorState} from "@/lib/simulator-storage"
import type {Category} from "@/types/category"
import type {Part} from "@/types/part"

// シミュレーターの入力値
export type UseSimulatorControllerProps = {
    categories: Category[] // パーツカテゴリー一覧
    autoSaveEnabled: boolean // 自動保存を有効にするか
}

// 画面へ渡すシミュレーターの状態と操作
export type SimulatorController = {
    activeCategory: string // 選択中パーツのカテゴリーキー
    activeConfigId: ConfigId // 編集中の構成ID
    activeSlot: PartSlot // 選択中のパーツ選択枠
    activeParts: Part[] // 選択中カテゴリーの候補パーツ
    autoSaveEnabled: boolean // 自動保存を実行できる状態か
    blockedCategoryKeys: Set<string> // 占有中で選択できないカテゴリーキー
    blockedMessage: string | undefined // 占有理由の案内文（選択可能はundefined）
    blockingCategoryNames: string[] // 選択中カテゴリーを占有するカテゴリー名
    blockingPartNames: string[] // 選択中カテゴリーを占有するパーツ名
    configs: ConfigStates // 構成別の選択済みパーツ
    isLoadingParts: boolean // 候補パーツの読み込み中フラグ
    isConfigLoading: boolean // 保存構成の読み込み中フラグ
    loadedConfigIds: string[] // 保存内容を読み込んで編集中の状態にある構成ID
    partsError: string // 候補パーツ取得のエラーメッセージ
    restoreError: string // localStorage復元のエラーメッセージ
    restoreWarning: string // 復元した構成に残る非互換の警告
    savedBuildError: string // 保存構成読み込みのエラーメッセージ
    selectedPart: Part | undefined // 選択中の枠に入っているパーツ
    selectedParts: SelectedParts // 編集中の構成の選択済みパーツ
    slotPositionLabel: string | null // 選択枠の前後表示名（単一枠はnull）
    totalPrice: number // 選択済みパーツの合計価格（円）
    totalWeight: number // 選択済みパーツの合計重量（g）
    totalsBreakdown: TotalsBreakdown // 合計金額・完成重量の内訳
    changeCategory: (category: string) => void // カテゴリーを切り替える関数
    changeConfig: (configId: ConfigId) => void // 構成を切り替える関数
    syncActiveConfigId: (configId: ConfigId) => void // 構成一覧の欠落時に選択構成IDを同期する関数
    restoreConfig: (config: SavedBuild) => Promise<void> // 保存構成を編集状態へ復元する関数
    changeSlot: (slot: PartSlot) => void // 選択枠を変更する関数
    clearConfig: (configId: ConfigId) => Promise<void> // 構成の選択内容を空にする関数
    onRemovePart: (slotKey: string) => void // 指定スロットのパーツを解除する関数
    onRemoveBlockingParts: () => void // 占有中のパーツをまとめて解除する関数
    // 候補パーツを選択する関数
    onSelectPart: (
        part: Part,
        slotKeys?: string[],
        removeSlotKeys?: string[],
    ) => void
    prefetchConfig: (config: SavedBuild) => void // 保存構成のパーツを先読みする関数
    selectConfig: (config: SavedBuild) => Promise<void> // 保存構成を選択して読み込む関数
    isConfigLoaded: (configId: string) => boolean // 構成の保存内容を読み込み済みか返す関数
}

// 空の選択済みパーツ
const EMPTY_SELECTED_PARTS: SelectedParts = {}
// 候補パーツ未取得時に使う空配列（参照安定用）
const EMPTY_PARTS: Part[] = []

// シミュレーター本体と保存構成読み込みの世代をまとめる内部状態
type ControllerReducerState = {
    simulator: SimulatorState // 構成別の選択状態
    selectionEpoch: number // 認証切替・構成フォールバック時に増やす世代番号
    isConfigLoading: boolean // 保存構成の読み込み中フラグ
    loadedConfigIds: string[] // 読み込み済みの構成ID一覧
    savedBuildError: string // 保存構成読み込みのエラーメッセージ
    restoreWarning: string // 復元した構成に残る非互換の警告
}

// コントローラー内部状態に対する操作
type ControllerAction =
    | SimulatorAction
    | {
    type: "resetSelection" // 認証切替や構成切替による選択状態と読み込み状態のリセット
    configId: ConfigId // 切替先の構成ID
    bumpEpoch: boolean // refを触れないレンダー起点のリセット時に世代番号を進めるか
}
    | {
    type: "startConfigLoad" // 保存構成の読み込み開始
    expectedEpoch: number // 開始時点の選択世代番号
}
    | {
    type: "completeConfigLoad" // 保存構成の読み込み成功と復元反映
    expectedEpoch: number // 開始時点の選択世代番号
    configId: ConfigId // 復元対象の構成ID
    parts: SelectedParts // 復元した選択済みパーツ
    restoreWarning: string // 復元結果の非互換警告
}
    | {
    type: "failConfigLoad" // 保存構成の読み込み失敗
    expectedEpoch: number // 開始時点の選択世代番号
    errorMessage: string // 画面へ表示するエラー理由
}
    | {
    type: "setRestoreWarning" // localStorage復元結果の非互換警告を更新
    warning: string // 画面へ表示する警告文
}

// 世代番号で古い読み込み応答を弾きつつ、シミュレーター本体状態を更新
function controllerReducer(
    state: ControllerReducerState,
    action: ControllerAction,
): ControllerReducerState {
    switch (action.type) {
        case "resetSelection":
            return {
                ...state,
                simulator: simulatorReducer(state.simulator, {
                    type: "changeConfig",
                    configId: action.configId,
                }),
                selectionEpoch: action.bumpEpoch
                    ? state.selectionEpoch + 1
                    : state.selectionEpoch,
                isConfigLoading: false,
                savedBuildError: "",
                restoreWarning: "",
            }

        case "startConfigLoad":
            // 既に世代が進んでいれば古い開始要求を無視
            if (action.expectedEpoch !== state.selectionEpoch) {
                return state
            }

            return {
                ...state,
                isConfigLoading: true,
                savedBuildError: "",
            }

        case "completeConfigLoad": {
            // 取得中に認証や構成が切り替わっていれば古い復元結果を破棄
            if (action.expectedEpoch !== state.selectionEpoch) {
                return state
            }

            // 構成パーツの復元を反映した状態
            const restoredSimulator = simulatorReducer(state.simulator, {
                type: "restoreConfigSlot",
                configId: action.configId,
                parts: action.parts,
            })

            return {
                ...state,
                simulator: simulatorReducer(restoredSimulator, {
                    type: "changeConfig",
                    configId: action.configId,
                }),
                isConfigLoading: false,
                restoreWarning: action.restoreWarning,
                loadedConfigIds: state.loadedConfigIds.includes(action.configId)
                    ? state.loadedConfigIds
                    : [...state.loadedConfigIds, action.configId],
            }
        }

        case "failConfigLoad":
            // 取得中に認証や構成が切り替わっていれば古いエラーを破棄
            if (action.expectedEpoch !== state.selectionEpoch) {
                return state
            }

            return {
                ...state,
                isConfigLoading: false,
                savedBuildError: action.errorMessage,
            }

        case "setRestoreWarning":
            return {
                ...state,
                restoreWarning: action.warning,
            }

        default:
            return {
                ...state,
                simulator: simulatorReducer(state.simulator, action),
            }
    }
}

// 保存構成のスロット情報を、取得済みパーツへ変換
function restoreSavedBuildParts(
    build: SavedBuild,
    partsById: ReadonlyMap<number, Part>,
): SelectedParts {
    // 保存時のslotKeyをそのまま維持し、表示用の最新Partだけを差し替える。
    // 復元した選択済みパーツ
    const restoredParts: SelectedParts = {}

    for (const savedPart of build.parts) {
        // 保存されたパーツIDに対応する最新パーツ
        const part = partsById.get(savedPart.partId)

        // カタログに無いパーツは復元できない
        if (!part) {
            throw new Error(
                `「${build.name}」に含まれるパーツを読み込めませんでした`,
            )
        }

        // 保存データとカテゴリーが違う場合は誤った枠へ復元しない
        if (part.categoryKey !== getPartSlotCategoryKey(savedPart.slotKey)) {
            // 保存データとカタログのカテゴリーが違う場合は、誤った枠へ復元しない。
            throw new Error(
                `「${build.name}」に含まれるパーツを読み込めませんでした`,
            )
        }

        restoredParts[savedPart.slotKey] = part
    }

    return restoredParts
}

// 取得済みパーツをIDで再利用できるようキャッシュへ登録
function cacheParts(cache: Map<number, Part>, parts: Part[]) {
    // APIの返却順に依存せず、IDをキーにして候補取得と保存構成復元で共有する。
    for (const part of parts) {
        cache.set(part.id, part)
    }
}

// シミュレーターの状態・非同期処理をまとめて管理するフック
export function useSimulatorController({
                                           categories,
                                           autoSaveEnabled,
                                       }: UseSimulatorControllerProps): SimulatorController {
    // UIからのイベントをReducer・API・キャッシュへ振り分ける唯一の窓口。
    const queryClient = useQueryClient()
    const {status: authStatus, user} = useAuth()
    // ログイン中のユーザーID（未ログインはnull）
    const authUserId = authStatus === "authenticated"
        ? user?.id ?? null
        : null
    // localStorageから読み込んだ保存状態
    const [storedState] = useState(loadSimulatorState)
    // 保存状態に含まれるパーツID（重複を除外）
    const storedPartIds = useMemo(
        () => Array.from(new Set(
            storedState
                ? Object.values(storedState.configs).flatMap((selections) =>
                    Object.values(selections),
                )
                : [],
        )),
        [storedState],
    )
    // 保存状態に含まれるIDを重複排除し、復元APIを一度だけ呼び出す。
    const [hasRestoredStoredParts, setHasRestoredStoredParts] = useState(
        storedPartIds.length === 0,
    )
    // localStorageのパーツ取得が終わるまで、ログイン後自動保存を開始しない。
    const [prevAuthUserId, setPrevAuthUserId] = useState(authUserId) // 直前の認証ユーザーID
    const savedBuildSelectionRequestRef = useRef(0) // 同一世代内の連続選択を区別する実行番号
    const partCacheRef = useRef(new Map<number, Part>()) // カテゴリー取得・保存構成取得で得たパーツをID単位で再利用
    const partRequestsRef = useRef(new Map<number, Promise<void>>()) // 複数カードの先読みが同じパーツを要求しても通信を共有

    // 未取得パーツだけを取得し、同じ構成への同時リクエストは共有
    const loadSavedBuildParts = useCallback((build: SavedBuild) => {
        // QueryClient側のパーツキャッシュを取り込み、StrictModeや再マウント時も重複通信を防ぐ
        for (const [, cachedParts] of queryClient.getQueriesData<Part[]>({
            queryKey: ["parts"],
        })) {
            // キャッシュ配列が存在すればID別キャッシュへ補完
            if (cachedParts) {
                cacheParts(partCacheRef.current, cachedParts)
            }
        }

        // 追加構成カードの先読みと選択確定の両方から呼ばれるため、通信共有をここへ集約する。
        // 保存構成に含まれるパーツID（重複を除外）
        const partIds = Array.from(
            new Set(build.parts.map((part) => part.partId)),
        )
        // キャッシュに無いパーツID
        const missingPartIds = partIds.filter((partId) =>
            !partCacheRef.current.has(partId),
        )

        // すべてキャッシュ済みなら、構成選択時の追加通信を発生させない。
        if (missingPartIds.length === 0) {
            return Promise.resolve()
        }

        // まだ取得を開始していないパーツID
        const requestPartIds = missingPartIds.filter((partId) =>
            !partRequestsRef.current.has(partId),
        )

        // 同じパーツを別カードが先に要求している場合は、そのPromiseを共有する。
        if (requestPartIds.length > 0) {
            // パーツ取得のPromise
            const request = fetchPartsByIds(requestPartIds).then((parts) => {
                cacheParts(partCacheRef.current, parts)
            })
            // 完了時に共有記録から外すPromise
            const trackedRequest = request.finally(() => {
                for (const partId of requestPartIds) {
                    // 記録が同じPromiseのときだけ共有記録を消す
                    if (partRequestsRef.current.get(partId) === trackedRequest) {
                        partRequestsRef.current.delete(partId)
                    }
                }
            })

            for (const partId of requestPartIds) {
                partRequestsRef.current.set(partId, trackedRequest)
            }
        }

        return Promise.all(
            missingPartIds.map((partId) => partRequestsRef.current.get(partId)),
        ).then(() => undefined)
    }, [queryClient])

    // 構成カードへカーソルが移動した段階でパーツを先読み
    const prefetchSavedBuild = useCallback((build: SavedBuild) => {
        void loadSavedBuildParts(build).catch(() => {
            // 先読みの失敗は選択時に再試行し、画面にはエラーを表示しない
        })
    }, [loadSavedBuildParts])

    // シミュレーターの状態管理
    // 規格判定の基準となるフレームから選択を開始する
    const initialCategory = "frame"
    // 構成別の選択状態と読み込み世代をReducerで一元管理
    const [controllerState, dispatch] = useReducer(
        controllerReducer,
        initialCategory,
        (category): ControllerReducerState => {
            // 初期シミュレーター状態
            const initialSimulator = createInitialSimulatorState(category)

            return {
                simulator: storedState
                    ? {
                        ...initialSimulator,
                        activeConfigId: storedState.activeConfigId,
                    }
                    : initialSimulator,
                selectionEpoch: 0,
                isConfigLoading: false,
                loadedConfigIds: [],
                savedBuildError: "",
                restoreWarning: "",
            }
        },
    )
    // Reducerを介してだけ状態を変更し、固定枠と追加構成の排他ルールを一か所で適用する。

    const {
        simulator: simulatorState,
        selectionEpoch,
        isConfigLoading,
        loadedConfigIds,
        savedBuildError,
        restoreWarning,
    } = controllerState
    // 選択中の構成ID・選択枠・構成別の選択状態
    const {activeConfigId, activeSlot, configs} = simulatorState
    // 選択中パーツのカテゴリーキー
    const {categoryKey: activeCategory} = activeSlot

    // 認証ユーザーが変わったら前ユーザーの読み込み状態と選択枠を破棄
    if (prevAuthUserId !== authUserId) {
        setPrevAuthUserId(authUserId)
        dispatch({
            type: "resetSelection",
            configId: activeConfigId,
            bumpEpoch: true,
        })
    }

    // 保存済みIDの復元APIを呼ぶ必要があるか
    const needsStoredPartsRestore = Boolean(storedState) && storedPartIds.length > 0
    // 保存済みIDから最新のパーツ情報をTanStack Queryで取得
    const restoredPartsQuery = useQuery({
        queryKey: ["parts", "restore", storedPartIds],
        queryFn: ({signal}) => fetchPartsByIds(storedPartIds, signal),
        enabled: needsStoredPartsRestore,
        staleTime: Infinity,
    })

    // 初回復元パーツが揃ったら一度だけReducerへ反映
    if (
        needsStoredPartsRestore &&
        storedState &&
        !hasRestoredStoredParts &&
        restoredPartsQuery.data
    ) {
        // パーツIDからパーツを引く対応表
        const partsById = new Map(
            restoredPartsQuery.data.map((part) => [part.id, part]),
        )
        // 保存されているすべての構成を復元した状態
        const restoredConfigs = Object.fromEntries(
            Object.entries(storedState.configs).map(
                ([configId, selections]) => [
                    configId,
                    Object.fromEntries(
                        Object.entries(selections).flatMap(
                            ([slotKey, partId]) => {
                                // 保存されたパーツIDに対応する最新パーツ
                                const part = partsById.get(partId)

                                return part?.categoryKey ===
                                    getPartSlotCategoryKey(slotKey)
                                    ? [[slotKey, part]]
                                    : []
                            },
                        ),
                    ),
                ],
            ),
        ) as ConfigStates
        // 復元した構成に残る規格不一致の理由
        const incompatibleReasons: string[] = []

        for (const configId of Object.keys(restoredConfigs)) {
            // 古い構成もパーツを削除せず保持し、診断で非互換として示す
            const issues = evaluateSelectedPartsCompatibility(
                restoredConfigs[configId],
            )

            for (const issue of issues) {
                // 規格が一致しない理由だけを画面表示用に集める
                if (issue.status === "incompatible") {
                    incompatibleReasons.push(...issue.reasons)
                }
            }
        }

        dispatch({
            type: "restore",
            activeConfigId: storedState.activeConfigId,
            configs: restoredConfigs,
        })
        // 非互換が残る場合は構成を保持したまま理由を画面へ表示
        dispatch({
            type: "setRestoreWarning",
            warning: incompatibleReasons.length > 0
                ? `保存済みの構成に規格が一致しないパーツがあります。比較画面で確認してください（${Array.from(new Set(incompatibleReasons)).join("、")}）`
                : "",
        })
        setHasRestoredStoredParts(true)
    }

    // localStorage復元のエラーメッセージ
    const restoreError = needsStoredPartsRestore && restoredPartsQuery.error
        ? restoredPartsQuery.error instanceof Error
            ? restoredPartsQuery.error.message
            : "保存済み構成の復元に失敗しました"
        : ""

    // 初回復元完了後の構成変更をlocalStorageへ永続化
    usePersistSimulatorState({
        enabled: hasRestoredStoredParts,
        activeConfigId,
        configs,
    })

    // 現在構成の選択済みパーツ
    const selectedParts = configs[activeConfigId] ?? EMPTY_SELECTED_PARTS

    // 選択済みパーツが占有しているカテゴリー
    const blockedCategoryKeys = useMemo(() => {
        // 一体型ハンドルなどが占有するカテゴリーをSet化し、候補取得前にO(1)で判定する。
        // 交換可能な付属コックピットの占有は除き、規格判定側で可否を決める。
        return new Set(
            Object.values(selectedParts).flatMap((part) =>
                (part.blockedCategoryKeys ?? []).filter((categoryKey) =>
                    blocksCategory(part, categoryKey),
                ),
            ),
        )
    }, [selectedParts])

    // 現在カテゴリーを占有している選択内容
    const blockingSelections = useMemo(() => {
        // 現在カテゴリーを占有しているパーツだけを解除ダイアログの対象にする。
        return Object.entries(selectedParts).filter(([, part]) =>
            blocksCategory(part, activeCategory),
        )
    }, [activeCategory, selectedParts])

    // 占有中パーツのカテゴリー名
    const blockingCategoryNames = useMemo(() => {
        // 同じカテゴリーを複数スロットが占有しても、表示名は一度だけにまとめる。
        return Array.from(new Set(
            blockingSelections.map(([slotKey]) => {
                // 占有パーツのカテゴリーキー
                const categoryKey = getPartSlotCategoryKey(slotKey)

                return categories.find(
                    (category) => category.key === categoryKey,
                )?.displayName ?? "選択済みパーツ"
            }),
        ))
    }, [blockingSelections, categories])

    // 現在カテゴリーの選択不可メッセージ
    const blockedMessage = blockingSelections.length > 0
        ? `${blockingSelections.map(([, part]) => getPartDisplayName(part)).join("、")}に含まれるため、${
            categories.find((category) => category.key === activeCategory)
                ?.displayName ?? "このカテゴリー"
        }は選択できません。`
        : undefined
    // 解除対象がないときは候補表を通常表示し、あるときだけ解除導線を出す。

    // 選択中カテゴリーの候補パーツをTanStack Queryで取得・キャッシュ
    const categoryPartsQuery = useQuery({
        queryKey: ["parts", "category", activeCategory],
        queryFn: ({signal}) => fetchParts(activeCategory, signal),
        enabled: Boolean(activeCategory) && !blockedCategoryKeys.has(activeCategory),
        staleTime: Infinity,
    })

    const activeParts = categoryPartsQuery.data ?? EMPTY_PARTS // 選択中カテゴリーの候補パーツ
    const partsError = !categoryPartsQuery.isFetching && categoryPartsQuery.error // 選択中カテゴリーのエラー
        ? categoryPartsQuery.error instanceof Error
            ? categoryPartsQuery.error.message
            : "エラーが発生しました"
        : ""
    const isLoadingParts = categoryPartsQuery.isFetching && !categoryPartsQuery.data // 未取得かつ通信中フラグ

    // 選択済みパーツの合計と内訳
    const totalsBreakdown = useMemo(
        () => getTotalsBreakdown(selectedParts),
        [selectedParts],
    )
    // 合計カードと内訳ダイアログで同じ値を使う
    const {totalPrice, totalWeight} = totalsBreakdown
    // 合計値は現在の編集対象だけを元に計算し、固定枠・追加枠を混ぜない。

    // 構成一覧に選択中構成が無くなった際の同期処理（refを触らず世代番号を進める）
    const syncActiveConfigId = useCallback((configId: ConfigId) => {
        dispatch({
            type: "resetSelection",
            configId,
            bumpEpoch: true,
        })
    }, [])

    // 構成変更処理
    const changeConfig = useCallback((configId: ConfigId) => {
        // 構成切り替えで進行中の追加構成復元を無効化し、古い応答を受け付けない。
        savedBuildSelectionRequestRef.current += 1
        dispatch({
            type: "resetSelection",
            configId,
            bumpEpoch: false,
        })
    }, [])

    // 保存済み構成のパーツを取得し、編集対象として読み込む
    const selectConfig = useCallback(async (config: SavedBuild) => {
        const requestEpoch = selectionEpoch // 開始時点の選択世代番号
        const requestId = ++savedBuildSelectionRequestRef.current // 同一世代内の実行番号

        dispatch({
            type: "startConfigLoad",
            expectedEpoch: requestEpoch,
        })

        try {
            await loadSavedBuildParts(config)

            // 取得中に別の構成が選ばれた場合、古い構成で選択状態を上書きしない。
            if (requestId !== savedBuildSelectionRequestRef.current) {
                return
            }

            // 復元した選択済みパーツ
            const restoredParts = restoreSavedBuildParts(
                config,
                partCacheRef.current,
            )
            // 非互換でも構成を開き、警告として知らせる（保存構成を開けなくしない）
            const incompatibleIssue = evaluateSelectedPartsCompatibility(
                restoredParts,
            ).find((candidate) => candidate.status === "incompatible")

            dispatch({
                type: "completeConfigLoad",
                expectedEpoch: requestEpoch,
                configId: config.id,
                parts: restoredParts,
                restoreWarning: incompatibleIssue
                    ? `「${config.name}」に規格が一致しないパーツがあります。比較画面で確認してください（${incompatibleIssue.reasons.join("、")}）`
                    : "",
            })
        } catch (error) {
            // 最後に開始した選択なら読み込みエラーを反映
            if (requestId === savedBuildSelectionRequestRef.current) {
                dispatch({
                    type: "failConfigLoad",
                    expectedEpoch: requestEpoch,
                    errorMessage: error instanceof Error
                        ? error.message
                        : "構成の読み込みに失敗しました",
                })
            }
        }
    }, [loadSavedBuildParts, selectionEpoch])

    // 選択枠変更処理
    const changeSlot = useCallback((slot: PartSlot) => {
        // 前後スロットを含む行情報をそのままReducerへ渡す。
        dispatch({
            type: "changeSlot",
            slot,
        })
    }, [dispatch])

    // カテゴリー変更処理
    const changeCategory = useCallback((category: string) => {
        // 同じカテゴリーなら現在位置を維持し、別カテゴリーなら先頭スロットを選ぶ。
        const nextSlot = activeCategory === category
            ? activeSlot
            : getPartSlots(category)[0]

        changeSlot(nextSlot)
    }, [activeCategory, activeSlot, changeSlot])

    // パーツ選択処理
    const onSelectPart = useCallback((
        part: Part,
        slotKeys?: string[],
        removeSlotKeys?: string[],
    ) => {
        // 候補表から受け取った選択・解除対象をReducerへ一度に渡す。
        dispatch({
            type: "selectPart",
            part,
            slotKeys,
            removeSlotKeys,
        })
    }, [dispatch])

    // 現在カテゴリーを占有するパーツの解除処理
    const onRemoveBlockingParts = useCallback(() => {
        // 現在カテゴリーを占有する全スロットをまとめて解除する。
        dispatch({
            type: "removeParts",
            slotKeys: blockingSelections.map(([slotKey]) => slotKey),
        })
    }, [blockingSelections, dispatch])

    // 選択済みパーツ一覧から指定スロットのパーツを解除する処理
    const onRemovePart = useCallback((slotKey: string) => {
        // 指定した1枠だけをReducerで削除し、他の選択は維持する
        dispatch({
            type: "removeParts",
            slotKeys: [slotKey],
        })
    }, [dispatch])

    // 指定構成のローカル選択を初期化し、アクティブ構成ならフレーム選択へ戻す
    const clearConfig = useCallback(async (configId: ConfigId) => {
        // ローカルReducerのクリア後、自動保存フックがD1同期を担当する。
        dispatch({
            type: "clearConfig",
            configId,
        })
    }, [dispatch])

    return {
        activeCategory,
        activeConfigId,
        activeSlot,
        activeParts,
        autoSaveEnabled: autoSaveEnabled && hasRestoredStoredParts,
        blockedCategoryKeys,
        blockedMessage,
        blockingCategoryNames,
        blockingPartNames: blockingSelections.map(([, part]) =>
            getPartDisplayName(part),
        ),
        configs,
        isLoadingParts,
        isConfigLoading,
        loadedConfigIds,
        // 構成の保存内容を読み込み済みか
        isConfigLoaded: (configId: string) =>
            loadedConfigIds.includes(configId),
        partsError,
        restoreError,
        restoreWarning,
        savedBuildError,
        selectedPart: selectedParts[activeSlot.key],
        selectedParts,
        slotPositionLabel: getPartSlotPositionLabel(activeSlot.position),
        totalPrice,
        totalWeight,
        totalsBreakdown,
        changeCategory,
        changeConfig,
        syncActiveConfigId,
        restoreConfig: selectConfig,
        changeSlot,
        clearConfig,
        onRemovePart,
        onRemoveBlockingParts,
        onSelectPart,
        prefetchConfig: prefetchSavedBuild,
        selectConfig,
    }
}
