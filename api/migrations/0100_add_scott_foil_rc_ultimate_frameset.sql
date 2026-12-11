-- SCOTT FOIL RC ULTIMATE HMX SL FRAME SETを登録する
-- 目的:
--   Y's Road掲載フレームのうち、既存登録Foil RC(id 9、PRO HMX)と同一プラットフォームで
--   グレードの異なるUltimate HMX SLを別行として登録する
-- 出典(2026-12-11 調査。数値は原文を直接取得して確認):
--   [価格・重量・サイズ展開]
--     Y's Road https://online.ysroad.co.jp/shop/g/g7616185387893/ (S、年式2026、770,000円税込)
--     Y's Road https://online.ysroad.co.jp/shop/g/g7616185221951/ (XS、年式2025、693,000円税込)
--     両頁の仕様表で重量970g/440gとシートポスト記載が同一のため、2026年式として単一行で登録する
--     仕様表: Frame 970g / Fork 440g(サイズ条件の明記なし)
--   [BBシェル幅・最大タイヤ幅・最大ローター径・ヘッドセットベアリング]
--     Scott公式FOIL RCマニュアル
--     https://asset-misc.scott-sports.com/Foi/Foil_RC_Manual_A4_2022_Scott-Sports_EN.pdf
--     BB Housing 41 x 86.5mm / Max Tyre Size 30mm
--     Front Max/Min 180mm/140mm、Rear Max/Min 160mm/140mm
--   [プラットフォーム同一性(ブレーキ・コックピット・シートポスト・アクスル)]
--     既存登録id 9(SCOTT FOIL RC PRO HMX、517,000円)と同一ジオメトリ・同一ヘッドセット
--     (Syncros FOIL RC Integrated)・同一シートポスト(Syncros Duncan SL Aero CFT)・同一サイズ展開
--     差異はカーボングレード(HMX→HMX SL)のみで、PRO頁仕様表985+475gに対しUltimateは970+440g
--     Ultimate頁にコックピット/ブレーキ形式の明記は無いため、id 9の登録値に準拠する
--     (cockpit_interface=scott_foil_ic、brake_mount=flat_mount、ステム/ハンドル占有+同梱Creston iC 335g)
--     同梱コックピット335gとシートポスト275gはいずれもid 9からの転用であり、Ultimate頁に同梱の明記は無い
--     マニュアル(2022年FOIL RC版)は同一プラットフォーム(id 9)の前提で本モデルのBB/タイヤ/ローター値に準用する
-- 方針・注意:
--   - 価格は2026年式S頁の770,000円(税込)で登録する(XS頁2025年式の693,000円は別年式価格のため採用しない)
--   - 重量は正規販売店掲載のメーカー仕様表転載970+440g(サイズ条件明記なし)で、出典は販売店頁のためreferenceとする
--   - 同じ調査で次は出典不足で見送った: Ridley Falcn/Noah 3.0/Noah Fast(コックピットとポスト重量なし)、
--     Bridgestone RP9(フォーク重量の分解値とタイヤ上限なし)、RP8/RL8D(フォーク重量なし)、
--     Cervelo R5(SP33重量とタイヤ公称値なし)、Soloist(SP27重量なし)、Orca Aero(重量・BB・ブレーキなし)、
--     Cannondale CAAD14(フレーム/フォーク重量なし)、Merida Reacto 8000/10K(ブレーキ形式名とポスト重量なし)、
--     LOOK 785 HUEZ RS(最大タイヤ幅とポスト情報なし)
PRAGMA foreign_keys = ON;

-- 再実行しても重複しないよう、対象フレームを先に削除する(関連行はCASCADEで消える)
-- 保存構成から参照されている場合はDELETEが失敗する(ON DELETE RESTRICT)
DELETE FROM parts
WHERE brand_id = 8 AND name = 'Scott Foil RC Ultimate Frameset';

-- フレーム本体
INSERT INTO parts (category_id, brand_id, name, model_name, variant_name, edition, price, price_updated_at, weight, description, model_year, created_at, updated_at) VALUES
    (1, 8, 'Scott Foil RC Ultimate Frameset', 'Scott Foil RC Ultimate', NULL, NULL, 770000, '2026-12-11 00:00:00', 1410,
     '重量はフレーム＋フロントフォークの合計(フレーム970g＋フォーク440g、サイズ条件は出典に明記なし)。重量の出典: 参考値(正規販売店掲載のメーカー仕様表転載・サイズ条件不明)。PRO HMX(id 9)と同一プラットフォームのHMX SLグレード。専用コックピットとシートポストが付属する前提で占有させる。',
     2026, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 規格(既存id 9と同一プラットフォームの値を準用し、重量と価格のみ本モデルの値を使う)
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT p.id, v.column1, v.column2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
    ('wheel_diameter',    '700C'),
    ('bb_standard',       'bb86'),
    ('bb_shell_width_mm', '86.5'),
    ('brake_mount',       'flat_mount'),
    ('max_tire_width_mm', '30'),
    ('max_rotor_diameter_front_mm', '180'),
    ('max_rotor_diameter_rear_mm',  '160'),
    ('min_rotor_diameter_rear_mm',  '140'),
    ('cockpit_interface', 'scott_foil_ic'),
    ('cockpit_connection', 'integrated_only'),
    ('steerer_standard',  'tapered_1_1_8_1_5'),
    ('front_axle',        '12x100'),
    ('rear_axle',         '12x142'),
    ('weight_scope',      'frame_and_fork'),
    ('frame_weight_g',    '970'),
    ('fork_weight_g',     '440'),
    ('weight_source',     'reference')
) AS v
CROSS JOIN parts p
WHERE p.brand_id = 8 AND p.name = 'Scott Foil RC Ultimate Frameset';

-- 占有カテゴリ(専用コックピット+専用シートポストのため選択不可。id 9と同一)
INSERT INTO part_blocked_categories (part_id, category_id)
SELECT id, v.column1
FROM (VALUES (16), (17), (19)) AS v
CROSS JOIN parts p
WHERE p.brand_id = 8 AND p.name = 'Scott Foil RC Ultimate Frameset';

-- 同梱付属品(id 9と同一部品のため同値で登録する)
INSERT INTO part_included_items (part_id, item_name, quantity, included_category_id, created_at, updated_at, weight, is_set_component)
SELECT p.id, v.column1, 1, v.column2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, v.column3, 0
FROM (VALUES
    ('Syncros Creston iC SL Aero Combo',        16, 335),
    ('Syncros Duncan SL Aero CFT Seatpost',     19, 275)
) AS v
CROSS JOIN parts p
WHERE p.brand_id = 8 AND p.name = 'Scott Foil RC Ultimate Frameset';
