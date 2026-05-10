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
};

function buildRequest(s: Settings, system: string, user: string): ChatRequestBody {
  const messages: ChatRequestBody["messages"] = [];
  if (system.trim()) messages.push({ role: "system", content: system });
  messages.push({ role: "user", content: user });
  return {
    messages,
    temperature: s.temperature,
    top_p: s.topP,
    top_k: s.topK,
    max_tokens: s.maxTokens,
  };
}

export default function Page() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [request, setRequest] = useState<ChatRequestBody | null>(null);
  const [requestId, setRequestId] = useState(0);
  const [mode, setMode] = useState<Mode>("idle");
  const [benchIndex, setBenchIndex] = useState(0);
  const [benchRows, setBenchRows] = useState<BenchRow[]>([]);

  const handleSend = () => {
    setMode("send");
    setRequest(buildRequest(settings, settings.system, settings.user));
    setRequestId((id) => id + 1);
  };

  const handleBench = () => {
    setBenchRows([]);
    setBenchIndex(0);
    setMode("bench");
    const p = BENCH_PROMPTS[0];
    setRequest(buildRequest(settings, p.system ?? "", p.user));
    setRequestId((id) => id + 1);
  };

  const handlePair = (result: PairResult) => {
    if (mode === "bench") {
      const p = BENCH_PROMPTS[benchIndex];
      const row: BenchRow = {
        id: p.id,
        label: p.label,
        baselineTtft: result.baseline.ttftMs,
        baselineTps: result.baseline.tokensPerSec,
        baselineTokens: result.baseline.completionTokens,
        baselineTotalMs: result.baseline.totalMs,
        mtpTtft: result.mtp.ttftMs,
        mtpTps: result.mtp.tokensPerSec,
        mtpTokens: result.mtp.completionTokens,
        mtpTotalMs: result.mtp.totalMs,
        acceptRate: result.acceptRate,
        speedup: result.speedup,
        textsEqual: result.textsEqual,
      };
      setBenchRows((rs) => [...rs, row]);
      const next = benchIndex + 1;
      if (next < BENCH_PROMPTS.length) {
        setBenchIndex(next);
        const np = BENCH_PROMPTS[next];
        setRequest(buildRequest(settings, np.system ?? "", np.user));
        setRequestId((id) => id + 1);
      } else {
        setMode("idle");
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
              / 受理率を比較
            </p>
            <p className="text-muted-foreground/70 mt-1 text-xs">
              ※ 両ペインは同一 GPU を共有するため、TTFT
              と総時間は単独実行より大きく出ます。MTP
              の本来の効果は「decode tok/s」と「Speedup」で確認してください。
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
            ベンチ実行中: {benchIndex + 1} / {BENCH_PROMPTS.length}
          </div>
        )}
      </main>
    </HealthProvider>
  );
}
