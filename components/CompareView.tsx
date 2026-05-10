"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StreamPanel, type PanelResult } from "@/components/StreamPanel";
import type { ChatRequestBody } from "@/lib/llamaClient";

export type PairResult = {
  baseline: PanelResult;
  mtp: PanelResult;
  acceptRate: number | null;
  speedup: number | null;
  textsEqual: boolean;
};

type Props = {
  request: ChatRequestBody | null;
  requestId: number;
  onPairComplete?: (result: PairResult) => void;
};

export function CompareView({ request, requestId, onPairComplete }: Props) {
  const [baseline, setBaseline] = useState<PanelResult | null>(null);
  const [mtp, setMtp] = useState<PanelResult | null>(null);
  const [acceptRate, setAcceptRate] = useState<number | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const notifiedRef = useRef<number>(-1);

  useEffect(() => {
    if (!baseline || !mtp) return;
    if (notifiedRef.current === requestId) return;
    notifiedRef.current = requestId;
    let cancelled = false;
    (async () => {
      let rate: number | null = null;
      try {
        const res = await fetch("/api/metrics?port=8091", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { acceptRate: number | null };
          rate = data.acceptRate;
        }
      } catch {
        rate = null;
      }
      if (cancelled) return;
      setAcceptRate(rate);

      const speedup =
        baseline.tokensPerSec > 0 && mtp.tokensPerSec > 0
          ? mtp.tokensPerSec / baseline.tokensPerSec
          : null;
      const textsEqual =
        !!baseline.text && !!mtp.text && baseline.text === mtp.text;
      onPairComplete?.({
        baseline,
        mtp,
        acceptRate: rate,
        speedup,
        textsEqual,
      });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseline, mtp, requestId]);

  const speedup = useMemo(() => {
    if (!baseline || !mtp) return null;
    if (baseline.tokensPerSec <= 0 || mtp.tokensPerSec <= 0) return null;
    return mtp.tokensPerSec / baseline.tokensPerSec;
  }, [baseline, mtp]);

  const textsEqual =
    baseline && mtp && baseline.text && mtp.text
      ? baseline.text === mtp.text
      : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <StreamPanel
          key={`baseline-${requestId}`}
          kind="baseline"
          port={8090}
          label="Baseline (no draft)"
          request={request}
          onComplete={setBaseline}
        />
        <StreamPanel
          key={`mtp-${requestId}`}
          kind="mtp"
          port={8091}
          label="MTP (with draft)"
          request={request}
          acceptRate={acceptRate}
          onComplete={setMtp}
        />
      </div>

      <div className="bg-muted/40 flex flex-wrap items-center justify-center gap-6 rounded-lg border p-4 text-center">
        <div>
          <div
            className="text-muted-foreground text-xs"
            title="decode tok/s 比 (TTFT を除いた純デコード時間ベース)。MTP の本来の効果を表す"
          >
            Speedup (MTP/Baseline, decode tok/s)
          </div>
          <div className="text-3xl font-semibold tabular-nums">
            {speedup !== null ? `${speedup.toFixed(2)}×` : "—"}
          </div>
        </div>
        {textsEqual !== null && (
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs">整合性:</span>
            {textsEqual ? (
              <Badge>一致</Badge>
            ) : (
              <Badge variant="destructive">不一致</Badge>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowDiff((v) => !v)}
            >
              {showDiff ? "差分を隠す" : "差分を表示"}
            </Button>
          </div>
        )}
      </div>

      {showDiff && baseline && mtp && (
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          <div className="bg-muted/30 max-h-[300px] overflow-auto rounded border p-3 font-mono text-xs whitespace-pre-wrap">
            <div className="text-muted-foreground mb-1 text-[10px] uppercase">
              Baseline
            </div>
            {baseline.text}
          </div>
          <div className="bg-muted/30 max-h-[300px] overflow-auto rounded border p-3 font-mono text-xs whitespace-pre-wrap">
            <div className="text-muted-foreground mb-1 text-[10px] uppercase">
              MTP
            </div>
            {mtp.text}
          </div>
        </div>
      )}
    </div>
  );
}
