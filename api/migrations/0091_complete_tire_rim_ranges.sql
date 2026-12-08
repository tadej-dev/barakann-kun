-- タイヤの対応リム内幅(最小・最大)を公式情報で補完する
-- 目的:
--   ホイールのリム内幅がタイヤの対応範囲に収まるかを判定できるようにする。
--   範囲が未登録のタイヤ21件を公式情報で確認し、確認できた値を登録する。
--   既存値27件を公式の最新値と照合する。
-- 値の語彙(0077と同じ):
--   min_rim_inner_width_mm : 対応するリム内幅の下限(mm)
--   max_rim_inner_width_mm : 対応するリム内幅の上限(mm)
-- 方針:
--   - メーカー公式(製品ページ・技術資料・公式データ)を優先する(AGENTS.md)
--   - 数値は原文で照合し、両端が確認できたものだけ登録する
--   - 片側の幅しか公表されていない場合も未登録にする(範囲判定は両端が必要)
--   - 推測で埋めない。確認できない値は末尾に残件として記録する
--   - 新規登録は INSERT OR IGNORE、既存値の変更は UPDATE にして冪等にする
-- 確認日: 2026-12-07
--
-- 出典(2026-12-07 確認):
--   Panaracer(公式):
--     AGILEST TLR
--       https://panaracer.com/products/road/agilest/agilest-tlr
--       公式Q&A PDF「AGILEST TLR_Q&A」(2022-05 公開)
--       https://panaracer.com/wp/wp-content/uploads/2022/05/agilest_tlr_info_02.pdf
--       Q18「リムの内幅に制約はありますか。」の回答に
--       「『AGILEST TLR』のリムサイズによる適合とタイヤ幅の変化表」を掲載
--       表の列は 622-17TC / 19TC / 21TC / 23TC / 25TC で、
--       28-622は17・19・21・23が適合、25は「非推奨」
--       30-622は17・19・21・23・25がすべて適合
--       表の「非推奨」「不可」の欄は対応範囲に含めない
--       28-622の対応範囲は17-23、30-622は17-25として登録する
--     AGILEST FAST TLR
--       https://panaracer.com/products/road/agilest/agilest-fast-tlr
--       公式コンテンツ「The Real Answer」(AGILEST FAST)
--       https://panaracer.com/sp-content/the-real-answer/
--       サイズ適合表(Tire-Rim Combinations)の画像
--       https://panaracer.com/wp/wp-content/themes/panaracerTheme/assets/img/sp/agilest_tlr/figure-02-en.png
--       700-28Cは622-17TC・19TC・21TC・23TCが適合、15TCと25TCは×
--       28-622の対応範囲は17-23として登録する
--       * 画像は白文字の透過PNGのため、黒背景で合成して原文を確認した
--   Continental(公式):
--     Grand Prix 5000(チューブタイプ)
--       https://www.continental-tires.com/products/bicycle/tires/grand-prix-5000/
--       製品ページのサイズ表を支える公式API
--       https://api.productsearch.continental-tires.com/v1/continental/ww/en/bc/sbs/
--       articles[].minimum_permitted_rim_width_mm / maximum_permitted_rim_width_mm /
--       recommended_rim_width_mm / permRimRange_dtacs を確認
--       25-622・28-622・30-622・32-622はすべて "000" / "000 - 000" で未公表
--       2026/27カタログPDFの該当ページにもリム内幅の推奨値は見当たらない
--   Pirelli(公式):
--     P ZERO Race TLR / SpeedCORE / Tube Type / TLR RS / Cinturato Velo TLR
--       https://www.pirelli.com/tyres/en-ww/bike/tyres/catalogue/p-zero-race-tlr
--       https://www.pirelli.com/tyres/en-ww/bike/tyres/catalogue/p-zero-race
--       https://www.pirelli.com/tyres/en-ww/bike/tyres/catalogue/p-zero-race-tlr-rs
--       https://www.pirelli.com/tyres/en-ww/bike/tyres/catalogue/cinturato-road-tlr
--       製品データはサイズ・重量・TPI・ケーシング・コンパウンドのみで、
--       推奨リム内幅の記載はない。公式FAQにも記載なし
--   Michelin(公式):
--     Power Cup TLR / Power Cup Competition Line
--       https://www.michelin.co.jp/bicycle/tyres/michelin-power-cup-tlr-competition-line
--       https://www.michelin.co.jp/bicycle/tyres/michelin-power-cup-competition-line
--       製品データはETRTOサイズ・ビード・リム種別(フック/フックレス)・重量のみで、
--       推奨リム内幅の記載はない。公式FAQ・技術用語集にも記載なし
--   Panaracer(公式):
--     GravelKing Slick TLR / GravelKing Slick R TLR / GravelKing SK
--       https://panaracer.com/products/gravel/gravelking/gravelking-r
--       https://panaracer.com/products/gravel/gravelking/gravelking-sk
--       製品ページの仕様表は品番・サイズ・ETRTO・色・重量・推奨内圧のみで、
--       リム内幅の記載はない。GravelKingの公式サイズ適合表にも記載なし
--
-- 既存値27件の照合結果(2026-12-07。変更なし):
--   Continental(公式APIの permRimRange_dtacs):
--     137 GP5000 S TR 25: 13-21 / 138 28: 15-23 / 139 30: 16-25 / 140 32: 16-25
--     141 GP5000 AS TR 28: 15-23 / 459 32: 16-25 / 460 35: 17-27
--     142 AERO 111 29: 16-25
--   Vittoria(公式ページが参照するETRTO推奨表):
--     https://int.vittoria.com/blogs/magazine/vittoria-is-member-of-etrto
--     表の画像 https://cdn.shopify.com/s/files/1/0819/6345/0685/files/ETRTO-Table.webp
--     25-27mm: 13-22 / 28mm: 15-23 / 29-34mm: 16-25
--     131 28: 15-23 / 143 26: 13-22 / 144 28: 15-23 / 145 30: 16-25
--     146 28: 15-23 / 147 28: 15-23 / 461 32: 16-25 / 462 30: 16-25
--     463 32: 16-25
--   Schwalbe(公式のETRTO 2024準拠表):
--     https://www.schwalbe.com/en/technology-faq/tire-dimensions/
--     表の画像 https://s3-fsn.scale.sc/schwalbe.public/prod-sde/media/9f/bb/95/1715070780/reifen-felgen-kombination-tabelle-EN.png
--     25mm: 15-22 / 28mm: 16-23 / 30mm・32mm: 16-25
--     133 28: 16-23 / 151 25: 15-22 / 152 30: 16-25 / 153 32: 16-25
--     154 28: 16-23 / 155 28: 16-23
--   TUFO(公式互換表):
--     https://www.tufo.com/r/files/79723/download/TUFO_tab_A4_TIRE_WIDTHS%20(002).pdf
--     28mmは●推奨が19C/21C、○可が17C/23Cのため17-23
--     453 Comtura Prima TT / 454 Endurance 7TR / 455 Comtura Aero / 456 Comtura 4 TR
--     はすべて17-23
--   * 既存値はいずれも今回確認した公式値と一致したため、UPDATEは行わない
--     (更新0件。再実行しても値は変わらない)
--
-- 未登録のまま残したもの(18件):
--   Continental Grand Prix 5000(チューブタイプ)4件:
--     129 700x25C / 130 700x28C / 457 700x30C / 458 700x32C
--     公式APIの最小・最大・推奨リム内幅がすべて "000" で未公表
--   Pirelli 6件:
--     132 P ZERO Race TLR 28 / 148 同SpeedCORE 28 / 149 同30 /
--     150 P ZERO Race Tube Type 28 / 464 P ZERO Race TLR RS 28 /
--     465 Cinturato Velo TLR 32
--     公式ページ・FAQに推奨リム内幅の記載なし
--   Michelin 5件:
--     134 Power Cup TLR 28 Black / 135 同28 Classic / 466 同30 /
--     156 Power Cup Competition Line 25 / 157 同28
--     公式ページ・FAQに推奨リム内幅の記載なし
--   Panaracer 3件:
--     159 GravelKing Slick TLR 35 / 468 GravelKing Slick R TLR 40 /
--     551 GravelKing SK 650Bx48
--     公式のGravelKing製品ページ・サイズ適合表にリム内幅の記載なし
--     (AGILEST TLR/FAST TLRの適合表はGravelKingには適用できない)
PRAGMA foreign_keys = ON;

-- 対応リム内幅の下限(新規登録3件)
-- 出典: Panaracer公式のAGILEST TLR Q&A PDFとAGILEST FAST TLRのサイズ適合表
-- AGILEST TLRの28-622・30-622、AGILEST FAST TLRの28-622はいずれも17
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (136, 'min_rim_inner_width_mm', '17', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (467, 'min_rim_inner_width_mm', '17', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (158, 'min_rim_inner_width_mm', '17', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 対応リム内幅の上限(新規登録3件)
-- 28-622は23(25TCは非推奨/×)、30-622は25(25TCまで適合)
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (136, 'max_rim_inner_width_mm', '23', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (467, 'max_rim_inner_width_mm', '25', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (158, 'max_rim_inner_width_mm', '23', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
