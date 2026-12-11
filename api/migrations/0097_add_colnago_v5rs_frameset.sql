-- Colnago V5Rs フレームセットを登録する(ディスクロード系の追加)
-- 目的:
--   Shifta掲載のColnagoディスク系フレームのうち、必須規格と重量の出典が揃うV5Rsを登録する
--   同じブランチ(feature/register-road-disc-frames)へ他メーカーも順次追加する前提
-- 出典(2026-12-10 調査。数値は原文を直接取得して確認):
--   [価格・BB・タイヤクリアランス・ヘッドセット・付属パーツ・CC.01別売]
--     Colnago Japan公式 https://shifta.jp/colnago/product/v5rs
--     「フレームセット ￥1,089,000（税別 ¥990,000）」
--     「BB規格 – BSA」「タイヤクリアランス – 実寸で最大32mm」
--     「Up bearings 1"1/8 – Bottom bearings 1"1/4 + cup」
--     「CC.01 Integrated Handlebarはオプション販売（￥148,500税込）」
--     「付属パーツ – シートポスト、ヘッドセット」
--   [重量(フレーム/フォーク)]
--     Colnago公式ホワイトペーパー https://a.storyblok.com/f/263970/x/25a1436486/colnago-v5rs-white-paper.pdf
--     Size 485: Ready-to-paint frame 685g / Fork 342g / Total frame-kit 1027g
--     (Ready-to-paint は塗装前・取り外し可能パーツなしの条件)
--   [ブレーキマウント・BBシェル幅・ホイール径・アクスル・ヘッドセットベアリング寸法]
--     Colnago公式マニュアル
--     https://a.storyblok.com/f/263970/x/ab938aebc5/v5rs-mounting-support-manual-en.pdf
--     Technical Information: "Brake Mount Type Flat Mount disc rear - 140 mm rotor
--       (160 mm with spacer) Post Mount front 160 mm" / "Wheel Size 700c"
--     "BB Type BSA – 68 mm" / "Upper Headset Bearing Dimensions 1-1/8; 41x30x7;"
--     "Lower Headset Bearing Dimensions 1-1/4; 47x35x7;"
--     "Front Axle Dimensions Thru-axle 12mm – 100 mm hub"
--     "Rear Axle Dimensions Thru-axle 12mm – 142 mm hub - UDH Thread"
--     "Maximum Tire Width (Actual)* 32 mm with 4 mm clearance"
--     "Custom V5Rs Seatpost"(専用ポスト)
--   [CC.01互換]
--     Colnago公式 https://www.colnago.com/en-us/products/handlebar-cc01-regular
--     "Compatibility C68, V5Rs, V4Rs, C68 Gravel, C68 Allroad"
--     コックピット接続方式は一体型専用(integrated_only)とする:
--     マニュアル部品表にD-Shape Plug / D-Shape Expander / Top Cap CC01 – D-Shapeがあり、
--     組立手順に「D-shape Expander (N.18) and D-shape Plug (N.17) should be aligned with
--     the steering tube cut surface」とある。コラム上端がD字断面のため丸型コラム用の
--     通常ステムは装着できず、CC.01一体型専用と判断する
--   [シートポスト重量]
--     Colnago公式 https://www.colnago.com/en-us/products/v5rs-seatpost-15mm-setback
--     "Weight 190g" / "Diameter Custom aerodynamic shape for V5Rs"
--     マニュアル部品表の付属ポストは「V5Rs Seatpost -15 mm offset」で、公式スペア品の
--     15mmセットバック品と同一とみなす(同一品であることの直接の明記は無い)
-- 方針・注意:
--   - ブレーキは前ポストマウント/後フラットマウントのため、単一トークンの
--     brake_mountには後輪側のflat_mountを登録する(前輪はポストマウント台座
--     フラットマウントキャリパーはアダプターで前輪に装着できる)
--   - 重量は未塗装(size 485)のフレーム+フォーク合計。出典は公式のため
--     weight_source=official とする
--   - CC.01は別売のため占有カテゴリ(16/17)は付けない
--   - cockpit_system / cockpit_replaceable は出典が無いため未登録
--   - 最大ローター径は前後別キーで登録する(前160mm / 後160mm)。後輪は140mm標準で160mmはスペーサー併用時
--   - 保存構成から参照されている場合は再実行時のDELETEが失敗する(ON DELETE RESTRICT)
--   - 同じ調査で次は登録ゲート(フォーク重量・付属コックピット重量・フレームセット価格の出典)を
--     満たさず見送った: C72、C68 Road、C68 Allroad(フォーク重量なし)、
--     Y1Rs(CC.Y1重量なし)、V4(フレームセット価格なし)、STEELNOVO(フォーク重量なし)
PRAGMA foreign_keys = ON;

-- 再実行しても重複しないよう、対象フレームを先に削除する(関連行はCASCADEで消える)
DELETE FROM parts
WHERE brand_id = 13 AND name = 'Colnago V5Rs';

-- フレーム本体
INSERT INTO parts (category_id, brand_id, name, model_name, variant_name, edition, price, price_updated_at, weight, description, model_year, created_at, updated_at) VALUES
    (1, 13, 'Colnago V5Rs', 'Colnago V5Rs', NULL, NULL, 1089000, '2026-12-10 00:00:00', 1027,
     '重量はフレーム＋フロントフォークの合計(フレーム685g＋フォーク342g、サイズ485・未塗装)。重量の出典: メーカー公式(ホワイトペーパー)。前ブレーキはポストマウント、後ブレーキはフラットマウント。CC.01コックピットは別売でフレームセットに含まない。専用シートポスト付属。',
     2025, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 規格
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT id, v.column1, v.column2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
    ('wheel_diameter',       '700C'),
    ('bb_standard',          'bsa'),
    ('bb_shell_width_mm',    '68'),
    ('brake_mount',          'flat_mount'),
    ('max_tire_width_mm',    '32'),
    ('max_rotor_diameter_front_mm', '160'),
    ('max_rotor_diameter_rear_mm',  '160'),
    ('cockpit_interface',    'colnago_cc01'),
    ('cockpit_connection',   'integrated_only'),
    ('steerer_standard',     'tapered_1_1_8_1_1_4'),
    ('front_axle',           '12x100'),
    ('rear_axle',            '12x142'),
    ('weight_scope',         'frame_and_fork'),
    ('frame_weight_g',       '685'),
    ('fork_weight_g',        '342'),
    ('weight_source',        'official')
) AS v
CROSS JOIN parts p
WHERE p.brand_id = 13 AND p.name = 'Colnago V5Rs';

-- 占有カテゴリ(専用シートポストのため選択不可)
INSERT INTO part_blocked_categories (part_id, category_id)
SELECT id, 19 FROM parts
WHERE brand_id = 13 AND name = 'Colnago V5Rs';

-- 同梱付属品(専用シートポスト)。フレーム重量はフレーム+フォークのみのため加算対象とする
INSERT INTO part_included_items (part_id, item_name, quantity, included_category_id, created_at, updated_at, weight, is_set_component)
SELECT id, 'Colnago V5Rs Seatpost', 1, 19, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 190, 0
FROM parts
WHERE brand_id = 13 AND name = 'Colnago V5Rs';
