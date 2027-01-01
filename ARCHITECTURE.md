# Architecture

## モジュール構成

| ファイル | 役割 |
| :--- | :--- |
| `settings.js` | `STORAGE_KEY`、`SCHEMA_VERSION_KEY`、`SETTINGS_SCHEMA_VERSION`、`DEFAULT_SETTINGS`、`SLIDERS`、`clamp`、`normalizeSettings`、`migrateSettingsRecord`、`updateSliderFill` |
| `themes.js` | カラーテーマ定義（`THEMES`）、`accentGradient` 安全性検証、CSS 変数適用、テーマ読み書き |
| `storage-sync.js` | `chrome.storage.local` のデバウンス保存・`flush`・複数エコー抑止（FIFO `MAX_RECENT_ECHOES=8`）・マイグレーション＆`schemaVersion` 永続化・テーマ保存エラー通知 |
| `audio-engine.js` | `computeAudioParams`、IR 生成（決定論 PRNG＋2 段 LPF＋`sampleRate` 別キャッシュ）、`VideoLiveProcessor`（クロスフェード、`350ms` 遅延動的 DSP 切断、自動再生復帰） |
| `content.js` | YouTube `#movie_player` への UI 注入（`innerHTML` 不使用）、SPA 遷移追従、URL ベース `MutationObserver` 制御（`/watch`・`/live/`）、`Alt+L` |
| `popup.html` / `popup.js` | ツールバーポップアップ UI・`isLoaded` ガード付き同期 |

## 音声信号経路（`audio-engine.js`）

```text
MediaElementAudioSourceNode (YouTube <video>)
  ├── dryGain ───────────────────────────────────────────────┐
  └── [ON時のみ接続] preTrim (0.92)                          │
        → subHPF (45Hz) → lowShelf (115Hz)                   │
        → bodyPunch (180Hz, +1.0dB) → lowMidDip (310Hz, -1.2dB)
        → presencePeak (3000Hz, +1.6dB) → highShelf (7200Hz) │
        → airRollOff (15000Hz) → warmth (tanh 1.48, 2x)      │
        → compressor (-20dB, 3.4:1, 36ms/110ms)              │
        → makeupGain (1.40)                                  │
            ├── directBus → distanceLPF → M/S narrow ────────┤
            └── reverbSendHPF (260Hz) → preDelay             │
                  → Convolver (2.45s Gym IR)                 │
                  → reverbReturnLPF (2800Hz) → M/S widen     │
                  → reverbWet ───────────────────────────────┼── wetMaster
                                                             ↓
                                                  masterLimiter (-1.5dB, 20:1)
                                                             ↓
                                                   AudioContext.destination
```

## ストレージスキーマ（`chrome.storage.local`）
- `liveAudioSettings`: `{ enabled, distance, reverb, width, bass, volume }`（旧キー `pan` 等は読込時に `migrateSettingsRecord` で自動除去）
- `liveAudioTheme`: テーマ ID 文字列（例: `"theme1"`）

## 不変条件
- `normalizeSettings(normalizeSettings(x))` は常にべき等であり、`null` / `undefined` / `NaN` / `Infinity` を安全に処理する
- `DEFAULT_SETTINGS` の各値は対応する `SLIDERS` の `[min, max]` 内に収まる
- 同一 `<video>` で `ensureGraph()` が失敗した場合、`attachFailed = true` により再試行・`AudioContext` リークを起こさない
- 拡張機能 JS 内で `.innerHTML` を使用しない（`scripts/check.mjs` で強制）
- 既知の制限：`distance` スライダーを高速往復すると `reverbPreDelay`（`DelayNode`）の補間で微細なドップラー揺れが生じる場合がある（滑らかな距離変化を優先した仕様）
