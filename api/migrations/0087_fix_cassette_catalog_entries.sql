-- カセットの型番とラインナップを修正する(issue #178)
-- 目的:
--   0073の調査で、公式ラインナップと一致しないカセットが見つかった
--   398は公式に存在しない11-30Tのため削除する(307の11-34Tとは範囲が異なる)
--   308のCS-RX820は公式に存在せず、GRX 12速2xはCS-R8101-12/CS-HG710-12を使う
-- 修正内容:
--   398 Shimano 105 CS-R7101 11-30T: 削除(11-30Tは公式に無い)
--   308 Shimano GRX CS-RX820 11-34T: Shimano Ultegra CS-R8101-12 11-34Tへ改名
--   308の重量: 379gから345gへ修正(公式の11-34T平均重量)
--   308にchain_standard=shimano_hgとmax_sprocket_teeth=34を登録
--   307はCS-R7101 11-34T・chain_standard=shimano_hg・max_sprocket_teeth=34を確認済み
-- 価格:
--   Shimanoの製品ページに日本円の価格が無いため公式値は確認できない
--   旧GRXの13,200円には出典が無いため、販売店表記(非公式)の14,884円へ更新する
--   確認日2026-12-02
--     https://online.ysroad.co.jp/shop/g/g4550170849887/
--     https://shimano.cycle-yoshida.com/syousai.php?SYOCODE=00661585
-- 確認日: 2026-12-02
-- 出典(公式):
--   398/307 Shimano 105 CS-R7101-12
--     https://bike.shimano.com/ja-JP/products/components/pdp.P-CS-R7101-12.html
--     モデル番号CS-R7101-12、リア12速、対応チェーンHG 12-speed
--     組合わせ名(グループ名)は11-34Tのみで、11-30Tの設定は無い
--   308 Shimano ULTEGRA CS-R8101-12
--     https://bike.shimano.com/en-NA/products/components/pdp.P-CS-R8101-12.html
--     Model No CS-R8101-12、Rear speeds 12、Compatible chain HG 12-speed
--     Combination 11-30T/11-34T、Average weight 291g(11-30T)/345g(11-34T)
--   GRX 12速2xのカセットは11-34T/11-36T、1x12は10-45T/10-51T
--     https://bike.shimano.com/en-NA/stories/article/grx-12-speed-mechanical.html
--   CS-RX820は公式製品データベースに該当なし
--     https://productinfo.shimano.com/en/product/CS-RX820
-- 注意:
--   saved_build_partsはpartsをON DELETE RESTRICTで参照する
--   保存構成が398を参照している場合、削除は失敗してマイグレーション全体が戻る
--   本番適用の前に次のSQLで参照0件を確認する
--     SELECT sbp.saved_build_id, sbp.slot_key, sbp.part_id
--     FROM saved_build_parts AS sbp
--     WHERE sbp.part_id = 398;
-- 方針:
--   - 既存値を壊さないよう規格はINSERT OR IGNOREを使う
--   - 再実行しても件数が変わらない

PRAGMA foreign_keys = ON;

-- 308: 存在しないCS-RX820を公式のCS-R8101-12 11-34Tへ修正
UPDATE parts
SET name = 'Shimano Ultegra CS-R8101-12 11-34T Cassette',
    model_name = 'Shimano Ultegra CS-R8101-12 Cassette',
    weight = 345,
    price = 14884,
    price_updated_at = CURRENT_TIMESTAMP,
    updated_at = CURRENT_TIMESTAMP
WHERE id = 308;

-- 308: 公式ページの対応チェーンHG 12-speedと11-34Tから規格を登録
INSERT OR IGNORE INTO part_specifications
    (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (308, 'chain_standard', 'shimano_hg', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (308, 'max_sprocket_teeth', '34', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 398: 11-30Tが公式に存在しないため削除
-- 規格・同梱品・占有はpartsの外部キーCASCADEで削除される
DELETE FROM parts WHERE id = 398;
