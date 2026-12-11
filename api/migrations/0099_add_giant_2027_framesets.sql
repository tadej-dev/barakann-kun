-- Giant 2027フレームセット(Propel Pro / TCR SL / TCR Pro)を登録する
-- 目的:
--   Giant日本公式の2027フレームセットのうち、必須規格と重量の出典が揃う3件を登録する
--   (Propel Advanced SL Framesetは登録済みid 8のため対象外)
-- 出典(2026-12-11 調査。数値は原文を直接取得して確認):
--   [価格・重量・最大タイヤ幅・フレーム/フォーク/ポスト構成]
--     Giant Japan公式 各フレームセットページ(giant-bicycles.com/jp/bikes-*-frameset-2027)
--     Propel Pro: ¥363,000 / Weight FRAME 980g, FORK 375g (M) / Max Tire Clearance 32mm
--     TCR SL: ¥528,000 / Weight FRAME 780g, FORK 340g (XS・サテングレイシャーテール) / 33mm
--     TCR Pro: ¥330,000 / Max Tire Clearance 33mm(重量はMY25公式発表を参照、下記)
--   [TCR Proの重量]
--     Giant Japan公式発表(2025年式) https://www.giant.co.jp/news/bike/10694/
--     「TCR ADVANCED PRO FRAME SET … 重量：FRAME / 840g、FORK / 330g（XS）」
--     2027年モデルも第10世代の継続仕様のため同値を登録する(出典の年式差はdescriptionに明記)
--   [ブレーキマウント]
--     Propel Pro / TCR Pro: Novo Cicli販売店スペックで前後ともflat mount disc brakeと明記
--     https://www.novocicli.com/en/products/giant-propel-advanced-pro-frameset-ff
--     https://www.novocicli.com/en/products/giant-tcr-advanced-pro-frameset
--     TCR SL: 同一フォーク(Advanced SL-grade)のPro版仕様と完成車TCR SL 0の装着キャリパー
--     (Shimano Dura-Ace hydraulic。BR-R9270系はflat mount型のみ)から前後flat mountと判断する
--     (公式フレームセット表には形式名が無く、Novo Cicliは非公式販売店である点も明記する)
--   [BB規格]
--     TCR SL/Pro: Giant Store京都紫明通 https://giant-store.jp/shimeidori/bike/17649/
--     「TCRのBB規格は BB86（PF86）」「シェル内径41mm」「シェル左右幅86.5mm」
--     (公式テクノロジー文は「幅86mm」。86.5mmは販売店の実測表記)
--     Propel Pro: Giant AU公式Propel SL頁「Bottom Bracket BB86 accepts press fit style BB only」
--     + PowerCore 86.5mm wide designの記載。同一プラットフォームの既存Propel SL(id 8)の登録値(bb86/86.5)に合わせる
--   [シートポスト重量]
--     Propel Pro(Vector): Giant公式部品ページ(2023年以降向けVector)
--     https://www.giant-bicycles.com/se/vector-seatpost-for-propel-2023
--     Weight (g) 189 / Diameter Aerosystem shaping only
--     Compatible with model year 2023 and onward Propel frames
--     (2027付属ポストのオフセット表記-5/+15mmと単体品Offset 4mm表記の一致は未確認。同製品として登録する)
--     TCR SL(ISP): Giant公式TCR Testing Results https://www.giant-bicycles.com/jp/tcr-testing
--     SLのSeatpost/ISP Clamp 107g(MY25・Mサイズ条件)。2027 SLのISPクランプにも同値を登録する
--     (AU公式Extrasは20mm/45mmの2種ISPクランプ同梱を示すが、重量の内訳はテスト結果表に従う)
--     TCR Pro(Variant): Giant公式部品ページ
--     https://www.giant-bicycles.com/jp/variant-seatpost-for-2024plus-tcr-2024
--     Weight: 195g / Diameter: Aerosystem Shaping
--   [コックピット]
--     3件ともステム/ハンドルはフレームセットに含まない(公式スペック表にStem/Handlebar行なし)
--     フォークはOverDrive Aero D型コラム+専用ステム必須だが、完成車は別体ステム+ハンドル構成のため
--     cockpit_connection=either(専用ステムの要否はcockpit_interface=giant_overdrive_aeroの一致で判定する)
--     既存Propel SL(id 8)も同じ根拠でeitherへ修正する(本マイグレーション末尾のUPDATE)
-- 方針・注意:
--   - Defy Advanced SL/Pro Framesetは、BB形式(PressFit系のみでトークン判別不可)・
--     ブレーキマウント形式名・D-Fuse SLRポスト重量の出典が揃わず見送り(公式重量ペアのみ確認済み)
--   - TCR Advanced Rim BrakeとTrinity(TT)は対象外(リムブレーキ/TT方針)
PRAGMA foreign_keys = ON;

-- 再実行しても重複しないよう、対象フレームを先に削除する(関連行はCASCADEで消える)
-- 保存構成から参照されている場合はDELETEが失敗する(ON DELETE RESTRICT)
DELETE FROM parts
WHERE brand_id = 7 AND name IN ('Giant Propel Advanced Pro', 'Giant TCR Advanced SL', 'Giant TCR Advanced Pro');

-- フレーム本体
INSERT INTO parts (category_id, brand_id, name, model_name, variant_name, edition, price, price_updated_at, weight, description, model_year, created_at, updated_at) VALUES
    (1, 7, 'Giant Propel Advanced Pro', 'Giant Propel Advanced Pro', NULL, NULL, 363000, '2026-12-11 00:00:00', 1355,
     '重量はフレーム＋フロントフォークの合計(フレーム980g＋フォーク375g、Mサイズ)。重量の出典: メーカー公式。Vectorシートポスト付属(189g、2023年以降向け公式部品ページの値。付属品との同一性は未確認)。ステム/ハンドルは別売。',
     2027, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 7, 'Giant TCR Advanced SL', 'Giant TCR Advanced SL', NULL, NULL, 528000, '2026-12-11 00:00:00', 1120,
     '重量はフレーム＋フロントフォークの合計(フレーム780g＋フォーク340g、XS・サテングレイシャーテール色)。重量の出典: メーカー公式。ISPクランプ付属(107g、MY25公式テスト結果の値)。ステム/ハンドルは別売。',
     2027, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 7, 'Giant TCR Advanced Pro', 'Giant TCR Advanced Pro', NULL, NULL, 330000, '2026-12-11 00:00:00', 1170,
     '重量はフレーム＋フロントフォークの合計(フレーム840g＋フォーク330g、XS)。重量の出典: メーカー公式(MY25発表値。同世代継続仕様)。Variantシートポスト付属(195g)。ステム/ハンドルは別売。',
     2027, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 規格(3件共通のプラットフォーム仕様と個別値を登録する)
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT p.id, v.column2, v.column3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
    ('Giant Propel Advanced Pro', 'wheel_diameter',    '700C'),
    ('Giant Propel Advanced Pro', 'bb_standard',       'bb86'),
    ('Giant Propel Advanced Pro', 'bb_shell_width_mm', '86.5'),
    ('Giant Propel Advanced Pro', 'brake_mount',       'flat_mount'),
    ('Giant Propel Advanced Pro', 'max_tire_width_mm', '32'),
    ('Giant Propel Advanced Pro', 'cockpit_interface', 'giant_overdrive_aero'),
    ('Giant Propel Advanced Pro', 'cockpit_connection', 'either'),
    ('Giant Propel Advanced Pro', 'steerer_standard',  'giant_overdrive_aero'),
    ('Giant Propel Advanced Pro', 'front_axle',        '12x100'),
    ('Giant Propel Advanced Pro', 'rear_axle',         '12x142'),
    ('Giant Propel Advanced Pro', 'weight_scope',      'frame_and_fork'),
    ('Giant Propel Advanced Pro', 'frame_weight_g',    '980'),
    ('Giant Propel Advanced Pro', 'fork_weight_g',     '375'),
    ('Giant Propel Advanced Pro', 'weight_source',     'official'),
    ('Giant TCR Advanced SL', 'wheel_diameter',    '700C'),
    ('Giant TCR Advanced SL', 'bb_standard',       'bb86'),
    ('Giant TCR Advanced SL', 'bb_shell_width_mm', '86.5'),
    ('Giant TCR Advanced SL', 'brake_mount',       'flat_mount'),
    ('Giant TCR Advanced SL', 'max_tire_width_mm', '33'),
    ('Giant TCR Advanced SL', 'cockpit_interface', 'giant_overdrive_aero'),
    ('Giant TCR Advanced SL', 'cockpit_connection', 'either'),
    ('Giant TCR Advanced SL', 'steerer_standard',  'giant_overdrive_aero'),
    ('Giant TCR Advanced SL', 'front_axle',        '12x100'),
    ('Giant TCR Advanced SL', 'rear_axle',         '12x142'),
    ('Giant TCR Advanced SL', 'weight_scope',      'frame_and_fork'),
    ('Giant TCR Advanced SL', 'frame_weight_g',    '780'),
    ('Giant TCR Advanced SL', 'fork_weight_g',     '340'),
    ('Giant TCR Advanced SL', 'weight_source',     'official'),
    ('Giant TCR Advanced Pro', 'wheel_diameter',    '700C'),
    ('Giant TCR Advanced Pro', 'bb_standard',       'bb86'),
    ('Giant TCR Advanced Pro', 'bb_shell_width_mm', '86.5'),
    ('Giant TCR Advanced Pro', 'brake_mount',       'flat_mount'),
    ('Giant TCR Advanced Pro', 'max_tire_width_mm', '33'),
    ('Giant TCR Advanced Pro', 'cockpit_interface', 'giant_overdrive_aero'),
    ('Giant TCR Advanced Pro', 'cockpit_connection', 'either'),
    ('Giant TCR Advanced Pro', 'steerer_standard',  'giant_overdrive_aero'),
    ('Giant TCR Advanced Pro', 'front_axle',        '12x100'),
    ('Giant TCR Advanced Pro', 'rear_axle',         '12x142'),
    ('Giant TCR Advanced Pro', 'weight_scope',      'frame_and_fork'),
    ('Giant TCR Advanced Pro', 'frame_weight_g',    '840'),
    ('Giant TCR Advanced Pro', 'fork_weight_g',     '330'),
    ('Giant TCR Advanced Pro', 'weight_source',     'reference')
) AS v
JOIN parts p
  ON p.brand_id = 7 AND p.name = v.column1;

-- 占有カテゴリ(専用シートポスト/ISPのため選択不可)
INSERT INTO part_blocked_categories (part_id, category_id)
SELECT p.id, 19
FROM parts p
WHERE p.brand_id = 7 AND p.name IN ('Giant Propel Advanced Pro', 'Giant TCR Advanced SL', 'Giant TCR Advanced Pro');

-- 同梱付属品(専用シートポスト類)。フレーム重量はフレーム+フォークのみのため加算対象とする
INSERT INTO part_included_items (part_id, item_name, quantity, included_category_id, created_at, updated_at, weight, is_set_component)
SELECT p.id, v.column2, 1, 19, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, v.column3, 0
FROM (VALUES
    ('Giant Propel Advanced Pro', 'Giant Vector Seatpost',       189),
    ('Giant TCR Advanced SL',     'Giant ISP Seatpost Clamp',    107),
    ('Giant TCR Advanced Pro',    'Giant Variant Seatpost',      195)
) AS v
JOIN parts p
  ON p.brand_id = 7 AND p.name = v.column1;

-- 既存Propel Advanced SL(id 8)の接続方式も同一根拠でeitherへ修正する
UPDATE part_specifications
SET spec_value = 'either', updated_at = CURRENT_TIMESTAMP
WHERE part_id = 8 AND spec_key = 'cockpit_connection';
