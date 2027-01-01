# Changelog

All notable changes to **Like-a-Live** will be documented in this file.

The format is based on Keep a Changelog, and this project adheres to Semantic Versioning.

## [Unreleased]

## [1.1.0] - 2027-01-01

### Added
- 共通ストレージ同期モジュール `storage-sync.js`（複数連続書き込みエコー抑止・旧キー `pan` マイグレーション・`liveAudioSchemaVersion` 永続化・テーマ保存エラー通知対応）
- ゼロ依存ユニットテスト（`node:test`：IR キャッシュ・動的切断/再接続・復帰・`dispose`・`schemaVersion`・`saveTheme` エラー含む）および静的チェック `scripts/check.mjs`（`popup.html` スクリプト自動抽出＋CSS `--live-*` 変数検査）
- GitHub Actions CI（`ci.yml`）、リリース ZIP 自動パッケージング＋展開検証（`release.yml`）、PR テンプレート
- `manifest.json` に `minimum_chrome_version: "109"` を明記
- `.nvmrc`、`LICENSE`、`PRIVACY.md`、`SECURITY.md`、`CONTRIBUTING.md`、`ARCHITECTURE.md`

### Changed
- デフォルト音量を `95% → 70%` に調整（`LIVE OFF` 時との音量差を緩和）
- `テーマ2`（黄色）・`テーマ3`（オレンジ）の ON ボタン文字色を白（`#ffffff`）固定に変更
- `content.js` から `innerHTML` を排除し、DOM API（`createElement` / `createElementNS` / `textContent`）に統一
- `audio-engine.js` の DSP パラメータ算出を `computeAudioParams` に一本化し、IR の `sampleRate` 別キャッシュと OFF 時 `350ms` 遅延切断を実装
- `content.js` で動画 `<video>` 差し替え時の旧 `AudioContext` `dispose()` 呼び出し、および URL ベース（`/watch`・`/live/`）の `MutationObserver` 制御を実装
- `themes.js` の `accentGradient` に許可リスト検証を追加

### Fixed
- `normalizeSettings(null)` で `TypeError` が発生する問題を修正
- `resumeIfNeeded()` 待機中に `dispose()` された場合の `this.ctx` `null` 参照エラーを修正
- 空の `catch {}` を `Extension context invalidated` / 想定済み AudioContext 状態エラー判定へ限定し、予期しない例外を警告ログ出力
- 自動再生時の `AudioContext` `suspended` 状態に対するワンタイム操作復帰リスナーを追加
- フォーカス中のスライダーと横の数値ラベルが食い違う可能性を解消

## [1.0.0] - 2026-12-28

### Added
- YouTube 再生画面右下の `LIVE` ON/OFF ボタン・調整パネル・ポップアップ同期
- 体育館想定ライブ会場 DSP（2 段 LPF ステレオ IR リバーブ、距離連動、バランス EQ、コンプ＋メイクアップ＋出力リミッター）
- 調整項目：距離 / 残響 / 広がり / 低音 / 音量＋リセット
- ダーク UI カラーテーマ全 6 種（`テーマ1`〜`テーマ6`）＋グラデーション対応
- `Alt+L` ショートカット（長押し連打防止済み）、ストレージ同期ガード
