import {lazy, Suspense} from "react"
import {
    Navigate,
    Route,
    Routes,
} from "react-router"

import { ChunkErrorBoundary } from "@/components/common/ChunkErrorBoundary"
import { Footer } from "@/components/layout/Footer"
import { Header } from "@/components/layout/Header"
import { SimulatorPage } from "@/pages/SimulatorPage"

// 初回表示で不要な静的ページを遅延読み込みして初期バンドルを軽量化
const GuidePage = lazy(() =>
    import("@/pages/GuidePage").then((module) => ({default: module.GuidePage})))
const TermsPage = lazy(() =>
    import("@/pages/TermsPage").then((module) => ({default: module.TermsPage})))
const PrivacyPage = lazy(() =>
    import("@/pages/PrivacyPage").then((module) => ({default: module.PrivacyPage})))

// アプリケーション本体
function App() {
    // ヘッダーとフッターはルートを切り替えても維持し、中央だけをページとして差し替える
    return (
        <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
            <Header />

            <div className="flex-1">
                <ChunkErrorBoundary>
                    <Suspense fallback={<div className="min-h-[50vh]" aria-busy="true" />}>
                        <Routes>
                            {/* シミュレーターをトップ画面として扱い、旧URLは互換のためリダイレクト */}
                            <Route path="/" element={<SimulatorPage />} />
                            <Route
                                path="/simulator"
                                element={<Navigate to="/" replace />}
                            />
                            <Route path="/guide" element={<GuidePage />} />
                            <Route path="/terms" element={<TermsPage />} />
                            <Route path="/privacy" element={<PrivacyPage />} />
                            {/* 未知のURLは利用者が迷わないようシミュレーターへ戻す */}
                            <Route path="*" element={<Navigate to="/" replace />} />
                        </Routes>
                    </Suspense>
                </ChunkErrorBoundary>
            </div>

            <Footer />
        </div>
    )
}

export default App
