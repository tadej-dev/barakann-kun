-- Y's Road掲載の未登録フレーム7件(RP9/Falcn/CAAD14/Reacto 8000・10K/785 HUEZ RS/R5)を登録する
-- 目的:
--   公式・販売店に加え個人ブログ実測や海外販売店まで確認し、必須規格と重量の出典が揃った7件を登録する
-- 出典(2026-12-11 調査。数値は原文を直接取得して照合):
--   [RP9]
--     ブリヂストン公式 https://www.bscycle.co.jp/anchor/bikes/rp9/
--     前後フラットマウント、装着BBはSM-BB92-41B(BB86)、ステム付属200g・φ31.8、ポスト170g公称
--     個人ブログ実測 https://rbs.ta36.com/?p=46782 (440サイズ: フレーム916.5g/フォーク354.5g/ポスト176.4g)
--     個人ブログ https://road-dr.blog.jp/archives/1082625924.html (GP5000 30Cを実際に装着確認、リアはギリギリ)
--     最大タイヤ幅は公式指定が無く、ブログの伝聞(25-30C対応可能)と30C装着実測の二重根拠で30mmを登録する
--     (タイヤ幅も非公式出典のため参考値として扱う)
--   [Falcn]
--     Y's Road(385,000円、重量946g(XS)/フォーク421g、BB86 41x86.5)
--     https://online.ysroad.co.jp/shop/g/g4560295626331/
--     ミズタニ(日本総代理店) https://www.mizutanibike.co.jp/ridleyproducts/detail/89/ (専用ハンドルは付属しない)
--     タイヤ34mm(実測)、最大ローター160mm、ポスト径27.2mm、ヘッドセット1-1/4-1-1/2
--   [CAAD14]
--     カミハギサイクル https://store.kamihagi.com/products/cannondale-caad14-a-m-frm
--     公称値: フレーム塗装約1,410g(56サイズ、RAWは約1,280g)、フォーク約397g
--     フォークはSuperSix系と同一のDelta Steerer表記があるため、既存SuperSix登録に合わせ
--     cockpit_interface/steerer_standardともcannondale_deltaで登録する
--     Y's Road仕様: BSA68、前後フラットマウント、最大タイヤ32mm、ポスト27.2mm
--   [Reacto 8000/10K]
--     MERIDA日本公式ショップ(8000: 328,900円、1,185+519g(M))
--     https://shop.merida.jp/products/2027-reacto-8000-frame-set
--     同10K https://shop.merida.jp/products/2027-reacto-10k-frame-set (517,000円、950+475g(M))
--     MERIDA公式マニュアル https://manuals.merida-bikes.com/manual?lang=en-GB&rootid=486270&format=html
--     Flatmount(リア140基準・最大160、フロント140 cooler付・最大160)、BB PF86
--     ポスト重量は公称106g(販売店/発売資料)と実測199g(小物込み、FUNQ撮影キャプション)が併存する
--     同梱重量として実測199gを採用する https://www.funq.jp/bicycle-club/article/1051222/
--     (199gはFUNQ撮影車両(CF5文脈)の実測。両グレードでシートピラーが同一製品のため両方へ適用する)
--   [785 HUEZ 2 RS]
--     LOOK JAPAN公式 https://lookcycle-japan.jp/product/785-huez-rs-frameset (649,000円、BB T47 85.5mm)
--     サイクルショップウエムラ https://uemura-cycle.com/products/detail.php?product_id=137608
--     塗装済Sサイズ830g/フォーク360g、最大タイヤ幅32mm、ポスト径27.2mm(ポストはフレームセットに含まれない)
--   [R5]
--     Y's Road(899,800円、フレーム651g(56)/フォーク298g、HB18・SP33付属)
--     https://online.ysroad.co.jp/shop/g/g2026000006482/
--     COG(日本公式)組立マニュアル https://www.cog.inc/cervelo/wp-content/uploads/2025/09/R5_2026_MAUNAL.pdf
--     前フラットマウント160mmローターのみ、BBright、ヘッドセット1-1/4 x 1-1/2
--     COG計測記事 https://www.cog.inc/cervelo/archives/8834 (HB18実測269.4g@400/90、SP33実測135.0g未カット・ヤグラ込)
--     最大タイヤ34mmはCOG R5頁 https://www.cog.inc/cervelo/r5-top の記載を採用する
-- 方針・注意:
--   - Falcnのコックピットインタフェースは新規ridley_fsteerer、R5は新規cervelo_hb18とする
--     (監査語彙とフロントエンド表示ラベルへ同名で追加済み。本体重量はフレーム+フォークのみ)
--   - Noah 3.0/Noah Fastは同梱コックピット(Forza Cirrus Pro/Nimbus Aero)の重量出典が無く見送り
--     (Noah AeroポストはFrame Passport公称135g(350mm)/145g(400mm)を確認済み)
--   - SoloistはSP27重量がスニペットのみで原文照合できず見送り。Orca AeroはRA11重量とブレーキ形式名が無く見送り
--   - RP8は最大タイヤ幅、RL8Dはフォーク重量の出典が無く見送り
PRAGMA foreign_keys = ON;

-- Bridgestoneブランドが未登録のため追加する
INSERT INTO brands (name, created_at, updated_at)
SELECT 'Bridgestone', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM brands WHERE name = 'Bridgestone');

-- 再実行しても重複しないよう、対象フレームを先に削除する(関連行はCASCADEで消える)
-- 保存構成から参照されている場合はDELETEが失敗する(ON DELETE RESTRICT)
DELETE FROM parts
WHERE name IN ('Bridgestone RP9', 'Ridley Falcn', 'Cannondale CAAD14', 'Merida Reacto 8000', 'Merida Reacto 10K', 'LOOK 785 Huez RS Frameset', 'Cervelo R5 Frameset')
  AND brand_id IN (SELECT id FROM brands WHERE name IN ('Bridgestone', 'Ridley', 'Cannondale', 'Merida', 'LOOK', 'Cervelo'));

-- フレーム本体
INSERT INTO parts (category_id, brand_id, name, model_name, variant_name, edition, price, price_updated_at, weight, description, model_year, created_at, updated_at) VALUES
    (1, (SELECT id FROM brands WHERE name = 'Bridgestone'), 'Bridgestone RP9', 'Bridgestone RP9', NULL, NULL, 550000, '2026-12-11 00:00:00', 1272,
     '重量はフレーム＋フロントフォークの合計(フレーム917g＋フォーク355g、440サイズ)。重量の出典: 参考値(個人ブログ実測916.5g/354.5gを丸め)。付属ステム200gと専用ポスト170g(公式公称)は完成重量へ加算する。最大タイヤ幅30mmは個人ブログの装着確認値(公式指定なし)。',
     2025, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 46, 'Ridley Falcn', 'Ridley Falcn', NULL, NULL, 385000, '2026-12-11 00:00:00', 1367,
     '重量はフレーム＋フロントフォークの合計(フレーム946g(XS)＋フォーク421g(コラム長300mm、対象サイズ不明))。重量の出典: 参考値(販売店掲載の仕様表転載)。コックピットは別売(日本総代理店の付属品記載)。ポスト径27.2mm。',
     2026, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 2, 'Cannondale CAAD14', 'Cannondale CAAD14', NULL, NULL, 210000, '2026-12-11 00:00:00', 1807,
     '重量はフレーム＋フロントフォークの合計(フレーム1,410g(56サイズ塗装仕上げ)＋フォーク397g)。重量の出典: 参考値(販売店掲載のメーカー公称値)。アルミフレーム(SmartForm C1)。コックピットは別売。付属シートポスト(SAVE 27.2mm)は重量出典が無いため同梱登録せず径のみ登録する。',
     2026, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 12, 'Merida Reacto 8000', 'Merida Reacto 8000', NULL, NULL, 328900, '2026-12-11 00:00:00', 1704,
     '重量はフレーム＋フロントフォークの合計(フレーム1,185g＋フォーク519g、Mサイズ・付属品除く)。重量の出典: メーカー公式。専用ポスト付属(実測199g、小物込み。公称106g表記も併存する)。コックピットは別売。',
     2027, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 12, 'Merida Reacto 10K', 'Merida Reacto 10K', NULL, NULL, 517000, '2026-12-11 00:00:00', 1425,
     '重量はフレーム＋フロントフォークの合計(フレーム950g＋フォーク475g、Mサイズ・付属品除く)。重量の出典: メーカー公式。第5世代CF5・Di2専用。専用ポスト付属(実測199g、小物込み。公称106g表記も併存する)。コックピットは別売。',
     2027, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 35, 'LOOK 785 Huez RS Frameset', 'LOOK 785 Huez RS', NULL, NULL, 649000, '2026-12-11 00:00:00', 1190,
     '重量はフレーム＋フロントフォークの合計(フレーム830g＋フォーク360g、Sサイズ塗装済み)。重量の出典: 参考値(販売店掲載の仕様値)。785 HUEZ 2 RS。ポスト径27.2mm(ポストは別売)。コックピットは別売。',
     2026, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (1, 1, 'Cervelo R5 Frameset', 'Cervelo R5', NULL, NULL, 899800, '2026-12-11 00:00:00', 949,
     '重量はフレーム＋フロントフォークの合計(フレーム651g(サイズ56)＋フォーク298g)。重量の出典: メーカー公式(ワイズロード掲載のCervelo公式文、サイズ56基準)。HB18(400mm/ステム90mmで実測269g)とSP33(未カット実測135g)が付属し、完成重量へ加算する。',
     2026, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 規格
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT p.id, v.column2, v.column3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
    ('Bridgestone RP9', 'wheel_diameter', '700C'),
    ('Bridgestone RP9', 'bb_standard', 'bb86'),
    ('Bridgestone RP9', 'bb_shell_width_mm', '86.5'),
    ('Bridgestone RP9', 'brake_mount', 'flat_mount'),
    ('Bridgestone RP9', 'max_tire_width_mm', '30'),
    ('Bridgestone RP9', 'cockpit_interface', 'standard_1_1_8'),
    ('Bridgestone RP9', 'cockpit_connection', 'either'),
    ('Bridgestone RP9', 'handlebar_clamp_mm', '31.8'),
    ('Bridgestone RP9', 'steerer_standard', 'tapered_1_1_8_1_5'),
    ('Bridgestone RP9', 'front_axle', '12x100'),
    ('Bridgestone RP9', 'rear_axle', '12x142'),
    ('Bridgestone RP9', 'weight_scope', 'frame_and_fork'),
    ('Bridgestone RP9', 'frame_weight_g', '917'),
    ('Bridgestone RP9', 'fork_weight_g', '355'),
    ('Bridgestone RP9', 'weight_source', 'reference'),
    ('Ridley Falcn', 'wheel_diameter', '700C'),
    ('Ridley Falcn', 'bb_standard', 'bb86'),
    ('Ridley Falcn', 'bb_shell_width_mm', '86.5'),
    ('Ridley Falcn', 'brake_mount', 'flat_mount'),
    ('Ridley Falcn', 'max_tire_width_mm', '34'),
    ('Ridley Falcn', 'max_rotor_diameter_mm', '160'),
    ('Ridley Falcn', 'cockpit_interface', 'ridley_fsteerer'),
    ('Ridley Falcn', 'cockpit_connection', 'integrated_only'),
    ('Ridley Falcn', 'seatpost_diameter_mm', '27.2'),
    ('Ridley Falcn', 'steerer_standard', 'tapered_1_1_4_1_1_5'),
    ('Ridley Falcn', 'front_axle', '12x100'),
    ('Ridley Falcn', 'rear_axle', '12x142'),
    ('Ridley Falcn', 'weight_scope', 'frame_and_fork'),
    ('Ridley Falcn', 'frame_weight_g', '946'),
    ('Ridley Falcn', 'fork_weight_g', '421'),
    ('Ridley Falcn', 'weight_source', 'reference'),
    ('Cannondale CAAD14', 'wheel_diameter', '700C'),
    ('Cannondale CAAD14', 'bb_standard', 'bsa'),
    ('Cannondale CAAD14', 'bb_shell_width_mm', '68'),
    ('Cannondale CAAD14', 'brake_mount', 'flat_mount'),
    ('Cannondale CAAD14', 'max_tire_width_mm', '32'),
    ('Cannondale CAAD14', 'cockpit_interface', 'cannondale_delta'),
    ('Cannondale CAAD14', 'cockpit_connection', 'either'),
    ('Cannondale CAAD14', 'seatpost_diameter_mm', '27.2'),
    ('Cannondale CAAD14', 'steerer_standard', 'cannondale_delta'),
    ('Cannondale CAAD14', 'front_axle', '12x100'),
    ('Cannondale CAAD14', 'rear_axle', '12x142'),
    ('Cannondale CAAD14', 'weight_scope', 'frame_and_fork'),
    ('Cannondale CAAD14', 'frame_weight_g', '1410'),
    ('Cannondale CAAD14', 'fork_weight_g', '397'),
    ('Cannondale CAAD14', 'weight_source', 'reference'),
    ('Merida Reacto 8000', 'wheel_diameter', '700C'),
    ('Merida Reacto 8000', 'bb_standard', 'bb86'),
    ('Merida Reacto 8000', 'bb_shell_width_mm', '86.5'),
    ('Merida Reacto 8000', 'brake_mount', 'flat_mount'),
    ('Merida Reacto 8000', 'max_tire_width_mm', '32'),
    ('Merida Reacto 8000', 'max_rotor_diameter_mm', '160'),
    ('Merida Reacto 8000', 'cockpit_interface', 'fsa_acr'),
    ('Merida Reacto 8000', 'cockpit_connection', 'either'),
    ('Merida Reacto 8000', 'weight_scope', 'frame_and_fork'),
    ('Merida Reacto 8000', 'frame_weight_g', '1185'),
    ('Merida Reacto 8000', 'fork_weight_g', '519'),
    ('Merida Reacto 8000', 'weight_source', 'official'),
    ('Merida Reacto 10K', 'wheel_diameter', '700C'),
    ('Merida Reacto 10K', 'bb_standard', 'bb86'),
    ('Merida Reacto 10K', 'bb_shell_width_mm', '86.5'),
    ('Merida Reacto 10K', 'brake_mount', 'flat_mount'),
    ('Merida Reacto 10K', 'max_tire_width_mm', '32'),
    ('Merida Reacto 10K', 'max_rotor_diameter_mm', '160'),
    ('Merida Reacto 10K', 'cockpit_interface', 'fsa_acr'),
    ('Merida Reacto 10K', 'cockpit_connection', 'either'),
    ('Merida Reacto 10K', 'weight_scope', 'frame_and_fork'),
    ('Merida Reacto 10K', 'frame_weight_g', '950'),
    ('Merida Reacto 10K', 'fork_weight_g', '475'),
    ('Merida Reacto 10K', 'weight_source', 'official'),
    ('LOOK 785 Huez RS Frameset', 'wheel_diameter', '700C'),
    ('LOOK 785 Huez RS Frameset', 'bb_standard', 't47_85_5'),
    ('LOOK 785 Huez RS Frameset', 'bb_shell_width_mm', '85.5'),
    ('LOOK 785 Huez RS Frameset', 'brake_mount', 'flat_mount'),
    ('LOOK 785 Huez RS Frameset', 'max_tire_width_mm', '32'),
    ('LOOK 785 Huez RS Frameset', 'cockpit_interface', 'look_aero_combo'),
    ('LOOK 785 Huez RS Frameset', 'cockpit_connection', 'integrated_only'),
    ('LOOK 785 Huez RS Frameset', 'seatpost_diameter_mm', '27.2'),
    ('LOOK 785 Huez RS Frameset', 'front_axle', '12x100'),
    ('LOOK 785 Huez RS Frameset', 'rear_axle', '12x142'),
    ('LOOK 785 Huez RS Frameset', 'weight_scope', 'frame_and_fork'),
    ('LOOK 785 Huez RS Frameset', 'frame_weight_g', '830'),
    ('LOOK 785 Huez RS Frameset', 'fork_weight_g', '360'),
    ('LOOK 785 Huez RS Frameset', 'weight_source', 'reference'),
    ('Cervelo R5 Frameset', 'wheel_diameter', '700C'),
    ('Cervelo R5 Frameset', 'bb_standard', 'bbright'),
    ('Cervelo R5 Frameset', 'brake_mount', 'flat_mount'),
    ('Cervelo R5 Frameset', 'max_tire_width_mm', '34'),
    ('Cervelo R5 Frameset', 'max_rotor_diameter_front_mm', '160'),
    ('Cervelo R5 Frameset', 'max_rotor_diameter_rear_mm', '160'),
    ('Cervelo R5 Frameset', 'cockpit_interface', 'cervelo_hb18'),
    ('Cervelo R5 Frameset', 'cockpit_connection', 'integrated_only'),
    ('Cervelo R5 Frameset', 'steerer_standard', 'tapered_1_1_4_1_1_5'),
    ('Cervelo R5 Frameset', 'front_axle', '12x100'),
    ('Cervelo R5 Frameset', 'rear_axle', '12x142'),
    ('Cervelo R5 Frameset', 'weight_scope', 'frame_and_fork'),
    ('Cervelo R5 Frameset', 'frame_weight_g', '651'),
    ('Cervelo R5 Frameset', 'fork_weight_g', '298'),
    ('Cervelo R5 Frameset', 'weight_source', 'official')
) AS v
JOIN parts p ON p.name = v.column1
  AND p.brand_id IN (SELECT id FROM brands WHERE name IN ('Bridgestone', 'Ridley', 'Cannondale', 'Merida', 'LOOK', 'Cervelo'));

-- 占有カテゴリ(付属の専用ステム/コックピット/ポストがあるフレームのみ)
INSERT INTO part_blocked_categories (part_id, category_id)
SELECT p.id, v.column2
FROM (VALUES
    ('Bridgestone RP9', 17),
    ('Bridgestone RP9', 19),
    ('Merida Reacto 8000', 19),
    ('Merida Reacto 10K', 19),
    ('Cervelo R5 Frameset', 16),
    ('Cervelo R5 Frameset', 17),
    ('Cervelo R5 Frameset', 19)
) AS v
JOIN parts p ON p.name = v.column1
  AND p.brand_id IN (SELECT id FROM brands WHERE name IN ('Bridgestone', 'Ridley', 'Cannondale', 'Merida', 'LOOK', 'Cervelo'));

-- 同梱付属品(フレーム重量はフレーム+フォークのみのため加算対象とする)
INSERT INTO part_included_items (part_id, item_name, quantity, included_category_id, created_at, updated_at, weight, is_set_component)
SELECT p.id, v.column2, 1, v.column3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, v.column4, 0
FROM (VALUES
    ('Bridgestone RP9', 'ANCHOR AERO STEM', 17, 200),
    ('Bridgestone RP9', 'ANCHOR CARBON AERO SEATPOST', 19, 170),
    ('Merida Reacto 8000', 'MERIDA REACTO V S-FLEX Aero Seatpost', 19, 199),
    ('Merida Reacto 10K', 'MERIDA REACTO V S-FLEX Aero Seatpost', 19, 199),
    ('Cervelo R5 Frameset', 'Cervelo HB18 Carbon Handlebar Stem', 16, 269),
    ('Cervelo R5 Frameset', 'Cervelo SP33 Carbon Seatpost', 19, 135)
) AS v
JOIN parts p ON p.name = v.column1
  AND p.brand_id IN (SELECT id FROM brands WHERE name IN ('Bridgestone', 'Ridley', 'Cannondale', 'Merida', 'LOOK', 'Cervelo'));
