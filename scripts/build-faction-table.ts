// Rebuilds lib/factionCommanders.json: which faction each commander belongs to.
//   npx tsx scripts/build-faction-table.ts
// A commander gets a faction from its watermark, or else from the set it was
// first printed in plus its colours (red-white from Strixhaven = Lorehold).
// Run it again after a set that returns to one of these worlds (add its code below).
import fs from "node:fs";
import path from "node:path";
import { identityOf } from "../lib/scryfall";
import { FACTIONS, factionFits, isFaction, type FactionId } from "../lib/symbols";

const WORLDS: { group: string; sets: string[] }[] = [
  { group: "Ravnica guild", sets: ["rav", "gpt", "dis", "rtr", "gtc", "dgm", "grn", "rna", "war", "mkm", "mkc"] },
  { group: "Strixhaven college", sets: ["stx", "c21", "sos", "soc"] },
  { group: "New Capenna family", sets: ["snc", "ncc"] },
  { group: "Alara shard", sets: ["ala", "con", "arb"] },
  { group: "Tarkir clan", sets: ["ktk", "frf", "dtk", "tdm", "tdc"] },
];

interface Card {
  oracle_id?: string;
  card_faces?: { oracle_id?: string }[];
  name: string;
  color_identity: string[];
  watermark?: string;
}

async function search(q: string): Promise<Card[]> {
  const out: Card[] = [];
  let url: string | undefined = `https://api.scryfall.com/cards/search?order=released&unique=cards&q=${encodeURIComponent(q)}`;
  while (url) {
    const res: Response = await fetch(url, { headers: { "User-Agent": "CommanderTracker/0.1", Accept: "application/json" } });
    if (!res.ok) throw new Error(`Scryfall error ${res.status} for ${q}`);
    const body = (await res.json()) as { data: Card[]; next_page?: string };
    out.push(...body.data);
    url = body.next_page;
    await new Promise((r) => setTimeout(r, 600));
  }
  return out;
}

async function main() {
  const table = new Map<string, { name: string; faction: FactionId }>();
  const add = (c: Card, faction: FactionId) => {
    const id = c.oracle_id ?? c.card_faces?.[0]?.oracle_id;
    if (id && factionFits(faction, identityOf([c]))) table.set(id, { name: c.name, faction });
  };
  const ids = Object.keys(FACTIONS) as FactionId[];
  for (const w of WORLDS) {
    const cards = await search(`is:commander game:paper not:reprint (${w.sets.map((s) => `s:${s}`).join(" or ")})`);
    for (const c of cards) for (const f of ids) if (FACTIONS[f].group === w.group) add(c, f);
  }
  // Watermarks last: they win over a guess from the set.
  for (const c of await search(`is:commander game:paper (${ids.map((f) => `wm:${f}`).join(" or ")})`)) if (c.watermark && isFaction(c.watermark)) add(c, c.watermark);

  const sorted = [...table].sort((a, b) => a[1].name.localeCompare(b[1].name));
  const file = path.join(__dirname, "../lib/factionCommanders.json");
  fs.writeFileSync(file, `{\n${sorted.map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
  console.log(`${sorted.length} commanders written`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
