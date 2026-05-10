"use client";

import { useState } from "react";
import { BenchTable, type BenchRow } from "@/components/BenchTable";
import { CompareView, type PairResult } from "@/components/CompareView";
import { HealthBadges, HealthProvider } from "@/components/HealthBadge";
import { SettingsPanel, type Settings } from "@/components/SettingsPanel";
import { BENCH_PROMPTS } from "@/lib/benchPrompts";
import type { ChatRequestBody } from "@/lib/llamaClient";

type Mode = "idle" | "send" | "bench";

const DEFAULT_SETTINGS: Settings = {
  system: "You are a helpful assistant.",
  user: "Explain speculative decoding in 3 short sentences.",
  temperature: 0.7,
  topP: 0.95,
  topK: 40,
  maxTokens: 512,
  greedy: false,
  reps: 3,
};

type BenchOverride = {
  greedy: boolean;
  seed: number;
};

function buildRequest(
  s: Settings,
  system: string,
  user: string,
  override?: BenchOverride,
): ChatRequestBody {
  const messages: ChatRequestBody["messages"] = [];
  if (system.trim()) messages.push({ role: "system", content: system });
  messages.push({ role: "user", content: user });
  if (override?.greedy) {
    return {
      messages,
      temperature: 0,
      top_p: 1,
      top_k: 1,
      max_tokens: s.maxTokens,
      seed: override.seed,
    };
  }
  return {
    messages,
    temperature: s.temperature,
    top_p: s.topP,
    top_k: s.topK,
    max_tokens: s.maxTokens,
    seed: override?.seed,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function medianNullable(values: Array<number | null>): number | null {
  const finite = values.filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );
  return finite.length === 0 ? null : median(finite);
}

function aggregate(
  promptId: string,
  promptLabel: string,
  samples: PairResult[],
): BenchRow {
  return {
    id: promptId,
    label: promptLabel,
    baselineTtft: medianNullable(samples.map((s) => s.baseline.ttftMs)),
    baselineTps: median(samples.map((s) => s.baseline.tokensPerSec)),
    baselineTokens: Math.round(
      median(samples.map((s) => s.baseline.completionTokens)),
    ),
    baselineTotalMs: median(samples.map((s) => s.baseline.totalMs)),
    mtpTtft: medianNullable(samples.map((s) => s.mtp.ttftMs)),
    mtpTps: median(samples.map((s) => s.mtp.tokensPerSec)),
    mtpTokens: Math.round(median(samples.map((s) => s.mtp.completionTokens))),
    mtpTotalMs: median(samples.map((s) => s.mtp.totalMs)),
    acceptRate: medianNullable(samples.map((s) => s.acceptRate)),
    tokensPerDecode: medianNullable(samples.map((s) => s.tokensPerDecode)),
    speedup: medianNullable(samples.map((s) => s.speedup)),
    textsEqual: samples.every((s) => s.textsEqual),
    reps: samples.length,
  };
}

const BENCH_SEED_BASE = 42;

export default function Page() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [request, setRequest] = useState<ChatRequestBody | null>(null);
  const [requestId, setRequestId] = useState(0);
  const [mode, setMode] = useState<Mode>("idle");
  const [benchIndex, setBenchIndex] = useState(0);
  const [benchRep, setBenchRep] = useState(0);
  const [currentSamples, setCurrentSamples] = useState<PairResult[]>([]);
  const [benchRows, setBenchRows] = useState<BenchRow[]>([]);

  const handleSend = () => {
    setMode("send");
    setRequest(buildRequest(settings, settings.system, settings.user));
    setRequestId((id) => id + 1);
  };

  const startBenchSlot = (promptIdx: number, repIdx: number) => {
    const p = BENCH_PROMPTS[promptIdx];
    // greedy: identical seed across reps for full determinism
    // non-greedy: different seed per rep for independent samples
    const seed = settings.greedy
      ? BENCH_SEED_BASE
      : BENCH_SEED_BASE + promptIdx * 100 + repIdx;
    setRequest(
      buildRequest(settings, p.system ?? "", p.user, {
        greedy: settings.greedy,
        seed,
      }),
    );
    setRequestId((id) => id + 1);
  };

  const handleBench = () => {
    setBenchRows([]);
    setBenchIndex(0);
    setBenchRep(0);
    setCurrentSamples([]);
    setMode("bench");
    startBenchSlot(0, 0);
  };

  const handlePair = (result: PairResult) => {
    if (mode === "bench") {
      const nextSamples = [...currentSamples, result];
      const repsTarget = settings.reps;
      if (benchRep + 1 < repsTarget) {
        // more reps for the same prompt
        setCurrentSamples(nextSamples);
        const nextRep = benchRep + 1;
        setBenchRep(nextRep);
        startBenchSlot(benchIndex, nextRep);
        return;
      }
      // last rep of this prompt — aggregate and advance
      const p = BENCH_PROMPTS[benchIndex];
      const row = aggregate(p.id, p.label, nextSamples);
      setBenchRows((rs) => [...rs, row]);
      const nextIdx = benchIndex + 1;
      if (nextIdx < BENCH_PROMPTS.length) {
        setBenchIndex(nextIdx);
        setBenchRep(0);
        setCurrentSamples([]);
        startBenchSlot(nextIdx, 0);
      } else {
        setMode("idle");
        setCurrentSamples([]);
      }
    } else if (mode === "send") {
      setMode("idle");
    }
  };

  return (
    <HealthProvider>
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 sm:p-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Gemma 4 MTP Drafter Demo</h1>
            <p className="text-muted-foreground text-sm">
              Baseline (8090) と MTP (8091) を並列ストリーミングし、TTFT / tok/s
              / tok/decode を比較
            </p>
            <p className="text-muted-foreground/70 mt-1 text-xs">
              ※ 両ペインは同一 GPU を共有するため、TTFT
              と総時間は単独実行より大きく出ます。MTP
              の本来の効果は「decode tok/s」と「Speedup」「tok/decode」で確認してください。
            </p>
          </div>
          <HealthBadges />
        </header>

        <SettingsPanel
          value={settings}
          onChange={setSettings}
          onSend={handleSend}
          onBench={handleBench}
          busy={mode !== "idle"}
        />

        <CompareView
          key={requestId}
          request={request}
          requestId={requestId}
          onPairComplete={handlePair}
        />

        <BenchTable rows={benchRows} onClear={() => setBenchRows([])} />

        {mode === "bench" && (
          <div className="text-muted-foreground text-center text-sm">
            ベンチ実行中: {benchIndex + 1} / {BENCH_PROMPTS.length}（rep{" "}
            {benchRep + 1} / {settings.reps}）
          </div>
        )}
      </main>
    </HealthProvider>
  );
}
