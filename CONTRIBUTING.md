# Contributing

## ブランチ運用
- **`dev`**：通常の開発・バグ修正・機能追加ブランチ
- **`main`**：リリース版のみを反映するブランチ（直接 push / force push 禁止）

## コミット・PR の方針
- **1 PR = 1 関心事**（機能変更・リファクタ・ドキュメント・整形を極力分離）
- コミットメッセージは Conventional Commits（`feat:` / `fix:` / `refactor:` / `test:` / `docs:` / `chore:`）を使用
- PR には変更理由（Why）と検証コマンドの実行結果を記載

## 開発時の検証コマンド
Node.js 22+（`.nvmrc` 参照）で以下を実行します（外部依存ゼロ）。

```bash
node scripts/check.mjs
node --test tests/*.test.mjs
```

## リリース手順
1. `manifest.json` と `README.md` のバージョンを更新し、`CHANGELOG.md` を整理して `dev` へ反映
2. `dev` を `main` へマージ
3. `vX.Y.Z` タグを作成して push（`release.yml` がクリーンな配布用 ZIP を自動添付）
