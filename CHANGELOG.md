# Changelog

All notable changes to **Like-a-Live** will be documented in this file.

The format is based on Keep a Changelog, and this project adheres to Semantic Versioning.

## [Unreleased]

### Added
- 共通ストレージ同期モジュール `storage-sync.js`（複数連続書き込みエコー抑止・旧キー `pan` マイグレーション対応）
- ゼロ依存ユニットテスト（`node:test`）および静的チェック `scripts/check.mjs`
- GitHub Actions CI（`ci.yml`）、リリース ZIP 自動パッケージング（`release.yml`）、PR テンプレート
- `.nvmrc`、`LICENSE`、`PRIVACY.md`、`SECURITY.md`、`CONTRIBUTING.md`、`ARCHITECTURE.md`

### Changed
- `content.js` から `innerHTML` を排除し、DOM API（`createElement` / `createElementNS` / `textContent`）に統一
- `audio-engine.js` の DSP パラメータ算出を `computeAudioParams` に一本化し、OFF 時は重い処理枝を動的切断して省電力化
- `content.js` で動画 `<video>` 差し替え時の旧 `AudioContext` `dispose()` 呼び出し、および非 `/watch` ページでの `MutationObserver` 停止を実装
- `themes.js` の `accentGradient` に許可リスト検証を追加

### Fixed
- `normalizeSettings(null)` で `TypeError` が発生する問題を修正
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
