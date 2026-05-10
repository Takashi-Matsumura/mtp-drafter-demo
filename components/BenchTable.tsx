"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadCSV, type CsvRow } from "@/lib/csv";

export type BenchRow = {
  id: string;
  label: string;
  baselineTtft: number | null;
  baselineTps: number;
  baselineTokens: number;
  baselineTotalMs: number;
  mtpTtft: number | null;
  mtpTps: number;
  mtpTokens: number;
  mtpTotalMs: number;
  acceptRate: number | null;
  tokensPerDecode: number | null;
  speedup: number | null;
  textsEqual: boolean;
  reps?: number;
};

type Props = {
  rows: BenchRow[];
  onClear: () => void;
};

function n(v: number | null, digits = 2): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

export function BenchTable({ rows, onClear }: Props) {
  if (rows.length === 0) return null;

  const handleDownload = () => {
    const csvRows: CsvRow[] = rows.map((r) => ({
      id: r.id,
      label: r.label,
      baseline_ttft_ms: r.baselineTtft ?? "",
      baseline_tps: r.baselineTps.toFixed(2),
      baseline_tokens: r.baselineTokens,
      baseline_total_ms: r.baselineTotalMs.toFixed(0),
      mtp_ttft_ms: r.mtpTtft ?? "",
      mtp_tps: r.mtpTps.toFixed(2),
      mtp_tokens: r.mtpTokens,
      mtp_total_ms: r.mtpTotalMs.toFixed(0),
      accept_rate: r.acceptRate !== null ? r.acceptRate.toFixed(4) : "",
      tokens_per_decode:
        r.tokensPerDecode !== null ? r.tokensPerDecode.toFixed(4) : "",
      speedup: r.speedup !== null ? r.speedup.toFixed(3) : "",
      texts_equal: r.textsEqual ? "true" : "false",
      reps: r.reps ?? 1,
    }));
    downloadCSV(`mtp-bench-${Date.now()}.csv`, csvRows);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">ベンチ結果</CardTitle>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onClear}>
              クリア
            </Button>
            <Button size="sm" onClick={handleDownload}>
              CSV ダウンロード
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground border-b">
              <tr className="text-left">
                <th className="px-2 py-2">プロンプト</th>
                <th className="px-2 py-2">B TTFT</th>
                <th className="px-2 py-2">B tok/s</th>
                <th className="px-2 py-2">M TTFT</th>
                <th className="px-2 py-2">M tok/s</th>
                <th
                  className="px-2 py-2"
                  title="tokens accepted per llama_decode call (MTP の実効ゲイン)"
                >
                  tok/dec
                </th>
                <th
                  className="px-2 py-2"
                  title="legacy 投機受理率 (このビルドは未公開のため空)"
                >
                  accept
                </th>
                <th className="px-2 py-2">speedup</th>
                <th className="px-2 py-2">一致</th>
                <th className="px-2 py-2">N</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-b-0">
                  <td className="px-2 py-2 font-sans">{r.label}</td>
                  <td className="px-2 py-2">
                    {r.baselineTtft === null
                      ? "—"
                      : `${Math.round(r.baselineTtft)}ms`}
                  </td>
                  <td className="px-2 py-2">{n(r.baselineTps, 1)}</td>
                  <td className="px-2 py-2">
                    {r.mtpTtft === null ? "—" : `${Math.round(r.mtpTtft)}ms`}
                  </td>
                  <td className="px-2 py-2">{n(r.mtpTps, 1)}</td>
                  <td className="px-2 py-2">
                    {r.tokensPerDecode == null
                      ? "—"
                      : `${r.tokensPerDecode.toFixed(2)}×`}
                  </td>
                  <td className="px-2 py-2">
                    {r.acceptRate == null
                      ? "—"
                      : `${(r.acceptRate * 100).toFixed(1)}%`}
                  </td>
                  <td className="px-2 py-2">
                    {r.speedup == null ? "—" : `${r.speedup.toFixed(2)}×`}
                  </td>
                  <td className="px-2 py-2">{r.textsEqual ? "✓" : "×"}</td>
                  <td className="px-2 py-2">{r.reps ?? 1}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
