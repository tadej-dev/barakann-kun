-- ホイールのリム対応（フックあり/フックレス）とリム内幅を補完する
-- 目的:
--   0076 で未登録だった13件のうち、0092で削除される550を除く12件に rim_tire_interface を登録する
--   公式スペックで確認できた rim_inner_width_mm もあわせて登録する
-- 方針:
--   - メーカー公式を最優先する（AGENTS.md）
--   - 公式ページが取得できない場合は販売店・専門メディアの表記を使い、非公式と明記する
--   - 「チューブ式クリンチャーも使用可」と確認できたリムは hooked とする
--     （2-Way Fit・TLR/Clincher・Clincher/Tubeless の表記など）
--   - チューブレス専用でフックレスと明記されたリムは hookless とする
--   - 前後でリム内幅が異なる場合は広い側を登録する（0076 の Reserve と同じ扱い）
--   - 再実行しても重複しないよう INSERT OR IGNORE を使う
-- 出典（確認日 2026-12-07。公式/非公式を明記）:
--   公式:
--     Shimano WH-RS710-C46-TL-F 商品ページ
--       https://bike.shimano.com/en-NA/products/components/pdp.P-WH-RS710-C46-TL-F.html
--       Tire Type Tubeless / Wheel size 622 x 21C / Internal width 21mm /
--       External width 28mm / 12mm E-THRU / CENTER LOCK
--       * フック形状の記載は公式ページ・取扱説明書に無い。hooked の根拠は下記の非公式情報
--     Shimano 2026-2027 Specifications（Ver. 3.0, Nov. 24, 2026）p.149
--       https://productinfo.shimano.com/pdfs/product/thisyear/2026-2027_Specifications_v030_en.pdf
--       WH-RS710-C46-TL は 622 x 21C / Tubeless / Internal width 21 / 12mm E-THRU
--     Campagnolo Zonda GT 商品ページ
--       https://www.campagnolo.com/jp-en/zonda-gt/WWGZONDAGT.html
--       Tire system 2-Way Fit / Internal width 23mm / External width 28mm /
--       Rim height 29.5mm / C23 / AFS disc
--       2-Way Fit はチューブレスとクリンチャーの両対応（hooked）
--     Campagnolo Bora WTO 33 Disc Brake（Web Archive の2023-12-01スナップショット）
--       https://web.archive.org/web/20231201220741/https://www.campagnolo.com/au-en/bora-wto-33-disc-brake/WWRBORAWTO33DB.html
--       Tyres Clincher / Tubeless / Tubeless ready / Internal diameter of rim 19mm /
--       Profile height 33mm / 2-Way Fit
--     DT Swiss PRC 1400 SPLINE 商品ページ
--       https://www.dtswiss.com/en/wheels/wheels-road/performance/prc-1400-spline
--       Rim Carbon, Hooked / Crotchet tubeless TC / Inner Width 18mm / Rim height 35mm
--       * 公式ページのモデルはリムブレーキ版（5mm QR）。DBの対象はディスク版だが
--         リムは同一で、ディスク版の18mmは下記販売店表記とも一致する
--     Elitewheels Drive 50D II 商品ページ
--       https://www.elite-wheels.com/product/drive-50d-ii-disc-brake-carbon-spoke-road-wheelset/
--       Tire Compatibility Clincher/Tubeless / Bead Type Hooked /
--       Inner Width 23mm / Outer Width 31mm / Rim Depth 50mm
--     Elitewheels Drive SL 48D CS 商品ページ
--       https://www.elite-wheels.com/product/drive-sl-48d-cs-carbon-spoke-road-wheels/
--       Tire Compatibility Clincher/Tubeless / Bead Type Hooked /
--       Inner Width 25mm / Outer Width F36/R34mm / Rim Depth 48mm
--     Trek Bontrager Aeolus RSL 37/51/62/75 TLR Disc 商品ページ
--       https://www.trekbikes.com/us/en_US/equipment/cycling-components/bike-wheels/road-bike-wheels/bontrager-aeolus-rsl-37-tlr-disc-road-wheel/p/31548/
--       https://www.trekbikes.com/us/en_US/equipment/cycling-components/bike-wheels/road-bike-wheels/bontrager-aeolus-rsl-51-tlr-disc-road-wheel/p/34500/
--       https://www.trekbikes.com/gb/en_GB/equipment/cycling-components/bike-wheels/road-bike-wheels/bontrager-aeolus-rsl-62-tlr-disc-road-wheel/p/34501/
--       https://www.trekbikes.com/us/en_US/equipment/cycling-components/bike-wheels/road-bike-wheels/bontrager-aeolus-rsl-75-tlr-disc-road-wheel/p/34502/
--       Type Tubeless Ready (TLR)/Clincher / Rim width (inner) 21/23/23/23mm /
--       Rim depth 37/51/62/75mm / CenterLock disc / 12mm thru axle
--   非公式:
--     BikeRadar Shimano 105 RS710 C46 レビュー
--       https://www.bikeradar.com/reviews/components/wheels/wheel-sets/shimano-105-rs710-c46-carbon-wheelset-review
--       The rim is hooked for full compatibility across clincher and tubeless setups
--     bike24 WH-RS710-C46-TL-F（販売店）
--       https://www.bike24.com/p2608813.html
--       tire type clincher, Tubeless compatible / construction hooked / inner width 21mm
--     DT Swiss PRC 1400 SPLINE DB 35（販売店）
--       https://www.bikeacademyshop.com/en/41841-dt-swiss-prc-1400-spline-db-35mm-wheelset
--       Front wheel PRC 1400 SPLINE db 35 12/100mm / Rim inner width 18mm / TIRE INTERFACE Hooked
--     Syncros Capital SL 40（専門メディア）
--       https://road.cc/content/review/syncros-capital-sl-40-wheelset-311179
--       The Capital SLs boast a 23mm internal width at the front, a 25mm inner width at the rear /
--       at under 1,200g the Capital SLs belong to the latter category（hookless）
--       https://www.cyclist.co.uk/reviews/syncros-capital-sl-40-wheels-review
--       The rims are hookless
--     Syncros Capital SL Aero 60（専門メディア）
--       https://escapecollective.com/syncros-capital-sl-aero-wheelset-review-the-best-of-both-worlds/
--       The tubeless and hookless rims also sport generous 23/25 mm front/rear internal widths
--       * Syncros 公式サイトは Incapsula で取得できず、公式ページの内容を直接確認できない
-- 未登録:
--   なし（対象12件すべて rim_tire_interface を登録。rim_inner_width_mm も全件登録）
--   アクスル・ハブ幅・フリーハブ等は今回の対象外のため未登録のまま

PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    -- Shimano WH-RS710-C46-TL（内幅は公式値。フック形状の根拠は非公式）
    (93, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (93, 'rim_inner_width_mm', '21', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Campagnolo Zonda GT DB C23（公式）
    (99, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (99, 'rim_inner_width_mm', '23', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- DT Swiss PRC 1400 SPLINE 35（公式のリムブレーキ版。DB版の内幅は非公式）
    (120, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (120, 'rim_inner_width_mm', '18', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Campagnolo Bora WTO 33 Disc（公式アーカイブ）
    (121, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (121, 'rim_inner_width_mm', '19', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Elitewheels Drive 50D II（公式）
    (441, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (441, 'rim_inner_width_mm', '23', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Elitewheels Drive SL 48D CS（公式）
    (443, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (443, 'rim_inner_width_mm', '25', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Syncros Capital SL 40（非公式。内幅は前23mm/後25mmのため広い側を登録）
    (560, 'rim_tire_interface', 'hookless', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (560, 'rim_inner_width_mm', '25', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Syncros Capital SL Aero 60（非公式。内幅は前23mm/後25mmのため広い側を登録）
    (561, 'rim_tire_interface', 'hookless', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (561, 'rim_inner_width_mm', '25', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Bontrager Aeolus RSL 37 TLR Disc（公式）
    (575, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (575, 'rim_inner_width_mm', '21', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Bontrager Aeolus RSL 51 TLR Disc（公式）
    (576, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (576, 'rim_inner_width_mm', '23', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Bontrager Aeolus RSL 62 TLR Disc（公式）
    (577, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (577, 'rim_inner_width_mm', '23', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

    -- Bontrager Aeolus RSL 75 TLR Disc（公式）
    (578, 'rim_tire_interface', 'hooked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (578, 'rim_inner_width_mm', '23', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
