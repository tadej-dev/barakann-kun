-- チェーン規格(chain_standard)の語彙を拡張し、Eagle・T-Type・LinkGlideを登録する(issue #177)
-- 目的:
--   現行の語彙は shimano_hg / sram_flattop / campagnolo の3種類だけで、
--   SRAM Eagle・SRAM T-Type・Shimano LinkGlide を表現できない。
--   Eagleのカセットをsram_flattopとして扱うと適合と誤表示するため、
--   規格ごとの値を追加し、公式で確認できた部品に登録する。
-- 語彙(コード側の語彙・表示名も同じ変更で更新する):
--   sram_eagle        : SRAM Eagle 12速(MTB)
--   sram_t_type       : SRAM T-Type(Transmission)
--   shimano_linkglide : Shimano LinkGlide
--   sram_hgは追加しない(HGはブランド共通のためshimano_hgに統合)
-- 対象:
--   chain / cassette / rear_derailleur / crankset / front_derailleur の91件を全件確認した
--   フロントディレイラーは現行の判定・監査でchain_standardの対象外
-- 確認日: 2026-12-01
-- 出典:
--   549 SRAM GX Eagle XG-1275 10-52T
--     SRAM公式製品ページ CS-XG-1275-B1
--     https://www.sram.com/en/sram/models/cs-xg-1275-b1
--     "Chain Technology: Eagle" "Speed (CS): 12" "Gearing: 10-52t"
-- 補足:
--   Eagle対応のチェーン・リアディレイラーはカタログに無いため、
--   549はEagle対応部品が揃うまで他のチェーンと非互換になる(issue #185)
-- 未登録(公式に規格を確認できないため。推測で埋めない):
--   404 microSHIFT Sword 10-Speed Chain
--     microSHIFTの製品一覧にチェーンが無く、Swordページにもチェーンの記載が無い
--     https://www.microshift.com/products/groups/sword/
--   396 microSHIFT Sword CS-G104 11-38T
--     公式のCS-G104はADVENT X G-Series 11-48Tのみ。11-38TはCS-G105/CS-H105
--     https://www.microshift.com/products/groups/sword/
--     https://www.microshift.com/models/cs-g104-11-48t/
--   308 Shimano GRX CS-RX820 11-34T
--     公式製品データベースで見つからない("No results")
--     参考: 12速11-34TのCS-R8101-12は互換チェーンHG 12-speed(公式)
--     カタログの型番を公式に確認できないため未登録
--     https://productinfo.shimano.com/en/product/CS-RX820
--     https://productinfo.shimano.com/en/product/CS-R8101-12
--   389 Magene PES P515 Power Meter Crankset
--   390 Magene TEO P515 Power Meter Crankset
--     公式ページにチェーン規格の記載が無い
--     https://www.magene.com/en/pes/217-pes-p515-power-meter-set.html
--     https://www.magene.com/en/teo/237-teo-p515-power-meter-set.html
-- 方針:
--   - 既存値を壊さないようINSERT OR IGNOREを使う
--   - 再実行しても件数が変わらない
--   - sram_eagle/sram_t_type/shimano_linkglideに該当する他製品は無い(549のみ)
PRAGMA foreign_keys = ON;

-- 549 SRAM GX Eagle XG-1275 10-52T: Eagle規格の12速MTBカセット
INSERT OR IGNORE INTO part_specifications
    (part_id, spec_key, spec_value, created_at, updated_at)
VALUES
    (549, 'chain_standard', 'sram_eagle', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 補足:
--   クランクのchain_standardは同一issueの後続マイグレーション(0086)で
--   判定対象から外して削除するため、165 FSAクランクには登録しない
