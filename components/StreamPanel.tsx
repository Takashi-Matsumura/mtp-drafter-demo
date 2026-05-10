"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useHealth, type HealthStatus } from "@/components/HealthBadge";
import {
  streamChat,
  type ChatRequestBody,
  type StreamResult,
} from "@/lib/llamaClient";

export type PanelKind = "baseline" | "mtp";

export type PanelResult = StreamResult & {
  kind: PanelKind;
  port: 8090 | 8091;
  error?: string;
};

type Props = {
  kind: PanelKind;
  port: 8090 | 8091;
  label: string;
  request: ChatRequestBody | null;
  acceptRate?: number | null;
  tokensPerDecode?: number | null;
  onComplete?: (result: PanelResult) => void;
};

function fmtMs(ms: number | null): string {
  if (ms === null) return "—";
  return `${Math.round(ms)} ms`;
}

function fmtTps(tps: number): string {
  if (!Number.isFinite(tps) || tps === 0) return "—";
  return tps.toFixed(1);
}

function fmtSec(ms: number): string {
  if (!ms) return "—";
  return `${(ms / 1000).toFixed(2)} s`;
}

function e2eTps(tokens: number, totalMs: number): number {
  if (!totalMs || tokens === 0) return 0;
  return tokens / (totalMs / 1000);
}

export function StreamPanel({
  kind,
  port,
  label,
  request,
  acceptRate,
  tokensPerDecode,
  onComplete,
}: Props) {
  const health = useHealth();
  const status: HealthStatus =
    kind === "baseline" ? health.baseline : health.mtp;
  const disabled = status === "down";

  const [text, setText] = useState("");
  const [reasoning, setReasoning] = useState("");
  const [ttft, setTtft] = useState<number | null>(null);
  const [tps, setTps] = useState(0);
  const [tokens, setTokens] = useState(0);
  const [total, setTotal] = useState(0);
  const [running, setRunning] = useState(!!request && !disabled);
  const [error, setError] = useState<string | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    if (!request || disabled) return;
    const controller = new AbortController();
    const endpoint = `/api/llama/${port}/chat`;

    streamChat({
      endpoint,
      body: request,
      signal: controller.signal,
      onProgress: (p) => {
        setText(p.text);
        setReasoning(p.reasoning);
        setTtft(p.ttftMs);
        setTps(p.tokensPerSec);
        setTokens(p.completionTokens);
        setTotal(p.totalMs);
      },
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setText(result.text);
        setReasoning(result.reasoning);
        setTtft(result.ttftMs);
        setTps(result.tokensPerSec);
        setTokens(result.completionTokens);
        setTotal(result.totalMs);
        setRunning(false);
        if (!completedRef.current) {
          completedRef.current = true;
          onComplete?.({ ...result, kind, port });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        setRunning(false);
        if (!completedRef.current) {
          completedRef.current = true;
          onComplete?.({
            text: "",
            reasoning: "",
            ttftMs: null,
            totalMs: 0,
            completionTokens: 0,
            tokensPerSec: 0,
            kind,
            port,
            error: msg,
          });
        }
      });

    return () => {
      controller.abort();
    };
    // The component is remounted on every new requestId via the parent's key prop,
    // so this effect intentionally fires once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Card
      className={`flex h-full flex-col ${disabled ? "opacity-50" : ""}`}
      aria-disabled={disabled}
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">
            {label} <span className="text-muted-foreground text-xs">:{port}</span>
          </CardTitle>
          <div className="flex items-center gap-2 text-xs">
            <Badge variant={running ? "secondary" : "outline"}>
              {disabled
                ? "サーバ未接続"
                : running
                  ? "streaming"
                  : ttft !== null
                    ? "done"
                    : "idle"}
            </Badge>
            {acceptRate !== undefined && acceptRate !== null && (
              <Badge>accept {(acceptRate * 100).toFixed(1)}%</Badge>
            )}
            {tokensPerDecode !== undefined && tokensPerDecode !== null && (
              <Badge variant="outline" title="tokens accepted per llama_decode() call">
                tok/dec {tokensPerDecode.toFixed(2)}×
              </Badge>
            )}
          </div>
        </div>
        <div className="text-muted-foreground mt-1 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-xs sm:grid-cols-5">
          <div title="Time To First Token: fetch から最初の delta まで">
            TTFT {fmtMs(ttft)}
          </div>
          <div title="デコードのみ: tokens / (total - TTFT)。MTP の効果を見るのはこちら">
            {fmtTps(tps)} tok/s<span className="opacity-60"> (decode)</span>
          </div>
          <div title="エンドツーエンド: tokens / total time。体感に近い">
            {fmtTps(e2eTps(tokens, total))} tok/s
            <span className="opacity-60"> (e2e)</span>
          </div>
          <div>{tokens} tok</div>
          <div>{fmtSec(total)}</div>
        </div>
      </CardHeader>
      <CardContent className="flex-1">
        {error ? (
          <div className="text-destructive font-mono text-xs whitespace-pre-wrap">
            {error}
          </div>
        ) : (
          <div className="max-h-[480px] space-y-2 overflow-auto">
            {reasoning && (
              <details className="rounded border border-dashed bg-muted/30 p-2 text-xs">
                <summary className="text-muted-foreground cursor-pointer select-none">
                  reasoning ({reasoning.length} chars)
                </summary>
                <div className="mt-2 font-mono whitespace-pre-wrap opacity-80">
                  {reasoning}
                </div>
              </details>
            )}
            <div className="font-mono text-sm whitespace-pre-wrap">
              {text ||
                (reasoning ? (
                  <span className="text-muted-foreground italic">
                    (content 空 — reasoning のみ。max_tokens を増やしてください)
                  </span>
                ) : (
                  <span className="text-muted-foreground italic">
                    (まだ出力なし)
                  </span>
                ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
