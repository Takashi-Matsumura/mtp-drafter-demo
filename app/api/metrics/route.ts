import type { NextRequest } from "next/server";
import { extractSnapshot, parseProm } from "@/lib/prom";

const ALLOWED_PORTS = new Set(["8090", "8091"]);

export async function GET(req: NextRequest) {
  const port = req.nextUrl.searchParams.get("port") ?? "8091";
  if (!ALLOWED_PORTS.has(port)) {
    return Response.json({ error: `port ${port} not allowed` }, { status: 400 });
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2000);
    const res = await fetch(`http://127.0.0.1:${port}/metrics`, {
      signal: ctrl.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) {
      return Response.json(
        { error: `upstream HTTP ${res.status}` },
        { status: 502 },
      );
    }
    const text = await res.text();
    const map = parseProm(text);
    const snapshot = extractSnapshot(map);
    return Response.json(snapshot, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return Response.json(
      {
        error: "upstream connection failed",
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }
}
