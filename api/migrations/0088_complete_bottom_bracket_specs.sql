-- ボトムブラケットの未登録規格を公式情報で補完する
-- 理由:
--   フレーム×BB・クランク×BBの判定で「未確認」になるBBが残っている。
--   メーカー公式（無い場合は正規代理店）の公表値だけを登録する。
-- 出典（確認日 2026-12-07）:
--   TOKEN 公式ショップ 各製品ページ「Details」表の Frame Type / Crank Type
--     BB29BSA:   https://shop.tokenproducts.com/products/bb29bsa
--       Frame Type BSA / Crank Type SRAM DUB(dia.28.99) / TBT 100g
--     BB46BR29:  https://shop.tokenproducts.com/products/bb46br29
--       Frame Type CERVELO BBRight(dia.46x79) / Crank Type SRAM DUB(dia.28.99) / TBT 113g
--     BB46BR24:  https://shop.tokenproducts.com/products/bb46br24
--       Frame Type CERVELO BBRight(dia.46x79) / Crank Type SHIMANO(dia.24) / TBT 130g
--     BB47A24:   https://shop.tokenproducts.com/products/bb47a24
--       Frame Type T47 Asymmetric(M47x76.75) / Crank Type SHIMANO(dia.24) / TBT 118g
--     BB841T-46: https://shop.tokenproducts.com/products/bb841t-46
--       Frame Type PF30(dia.46x68/73) / Crank Type SHIMANO(dia.24) / TBT 135g
--   TOKEN 公式 取扱説明書「External BB Installation Instructions」(2019-Aug)
--     https://www.tokenproducts.com/images/TK878/20190829_TK877.TK878.TK888_Manual.pdf
--     MODEL TK877EX/TK877TBT は BSA 68/73mmフレーム・SHIMANO 24mmクランク用
--   TOKEN 日本正規代理店 東商会 製品ページ TK877EX
--     https://eastwood.co.jp/brand/token/bsa/tk877extk877tbt/
--     対応フレーム規格 BSA 1.37"×24T 68mmシェル・シマノ互換
--   CeramicSpeed 日本公式サイト 各製品ページ
--     一覧: https://www.cog.inc/ceramicspeed/product-category/products/bottom-bracket
--     個別: https://www.cog.inc/ceramicspeed/product/<slug>
--     slug: bb-alpha-bearing-kit-for-campy-ultra-torque-road
--     slug: bb-alpha-bearing-kit-for-campy-pro-tech-road
--     slug: bb-alpha-bearing-kit-for-campy-pro-tech-gravel
--     「対応フレーム規格」「対応シェル幅」は「ー」。
--     φ25mm・Campagnoloクランク用。純正カップと組み合わせて使うキット。
--   ROTOR 公式 PF4630 製品ページ
--     https://rotorbike.com/jp-jp/rotor-pf4630-bb.html
--     互換フレーム BB386EVO/BB392EVO/BBright/OSBB/PF30
--     スピンドル径30mm・シェル径46mm
-- 登録方針:
--   - bb_standard は製品ページの Frame Type を既存の語彙へ対応付ける
--     （BSA→bsa、BBRight→bbright、T47 Asymmetric→t47a、PF30→pf30）
--   - crank_spindle はクランク軸径を既存の語彙へ対応付ける
--     （Shimano 24mm→hollowtech_ii、SRAM DUB 28.99mm→dub、30mm→rotor_30）
--   - ROTOR PF4630 は公式ページがBB386EVO/BBright等も互換フレームに挙げるため、
--     同じ製品のSteelバリアント(661)も同じ3値へそろえる
--   - CeramicSpeedのBB ALPHA BEARING KIT 3件(682/683/733)は、
--     ベアリングキット単体ではフレーム規格が決まらない。
--     公式ページの「対応フレーム規格」も「ー」のため登録しない。
--   - 再実行しても件数が変わらないよう INSERT OR IGNORE を使う
PRAGMA foreign_keys = ON;

-- TOKEN TK877EX BB CUP 68/73 (TBT): BSAねじ切り・Shimano 24mmクランク用
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at) VALUES
    (749, 'bb_standard', 'bsa', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (749, 'crank_spindle', 'hollowtech_ii', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- TOKEN BB29BSA DUB (TBT): BSAねじ切り・SRAM DUB 28.99mmクランク用
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at) VALUES
    (750, 'bb_standard', 'bsa', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (750, 'crank_spindle', 'dub', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- TOKEN BB46BR29 BBRight DUB (TBT): BBRight圧入・SRAM DUB 28.99mmクランク用
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at) VALUES
    (751, 'bb_standard', 'bbright', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (751, 'crank_spindle', 'dub', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- TOKEN BB46BR24 BBRight (TBT): BBRight圧入・Shimano 24mmクランク用
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at) VALUES
    (752, 'bb_standard', 'bbright', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (752, 'crank_spindle', 'hollowtech_ii', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- TOKEN BB47A24 T47A (TBT): T47Aねじ切り・Shimano 24mmクランク用
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at) VALUES
    (753, 'bb_standard', 't47a', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (753, 'crank_spindle', 'hollowtech_ii', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- TOKEN BB841T-46 PF30 (TBT): PF30圧入・Shimano 24mmクランク用
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at) VALUES
    (754, 'bb_standard', 'pf30', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (754, 'crank_spindle', 'hollowtech_ii', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- Rotor PF4630 Ceramic: PF30圧入・Rotor 30mmクランク用
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at) VALUES
    (755, 'bb_standard', 'pf30,bb386,bbright', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (755, 'crank_spindle', 'rotor_30', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- ROTOR PF4630は同一製品のSteelバリアント(661)も同じ3値へそろえる
-- 661は既存行があるためINSERT OR IGNOREでは更新されない
UPDATE part_specifications
SET spec_value = 'pf30,bb386,bbright', updated_at = CURRENT_TIMESTAMP
WHERE part_id = 661 AND spec_key = 'bb_standard';
