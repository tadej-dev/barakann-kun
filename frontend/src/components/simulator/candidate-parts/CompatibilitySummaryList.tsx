import {Badge, type BadgeProps} from "@/components/reui/badge"
import {cn} from "@/lib/utils"

import {type CompatibilitySummaryLine} from "@/features/simulator/compatibilitySummary"

// カード全幅に表示する適合判定の内訳
type CompatibilitySummaryListProps = {
    lines: CompatibilitySummaryLine[] // 状態ごとの見出しと内訳
    reasons: string[] // 内訳が無いときに表示する理由
}

// 状態ごとのバッジ配色（カード上部の状態バッジと同じ色）
const SUMMARY_BADGE_VARIANTS: Record<
    CompatibilitySummaryLine["status"],
    NonNullable<BadgeProps["variant"]>
> = {
    incompatible: "destructive-light",
    unknown: "warning-light",
    advisory: "warning-light",
    compatible: "success-light",
}

// 状態の見出しの下に内訳を1件1行で並べる
function SummaryLine({line}: {line: CompatibilitySummaryLine}) {
    return (
        <span
            data-slot="compatibility-summary-line"
            className="flex min-w-0 flex-col gap-0.5"
        >
            {/* 状態の見出しを上に置き、内訳を下へ縦に並べる */}
            <Badge
                data-slot="compatibility-summary-label"
                variant={SUMMARY_BADGE_VARIANTS[line.status]}
                size="sm"
                radius="full"
                className="static font-semibold"
            >
                {line.label}
            </Badge>
            {/* 内訳（規格値・理由文）は、幅が足りないとき折り返せる枠線バッジで表示する */}
            {line.items.map((item) => (
                <Badge
                    key={item.text}
                    data-slot="compatibility-summary-item"
                    variant="outline"
                    radius="full"
                    title={item.title}
                    className="static h-auto max-w-full items-start justify-start whitespace-normal text-left leading-snug [overflow-wrap:anywhere]"
                >
                    {item.text}
                </Badge>
            ))}
        </span>
    )
}

// 互換と非互換がそろえば横に、そろわなければ縦に内訳を並べる
export function CompatibilitySummaryList({
    lines,
    reasons,
}: CompatibilitySummaryListProps) {
    // 内訳が無ければ理由をそのまま並べる
    if (lines.length === 0) {
        return (
            <div
                data-slot="compatibility-summary"
                className="col-span-12 min-w-0 border-t border-border/60 pt-2 text-xs text-muted-foreground"
            >
                {reasons.map((reason, index) => (
                    <span
                        key={`${index}:${reason}`}
                        data-slot="compatibility-summary-item"
                        className="block min-w-0 break-words [overflow-wrap:anywhere]"
                    >
                        {reason}
                    </span>
                ))}
            </div>
        )
    }

    const compatibleLine = lines.find((line) => line.status === "compatible") // 互換の内訳
    const incompatibleLine = lines.find((line) => line.status === "incompatible") // 非互換の内訳
    const showsSideBySide = // 互換と非互換が両方あるか
        compatibleLine !== undefined && incompatibleLine !== undefined
    const otherLines = lines.filter( // 互換・非互換以外（未確認・推奨外）
        (line) => line.status !== "compatible" && line.status !== "incompatible",
    )
    const columns = [ // 左から互換・非互換・その他の順に並べる列
        compatibleLine ? [compatibleLine] : [],
        incompatibleLine ? [incompatibleLine] : [],
        otherLines,
    ].filter((column) => column.length > 0)

    // 列の数に応じた横並びのクラス（狭い画面は1列）
    let gridClass: string | undefined

    // 両方あるときだけ横並びにする
    if (showsSideBySide) {
        // 未確認・推奨外も右に置く場合は3列
        if (otherLines.length > 0) {
            gridClass = "grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-3"
        // 互換・非互換だけなら2列
        } else {
            gridClass = "grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2"
        }
    }

    return (
        <div
            data-slot="compatibility-summary"
            className={cn(
                "col-span-12 min-w-0 border-t border-border/60 pt-2 text-xs text-muted-foreground",
                gridClass,
            )}
        >
            {/* 両方あるときは、互換・非互換・その他を左から横に並べる */}
            {showsSideBySide ? (
                columns.map((column) => (
                    <div
                        key={column[0].status}
                        data-slot="compatibility-summary-column"
                        className="flex min-w-0 flex-col gap-1"
                    >
                        {column.map((line) => (
                            <SummaryLine key={line.status} line={line} />
                        ))}
                    </div>
                ))
            ) : (
                // 片方だけのときは列に分けず縦に並べる
                lines.map((line) => <SummaryLine key={line.status} line={line} />)
            )}
        </div>
    )
}
