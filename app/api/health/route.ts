async function checkHealth(port: number): Promise<"ok" | "down"> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: ctrl.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    return res.ok ? "ok" : "down";
  } catch {
    return "down";
  }
}

export async function GET() {
  const [baseline, mtp] = await Promise.all([
    checkHealth(8090),
    checkHealth(8091),
  ]);
  return Response.json(
    { baseline, mtp, checkedAt: Date.now() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
