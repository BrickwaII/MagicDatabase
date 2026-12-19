// Decklists: read them from Archidekt or from pasted text, and say what changed.

export type CardCounts = Map<string, number>;

/** "1 Sol Ring", "1x Sol Ring (CMM) 400 *F*", "Sol Ring" → name and count. Stops at a sideboard/maybeboard. */
export function parseListText(text: string): CardCounts {
  const out: CardCounts = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;
    if (/^(sideboard|maybeboard|considering|tokens?)\b:?/i.test(line)) break;
    if (/^(commanders?|deck|mainboard|companion)\b:?$/i.test(line)) continue;
    const m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
    const qty = m ? Number(m[1]) : 1;
    const name = (m ? m[2] : line)
      .replace(/\s+\*[^*]+\*/g, "") // *F*, *E*
      .replace(/\s+\([A-Za-z0-9]{2,6}\)(\s+[\w-]+)?\s*$/, "") // (SET) 123
      .replace(/\s+\[[^\]]*\]\s*$/, "") // [Category]
      .replace(/\s+\^[^^]*\^\s*$/, "") // ^tag^
      .trim();
    if (name) out.set(name, (out.get(name) ?? 0) + qty);
  }
  return out;
}

export const listToText = (cards: CardCounts) =>
  [...cards.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([n, q]) => `${q} ${n}`)
    .join("\n");

export const cardTotal = (cards: CardCounts) => [...cards.values()].reduce((a, b) => a + b, 0);

export interface ListDiff {
  added: { name: string; qty: number }[];
  removed: { name: string; qty: number }[];
}

export function diffLists(before: CardCounts, after: CardCounts): ListDiff {
  const added: ListDiff["added"] = [];
  const removed: ListDiff["removed"] = [];
  for (const [n, q] of after) {
    const b = before.get(n) ?? 0;
    if (q > b) added.push({ name: n, qty: q - b });
  }
  for (const [n, q] of before) {
    const a = after.get(n) ?? 0;
    if (q > a) removed.push({ name: n, qty: q - a });
  }
  const byName = (x: { name: string }, y: { name: string }) => x.name.localeCompare(y.name);
  return { added: added.sort(byName), removed: removed.sort(byName) };
}

const listNames = (xs: { name: string; qty: number }[]) => xs.map((x) => (x.qty > 1 ? `${x.qty} ${x.name}` : x.name)).join(", ");

/** "+3 −2: added A, B, C; removed X, Y" (empty when nothing changed). */
export function describeDiff(d: ListDiff): string {
  const plus = d.added.reduce((n, x) => n + x.qty, 0);
  const minus = d.removed.reduce((n, x) => n + x.qty, 0);
  if (!plus && !minus) return "";
  const parts = [d.added.length ? `added ${listNames(d.added)}` : "", d.removed.length ? `removed ${listNames(d.removed)}` : ""].filter(Boolean);
  return `+${plus} −${minus}: ${parts.join("; ")}`;
}

/** The Archidekt deck id in a deck URL, if it is one. */
export function archidektId(url: string): string | null {
  const m = url.match(/^https?:\/\/(?:www\.)?archidekt\.com\/(?:api\/)?decks\/(\d+)/i);
  return m ? m[1] : null;
}

export const isMoxfield = (url: string) => /^https?:\/\/(?:www\.)?moxfield\.com\/decks\//i.test(url);

export interface ArchidektDeck {
  cards: CardCounts;
  bracket: string;
  updatedAt: string;
}

interface RawArchidekt {
  edhBracket?: number | null;
  updatedAt?: string;
  categories?: { name: string; includedInDeck: boolean }[];
  cards?: { quantity: number; categories?: string[] | null; deletedAt?: string | null; card?: { oracleCard?: { name?: string } } }[];
}

/** Reads a public Archidekt deck (its public API). Maybeboard and other not-in-deck categories are left out. */
export async function fetchArchidekt(id: string): Promise<ArchidektDeck> {
  const res = await fetch(`https://archidekt.com/api/decks/${id}/`, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (res.status === 404) throw new Error("Archidekt can't find that deck (is it private?)");
  if (!res.ok) throw new Error(`Archidekt error ${res.status}`);
  const body = (await res.json()) as RawArchidekt;
  const excluded = new Set((body.categories ?? []).filter((c) => !c.includedInDeck).map((c) => c.name));
  const cards: CardCounts = new Map();
  for (const c of body.cards ?? []) {
    const name = c.card?.oracleCard?.name;
    if (!name || c.deletedAt) continue;
    if ((c.categories ?? []).some((cat) => excluded.has(cat))) continue;
    cards.set(name, (cards.get(name) ?? 0) + (c.quantity || 1));
  }
  return { cards, bracket: body.edhBracket ? String(body.edhBracket) : "", updatedAt: body.updatedAt ?? "" };
}
