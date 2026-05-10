"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Badge } from "@/components/ui/badge";

export type HealthStatus = "ok" | "down" | "unknown";

export type HealthState = {
  baseline: HealthStatus;
  mtp: HealthStatus;
};

const HealthContext = createContext<HealthState>({
  baseline: "unknown",
  mtp: "unknown",
});

export function useHealth(): HealthState {
  return useContext(HealthContext);
}

export function HealthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<HealthState>({
    baseline: "unknown",
    mtp: "unknown",
  });

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          baseline: HealthStatus;
          mtp: HealthStatus;
        };
        if (!cancelled) setState({ baseline: data.baseline, mtp: data.mtp });
      } catch {
        if (!cancelled) setState({ baseline: "down", mtp: "down" });
      }
    };
    tick();
    const id = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const value = useMemo(() => state, [state]);
  return <HealthContext value={value}>{children}</HealthContext>;
}

function statusLabel(status: HealthStatus): {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  if (status === "ok") return { label: "OK", variant: "default" };
  if (status === "down") return { label: "DOWN", variant: "destructive" };
  return { label: "…", variant: "secondary" };
}

const OK_CLASS =
  "bg-green-600 text-white hover:bg-green-600/90 dark:bg-green-500 dark:text-black";

export function HealthBadges() {
  const { baseline, mtp } = useHealth();
  const b = statusLabel(baseline);
  const m = statusLabel(mtp);
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Baseline:8090</span>
      <Badge variant={b.variant} className={baseline === "ok" ? OK_CLASS : undefined}>
        {b.label}
      </Badge>
      <span className="text-muted-foreground">MTP:8091</span>
      <Badge variant={m.variant} className={mtp === "ok" ? OK_CLASS : undefined}>
        {m.label}
      </Badge>
    </div>
  );
}
