-- フレームのローター最小径を前後別に登録する(issue #175)
-- 目的:
--   フロントは160mm固定でリアは140/160mmのフレームでは、
--   単一の最小径では前後を区別できず、フロント140mmを適合としてしまう
--   前後別の最小径を登録して誤判定を防ぐ
-- 対象:
--   (a) フロント160固定・リア140/160の8フレーム
--       1 Cervelo S5 / 5 Specialized Tarmac SL8 / 12 BMC Teammachine R 01
--       26 BMC Teammachine SLR 01 Frameset / 541 Specialized Tarmac SL9
--       756 BMC Teammachine SLR 01 Frameset (Gen 5)
--       758 BMC Teammachine R 01 Frameset (VAR) / 759 BMC Teammachine R 01 Frameset (V)
--   (b) 前後で最大径が異なる3フレーム
--       9 Scott Foil RC / 18 Trek Madone Gen8 / 23 Scott Addict RC
-- 前提:
--   (a)は前後とも最大径160mmで、既存の max_rotor_diameter_mm=160 が正しい
--   (b)は単一値では前後を表現できないため、前後別の最大径を登録する
-- 確認日: 2026-11-29
-- 出典:
--   1 Cervelo S5 Technical Guide(CER-S5G-EX-V1, 2025-03-25) p.1
--     https://www.cervelo.com/cdn/shop/files/S5_SN170_Technical_Guide.pdf
--     "Brake Rotor Min/Max" "Front 160 mm only, Rear 140 mm / 160 mm"
--   5 Specialized 2024 TARMAC SL8 USER MANUAL p.12(冊子p.9)
--     https://media.specialized.com/support/collateral/2024_TARMAC_SL8_USER_MANUAL_ENGLISH.pdf
--     "Min / max front rotor 160 mm / 160 mm"
--     "Min / max rear rotor 140 mm / 160 mm"
--   12 BMC Teammachine R 01 Frameset 製品ページ
--     https://bmc-switzerland.com/products/teammachine-r-01-frameset-frames-bmc-27a-000045
--     "Rotor compatibility: 160mm front | 140mm or 160mm rear"
--   26 BMC Teammachine SLR 01 Frameset 製品ページ
--     https://bmc-switzerland.com/products/teammachine-slr-01-frameset-frames-bmc-27a-000028
--     "Rotor compatibility: 160mm front | 140mm or 160mm rear"
--   541 Specialized TARMAC SL9 USER MANUAL p.12(冊子p.9)
--     https://media.specialized.com/support/collateral/TARMAC_SL9_USER_MANUAL_ENGLISH.pdf
--     "Min/Max Front Rotor 160 mm Only" "Min/Max Rear Rotor 140 mm / 160 mm"
--   9 Scott Foil RC 2022 取扱説明書 p.3
--     https://asset-misc.scott-sports.com/Foi/Foil_RC_Manual_A4_2022_Scott-Sports_EN.pdf
--     "Front Max/Min 180mm / 140mm" "Rear Max/Min 160mm / 140mm"
--   18 Trek Madone Gen8 FAQ
--     https://www.trekbikes.com/gb/en_GB/FAQ/madone-gen8/
--     "The Madone SLR/SL Gen 8 accepts a 180 mm or 160 mm front rotor.
--      The rear can be either 160 mm or 140 mm."
--   23 Scott Addict RC 2025 取扱説明書 p.4
--     https://asset-misc.scott-sports.com/Add/Addict_RC_Manual_A4_2025_Scott-Sports_EN_2194728.pdf
--     "Fork brake rotor min. 160mm" "Max. 180mm"
--     "Rear brake rotor min. 140mm" "Max. 160mm"
--   756 BMC Teammachine SLR 01 Gen 5 製品ページ
--     https://bmc-switzerland.com/products/teammachine-slr-01-frameset-frames-bmc-27a-000028
--     "Rotor compatibility: 160mm front | 140mm or 160mm rear"
--   758/759 BMC Teammachine R 01 Frameset 製品ページ(日本向けVAR/Vは同一フレーム)
--     https://bmc-switzerland.com/products/teammachine-r-01-frameset-frames-bmc-27a-000045
--     "Rotor compatibility: 160mm front | 140mm or 160mm rear"
-- 補足:
--   前後とも140/160mmと確認できたフレーム(2,4,15,19,28,364,762,763,764)は
--   最小径が140のため登録しない(140mmは下限なしで適合する)
--   19 Emonda SLRは公式サービスマニュアルに前後とも最小140mm・最大160mmと記載
--   11 Dogma Fと29 OSTRO VAMは公式に最小径の記載が無い
--   非公式情報では、Dogma Fにはフロント140mm用のPinarello製アダプター
--   (Front Brake Adaptor F140)が出品されており、140mmフロントは使用可能と判断する
--     https://www.carousell.sg/p/pinarello-dogma-f-2025-front-brake-adaptor-f140-disc-brake-carbon-black-1350054380/
--   OSTRO VAMは販売店スペックに「Maximum disc size 160」とだけ記載され、
--   最小径の記載は無い(前160/後140の完成車仕様は公式ビルダーで確認済み)
--     https://www.francesconibike.com/en/products/factor-ostro-vam
--   いずれも140mmを禁止する記載が無いため、最小径は登録しない
--   9 Scott Foil RCはフロントの最小径が140mmと公式に記載があるため登録しない
--   最大径の登録が無い9フレーム(8,10,13,14,20,24,363,534,539)は判定しない

PRAGMA foreign_keys = ON;

-- 前後で最大径が異なる3フレームの前後別最大径
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT p.id, 'max_rotor_diameter_front_mm', '180', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES (9), (18), (23)) AS v
JOIN parts p ON p.id = v.column1;

INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT p.id, 'max_rotor_diameter_rear_mm', '160', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES (9), (18), (23)) AS v
JOIN parts p ON p.id = v.column1;

-- フロントの最小径(160mm固定)
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT p.id, 'min_rotor_diameter_front_mm', '160', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES (1), (5), (12), (18), (23), (26), (541), (756), (758), (759)) AS v
JOIN parts p ON p.id = v.column1;

-- リアの最小径(140mm)
INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
SELECT p.id, 'min_rotor_diameter_rear_mm', '140', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES (1), (5), (9), (12), (18), (23), (26), (541), (756), (758), (759)) AS v
JOIN parts p ON p.id = v.column1;
