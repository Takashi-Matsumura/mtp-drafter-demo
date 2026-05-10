export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ChatRequestBody = {
  messages: ChatMessage[];
  temperature?: number;
  top_p?: number;
  top_k?: number;
  max_tokens?: number;
  seed?: number;
  stream?: boolean;
};

export type StreamProgress = {
  text: string;
  reasoning: string;
  ttftMs: number | null;
  totalMs: number;
  completionTokens: number;
  tokensPerSec: number;
};

export type StreamResult = {
  text: string;
  reasoning: string;
  ttftMs: number | null;
  totalMs: number;
  completionTokens: number;
  tokensPerSec: number;
};

export type StreamChatOptions = {
  endpoint: string;
  body: ChatRequestBody;
  signal?: AbortSignal;
  onProgress?: (p: StreamProgress) => void;
  onFirstToken?: (ttftMs: number) => void;
};

type Delta = {
  choices?: Array<{
    delta?: { content?: string | null; reasoning_content?: string | null };
    finish_reason?: string | null;
  }>;
  usage?: { completion_tokens?: number };
};

export async function streamChat(opts: StreamChatOptions): Promise<StreamResult> {
  const { endpoint, body, signal, onProgress, onFirstToken } = opts;
  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  let ttftMs: number | null = null;
  let text = "";
  let reasoning = "";
  let upstreamTokens: number | null = null;
  let chunkCount = 0;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${detail.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const emitProgress = () => {
    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const totalMs = now - startedAt;
    const completionTokens =
      upstreamTokens !== null && upstreamTokens > 0 ? upstreamTokens : chunkCount;
    const elapsedSecAfterFirst =
      ttftMs !== null ? Math.max((totalMs - ttftMs) / 1000, 0.001) : 0;
    const tokensPerSec =
      elapsedSecAfterFirst > 0 ? completionTokens / elapsedSecAfterFirst : 0;
    onProgress?.({
      text,
      reasoning,
      ttftMs,
      totalMs,
      completionTokens,
      tokensPerSec,
    });
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nlIdx;
    while ((nlIdx = buffer.indexOf("\n")) !== -1) {
      const rawLine = buffer.slice(0, nlIdx).replace(/\r$/, "");
      buffer = buffer.slice(nlIdx + 1);
      if (!rawLine) continue;
      if (!rawLine.startsWith("data:")) continue;
      const payload = rawLine.slice(5).trim();
      if (!payload) continue;
      if (payload === "[DONE]") {
        buffer = "";
        break;
      }
      let json: Delta | null = null;
      try {
        json = JSON.parse(payload) as Delta;
      } catch {
        continue;
      }
      const choiceDelta = json.choices?.[0]?.delta;
      const contentDelta = choiceDelta?.content;
      const reasoningDelta = choiceDelta?.reasoning_content;
      if (contentDelta || reasoningDelta) {
        if (ttftMs === null) {
          const now =
            typeof performance !== "undefined"
              ? performance.now()
              : Date.now();
          ttftMs = now - startedAt;
          onFirstToken?.(ttftMs);
        }
        if (contentDelta) text += contentDelta;
        if (reasoningDelta) reasoning += reasoningDelta;
        chunkCount += 1;
      }
      if (json.usage?.completion_tokens !== undefined) {
        upstreamTokens = json.usage.completion_tokens;
      }
      emitProgress();
    }
  }

  const now =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const totalMs = now - startedAt;
  const completionTokens =
    upstreamTokens !== null && upstreamTokens > 0 ? upstreamTokens : chunkCount;
  const elapsedSecAfterFirst =
    ttftMs !== null ? Math.max((totalMs - ttftMs) / 1000, 0.001) : 0;
  const tokensPerSec =
    elapsedSecAfterFirst > 0 ? completionTokens / elapsedSecAfterFirst : 0;

  return { text, reasoning, ttftMs, totalMs, completionTokens, tokensPerSec };
}
