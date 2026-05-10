export type PromMap = Map<string, number>;

export function parseProm(text: string): PromMap {
  const out: PromMap = new Map();
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const lastSpace = line.lastIndexOf(" ");
    if (lastSpace < 0) continue;
    const key = line.slice(0, lastSpace).trim();
    const valStr = line.slice(lastSpace + 1).trim();
    const val = Number(valStr);
    if (!Number.isFinite(val)) continue;
    const baseName = key.includes("{") ? key.slice(0, key.indexOf("{")) : key;
    if (!out.has(baseName)) out.set(baseName, val);
    out.set(key, val);
  }
  return out;
}

export type Snapshot = {
  /** Cumulative output tokens emitted (llamacpp:tokens_predicted_total). */
  tokensPredicted: number;
  /** Cumulative llama_decode() calls (llamacpp:n_decode_total). */
  nDecode: number;
  /** Optional: cumulative generation seconds. */
  predictedSeconds: number;
  /** Optional: legacy draft/accept counters if exposed by the build. */
  nDraft: number | null;
  nAccept: number | null;
};

export function extractSnapshot(map: PromMap): Snapshot {
  return {
    tokensPredicted: map.get("llamacpp:tokens_predicted_total") ?? 0,
    nDecode: map.get("llamacpp:n_decode_total") ?? 0,
    predictedSeconds: map.get("llamacpp:tokens_predicted_seconds_total") ?? 0,
    nDraft: map.has("llamacpp:n_draft_total")
      ? (map.get("llamacpp:n_draft_total") ?? null)
      : null,
    nAccept: map.has("llamacpp:n_accept_total")
      ? (map.get("llamacpp:n_accept_total") ?? null)
      : null,
  };
}

export type DeltaStats = {
  tokensPredicted: number;
  nDecode: number;
  /**
   * Tokens accepted per llama_decode() call within the request window.
   * In MTP / speculative decoding, > 1.0 means multiple tokens were accepted
   * per verification step (the headline gain). 1.0 means no speculation gain.
   */
  tokensPerDecode: number | null;
  /**
   * Best-effort acceptance rate. If the build exposes draft/accept counters,
   * uses them directly. Otherwise null (the MTP build in this project does
   * not expose them — use tokensPerDecode as the proxy).
   */
  acceptRate: number | null;
};

export function computeDelta(before: Snapshot, after: Snapshot): DeltaStats {
  const tokensPredicted = Math.max(0, after.tokensPredicted - before.tokensPredicted);
  const nDecode = Math.max(0, after.nDecode - before.nDecode);
  const tokensPerDecode =
    nDecode > 0 ? tokensPredicted / nDecode : null;
  let acceptRate: number | null = null;
  if (
    before.nDraft !== null &&
    after.nDraft !== null &&
    before.nAccept !== null &&
    after.nAccept !== null
  ) {
    const dDraft = Math.max(0, after.nDraft - before.nDraft);
    const dAccept = Math.max(0, after.nAccept - before.nAccept);
    acceptRate = dDraft > 0 ? dAccept / dDraft : null;
  }
  return { tokensPredicted, nDecode, tokensPerDecode, acceptRate };
}
