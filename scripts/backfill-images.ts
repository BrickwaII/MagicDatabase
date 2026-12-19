// Fills in the card image for commanders that are linked to Scryfall but have
// no image saved yet (decks linked before images were stored).
//
//   npx tsx scripts/backfill-images.ts
import "./env";
import { parse, serialize } from "../lib/schema";
import { search } from "../lib/scryfall";
import { getStore } from "../lib/store";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const store = getStore();
  await store.ensureTabs(); // adds the new scryfall_id / image columns to an existing sheet
  const rows = (await store.getRows("DeckCommanders")).filter((r) => r.data.scryfall_oracle_id && !r.data.image);
  console.log(`${rows.length} linked commanders without an image.`);
  let done = 0;
  for (const r of rows) {
    const c = parse.deckCommander(r.data);
    for (let attempt = 0; attempt < 5; attempt++) {
      await sleep(attempt ? 2000 * attempt : 550);
      try {
        const [card] = await search(`oracleid:${c.scryfall_oracle_id}`, 1);
        if (card?.imageNormal) {
          await store.updateRow("DeckCommanders", r.index, serialize.deckCommander({ ...c, scryfall_id: card.id, image: card.imageNormal }));
          done++;
        }
        break;
      } catch (e) {
        if (!/429/.test((e as Error).message)) {
          console.warn(`${c.card_name}: ${(e as Error).message}`);
          break;
        }
      }
    }
  }
  console.log(`Saved ${done} images.`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
