# Gemma 4 MTP Drafter Demo

ローカル LLM **Gemma 4 E4B-it** に対する llama.cpp の **MTP Drafter (投機的デコーディング)** の高速化効果を、ブラウザで「目で見て確認」できる Next.js デモです。

同一プロンプトを **Baseline (ドラフタなし)** と **MTP (ドラフタあり)** に並列ストリーミングし、TTFT・tok/s・受理率・整合性を比較表示します。

## 必要なモデル

ターゲットモデルとアシスタント (ドラフタ) モデルを用意してください。

- **ターゲット**: `~/.local/share/llama-models/gemma-4-e4b-it-Q4_K_M.gguf`
- **ドラフタ**: `~/.local/share/llama-models/gemma-4-e4b-it-assistant.gguf`
  - HuggingFace の AtomicChat コレクション <https://huggingface.co/AtomicChat/gemma-4-E4B-it-assistant-GGUF> から `gemma-4-E4B-it-assistant.Q4_K_M.gguf` (約 79 MB) を取得し、上記ファイル名で配置

## llama.cpp バイナリの準備

ドラフタは独自の `gemma4_assistant` アーキテクチャを使うため、**stock の llama.cpp (Homebrew 版含む) ではロードできません**。MTP サーバ (8091) には [AtomicBot-ai/atomic-llama-cpp-turboquant](https://github.com/AtomicBot-ai/atomic-llama-cpp-turboquant) フォークの binary が必要です。Baseline (8090) は stock 版で構いません。

```bash
git clone --depth 1 --branch feature/turboquant-kv-cache \
  https://github.com/AtomicBot-ai/atomic-llama-cpp-turboquant.git \
  ~/projects/atomic-llama-cpp-turboquant
cd ~/projects/atomic-llama-cpp-turboquant
cmake -B build -DGGML_METAL=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF
cmake --build build --target llama-server -j
```

binary は `~/projects/atomic-llama-cpp-turboquant/build/bin/llama-server` に出ます。Apple Silicon ならビルドはおおむね 5〜10 分。

## llama-server の起動 (アプリ起動前に 2 つ立ち上げる)

```bash
# Baseline (port 8090, ドラフタなし) — stock 版でよい
llama-server \
  -m ~/.local/share/llama-models/gemma-4-e4b-it-Q4_K_M.gguf \
  --host 127.0.0.1 --port 8090 -ngl 999 --metrics

# MTP (port 8091, ドラフタあり) — turboquant フォーク binary を使う
~/projects/atomic-llama-cpp-turboquant/build/bin/llama-server \
  -m ~/.local/share/llama-models/gemma-4-e4b-it-Q4_K_M.gguf \
  -md ~/.local/share/llama-models/gemma-4-e4b-it-assistant.gguf \
  --host 127.0.0.1 --port 8091 -ngl 999 -ngld 999 --metrics \
  --draft-max 8 --draft-min 1
```

- `--metrics` を必ず付けてください (受理率取得に必要)。
- **`-ngld 999` (ドラフト側 GPU レイヤ数) は必須**。これを忘れるとドラフトモデルが CPU で動いてしまい、MTP の draft overhead が利益を上回り、Speedup が 1.0× 前後に張り付きます。
- `-md` はフォーク版でも back-compat alias として動作します (新フラグ `--mtp-head` と同義)。
- 起動ログで draft 側にも `offloaded XX/XX layers to GPU` が出ることを必ず確認してください。

> **注意**: turboquant フォークの `/metrics` には `llamacpp:n_draft_total` / `n_accept_total` が出力されないため、本デモの「accept N%」Badge は表示されません (受理率はサーバ stdout のログでのみ確認可能)。

## アプリの起動

```bash
npm install
npm run dev
```

ブラウザで <http://localhost:3000> を開きます。

- 右上の Health バッジが両方 **OK** になれば準備完了
- 片方が **DOWN** の場合、対応するペインはグレーアウトされ、生きている側だけ動作します (アプリはクラッシュしません)

## 使い方

- **Send**: System / User プロンプト・サンプリング設定を両サーバに同時 POST し、左右ペインで並列ストリーミング
- **Bench (5 本)**: 標準ベンチセット (コード生成 / 要約 / 対話 / 長文 / 短文 QA) を順次実行し、結果テーブルと CSV を生成
- **Speedup**: 完了後、画面下に `MTP_tps / Baseline_tps` を表示
- **整合性チェック**: 両ペインの最終テキストが strict equal なら「一致」、そうでなければ警告 Badge + 差分トグル

## 設計メモ

- 通信経路は **Route Handler プロキシ経由** (`app/api/llama/[port]/chat`)。CORS 回避のためブラウザから直接 127.0.0.1 を叩かず、Next.js サーバが SSE をパススルーします。中継分の遅延は両ペイン同条件のため公平性に影響しません。
- TTFT / tok/s 計測は `lib/llamaClient.ts` で fetch + `ReadableStream.getReader()` + `TextDecoder` を使い、最初の `delta.content` 到達時刻を TTFT、以降の累計トークン (`usage.completion_tokens` 優先、なければ chunk 数) と TTFT 後経過時間から tok/s を算出します。
- 受理率は `/api/metrics?port=8091` 経由で `/metrics` を Prometheus パースし、`llamacpp:n_accept_total / llamacpp:n_draft_total` を算出します。
- ヘルスは `/api/health` を 5 秒間隔でクライアント側からポーリングし、Context で各ペインに伝えます。

## トラブルシュート

| 症状 | 原因と対処 |
| ---- | ---------- |
| MTP サーバ (8091) 起動時に `unknown model architecture: 'gemma4_assistant'` で失敗 | stock llama.cpp (Homebrew 版含む) では未対応。上の「llama.cpp バイナリの準備」に従って `atomic-llama-cpp-turboquant` フォーク binary をビルドし、そちらで 8091 を起動してください |
| Speedup が 1.0× 以下 | プロンプトが極端に短い / GPU レイヤ数 (`-ngl`) が不足 / `--draft-max` が大き過ぎる など。`--draft-max 4`〜`8` を試す |
| 整合性チェックが「不一致」になる | サンプリング温度が 0 でないと出力分布の確率的揺らぎで両者が異なることがあります。**厳密一致を確認したい場合は `temperature=0` (UI のスライダを左端) で実行**してください |
| ペインがずっと "streaming" のまま | llama-server の `--metrics` 漏れ・モデルの最大コンテキスト超過などを確認。Health バッジが OK でも上流が応答停止していることがあるので、ターミナル側のログを確認 |
| Health バッジが片方だけ DOWN | 対応する llama-server のプロセス・ポートを確認。`lsof -i :8090,8091` |

## 技術スタック

- Next.js 16 (App Router) / React 19 / TypeScript
- Tailwind CSS v4 / shadcn/ui (base-nova, neutral)
- ストリーミングは fetch + ReadableStream で SSE を直読み
