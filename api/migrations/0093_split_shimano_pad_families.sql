-- Shimanoのフラットマウント用パッド形状を2つに分割し、対象製品のpad_familyを移す
-- 目的:
--   既存のshimano_road_flat_mountはShimanoのロード用フラットマウントパッドを
--   1つの形状として扱っていた。Shimanoのパッドはキャリパーごとに対応する型番が
--   異なるため、1つの値では適合しない組み合わせを適合と判定する。
--   パッド形状を次の2つに分け、キャリパー・パッド・コンポセットを正しい値へ移す。
--     shimano_flat_mount_l03: L03A・K03S系(K05Sを含む)
--     shimano_flat_mount_l04: L04C・K04Ti・K05Ti系
--   既存のshimano_road_flat_mountとshimano_k_typeは語彙として残し、
--   本マイグレーション後はどの製品にも登録しない(未使用)。
-- 出典(2026-12-07 確認):
--   Shimano 公式 互換表 C-192「Brake pad line-up」
--     https://productinfo.shimano.com/en/compatibility/C-192
--   Shimano 公式 Compatibility Ver 2.9, Nov. 24, 2026 の表2(K-type)・表3(L-type)
--     https://productinfo.shimano.com/pdfs/product/latest/Compatibility_en.pdf
--     Standard/Option は次のとおり
--       ・BR-R9270: K05Ti Standard、K04Ti Option、L03A/L05A Standard、L04C Option
--       ・BR-R9170: 同上
--       ・BR-R8170: K03S/K05S Standard、L03A/L05A Standard、L04C Option
--       ・BR-R7170: 同上
--       ・BR-4770: K03S/K05S Standard、L03A/L05A Option
--       ・BR-RS305: K03S/K05S Standard、L03A/L05A Option
--       K03SはBR-R9270/BR-R9170に非対応、K05TiはBR-R8170/BR-R7170/
--       BR-4770/BR-RS305に非対応のため、この2群は分ける必要がある
--   Shimano 公式 2017-2018 Specifications Ver 2.8, Feb. 6, 2018
--     https://productinfo.shimano.com/pdfs/product/archive/2017-2018_Specifications_v028_en.pdf
--     BR-RS805: L02A/L04C Standard、K02S/K04S Option
--   Shimano 公式 2016-2017 Compatibility Ver 3.0, Sep 27, 2016
--     https://productinfo.shimano.com/pdfs/product/archive/2016-2017_Compatibility_v030_en.pdf
--     BR-RS305: K02S/L02A(現行C-192ではK03S/L03Aへ更新)
--   SwissStop Disc 34 RS
--     https://swissstop.ch/brakepads/discbrakes/disc34/disc-rs/
--     Disc 34の1形状でK03S/K02S/L03A/L02A/L04C/K04Ti-RX/K05S/K05Ti/L05Aに適合し、
--     BR-RS805/RS505/RS405/RS305も対応する。このためアフターマーケット品の一部は
--     l03/l04のどちらか一方に決められない
-- 割り当て:
--   キャリパー
--     202 BR-R7170: l03(K03S/K05S Standard)
--     203 BR-R8170: l03(K03S/K05S Standard)
--     204 BR-R9270: l04(K05Ti Standard、K04Ti Option)
--     208 BR-4770: l03(K03S/K05S Standard)
--     422 BR-RS305: l03(K03S/K05S Standard)
--   パッド
--     218 K05S-RX: l03(BR-R8170/R7170/RS305でStandard、R9270/R9170は非対応)
--     219 L04C-MF: 未登録(C-192ではl03キャリパーにもOptionがあるが、
--       BR-4770/BR-RS305には非対応のため1値に決められない)
--     224 L03A-RF: l03,l04の両方(l03系・l04系の両キャリパーでStandard)
--     225 K03S: l03(BR-R8170/R7170/RS305等でStandard)
--     226 K05Ti-RX: l04(BR-R9270/R9170でStandard)
--     227 K04Ti: l04(BR-R9270/R9170でOption)
--   コンポセット
--     31 Dura-Ace R9270: l04(BR-R9270)
--     32 Ultegra R8170: l03(BR-R8170)
--     33 105 R7170: l03(BR-R7170)
--     43 105 R7120: l03(BR-R7170)
--   上記以外のキャリパー・パッド・コンポセットは既存の値を再登録する
--   (SRAM: sram_road_axs / Campagnolo: campagnolo_db310 /
--    TRP: trp_spyre・trp_hyrd / HOPE: hope_rx4)
-- 登録しないもの:
--   421 BR-RS805
--     現行C-192に掲載がなく、2017-18公式スペックではL02A/L04Cが標準、
--     K02S/K04Sがオプションでl03/l04の両方にまたがる
--     1値に決めると誤判定になるため、pad_familyを削除し未登録(未確認)にする
--   217 L05A-RF
--     C-192でl03・l04の両方のキャリパーに適合する
--     (多くのキャリパーでStandard、BR-4770/BR-RS305ではOption)
--     どちらか一方に決めると、もう一方のキャリパーとの組み合わせが非互換になる
--     1パッド1形状では表せないため、pad_familyを削除し未登録(未確認)にする
--   230 SwissStop Disc 34 RS / 427 Disc 34 EXOTherm2
--     Disc 34の1形状でl03・l04の両グループに適合するため、どちらか一方に決めると
--     誤判定になる。pad_familyを削除し未登録(未確認)にする
--   429 Galfer Road G1455 Brake Pads Shimano Road
--     製品名がShimano Roadまでで、L03/L04のどちらかを特定できない
--   431 Kool-Stop Aero Kool Disc Brake Pads Shimano K-Type
--     K-TypeはK03S(l03)とK05Ti/K04Ti(l04)の両方を含む型番群で、
--     製品名からどちらの形状か特定できない
--   222 SwissStop Disc RS(形状番号なし)・223/232/233 Jagwire(品番なし)
--     0090で未登録のまま。製品名から形状を特定できないため今回も登録しない
-- 削除と再登録:
--   未登録に戻す製品を確実に消すため、キャリパー・パッド・コンポセットの
--   pad_familyを全件削除してから、確定した値だけを再登録する
--   既存のSRAM・Campagnolo・TRP・HOPEの値も再登録し、従来の判定を変えない
PRAGMA foreign_keys = ON;

-- キャリパー・パッド・コンポセットのpad_familyを全件削除する
-- 対象カテゴリ: brake_caliper / brake_pad / groupset
DELETE FROM part_specifications
WHERE spec_key = 'pad_family'
  AND part_id IN (
      SELECT p.id
      FROM parts AS p
      JOIN categories AS c ON c.id = p.category_id
      WHERE c.key IN ('brake_caliper', 'brake_pad', 'groupset')
  );

-- キャリパーのパッド形状
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (202, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (203, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (204, 'pad_family', 'shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (205, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (206, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (207, 'pad_family', 'campagnolo_db310', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (208, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (211, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (212, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (213, 'pad_family', 'campagnolo_db310', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (215, 'pad_family', 'trp_spyre', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (216, 'pad_family', 'trp_hyrd', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (422, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (423, 'pad_family', 'trp_spyre', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (424, 'pad_family', 'trp_hyrd', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (425, 'pad_family', 'hope_rx4', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (426, 'pad_family', 'hope_rx4', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- ブレーキパッドのパッド形状
-- 217 L05Aは両グループに適合するため登録しない(上記「登録しないもの」)
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (218, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (220, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (221, 'pad_family', 'campagnolo_db310', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (224, 'pad_family', 'shimano_flat_mount_l03,shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (225, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (226, 'pad_family', 'shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (227, 'pad_family', 'shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (228, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (229, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (231, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (428, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (430, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (432, 'pad_family', 'hope_rx4', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- コンポセットのパッド形状
INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (31, 'pad_family', 'shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (32, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (33, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (34, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (35, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (36, 'pad_family', 'campagnolo_db310', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (37, 'pad_family', 'campagnolo_db310', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (38, 'pad_family', 'campagnolo_db310', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (39, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (40, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (41, 'pad_family', 'sram_road_axs', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (43, 'pad_family', 'shimano_flat_mount_l03', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (47, 'pad_family', 'campagnolo_db310', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- ボトムブラケットの種別
-- CeramicSpeedのBB ALPHA BEARING KITは、BB本体ではなく既存のBBカップに
-- 組み込むベアリングキット単体で、フレーム規格(bb_standard)を持たない
-- 通常のBBと区別するためbb_type=bearing_kitを登録する
-- 出典(2026-12-07 確認):
--   CeramicSpeed 日本公式サイト(株式会社cog) 各製品ページ
--     https://www.cog.inc/ceramicspeed/product/bb-alpha-bearing-kit-for-campy-ultra-torque-road
--     https://www.cog.inc/ceramicspeed/product/bb-alpha-bearing-kit-for-campy-pro-tech-road
--     製品名が「BB ALPHA ROAD BEARING KIT」で、BB本体ではなくベアリングキット
--     (0045・0088でも同じ製品として登録済み)
--   682: Campagnolo Ultra-Torque用、683: Campagnolo Pro-Tech用
--   グラベル用の733は0092で削除済みのため対象外
DELETE FROM part_specifications
WHERE spec_key = 'bb_type'
  AND part_id IN (682, 683);

INSERT INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (682, 'bb_type', 'bearing_kit', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (683, 'bb_type', 'bearing_kit', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
