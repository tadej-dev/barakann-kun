-- 形状が確認できたパッドとキャリパーを、細分化した形状へ登録する
-- 目的:
--   1パッド1形状では表現できなかった「両方の形状に適合する製品」を、
--   根拠のある複数形状として登録し、未確認を減らす
-- 方針:
--   公式の適合表で複数形状への適合が確認できた製品だけを登録する
--   確認できない製品は未登録のまま残す
-- 確認日: 2026-12-07
-- 出典:
--   Shimano 公式 互換表 C-192
--     https://productinfo.shimano.com/en/compatibility/C-192
--   Shimano 公式 2017-2018 Specifications(2018-02-06)
--     https://productinfo.shimano.com/pdfs/product/archive/2017-2018_Specifications_v028_en.pdf
--   SwissStop Disc 34 RS(1形状で複数のパッド型番をカバー)
--     https://swissstop.ch/brakepads/discbrakes/disc34/disc-rs/
--   Kool-Stop Aero Kool Shimano K-Type
--     https://ksusa.com/
-- 根拠:
--   421 BR-RS805は未登録(L02A/L04CとK02S/K04Sの両方を受け、1値に決められない)
--   217 L05A-RF: C-192でl03系・l04系の両キャリパーに適合
--   230/427 SwissStop Disc 34: 同一形状でL03A・L04C・K04Ti・K05Ti等をカバー
--   431 Kool-Stop K-Typeは未登録(公式の適合表を確認できない)
PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO part_specifications (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (217, 'pad_family', 'shimano_flat_mount_l03,shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (230, 'pad_family', 'shimano_flat_mount_l03,shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (427, 'pad_family', 'shimano_flat_mount_l03,shimano_flat_mount_l04', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
