# Gemma 4 MTP Drafter Demo

ローカル LLM **Gemma 4 E4B-it** に対する **Multi-Token Prediction (MTP) Drafter** の高速化効果を、ブラウザで「目で見て確認」できる Next.js デモです。

同一プロンプトを **Baseline (ドラフタなし)** と **MTP (ドラフタあり)** に並列ストリーミングし、TTFT・decode tok/s・`tok/decode` 比・整合性を比較表示します。

## 必要なモデル

- **ターゲット**: `~/.local/share/llama-models/gemma-4-e4b-it-Q4_K_M.gguf`
- **MTP ドラフタ（assistant）**: `~/.local/share/llama-models/gemma-4-e4b-it-assistant.gguf`
  - HuggingFace の AtomicChat コレクション <https://huggingface.co/AtomicChat/gemma-4-E4B-it-assistant-GGUF> から `gemma-4-E4B-it-assistant.Q4_K_M.gguf` (約 79 MB) を取得して上記ファイル名で配置

このアシスタント GGUF は `general.architecture: gemma4_assistant` という Google 独自アーキテクチャ（n_centroids / centroid_top_k / ordered_embeddings 等）で、**stock の llama.cpp ではロードできません**。

## llama.cpp バイナリの準備

- **Baseline (8090)** は Homebrew 版 (`/opt/homebrew/bin/llama-server`) で OK
- **MTP (8091)** は [atomic-llama-cpp-turboquant](https://github.com/AtomicBot-ai/atomic-llama-cpp-turboquant) フォークをビルドしたバイナリが必要

```bash
git clone https://github.com/AtomicBot-ai/atomic-llama-cpp-turboquant.git \
  ~/projects/atomic-llama-cpp-turboquant
cd ~/projects/atomic-llama-cpp-turboquant
cmake -B build -DGGML_METAL=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF
cmake --build build --target llama-server -j
```

Apple Silicon ならビルドは 5〜10 分。

## llama-server の起動

### Baseline (port 8090)

```bash
llama-server \
  -m ~/.local/share/llama-models/gemma-4-e4b-it-Q4_K_M.gguf \
  --host 127.0.0.1 --port 8090 -ngl 999 --metrics
```

### MTP (port 8091) — 専用スクリプト経由が確実

turboquant フォークには Gemma 4 MTP 向けの起動スクリプトが同梱されています。**`-md` / `--model-draft` ではなく独自フラグ `--mtp-head` と `--spec-type mtp` が必要**なので、スクリプトに任せるのが最も安全です。

```bash
MAIN_GGUF=$HOME/.local/share/llama-models/gemma-4-e4b-it-Q4_K_M.gguf \
DRAFT_GGUF=$HOME/.local/share/llama-models/gemma-4-e4b-it-assistant.gguf \
PORT=8091 HOST=127.0.0.1 \
~/projects/atomic-llama-cpp-turboquant/scripts/run-gemma4-e4b-mtp-server.sh
```

スクリプトは自動で次を渡します：

- `--mtp-head <DRAFT_GGUF>` ＋ `--spec-type mtp`（必須の MTP 起動フラグ）
- `--draft-block-size 2 --draft-max 6 --draft-min 0`（`MTP_PRESET=throughput` のデフォルト）
- `-ngl 99 -ngld 99`（draft 側も GPU オフロード必須）
- `-fa on -ctk turbo3 -ctv turbo3 -ctkd turbo3 -ctvd turbo3 -c 16384`
- `--metrics --slots --log-timestamps`

#### MTP プリセット

| `MTP_PRESET=` | `--draft-block-size` | `--draft-max` | 用途 |
| --- | --- | --- | --- |
| `throughput`（既定） | 2 | 6 | 軽め、汎用 |
| `lift` / `balanced` | 3 | 8 | バランス |
| `quality` | 4 | 16 | 受理率が高いタスク（コード生成等）向け |

#### 起動確認

```bash
curl -s http://127.0.0.1:8091/health    # → {"status":"ok"}
```

`MTP assistant path '...' (loaded into target model)` および `speculative decoding context initialized` がサーバログに出ていれば成功です。`/props` の `speculative.type` はリクエスト単位のデフォルト表示で `"none"` のままになりますが、これは正常です。**実効性の判定は `/metrics` の差分**で行ってください（後述）。

## アプリの起動

```bash
npm install
npm run dev
```

ブラウザで <http://localhost:3000> を開き、右上の Health バッジが両方 **OK（緑）** になれば準備完了です。

## UI と指標の見方

### 入力

- **System / User prompt**, **temperature / top_p / top_k / max_tokens**: 自由入力
- **整合性モード（greedy）**: Bench 実行時のみ `temperature=0 / top_p=1 / top_k=1 / seed 固定` を強制。両側を厳密に同一出力で比較したいときに使う
- **反復回数 N**: 各プロンプトを N 回回し、tok/s・speedup・tok/dec の **中央値** を表に出す

### Send（1 プロンプト並列実行）

System / User を両サーバに同時 POST し、左右ペインで SSE をストリーミング。

### Bench (5 本 × N)

標準ベンチセット（コード生成 / 要約 / 対話 / 長文 / 短文 QA）を順次 N 回ずつ実行し、結果テーブルと CSV を生成。

### 主要メトリクス

| 指標 | 意味 |
| --- | --- |
| **TTFT** | 最初のトークン到達まで |
| **tok/s (decode)** | TTFT 以降の純粋なデコード速度。MTP の効果を見るのはこちら |
| **tok/s (e2e)** | TTFT を含んだ end-to-end 速度 |
| **Speedup** | `MTP decode tok/s ÷ Baseline decode tok/s`。> 1.0× で MTP の方が速い |
| **tok/decode (MTP)** | **`tokens_predicted_total / n_decode_total` のリクエスト差分**。MTP の真の効果指標。> 1.0 で投機受理が実際に発生している |
| **整合性 (一致/不一致)** | 両側の最終テキストが厳密一致するか。greedy モード ON で一致するのが正常 |

#### Speedup と tok/decode の違い

- **`tok/decode`** は MTP エンジン自体の効率（1 回の `llama_decode()` で何トークン確定したか）。draft 受理率に比例し、純粋な投機の質を表す
- **`Speedup`** は実時間ベース。両サーバを同じ GPU で**並列**に走らせると相互干渉で値が薄まる。純粋な数値を見たい場合は Baseline を停止して MTP 単独運転で前後を比較する

### 受理率（accept 列）について

turboquant フォークの `/metrics` には `llamacpp:n_draft_total` / `n_accept_total` が出ていないため、本デモは **`tokens_predicted_total / n_decode_total` 差分から tok/decode を算出**する方式に切り替えています。`accept` 列はレガシー指標で表示は `—` になります（tok/decode を主指標として使ってください）。

## 動作確認チェックリスト

サーバ起動後、UI でベンチを回す前に CLI で MTP の実効性を確認できます：

```bash
B=$(curl -s http://127.0.0.1:8091/metrics | awk '/^llamacpp:tokens_predicted_total /{t=$2} /^llamacpp:n_decode_total /{d=$2} END{print t" "d}')
curl -s -X POST http://127.0.0.1:8091/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Write a 200-word explanation of speculative decoding."}],"max_tokens":200,"stream":false}' > /dev/null
A=$(curl -s http://127.0.0.1:8091/metrics | awk '/^llamacpp:tokens_predicted_total /{t=$2} /^llamacpp:n_decode_total /{d=$2} END{print t" "d}')
echo "$B $A" | awk '{dt=$3-$1; dd=$4-$2; printf "Δtokens=%d Δn_decode=%d tok/decode=%.3f\n", dt, dd, dt/dd}'
```

`tok/decode > 1.0` なら MTP は実働しています。**E4B + assistant では 1.6〜1.9 程度が観測される**ことが多いです（draft 品質が極めて高い）。

## 設計メモ

- **プロキシ**: 通信は Route Handler 経由 (`app/api/llama/[port]/chat`)。CORS を避けるため Next.js サーバが SSE をパススルー
- **指標算出**:
  - TTFT / tok/s は `lib/llamaClient.ts` で fetch + `ReadableStream.getReader()` + `TextDecoder` で実装。**`delta.content` と `delta.reasoning_content` の両方**を tok カウントに反映（MTP build は reasoning を別フィールドで返すため、計上漏れすると tok/s=0 になる）
  - 速度比は TTFT 以降の経過時間で正規化した decode tok/s ベース
  - tok/decode はリクエスト前後の `/api/metrics?port=8091` スナップショット差分（`lib/prom.ts:computeDelta`）
- **整合性モード**: `temperature=0 / top_p=1 / top_k=1 / seed=42` を Bench にだけ注入。日常の Send には影響しない
- **N 回反復**: 各カテゴリの結果は中央値で集計（`app/page.tsx:aggregate`）。CSV にも `reps` を出力
- **Health**: `/api/health` を 5 秒間隔でポーリングし、Context で各ペインに伝播。OK バッジは緑

## トラブルシュート

| 症状 | 原因と対処 |
| --- | --- |
| **MTP サーバ起動時に `unknown model architecture: 'gemma4_assistant'`** | stock llama.cpp では未対応。turboquant フォーク binary を使う。Homebrew 版で `-md` を渡しても解決しない |
| **`tok/decode` が 1.00× 固定** | MTP エンジン未起動。`--mtp-head` と `--spec-type mtp` が渡っているか起動ログで確認。`-md` だけでは MTP は走らない（`speculative.type:"none"` のまま） |
| **`speedup` が 1.0× 前後で `tok/decode` は 1.6×** | 両サーバを同じ GPU で並列実行している競合。Baseline を停止して MTP 単独で速度測定すると本来のゲインが出る |
| **MTP 側で `M tok/s = 0.0`** | MTP build が reasoning_content を別フィールドで返した結果、reasoning だけで max_tokens を使い切ったケース。本デモは reasoning を含めて tok カウントするので解消済み。なお生成文字数自体は max_tokens に依存するので、必要なら値を増やす |
| **整合性が常に「不一致」になる** | サンプリング温度 > 0 だと両側で確率的に揺らぐ。**整合性モード（greedy）を ON** にすれば両側厳密一致になる（MTP は分布を保つので一致するのが正しい挙動） |
| **Health が片方だけ DOWN** | `lsof -i :8090 -i :8091` で対応サーバの生存確認 |
| **ペインがずっと "streaming"** | 上流が応答停止。サーバ stdout を確認 |

## 技術スタック

- Next.js 16 (App Router) / React 19 / TypeScript
- Tailwind CSS v4 / shadcn/ui (base-nova, neutral)
- SSE 直読み（fetch + ReadableStream）
