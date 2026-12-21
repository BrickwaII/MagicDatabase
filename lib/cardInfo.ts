// Card details for showing a decklist (type, mana cost, picture), from
// Scryfall's collection endpoint, 75 names a request, remembered per server.

export interface CardInfo {
  name: string;
  /** The group it's shown under: Creature, Land, Instant… (front face). */
  type: string;
  /** Mana value. */
  mv: number;
  /** "{2}{W}{U}" (front face for double-faced cards). */
  cost: string;
  image?: string;
  /** Double-faced cards: the back face's picture. */
  back?: string;
  /** Printed to be read sideways (battles, rooms, split and fuse cards). */
  sideways?: boolean;
}

export const TYPE_ORDER = ["Commander", "Creature", "Planeswalker", "Battle", "Artifact", "Enchantment", "Instant", "Sorcery", "Land", "Other"] as const;

/** Which group a type line goes in: creatures first (artifact creatures too), lands before artifacts (artifact lands). */
export function typeGroup(typeLine: string): string {
  const t = typeLine.split(" // ")[0];
  for (const g of ["Creature", "Planeswalker", "Battle", "Land", "Artifact", "Enchantment", "Instant", "Sorcery"]) if (new RegExp(`\\b${g}\\b`).test(t)) return g;
  return "Other";
}

interface Raw {
  name: string;
  type_line?: string;
  cmc?: number;
  mana_cost?: string;
  layout?: string;
  keywords?: string[];
  image_uris?: { normal?: string };
  card_faces?: { name?: string; type_line?: string; mana_cost?: string; image_uris?: { normal?: string } }[];
}

const cache = new Map<string, CardInfo>();
const key = (n: string) => n.toLowerCase();

function toInfo(c: Raw): CardInfo {
  const f = c.card_faces?.[0];
  return {
    name: c.name,
    type: typeGroup(f?.type_line ?? c.type_line ?? ""),
    mv: c.cmc ?? 0,
    cost: c.mana_cost || f?.mana_cost || "",
    image: c.image_uris?.normal ?? f?.image_uris?.normal,
    back: c.image_uris ? undefined : c.card_faces?.[1]?.image_uris?.normal,
    // Split cards (rooms, fuse…) read sideways, except Aftermath ones (top half upright).
    sideways: (c.layout === "split" && !(c.keywords ?? []).includes("Aftermath")) || /\bBattle\b/.test(f?.type_line ?? c.type_line ?? ""),
  };
}

async function collection(names: string[]): Promise<Raw[]> {
  const res = await fetch("https://api.scryfall.com/cards/collection", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "CommanderTracker/0.1" },
    body: JSON.stringify({ identifiers: names.map((name) => ({ name })) }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Scryfall error ${res.status}`);
  return ((await res.json()) as { data: Raw[] }).data;
}

/** Details for each name (unknown names are left out). */
export async function cardInfo(names: string[]): Promise<Record<string, CardInfo>> {
  const want = [...new Set(names)].filter((n) => !cache.has(key(n)));
  for (let i = 0; i < want.length; i += 75) {
    const batch = want.slice(i, i + 75);
    // "Front // Back" names: Scryfall knows them by the front name too.
    const found = await collection(batch.map((n) => n.split(" // ")[0]));
    for (const c of found) {
      const info = toInfo(c);
      cache.set(key(c.name), info);
      cache.set(key(c.name.split(" // ")[0]), info);
    }
    if (i + 75 < want.length) await new Promise((r) => setTimeout(r, 120));
  }
  const out: Record<string, CardInfo> = {};
  for (const n of names) {
    const hit = cache.get(key(n)) ?? cache.get(key(n.split(" // ")[0]));
    if (hit) out[n] = hit;
  }
  return out;
}
