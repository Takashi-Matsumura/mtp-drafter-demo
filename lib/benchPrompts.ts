export type BenchPrompt = {
  id: string;
  label: string;
  system?: string;
  user: string;
};

export const BENCH_PROMPTS: BenchPrompt[] = [
  {
    id: "code",
    label: "コード生成 (Python)",
    system: "You are a precise coding assistant. Reply with code only.",
    user:
      "Write a Python function `is_prime(n: int) -> bool` that returns True iff n is a prime number. Include a short doctest.",
  },
  {
    id: "summary",
    label: "要約 (日本語)",
    system: "あなたは正確で簡潔な要約者です。",
    user:
      "次のテキストを 3 行の箇条書きに要約してください。\n\n大規模言語モデルの推論は通常 1 トークンずつ自己回帰で進むため、デコード速度がメモリ帯域とレイテンシに律速される。投機的デコーディングは、軽量なドラフトモデルが複数トークンを先読みし、本体モデルが一括検証することで、出力分布を変えずに実効スループットを引き上げる手法である。受理率が高いほど高速化効果が大きい。",
  },
  {
    id: "chat",
    label: "対話 (短文)",
    system: "You are a friendly assistant. Reply in 2 sentences.",
    user: "What is the difference between TCP and UDP? Reply in 2 short sentences.",
  },
  {
    id: "longform",
    label: "長文生成",
    system: "You are a helpful technical writer.",
    user:
      "Write a 200-word explanation of speculative decoding for an audience of software engineers who know basic ML.",
  },
  {
    id: "qa",
    label: "短文 QA",
    user: "Capital of Japan? Answer in one word.",
  },
];
