-- Orbea Orca OMR Frameset 2024を登録する
-- 目的:
--   既存登録のOrca OMX(id 28)と同一プラットフォームのOMRを出典付きで追加する
-- 出典(2026-12-11 調査。数値は原文を直接取得して確認):
--   [価格]
--     ヤマシゲサイクル(国内販売店ブログ、2024-07-16)
--     https://ameblo.jp/yamashige5178/entry-12873261101.html
--     「ORCA OMRフレームセット ￥460,900」(税区分の明記なし。国内店頭表示のため税込として登録する)
--   [重量・タイヤ・BB・コックピット方式・シートポスト径]
--     Escape Collective
--     https://escapecollective.com/2024-orbea-orca-tech-details-weights-prices-models/
--     "pushes the claimed frame weight up to 1,030 g, and the corresponding fork up to 410 g"
--     "official clearance for tires up to 32 mm wide"
--     "Orbea's preferred BB386EVO press-fit bottom bracket format"
--     "the traditional 27.2 mm-diameter round seatpost"
--     BLUE PAPER技術仕様(p.16): "HEADSET STANDARD Orbea ICR HS01" /
--       "Compatible with standard stems with the use of the internal wiring adapter
--       in HS01 headset"
--     のためcockpit_connection=either、cockpit_system=orbea_icr(既存OMXと同一プラットフォーム)
--     OMR重量のサイズ条件は出典に明記が無い（OMXは同記事で53cm・塗装/ハードウェア込みと明記）
--   [ブレーキマウント・最大ローター径・BBシェル幅・付属ステムのクランプ径と重量]
--     Orbea BLUE PAPER ORCA OMX-OMR 2024
--     https://velomarket-cska.ru/resources/manuals/Orbea/ORCA_OMX_OMR_2024_BLUEPAPER_EN_ES_DE_FR_IT_14-07-25.pdf
--     "FRONT BRAKE Disc. Flat Mount* MINIMUM/MAXIMUM FRONT DISC SIZE 140 mm/160 mm"
--     "REAR BRAKE Disc. Flat Mount* MINIMUM/MAXIMUM REAR DISC SIZE 140 mm / 160 mm"
--     "BB386EVO BOTTOM BRACKET SHELL WIDTH 86.5 mm"
--     OC ST-RP10: "Ø HANDLEBARS 31.8 mm" / "WEIGHT 200 g (100 mm)"
--   [ステム付属]
--     Contender Bicycles https://contenderbicycles.com/products/orbea-orca-omr-frameset-2024.js
--     KEY FEATURESに "OC Road Performance RP10 Stem" をフレームセット構成に記載
-- 方針・注意:
--   - 重量はメディア経由のメーカー公称値でサイズ条件が不明のためweight_source=referenceとする
--   - 付属ステム(RP10)は占有カテゴリ17とし、付属品として200gを登録する(Tarmac SL8の先例に従う)
--     既存のOMX(id 28)はステムを占有しておらず扱いが異なるが、本登録では監査の整合性のため占有させる
--   - シートポストはフレームセットに付属しないため占有させず、径27.2mmのみ登録する
--   - Orca Aero(2024年世代/Gen4 2027年モデル)はフレーム重量・BB・ブレーキの出典が揃わず見送り
PRAGMA foreign_keys = ON;

-- 再実行しても重複しないよう、対象フレームを先に削除する(関連行はCASCADEで消える)
-- 保存構成から参照されている場合はDELETEが失敗する(ON DELETE RESTRICT)
DELETE FROM parts
WHERE brand_id = 44 AND name = 'Orbea Orca OMR Frameset';

-- フレーム本体
INSERT INTO parts (category_id, brand_id, name, model_name, variant_name, edition, price, price_updated_at, weight, description, model_year, created_at, updated_at) VALUES
    (1, 44, 'Orbea Orca OMR Frameset', 'Orbea Orca OMR Frameset', NULL, NULL, 460900, '2026-12-11 00:00:00', 1440,
     '重量はフレーム＋フロントフォークの合計(フレーム1030g＋フォーク410g、Escape Collective公称値。サイズ条件は出典に明記なし)。重量の出典: 参考値(非公式・条件不明)。付属ステムOC RP10(100mm時200g)は完成重量へ加算する。シートポストはフレームセット構成に含まれず径27.2mm。',
     2024, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 規格
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT id, v.column1, v.column2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
    ('wheel_diameter',       '700C'),
    ('bb_standard',          'bb386'),
    ('bb_shell_width_mm',    '86.5'),
    ('brake_mount',          'flat_mount'),
    ('max_tire_width_mm',    '32'),
    ('max_rotor_diameter_mm', '160'),
    ('cockpit_interface',    'orbea_icr'),
    ('cockpit_connection',   'either'),
    ('cockpit_system',       'orbea_icr'),
    ('handlebar_clamp_mm',   '31.8'),
    ('seatpost_diameter_mm', '27.2'),
    ('steerer_standard',     'tapered_1_1_8_1_5'),
    ('front_axle',           '12x100'),
    ('rear_axle',            '12x142'),
    ('weight_scope',         'frame_and_fork'),
    ('frame_weight_g',       '1030'),
    ('fork_weight_g',        '410'),
    ('weight_source',        'reference')
) AS v
CROSS JOIN parts p
WHERE p.brand_id = 44 AND p.name = 'Orbea Orca OMR Frameset';

-- 占有カテゴリ(付属ステムのため選択不可)
INSERT INTO part_blocked_categories (part_id, category_id)
SELECT id, 17 FROM parts
WHERE brand_id = 44 AND name = 'Orbea Orca OMR Frameset';

-- 同梱付属品(付属ステム)。フレーム重量はフレーム+フォークのみのため加算対象とする
-- 重量200gは100mm長の公表値(BLUE PAPER OC ST-RP10技術仕様)
INSERT INTO part_included_items (part_id, item_name, quantity, included_category_id, created_at, updated_at, weight, is_set_component)
SELECT id, 'OC Road Performance RP10 Stem', 1, 17, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 200, 0
FROM parts
WHERE brand_id = 44 AND name = 'Orbea Orca OMR Frameset';
