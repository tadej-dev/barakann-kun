import {QueryClientProvider} from "@tanstack/react-query"
import type {ReactNode} from "react"

import {createAppQueryClient} from "@/lib/queryClient"

// テストごとに独立したQueryClientを生成（キャッシュをテスト間で共有しない）
export function createTestQueryClient() {
    const client = createAppQueryClient() // テスト専用のQueryClient

    client.setDefaultOptions({
        queries: {
            retry: false, // 失敗系テストを待機なしで即座に判定
            refetchOnWindowFocus: false, // テスト中の不要な再取得を抑止
            refetchOnReconnect: false, // テスト中の不要な再取得を抑止
            gcTime: 0, // アンマウント後にキャッシュを即座に解放
        },
    })

    return client
}

// renderHook・render用のQueryClientProviderラッパーを生成
export function createQueryWrapper() {
    // テスト1件専用のQueryClientインスタンス
    const queryClient = createTestQueryClient()

    // 子要素をQueryClientProviderで包むラッパーコンポーネント
    return function QueryWrapper({children}: {children: ReactNode}) {
        return (
            <QueryClientProvider client={queryClient}>
                {children}
            </QueryClientProvider>
        )
    }
}
