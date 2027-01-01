# Like-a-Live

YouTube の再生画面に **`LIVE` ON/OFF ボタン** を追加し、動画の音声をリアルタイムで「ライブ会場（体育館）」風の音響に変換する Chrome 拡張機能（Manifest V3）です。  
Windows / macOS / Linux の Chrome・Edge・Brave などの Chromium 系ブラウザでそのまま動作します。

> バージョン: `v1.1.0`

## 特徴

- **クリーンな構成**：必要な権限は `storage` のみ（`tabCapture`・`offscreen`・仮想オーディオデバイス不要・外部送信ゼロ）
- **YouTube 再生画面に一体化**：右下のコントロールバーからワンクリックで ON / OFF（フルスクリーン中・SPA 遷移にも追従）
- **ノイズレス & 省電力**：Dry / Wet クロスフェードでクリックノイズを抑え、OFF 時は重い DSP 経路を自動で切り離して CPU 負荷を軽減
- **ダーク UI テーマ（全 6 種）**：黒背景 × 2 色テーマ（`primary` / `accent`）切り替え対応。ツールバーポップアップともリアルタイム同期

## 音響仕様（ライブ会場 / 体育館チューニング）

プリセットを持たない単品チューニングで、原曲の重心（音の高さ）を崩さずに「離れたステージ・体育館の響き・ライブの押し出し感」が出るよう調整しています。詳細は [ARCHITECTURE.md](ARCHITECTURE.md) を参照してください。

- **体育館ステレオ IR リバーブ**：長さ `2.45s` / 減衰 `1.95s` の自動生成 IR（2 段カスケード LPF＋`260 Hz` ハイパス送信＋`2800 Hz` ローパス返却でホワイトノイズ感を抑制）
- **距離連動 DSP**：距離に応じて直接音ローパス（`16 kHz → 4.6 kHz`）、直接音ステレオ幅（`0.90 → 0.28`）、直接音 / 残響バランス、プリディレイ（`42 ms → 20 ms`）が連動
- **バランス重視 EQ**：`subHPF 45 Hz` / `lowShelf 115 Hz` / `bodyPunch 180 Hz (+1.0 dB)` / `lowMidDip 310 Hz (-1.2 dB)` / `presencePeak 3000 Hz (+1.6 dB)` / `airRollOff 15000 Hz`
- **インパクト & 音圧**：穏やかなサチュレーション（`tanh(1.48)`, 2x オーバーサンプリング）＋アタックを残すコンプレッサー（`-20 dB / 3.4:1 / 36 ms / 110 ms`）＋メイクアップゲイン（`1.40`）＋出力リミッター（`-1.5 dB / 20:1 / 3 ms / 90 ms`）
- **広がり**：位相安全な Mid/Side ステレオワイドナーを残響側へ適用

## 調整項目

| 項目 | 範囲 | 初期値 | 説明 |
| :--- | :--- | :--- | :--- |
| **距離** | `0% 〜 100%` | `50%` | ステージからの距離感（小さいほど近く、大きいほど遠い） |
| **残響** | `0% 〜 100%` | `40%` | 体育館の残響量 |
| **広がり** | `0% 〜 100%` | `85%` | 残響のステレオ広がり |
| **低音** | `-2.0 dB 〜 +8.0 dB` | `+2.8 dB` | 低域シェルフ（`115 Hz`）の量 |
| **音量** | `20% 〜 140%` | `70%` | LIVE ON 時のマスター出力音量 |

## 登録済みカラーテーマ

| テーマ | `primary` | `accent` |
| :--- | :--- | :--- |
| **テーマ1**（初期） | `#00c2a5`（浅葱色） | `#d4145a`（濃いめマゼンタ） |
| **テーマ2** | `#eab308`（黄色） | `#f5f5f5`（白） |
| **テーマ3** | `#f97316`（オレンジ） | `#facc15`（黄色） |
| **テーマ4** | `#ec4899`（ピンク） | サテンゴールド グラデーション |
| **テーマ5** | `#ef233c`（鮮やかな赤） | `#a82032`（落ち着いた赤） |
| **テーマ6** | `#2563eb`（青） | `#facc15`（黄色） |

## リリース版の導入方法

### 方法 A：ZIP から導入（おすすめ・Git 不要）
1. GitHub リポジトリの **Releases** ページから最新版の ZIP ファイル（例: `Like-a-Live-vX.Y.Z.zip`）をダウンロードする
2. 任意の固定フォルダに解凍する（例: `C:\extensions\live_audio_extention`）  
   ※解凍したフォルダを削除・移動すると拡張機能が動かなくなるため、消さない場所に置いてください
3. Chrome で `chrome://extensions/` を開く
4. 右上の「デベロッパー モード」を ON にする
5. 「パッケージ化されていない拡張機能を読み込む」をクリックし、`manifest.json` が入っているフォルダを選択する
6. YouTube の動画ページを開いてリロードする

### 方法 B：Git で `main` ブランチから導入
```bash
git clone -b main https://github.com/ssuzzukki/live_audio_extention.git
```
クローンしたフォルダを上記手順 3〜6 と同じ方法で Chrome に読み込みます。

## アップデート / ロールバック方法

### アップデート（ZIP）
1. Releases ページから新しいバージョンの ZIP をダウンロードする
2. **前回と同じフォルダに上書き解凍** する（フォルダ名や階層が変わらないよう注意）
3. Chrome で `chrome://extensions/` を開き、この拡張機能の **更新ボタン（↻）** を押す
4. 開いている YouTube タブをリロードする

### アップデート（Git）
```bash
cd live_audio_extention
git pull origin main
```
更新後、`chrome://extensions/` の **更新ボタン（↻）** を押し、YouTube タブをリロードします。

### 旧バージョンへ戻す（ロールバック）
- **ZIP の場合**：Releases ページから戻したいバージョンの ZIP をダウンロードし、同じフォルダに上書き解凍 → `chrome://extensions/` で更新（↻）→ タブをリロード
- **Git の場合**：`git checkout vX.Y.Z` → `chrome://extensions/` で更新（↻）→ タブをリロード

> 同じフォルダを上書きして更新すれば、`chrome.storage.local` に保存した音響設定・テーマ設定はそのまま引き継がれます。

## インストール / 更新方法（開発版・`dev`）

1. Chrome で `chrome://extensions/` を開く
2. 右上の「デベロッパー モード」を ON にする
3. 「パッケージ化されていない拡張機能を読み込む」をクリックし、`dev` ブランチのフォルダを選択する
4. YouTube の動画ページを開いてリロードする

コードを更新したあとは、`chrome://extensions/` でこの拡張機能の更新ボタン（↻）を押し、YouTube タブをリロードしてください。

### テスト & 静的チェック（外部依存ゼロ）
```bash
node scripts/check.mjs
node --test tests/*.test.mjs
```

## 使い方

- **ON / OFF**：再生画面右下の **`LIVE`** ボタンをクリック、またはキーボードの **`Alt+L`**（入力欄にフォーカス中・長押し時は無効）
- **微調整**：**`LIVE`** 右横の **`^`** ボタン（`Esc` またはパネル外クリックで閉じる）、もしくはツールバーの拡張機能アイコンから操作
- **カラーテーマ切替**：調整パネル / ポップアップ左下の小さなプルダウンから選択（音質リセット時もテーマは維持されます）
- **リセット**：調整パネル / ポップアップ内の「リセット」ボタンで音響設定を初期値に戻す
- 設定・ON / OFF 状態・テーマは `chrome.storage.local` に自動保存され、開いている他の YouTube タブにも反映されます

## カラーテーマの追加方法

[themes.js](themes.js) の `THEMES` 配列に、`テーマ<一桁の番号>` の形式で 2 色（`primary` と `accent`）を追加するだけでプルダウンと CSS 変数へ自動反映されます。

```js
{ id: "theme7", label: "テーマ7", primary: "#3b82f6", accent: "#f59e0b" },
```

- `primary`：ON ボタン、ランプ、枠線、ON バッジ、スライダーつまみ（hover / light / text 色は自動生成）
- `accent`：スライダー塗りつぶし部分、つまみホバー色
- 任意のオプション：`primaryHover` / `primaryLight` / `primaryText` / `accentGradient`（許可された `linear-gradient(...)` 形式のみ適用）

## ファイル構成

```text
.
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/
│       ├── ci.yml        # 静的チェック / テスト / gitleaks
│       └── release.yml   # タグ push 時の配布 ZIP 自動添付
├── .gitattributes        # 改行コード設定（LF 統一）
├── .nvmrc                # Node.js バージョン指定
├── manifest.json         # Manifest V3 設定（権限: storage のみ）
├── settings.js           # 共通設定・スライダー定義・マイグレーション
├── themes.js             # カラーテーマ定義・CSS 変数適用（安全性検証付き）
├── storage-sync.js       # 共通ストレージ同期・エコー抑止
├── audio-engine.js       # Web Audio API ライブ会場 DSP エンジン
├── content.js            # YouTube プレイヤー UI 注入・SPA 追従・同期
├── styles.css            # プレイヤー内ボタン・調整パネルのスタイル
├── popup.html            # ツールバーポップアップ UI / スタイル
├── popup.js              # ツールバーポップアップ ロジック・同期
├── scripts/
│   └── check.mjs         # manifest・構文・innerHTML 禁止チェック
├── tests/
│   ├── settings.test.mjs
│   ├── themes.test.mjs
│   ├── storage-sync.test.mjs
│   └── audio-engine.test.mjs
├── ARCHITECTURE.md       # 設計・音声信号経路・不変条件
├── CHANGELOG.md          # 変更履歴
├── CONTRIBUTING.md       # 開発・PR・リリース手順
├── LICENSE               # MIT License
├── PRIVACY.md            # プライバシーポリシー
├── SECURITY.md           # セキュリティ報告窓口
└── README.md             # ドキュメント
```

## 開発・ブランチ運用

- **`dev`**：通常の開発・調整作業を行うブランチ
- **`main`**：リリース版のみを反映するブランチ
- 詳細は [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。

## トラブルシューティング

- **LIVE を ON にしても音が出ない / 変化しない**
  1. Chrome の DevTools コンソールで CORS や `AudioContext` 関連メッセージを確認する
  2. 自動再生直後の場合は、再生画面を一度クリックまたはキー入力して `AudioContext` を復帰させる
  3. 他のイコライザー / 音量系拡張機能と `<video>` の接続が競合していないか確認する
  4. 拡張機能を更新（↻）した直後は、開いている YouTube タブをリロードする（`Extension context invalidated` 回避）
- **対象ページ**：`https://www.youtube.com/*` の動画プレイヤー（`#movie_player`）です。
