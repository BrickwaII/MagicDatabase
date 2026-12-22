// Decklists: read them from Archidekt or from pasted text, and say what changed.

export type CardCounts = Map<string, number>;

/** "1 Sol Ring", "1x Sol Ring (CMM) 400 *F*", "Sol Ring" → name and count. Stops at a sideboard/maybeboard. */
export function parseListText(text: string): CardCounts {
  return parseDeckText(text).main;
}

const MAYBE_HEADER = /^(?:\/\/\s*)?(maybeboard|maybe|considering)\b:?\s*(?:\(\d+\))?$/i;
const OTHER_HEADER = /^(?:\/\/\s*)?(sideboard|tokens?|attractions|stickers|contraptions)\b:?\s*(?:\(\d+\))?$/i;

/**
 * A pasted export (Moxfield, Archidekt, plain text) → the main deck and the
 * maybeboard. A sideboard or tokens section is skipped.
 */
export function parseDeckText(text: string): { main: CardCounts; maybe: CardCounts; prints: Record<string, string> } {
  const main: CardCounts = new Map();
  const maybe: CardCounts = new Map();
  // "1 Sol Ring (CMM) 400": the printing, as "set/collector_number".
  const prints: Record<string, string> = {};
  let into: CardCounts | null = main;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (MAYBE_HEADER.test(line)) {
      into = maybe;
      continue;
    }
    if (OTHER_HEADER.test(line)) {
      into = null;
      continue;
    }
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;
    if (/^(commanders?|deck|mainboard|main|companion)\b:?\s*(?:\(\d+\))?$/i.test(line)) continue;
    // Archidekt's text export tags cards: "1x Card (set) 1 [Maybeboard{noDeck}{noPrice}]".
    const tag = line.match(/\[([^\]]*)\]\s*$/)?.[1] ?? "";
    const out = /maybe/i.test(tag) ? maybe : /\{noDeck\}/i.test(tag) ? null : into;
    if (!out) continue;
    const m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
    const qty = m ? Number(m[1]) : 1;
    const body = (m ? m[2] : line).replace(/\s+\[[^\]]*\]\s*$/, "").replace(/\s+\^[^^]*\^\s*$/, "").replace(/\s+\*[^*]+\*/g, "");
    const printed = body.match(/\s+\(([A-Za-z0-9]{2,6})\)\s+([\w★-]+)\s*$/);
    const name = (m ? m[2] : line)
      .replace(/\s+\[[^\]]*\]\s*$/, "") // [Category]
      .replace(/\s+\^[^^]*\^\s*$/, "") // ^tag^
      .replace(/\s+\*[^*]+\*/g, "") // *F*, *E*
      .replace(/\s+\([A-Za-z0-9]{2,6}\)(\s+[\w-]+)?\s*$/, "") // (SET) 123
      .trim();
    if (name) out.set(name, (out.get(name) ?? 0) + qty);
    if (name && printed) prints[name] = `${printed[1].toLowerCase()}/${printed[2]}`;
  }
  return { main, maybe, prints };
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

/**
 * Tidy a pasted deck link: Moxfield and Archidekt links lose tracking bits and
 * sub-pages (…/history, ?tab=…), and a bare Moxfield/Archidekt link without
 * https:// still works.
 */
export function cleanDeckUrl(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  const withProto = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  const mox = withProto.match(/^https?:\/\/(?:www\.)?moxfield\.com\/decks\/([\w-]{10,})/i);
  if (mox) return `https://moxfield.com/decks/${mox[1]}`;
  const arch = withProto.match(/^https?:\/\/(?:www\.)?archidekt\.com\/(?:api\/)?decks\/(\d+)(\/[\w-]*)?/i);
  if (arch) return `https://archidekt.com/decks/${arch[1]}${arch[2] && arch[2] !== "/" ? arch[2] : ""}`;
  return t;
}

export interface ArchidektCommander {
  name: string;
  oracle_id: string;
  /** The printing on the deck (Scryfall card id) and its picture. */
  scryfall_id: string;
  image: string;
  /** WUBRG letters. */
  identity: string;
}

export interface ArchidektDeck {
  name: string;
  commanders: ArchidektCommander[];
  cards: CardCounts;
  maybe: CardCounts;
  /** Each card's printing: name → Scryfall card id. */
  prints: Record<string, string>;
  bracket: string;
  updatedAt: string;
}

interface RawArchidekt {
  name?: string;
  edhBracket?: number | null;
  updatedAt?: string;
  categories?: { name: string; includedInDeck: boolean }[];
  cards?: {
    quantity: number;
    categories?: string[] | null;
    deletedAt?: string | null;
    card?: { uid?: string; oracleCard?: { name?: string; uid?: string; colorIdentity?: string[] } };
  }[];
}

/** Reads a public Archidekt deck (its public API): the deck, and its Maybeboard category apart. Other not-in-deck categories are left out. */
export async function fetchArchidekt(id: string): Promise<ArchidektDeck> {
  const res = await fetch(`https://archidekt.com/api/decks/${id}/`, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (res.status === 404) throw new Error("Archidekt can't find that deck (is it private?)");
  if (!res.ok) throw new Error(`Archidekt error ${res.status}`);
  const body = (await res.json()) as RawArchidekt;
  // Not in the deck: categories marked so, and any "Sideboard" (some players keep one inside the deck).
  const excluded = new Set((body.categories ?? []).filter((c) => !c.includedInDeck || /sideboard/i.test(c.name)).map((c) => c.name));
  const cards: CardCounts = new Map();
  const maybe: CardCounts = new Map();
  const commanders: ArchidektCommander[] = [];
  const prints: Record<string, string> = {};
  const LETTER: Record<string, string> = { White: "W", Blue: "U", Black: "B", Red: "R", Green: "G" };
  for (const c of body.cards ?? []) {
    const o = c.card?.oracleCard;
    if (!c.deletedAt && o?.name && (c.categories ?? []).includes("Commander")) {
      const id = c.card?.uid ?? "";
      commanders.push({
        name: o.name,
        oracle_id: o.uid ?? "",
        scryfall_id: id,
        image: id ? `https://cards.scryfall.io/normal/front/${id[0]}/${id[1]}/${id}.jpg` : "",
        identity: (o.colorIdentity ?? []).map((x) => LETTER[x] ?? "").join(""),
      });
      continue;
    }
    const name = c.card?.oracleCard?.name;
    if (!name || c.deletedAt) continue;
    if (c.card?.uid) prints[name] = c.card.uid;
    const cats = c.categories ?? [];
    const into = cats.some((cat) => excluded.has(cat)) ? (cats.some((cat) => /maybe/i.test(cat)) ? maybe : null) : cards;
    if (into) into.set(name, (into.get(name) ?? 0) + (c.quantity || 1));
  }
  return { name: body.name ?? "", commanders, cards, maybe, prints, bracket: body.edhBracket ? String(body.edhBracket) : "", updatedAt: body.updatedAt ?? "" };
}
