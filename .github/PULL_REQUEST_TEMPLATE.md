## 変更内容 / Why
- 

## 影響範囲
- [ ] `settings.js` / `themes.js` / `storage-sync.js`
- [ ] `audio-engine.js`
- [ ] `content.js` / `popup.js` / `popup.html` / `styles.css`
- [ ] `manifest.json` / CI / ドキュメント

## 検証コマンドと結果
- `node scripts/check.mjs`:
- `node --test tests/*.test.mjs`:
- Chrome 実機確認（YouTube 再生 / 切替 / テーマ同期）:

## レビュー前チェックリスト
- [ ] 1 PR = 1 関心事になっている（不要なリファクタや整形差分が混ざっていない）
- [ ] `innerHTML` や未検証の外部データ注入を追加していない
- [ ] 空の `catch` で例外を握りつぶしていない
- [ ] バージョン変更時は `manifest.json` と `README.md` を一致させた
- [ ] 機密情報や一時ファイルが含まれていない
