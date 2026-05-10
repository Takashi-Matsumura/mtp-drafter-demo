import type { NextRequest } from "next/server";

const ALLOWED_PORTS = new Set(["8090", "8091"]);

export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/llama/[port]/chat">,
) {
  const { port } = await ctx.params;
  if (!ALLOWED_PORTS.has(port)) {
    return Response.json(
      { error: `port ${port} not allowed` },
      { status: 400 },
    );
  }

  const body = await req.text();
  const upstreamUrl = `http://127.0.0.1:${port}/v1/chat/completions`;

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body,
      signal: req.signal,
    });
  } catch (err) {
    return Response.json(
      {
        error: "upstream connection failed",
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    return Response.json(
      { error: `upstream HTTP ${upstream.status}`, detail: detail.slice(0, 500) },
      { status: 502 },
    );
  }

  const encoder = new TextEncoder();
  const upstreamBody = upstream.body;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Immediately flush an SSE comment so the browser's fetch() resolves
      // as soon as the connection is established, rather than buffering
      // until enough payload accumulates.
      controller.enqueue(encoder.encode(": connected\n\n"));
      const reader = upstreamBody.getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) controller.enqueue(value);
        }
      } catch (err) {
        controller.error(err);
        return;
      }
      controller.close();
    },
    cancel(reason) {
      upstreamBody.cancel(reason).catch(() => {});
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
