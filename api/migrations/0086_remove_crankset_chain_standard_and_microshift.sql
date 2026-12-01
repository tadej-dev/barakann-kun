-- クランクのチェーン規格を廃止し、microSHIFTのデータを削除する(issue #177)
-- 背景:
--   クランクはチェーンリングの歯形が製品ごとに異なり、公式にチェーン規格を
--   明記しない製品が多い。チェーン×カセット・チェーン×リアディレイラーで
--   判定できるため、クランクのchain_standardは判定対象から外す
--   あわせて、公式情報が少なく規格値の裏付けが取りにくいmicroSHIFTの
--   パーツ・規格・占有・ブランドを削除する(ブランド単位で扱いを揃える)
-- 確認日: 2026-12-01
-- 注意:
--   saved_build_parts は parts を ON DELETE RESTRICT で参照するため、
--   保存構成がmicroSHIFTのパーツを参照している場合は削除が失敗する
--   失敗時はマイグレーション全体がロールバックし、データは変更されない
--   本番適用の前に次のSQLで参照0件を確認する
--     SELECT sbp.saved_build_id, sbp.slot_key, p.id, p.name
--     FROM saved_build_parts AS sbp
--     JOIN parts AS p ON p.id = sbp.part_id
--     JOIN brands AS b ON b.id = p.brand_id
--     WHERE b.name = 'microSHIFT';

PRAGMA foreign_keys = ON;

-- クランクのチェーン規格(判定対象から外すため削除)
DELETE FROM part_specifications
WHERE spec_key = 'chain_standard'
  AND part_id IN (
      SELECT parts.id
      FROM parts
      JOIN categories ON categories.id = parts.category_id
      WHERE categories.key = 'crankset'
  );

-- microSHIFTのパーツに紐づく規格・同梱品・占有を削除する
DELETE FROM part_specifications
WHERE part_id IN (
    SELECT parts.id
    FROM parts
    JOIN brands ON brands.id = parts.brand_id
    WHERE brands.name = 'microSHIFT'
);

DELETE FROM part_included_items
WHERE part_id IN (
    SELECT parts.id
    FROM parts
    JOIN brands ON brands.id = parts.brand_id
    WHERE brands.name = 'microSHIFT'
);

DELETE FROM part_blocked_categories
WHERE part_id IN (
    SELECT parts.id
    FROM parts
    JOIN brands ON brands.id = parts.brand_id
    WHERE brands.name = 'microSHIFT'
);

-- microSHIFTのパーツ本体を削除する
DELETE FROM parts
WHERE brand_id = (SELECT id FROM brands WHERE name = 'microSHIFT');

-- パーツが無くなったためブランドも削除する
DELETE FROM brands WHERE name = 'microSHIFT';
