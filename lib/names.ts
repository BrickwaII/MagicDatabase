import type { Names } from "@/components/GameCard";
import type { DeckCommander } from "./schema";
import { listDeckCommanders, listDecks, listPlayers, listRules, listWinConditions } from "./data";
import { deckImages } from "./deckView";

export async function loadNames(): Promise<Names> {
  const [players, decks, wcs, rules, cmds] = await Promise.all([
    listPlayers({ includeInactive: true }),
    listDecks({ includeInactive: true }),
    listWinConditions(),
    listRules(),
    listDeckCommanders(),
  ]);
  return {
    players: new Map(players.map((p) => [p.player_id, p])),
    decks: new Map(decks.map((d) => [d.deck_id, d])),
    winConditions: new Map(wcs.map((w) => [w.id, w])),
    rules: new Map(rules.map((r) => [r.id, r])),
    images: deckImages(cmds),
  };
}

/** deck_id → "Commander + Partner" (linked card names, else what was typed); companions left out. */
export function commanderNames(cmds: DeckCommander[]): Record<string, string> {
  const out: Record<string, string[]> = {};
  for (const c of cmds) {
    if (c.role === "companion") continue;
    (out[c.deck_id] ??= []).push(c.card_name || c.typed_name);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.filter(Boolean).join(" + ")]));
}
