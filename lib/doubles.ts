import type { GameWithSeats } from "./schema";

// Spotting one game logged twice. The same table can really play the same decks
// twice in a day, so these are only ever pointed out, never blocked or removed.

type Comparable = Pick<GameWithSeats, "game_id" | "date" | "day_game_no" | "result" | "submitted_by" | "status" | "separate_from"> & {
  seats: Pick<GameWithSeats["seats"][number], "seat" | "player_id" | "deck_id" | "guest_deck" | "is_winner">[];
};

export interface Double<G extends Comparable = GameWithSeats> {
  /** The later entry, and the earlier one it matches. */
  game: G;
  like: G;
  differentPeople: boolean;
}

/** The same players with the same decks in the same turn order, and the same winner (or both a draw, or both unfinished). */
export function sameGame(a: Comparable, b: Comparable): boolean {
  const key = (g: Comparable) =>
    JSON.stringify([
      g.date,
      g.result,
      [...g.seats].sort((x, y) => x.seat - y.seat).map((s) => [s.player_id, s.deck_id || s.guest_deck.trim().toLowerCase(), g.result === "won" && s.is_winner]),
    ]);
  return key(a) === key(b);
}

/** Entries that match one already logged that day, newest first. Pairs an admin has checked are left out. */
export function findDoubles<G extends Comparable>(games: G[]): Double<G>[] {
  const byDay = new Map<string, G[]>();
  for (const g of games) if (g.status !== "rejected") byDay.set(g.date, [...(byDay.get(g.date) ?? []), g]);
  const out: Double<G>[] = [];
  for (const day of byDay.values()) {
    day.sort((a, b) => a.day_game_no - b.day_game_no);
    day.forEach((game, i) => {
      for (const like of day.slice(0, i)) {
        if (game.separate_from?.includes(like.game_id) || like.separate_from?.includes(game.game_id)) continue;
        if (sameGame(game, like)) return void out.push({ game, like, differentPeople: game.submitted_by !== like.submitted_by });
      }
    });
  }
  // Two people logging it is the likelier mistake, so those come first.
  return out.sort((a, b) => Number(b.differentPeople) - Number(a.differentPeople) || b.game.date.localeCompare(a.game.date));
}
