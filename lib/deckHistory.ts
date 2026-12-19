// Splits a deck's games at each change, so you can see how it did after a change.
import type { DeckChange, GameWithSeats } from "./schema";

export interface Stretch {
  /** The changes that start this stretch (none for the first one). */
  changes: DeckChange[];
  from: string; // ISO date, "" for the very start
  to: string; // ISO date of the next change, "" for "now"
  games: number;
  wins: number;
}

/**
 * Stretches between changes, newest first. Notes don't split stretches unless
 * splitOnNotes is set. A game on the day of a change counts after it.
 */
export function stretches(deckId: string, changes: DeckChange[], games: GameWithSeats[], splitOnNotes = true): Stretch[] {
  const cuts = new Map<string, DeckChange[]>();
  for (const c of changes) {
    if (!splitOnNotes && c.kind === "note") continue;
    cuts.set(c.date, [...(cuts.get(c.date) ?? []), c]);
  }
  const dates = [...cuts.keys()].sort();
  const out: Stretch[] = [{ changes: [], from: "", to: dates[0] ?? "", games: 0, wins: 0 }];
  dates.forEach((d, i) => out.push({ changes: cuts.get(d)!, from: d, to: dates[i + 1] ?? "", games: 0, wins: 0 }));
  for (const g of games) {
    const seat = g.seats.find((s) => s.deck_id === deckId);
    if (!seat || g.status !== "approved") continue;
    // The last stretch starting on or before the game's date.
    let k = 0;
    for (let i = 1; i < out.length; i++) if (out[i].from <= g.date) k = i;
    out[k].games++;
    if (seat.is_winner) out[k].wins++;
  }
  // Drop an empty "before anything was logged" stretch.
  if (out.length > 1 && out[0].games === 0) out.shift();
  return out.reverse();
}
