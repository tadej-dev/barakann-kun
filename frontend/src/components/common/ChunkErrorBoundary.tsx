import {Component, type ErrorInfo, type ReactNode} from "react"

// 遅延読み込みチャンクの通信断・旧チャンク404時のフォールバックProps
type ChunkErrorBoundaryProps = {
    children: ReactNode // 保護対象の子要素
    fallback?: ReactNode // 失敗時に表示する代替UI（未指定時は再読み込み案内）
}

// 遅延読み込みエラーの保持状態
type ChunkErrorBoundaryState = {
    hasError: boolean // 読み込み失敗が発生したか
}

// React.lazyの読み込み失敗を捕捉し、画面全体の白画面化を防ぐエラー境界
export class ChunkErrorBoundary extends Component<
    ChunkErrorBoundaryProps,
    ChunkErrorBoundaryState
> {
    // 初期状態はエラーなし
    state: ChunkErrorBoundaryState = {
        hasError: false,
    }

    // 子要素の例外発生時にエラー表示状態へ遷移
    static getDerivedStateFromError(): ChunkErrorBoundaryState {
        return {hasError: true}
    }

    // 失敗原因をログへ記録してデバッグ可能にする
    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error("遅延チャンクの読み込みに失敗", error, info)
    }

    // 失敗時は代替UIか再読み込み案内を表示し、通常時は子要素を描画
    render() {
        // 読み込み失敗が発生している場合はフォールバックを描画
        if (this.state.hasError) {
            return this.props.fallback ?? (
                <div
                    role="alert"
                    className="mx-auto my-8 max-w-md rounded-lg border border-amber-300 bg-amber-50 p-6 text-center text-sm text-amber-950"
                >
                    <p className="font-semibold">
                        画面の一部を読み込めませんでした
                    </p>
                    <p className="mt-2 text-amber-900/80">
                        通信状態を確認するか、ページを再読み込みしてください
                    </p>
                    <button
                        type="button"
                        className="mt-4 rounded-md border border-amber-400 bg-white px-4 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                        onClick={() => window.location.reload()}
                    >
                        再読み込み
                    </button>
                </div>
            )
        }

        return this.props.children
    }
}
