// ブランドマークが受け取るプロパティ
type BrandMarkProps = {
    className?: string // サイズなどの追加クラス
}

// faviconと共通の「b × ドロップ曲線」ブランドマークを描画
export function BrandMark({className}: BrandMarkProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 32 32"
            className={className}
            aria-hidden="true"
            focusable="false"
        >
            <rect width="32" height="32" rx="8" fill="#111827" />
            <path
                d="M10.5 6.5 V20"
                stroke="#f8fafc"
                strokeWidth="3.6"
                strokeLinecap="round"
            />
            <circle
                cx="17"
                cy="19"
                r="6.2"
                fill="none"
                stroke="#f8fafc"
                strokeWidth="3.4"
            />
            <circle cx="17" cy="19" r="2.2" fill="#38bdf8" />
            <path
                d="M10.5 7.5 H16"
                stroke="#0ea5e9"
                strokeWidth="2.6"
                strokeLinecap="round"
            />
        </svg>
    )
}
