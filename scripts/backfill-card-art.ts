// Fills in each deck's card art (the printing each card uses) for decks added before art was saved.
//
//   npx tsx scripts/backfill-card-art.ts archidekt          decks with an Archidekt link: read from Archidekt
//   npx tsx scripts/backfill-card-art.ts moxfield-ids       list the decks with a Moxfield link (deck_id, Moxfield id)
//   npx tsx scripts/backfill-card-art.ts file <prints.json> { deck_id: { card name: scryfall id } } from elsewhere
//
// Existing choices are kept unless the source has a newer one for the same card.
import fs from "node:fs";
import "./env";
import { archidektId, fetchArchidekt } from "../lib/decklist";
import { parse, serialize } from "../lib/schema";
import { getStore } from "../lib/store";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PRINT = /^([0-9a-f-]{36}|[a-z0-9]{2,6}\/[\w★-]+)$/i;

async function main() {
  const [mode, file] = process.argv.slice(2);
  const store = getStore();
  const rows = await store.getRows("Decks");
  if (mode === "moxfield-ids") {
    const out = rows
      .map((r) => parse.deck(r.data))
      .map((d) => [d.deck_id, d.list_url.match(/moxfield\.com\/decks\/([\w-]+)/i)?.[1]] as const)
      .filter(([, m]) => m);
    console.log(JSON.stringify(Object.fromEntries(out)));
    return;
  }
  let incoming: Record<string, Record<string, string>> = {};
  if (mode === "archidekt") {
    for (const r of rows) {
      const d = parse.deck(r.data);
      const id = archidektId(d.list_url);
      if (!id) continue;
      try {
        incoming[d.deck_id] = (await fetchArchidekt(id)).prints;
      } catch (e) {
        console.warn(`${d.name}: ${(e as Error).message}`);
      }
      await sleep(400);
    }
  } else if (mode === "file" && file) {
    incoming = JSON.parse(fs.readFileSync(file, "utf8"));
  } else {
    throw new Error("Usage: archidekt | moxfield-ids | file <prints.json>");
  }
  let changed = 0;
  let cards = 0;
  for (const r of rows) {
    const d = parse.deck(r.data);
    const add = incoming[d.deck_id];
    if (!add) continue;
    const clean = Object.fromEntries(Object.entries(add).filter(([n, p]) => n && typeof p === "string" && PRINT.test(p)));
    const next = { ...(d.card_art ?? {}), ...clean };
    if (JSON.stringify(next) === JSON.stringify(d.card_art ?? {})) continue;
    await store.updateRow("Decks", r.index, serialize.deck({ ...d, card_art: next }));
    changed++;
    cards += Object.keys(clean).length;
    console.log(`${d.name}: ${Object.keys(clean).length} cards`);
    await sleep(1100); // stay under the Sheets write limit
  }
  console.log(`Saved card art for ${changed} decks (${cards} cards).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
