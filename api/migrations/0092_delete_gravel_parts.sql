-- グラベル専用のデータを削除する(issue #181の派生)
-- 目的:
--   グラベル用のコンポーネントをカタログから外し、ロード用の組み立てに絞る
-- 対象:
--   製品名にグラベル専用の型番・シリーズを含む73件
--   GRX(Shimano) / Ekar・Ekar GT(Campagnolo) / XPLR(SRAM) / GravelKing(Panaracer)
--   AGX(FSA) / GRAVEL(CeramicSpeed) / DUB Wide(SRAM) / Adventure・650B(HUNT)
-- 内訳:
--   ボトムブラケット29 / コンポセット8 / クランク7 / ハンドル6
--   リアディレイラー5 / キャリパー3 / カセット3 / シフトレバー3 / タイヤ3
--   フロントディレイラー2 / ディスクローター2 / チェーン1 / ホイール1
-- 確認日: 2026-12-07
-- 注意:
--   saved_build_parts は parts を ON DELETE RESTRICT で参照するため、
--   保存構成が対象パーツを参照している場合は削除が失敗する
--   失敗時はマイグレーション全体がロールバックし、データは変更されない
--   本番適用の前に次のSQLで参照0件を確認する
--     SELECT sbp.saved_build_id, sbp.slot_key, p.id, p.name
--     FROM saved_build_parts AS sbp
--     JOIN parts AS p ON p.id = sbp.part_id
--     WHERE p.name LIKE '%GRX%' OR p.name LIKE '%Ekar%' OR p.name LIKE '%XPLR%'
--        OR p.name LIKE '%GravelKing%' OR p.name LIKE '%AGX%' OR p.name LIKE '%GRAVEL%'
--        OR p.name LIKE '%DUB Wide%' OR p.name LIKE '%Adventure%' OR p.name LIKE '%650B%';

PRAGMA foreign_keys = ON;

-- グラベル専用パーツのIDを返す副問い合わせ(D1は文ごとに実行するため一時表を使わない)
-- 対象の判定条件は次の4つのDELETEで共通にする
-- 規格・同梱品・占有を削除する(外部キーのCASCADEでも消えるが明示する)
DELETE FROM part_specifications
WHERE part_id IN (
    SELECT p.id FROM parts AS p WHERE (
    p.name LIKE '%GRX%'
    OR p.name LIKE '%Ekar%'
    OR p.name LIKE '%XPLR%'
    OR p.name LIKE '%GravelKing%'
    OR p.name LIKE '%AGX%'
    OR p.name LIKE '%GRAVEL%'
    OR p.name LIKE '%DUB Wide%'
    OR p.name LIKE '%Adventure%'
    OR p.name LIKE '%650B%'
)
);

DELETE FROM part_included_items
WHERE part_id IN (
    SELECT p.id FROM parts AS p WHERE (
    p.name LIKE '%GRX%'
    OR p.name LIKE '%Ekar%'
    OR p.name LIKE '%XPLR%'
    OR p.name LIKE '%GravelKing%'
    OR p.name LIKE '%AGX%'
    OR p.name LIKE '%GRAVEL%'
    OR p.name LIKE '%DUB Wide%'
    OR p.name LIKE '%Adventure%'
    OR p.name LIKE '%650B%'
)
);

DELETE FROM part_blocked_categories
WHERE part_id IN (
    SELECT p.id FROM parts AS p WHERE (
    p.name LIKE '%GRX%'
    OR p.name LIKE '%Ekar%'
    OR p.name LIKE '%XPLR%'
    OR p.name LIKE '%GravelKing%'
    OR p.name LIKE '%AGX%'
    OR p.name LIKE '%GRAVEL%'
    OR p.name LIKE '%DUB Wide%'
    OR p.name LIKE '%Adventure%'
    OR p.name LIKE '%650B%'
)
);

-- パーツ本体を削除する
DELETE FROM parts
WHERE id IN (
    SELECT p.id FROM parts AS p WHERE (
    p.name LIKE '%GRX%'
    OR p.name LIKE '%Ekar%'
    OR p.name LIKE '%XPLR%'
    OR p.name LIKE '%GravelKing%'
    OR p.name LIKE '%AGX%'
    OR p.name LIKE '%GRAVEL%'
    OR p.name LIKE '%DUB Wide%'
    OR p.name LIKE '%Adventure%'
    OR p.name LIKE '%650B%'
)
);
