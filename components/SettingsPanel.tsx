"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";

export type Settings = {
  system: string;
  user: string;
  temperature: number;
  topP: number;
  topK: number;
  maxTokens: number;
  /** When true, Bench forces temperature=0/top_p=1/top_k=1/fixed seed for exact text comparison. */
  greedy: boolean;
  /** Number of repetitions per bench prompt; median is reported. */
  reps: number;
};

type Props = {
  value: Settings;
  onChange: (next: Settings) => void;
  onSend: () => void;
  onBench: () => void;
  busy: boolean;
};

function NumLabel({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="text-muted-foreground flex items-baseline justify-between text-xs">
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}

function pickFirst(v: number | readonly number[]): number {
  return typeof v === "number" ? v : v[0];
}

export function SettingsPanel({ value, onChange, onSend, onBench, busy }: Props) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    onChange({ ...value, [k]: v });

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="grid gap-2">
          <Label htmlFor="system">System prompt</Label>
          <Textarea
            id="system"
            rows={2}
            value={value.system}
            onChange={(e) => set("system", e.target.value)}
            placeholder="(任意) システムプロンプト"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="user">User prompt</Label>
          <Textarea
            id="user"
            rows={4}
            value={value.user}
            onChange={(e) => set("user", e.target.value)}
            placeholder="ここに質問や指示を入力"
          />
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="space-y-2">
            <NumLabel label="temperature" value={value.temperature.toFixed(2)} />
            <Slider
              value={[value.temperature]}
              min={0}
              max={2}
              step={0.05}
              onValueChange={(v) => set("temperature", pickFirst(v))}
            />
          </div>
          <div className="space-y-2">
            <NumLabel label="top_p" value={value.topP.toFixed(2)} />
            <Slider
              value={[value.topP]}
              min={0}
              max={1}
              step={0.01}
              onValueChange={(v) => set("topP", pickFirst(v))}
            />
          </div>
          <div className="space-y-2">
            <NumLabel label="top_k" value={value.topK} />
            <Slider
              value={[value.topK]}
              min={0}
              max={200}
              step={1}
              onValueChange={(v) => set("topK", pickFirst(v))}
            />
          </div>
          <div className="space-y-2">
            <NumLabel label="max_tokens" value={value.maxTokens} />
            <Slider
              value={[value.maxTokens]}
              min={32}
              max={2048}
              step={32}
              onValueChange={(v) => set("maxTokens", pickFirst(v))}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t pt-3 text-xs">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={value.greedy}
              onChange={(e) => set("greedy", e.target.checked)}
              className="size-4"
            />
            <span title="Bench 実行時のみ temperature=0/top_p=1/top_k=1/seed 固定で投げて両側を厳密一致比較できるようにする">
              整合性モード（greedy）
            </span>
          </label>
          <label className="flex items-center gap-2">
            <span title="各プロンプトを N 回回し、tok/s と speedup の中央値を採用">
              反復回数 N
            </span>
            <input
              type="number"
              min={1}
              max={20}
              value={value.reps}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) {
                  set("reps", Math.max(1, Math.min(20, Math.round(v))));
                }
              }}
              className="border-input bg-background w-16 rounded border px-2 py-1 text-xs"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={onSend} disabled={busy || !value.user.trim()}>
            Send
          </Button>
          <Button onClick={onBench} disabled={busy} variant="secondary">
            Bench (5 本 × {value.reps})
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
