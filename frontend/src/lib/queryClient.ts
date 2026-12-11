import {QueryClient} from "@tanstack/react-query"

// アプリとテストで共通利用するTanStack Queryクライアントを生成
export function createAppQueryClient() {
    return new QueryClient({
        defaultOptions: {
            queries: {
                retry: false, // 失敗時は自動再試行せず即座に画面へ理由を伝える
                refetchOnWindowFocus: false, // タブ復帰時の自動再取得で編集中表示を揺らさない
                refetchOnReconnect: false, // 回線復帰時の自動再取得を抑止
            },
        },
    })
}

// アプリ全体で共有するQueryClientインスタンス
export const appQueryClient = createAppQueryClient()
