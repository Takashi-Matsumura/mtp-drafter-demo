"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StreamPanel, type PanelResult } from "@/components/StreamPanel";
import type { ChatRequestBody } from "@/lib/llamaClient";
import { computeDelta, type DeltaStats, type Snapshot } from "@/lib/prom";

export type PairResult = {
  baseline: PanelResult;
  mtp: PanelResult;
  /** Acceptance rate from llama-server draft counters, if exposed. */
  acceptRate: number | null;
  /** Tokens accepted per llama_decode() call. > 1.0 ≒ MTP gain. */
  tokensPerDecode: number | null;
  speedup: number | null;
  textsEqual: boolean;
};

type Props = {
  request: ChatRequestBody | null;
  requestId: number;
  onPairComplete?: (result: PairResult) => void;
};

async function fetchSnapshot(port: 8090 | 8091): Promise<Snapshot | null> {
  try {
    const res = await fetch(`/api/metrics?port=${port}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Snapshot;
  } catch {
    return null;
  }
}

export function CompareView({ request, requestId, onPairComplete }: Props) {
  const [baseline, setBaseline] = useState<PanelResult | null>(null);
  const [mtp, setMtp] = useState<PanelResult | null>(null);
  const [delta, setDelta] = useState<DeltaStats | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const notifiedRef = useRef<number>(-1);
  const beforeRef = useRef<Snapshot | null>(null);

  // Snapshot MTP counters as close as possible to request start. CompareView
  // is keyed by requestId in the parent, so this fires once per mount.
  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    fetchSnapshot(8091).then((s) => {
      if (!cancelled) beforeRef.current = s;
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!baseline || !mtp) return;
    if (notifiedRef.current === requestId) return;
    notifiedRef.current = requestId;
    let cancelled = false;
    (async () => {
      const after = await fetchSnapshot(8091);
      if (cancelled) return;
      const d =
        beforeRef.current && after
          ? computeDelta(beforeRef.current, after)
          : null;
      setDelta(d);

      const speedup =
        baseline.tokensPerSec > 0 && mtp.tokensPerSec > 0
          ? mtp.tokensPerSec / baseline.tokensPerSec
          : null;
      const textsEqual =
        !!baseline.text && !!mtp.text && baseline.text === mtp.text;
      onPairComplete?.({
        baseline,
        mtp,
        acceptRate: d?.acceptRate ?? null,
        tokensPerDecode: d?.tokensPerDecode ?? null,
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
          acceptRate={delta?.acceptRate ?? null}
          tokensPerDecode={delta?.tokensPerDecode ?? null}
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
        {delta?.tokensPerDecode !== null &&
          delta?.tokensPerDecode !== undefined && (
            <div>
              <div
                className="text-muted-foreground text-xs"
                title="MTP の効果指標: 1 回の llama_decode あたりの確定出力トークン数。> 1.0 で投機受理が効いている"
              >
                tok / decode (MTP)
              </div>
              <div className="text-2xl font-semibold tabular-nums">
                {delta.tokensPerDecode.toFixed(2)}×
              </div>
            </div>
          )}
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
