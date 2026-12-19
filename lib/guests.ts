// Guest decks: what untracked guests played, grouped so they can be traced to a
// real person (a deck seen on Thursdays with Curtis is probably the same friend).
import { splitDeckCell } from "./migrate";
import { GUEST_PLAYER_ID, type GameWithSeats } from "./schema";

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const weekday = (iso: string) => new Date(`${iso}T12:00:00`).getDay();

/** "🟥Mr House " and "mr house" are the same guest deck. */
export const guestDeckKey = (text: string) => splitDeckCell(text).name.trim().toLowerCase();

export interface GuestDeckGroup {
  key: string;
  name: string;
  colors: string;
  /** Games with a guest seat playing this deck, newest first. */
  games: { game: GameWithSeats; seat: number; won: boolean }[];
  wins: number;
  first: string;
  last: string;
  /** Games per weekday, Sun..Sat. */
  byWeekday: number[];
  /** Tracked players seen at the table with it, most often first. */
  companions: { player_id: string; games: number }[];
  /**
   * Other guest decks played on the same days but never in the same game as
   * this one: likely the same person switching decks. Most shared days first.
   */
  sameDays: { key: string; name: string; days: number }[];
}

export function groupGuestDecks(games: GameWithSeats[]): GuestDeckGroup[] {
  const groups = new Map<string, GuestDeckGroup>();
  for (const game of games) {
    for (const s of game.seats) {
      if (s.player_id !== GUEST_PLAYER_ID || !s.guest_deck.trim()) continue;
      const key = guestDeckKey(s.guest_deck);
      if (!key) continue;
      const { name, colors } = splitDeckCell(s.guest_deck);
      const g =
        groups.get(key) ??
        ({ key, name, colors, games: [], wins: 0, first: game.date, last: game.date, byWeekday: [0, 0, 0, 0, 0, 0, 0], companions: [], sameDays: [] } as GuestDeckGroup);
      if (!g.colors && colors) g.colors = colors;
      g.games.push({ game, seat: s.seat, won: s.is_winner });
      if (s.is_winner) g.wins++;
      if (game.date < g.first) g.first = game.date;
      if (game.date > g.last) g.last = game.date;
      g.byWeekday[weekday(game.date)]++;
      groups.set(key, g);
    }
  }
  for (const g of groups.values()) {
    const count = new Map<string, number>();
    for (const { game } of g.games)
      for (const s of game.seats) if (s.player_id !== GUEST_PLAYER_ID) count.set(s.player_id, (count.get(s.player_id) ?? 0) + 1);
    g.companions = [...count.entries()].map(([player_id, n]) => ({ player_id, games: n })).sort((a, b) => b.games - a.games);
    g.games.sort((a, b) => b.game.date.localeCompare(a.game.date) || b.game.day_game_no - a.game.day_game_no);
  }
  const all = [...groups.values()];
  const daysOf = new Map(all.map((g) => [g.key, new Set(g.games.map((x) => x.game.date))]));
  const gamesOf = new Map(all.map((g) => [g.key, new Set(g.games.map((x) => x.game.game_id))]));
  for (const g of all) {
    for (const o of all) {
      if (o.key === g.key) continue;
      if ([...gamesOf.get(g.key)!].some((id) => gamesOf.get(o.key)!.has(id))) continue; // at the same table: different people
      const days = [...daysOf.get(g.key)!].filter((d) => daysOf.get(o.key)!.has(d)).length;
      if (days >= 2) g.sameDays.push({ key: o.key, name: o.name, days });
    }
    g.sameDays.sort((a, b) => b.days - a.days);
  }
  return all.sort((a, b) => b.games.length - a.games.length || a.name.localeCompare(b.name));
}
