import type { GameWithSeats } from "./schema";

// Spotting one game logged twice. The same table can really play the same decks
// twice in a day, so these are only ever pointed out, never blocked or removed.

type Comparable = Pick<GameWithSeats, "game_id" | "date" | "day_game_no" | "result" | "submitted_by" | "status" | "separate_from"> & {
  seats: Pick<GameWithSeats["seats"][number], "seat" | "player_id" | "deck_id" | "guest_deck" | "is_winner">[];
};

export interface Double<G extends Comparable = GameWithSeats> {
  /** The later entry, and the earlier one it looks like. */
  game: G;
  like: G;
  differentPeople: boolean;
  /** What isn't the same, e.g. "turn order" (empty: everything matches). */
  differs: string[];
}

/** How two entries compare, or null when they don't look like the same game. */
export function compareEntries(a: Comparable, b: Comparable): { differentPeople: boolean; differs: string[] } | null {
  if (a.date !== b.date || a.seats.length !== b.seats.length) return null;
  const inOrder = (g: Comparable) => [...g.seats].sort((x, y) => x.seat - y.seat);
  const list = (g: Comparable, of: (s: Comparable["seats"][number]) => string) => inOrder(g).map(of);
  const deck = (s: Comparable["seats"][number]) => `${s.player_id}:${s.deck_id || s.guest_deck.trim().toLowerCase()}`;
  const same = (x: string[], y: string[]) => x.join("|") === y.join("|");

  const order = list(a, (s) => s.player_id);
  const orderB = list(b, (s) => s.player_id);
  if (!same([...order].sort(), [...orderB].sort())) return null;

  const winner = (g: Comparable) => (g.result === "won" ? g.seats.filter((s) => s.is_winner).map((s) => s.player_id) : []);
  const differs: string[] = [];
  if (!same(order, orderB)) differs.push("turn order");
  if (!same(list(a, deck).sort(), list(b, deck).sort())) differs.push("decks");
  if (a.result !== b.result) differs.push("result");
  else if (!same(winner(a), winner(b))) return null; // Someone else won: a rematch.

  const differentPeople = a.submitted_by !== b.submitted_by;
  // One person rarely logs a game twice, so theirs has to match in full.
  if (!differentPeople) return differs.length ? null : { differentPeople, differs };
  // Two people may remember one thing differently, or one logged it before it ended.
  if (differs.length > 1) return null;
  if (differs[0] === "result" && a.result !== "unfinished" && b.result !== "unfinished") return null;
  return { differentPeople, differs };
}

/** Entries that look like one already logged that day, newest first. Pairs an admin has checked are left out. */
export function findDoubles<G extends Comparable>(games: G[]): Double<G>[] {
  const byDay = new Map<string, G[]>();
  for (const g of games) if (g.status !== "rejected") byDay.set(g.date, [...(byDay.get(g.date) ?? []), g]);
  const out: Double<G>[] = [];
  for (const day of byDay.values()) {
    day.sort((a, b) => a.day_game_no - b.day_game_no);
    day.forEach((game, i) => {
      for (const like of day.slice(0, i)) {
        if (game.separate_from?.includes(like.game_id) || like.separate_from?.includes(game.game_id)) continue;
        const match = compareEntries(game, like);
        if (match) return void out.push({ game, like, ...match });
      }
    });
  }
  // Two people logging it is the likelier mistake, so those come first.
  return out.sort((a, b) => Number(b.differentPeople) - Number(a.differentPeople) || b.game.date.localeCompare(a.game.date));
}

/** "Everything matches", or "Everything matches except the turn order". */
export const doubleReason = (d: Pick<Double, "differs">) => (d.differs.length ? `Everything matches except the ${d.differs[0]}` : "Everything matches");
