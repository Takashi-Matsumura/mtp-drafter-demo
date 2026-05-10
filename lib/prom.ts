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

export function extractAcceptRate(map: PromMap): {
  draft: number;
  accept: number;
  acceptRate: number | null;
} {
  const draft = map.get("llamacpp:n_draft_total") ?? 0;
  const accept = map.get("llamacpp:n_accept_total") ?? 0;
  const acceptRate = draft > 0 ? accept / draft : null;
  return { draft, accept, acceptRate };
}
