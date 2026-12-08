-- 形状を特定できないブレーキパッド4件を削除する
-- 目的:
--   製品名に形状番号・品番が無く、1パッド1形状の語彙では正しく判定できないため、
--   誤った適合・非互換を出すより削除する
-- 対象:
--   222 SwissStop Disc RS（Disc RSは化合物名で11形状で販売）
--   223 Jagwire Sport Semi-Metallic（同一ライン39品番）
--   232 Jagwire Pro Extreme Sintered（同一ライン9品番）
--   233 Jagwire Pro Semi-Metallic（同一ライン7品番）
-- 確認日: 2026-12-07
-- 注意:
--   saved_build_parts は parts を ON DELETE RESTRICT で参照するため、
--   保存構成が対象を参照している場合は削除が失敗する
--   失敗時はマイグレーション全体がロールバックし、データは変更されない
--   本番適用の前に次のSQLで参照0件を確認する
--     SELECT sbp.saved_build_id, sbp.slot_key, p.id, p.name
--     FROM saved_build_parts AS sbp JOIN parts AS p ON p.id = sbp.part_id
--     WHERE sbp.part_id IN (222, 223, 232, 233);

PRAGMA foreign_keys = ON;

DELETE FROM part_specifications WHERE part_id IN (222, 223, 232, 233);
DELETE FROM part_included_items WHERE part_id IN (222, 223, 232, 233);
DELETE FROM part_blocked_categories WHERE part_id IN (222, 223, 232, 233);
DELETE FROM parts WHERE id IN (222, 223, 232, 233);
