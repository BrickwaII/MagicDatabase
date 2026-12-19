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

/**
 * "Kefka - David" → deck "Kefka", person "David". Only a spaced dash followed by
 * one or two capitalised words counts, so "Spider-Man" stays a deck name.
 */
export function splitGuestName(text: string): { deck: string; person: string } {
  const { name } = splitDeckCell(text);
  const m = name.match(/^(.*\S)\s+[-–—]\s+([A-Z][\p{L}'.]*(?:\s[A-Z][\p{L}'.]*)?)\s*$/u);
  return m ? { deck: m[1].trim(), person: m[2].trim() } : { deck: name.trim(), person: "" };
}

export interface GuestSeatRef {
  game: GameWithSeats;
  seat: number;
  won: boolean;
  /** The deck as written, and the deck name without the person. */
  written: string;
  deck: string;
  colors: string;
  /** Named explicitly ("Kefka - David"), or only the same deck with no name written. */
  named: boolean;
}

export interface GuestPerson {
  key: string;
  name: string;
  seats: GuestSeatRef[];
  /** Deck names they played, most games first. */
  decks: { deck: string; colors: string; games: number }[];
  byWeekday: number[];
  companions: { player_id: string; games: number }[];
  first: string;
  last: string;
}

/**
 * Guests whose name was written with their deck, grouped by that name. Each also
 * gets the guest seats with the same deck but no name written (same name and
 * same deck is very likely the same person), marked named: false.
 */
export function groupGuestPeople(games: GameWithSeats[]): GuestPerson[] {
  const all: Omit<GuestSeatRef, "named">[] = [];
  const personOf = new Map<GuestSeatRef["game"], Map<number, string>>();
  for (const game of games)
    for (const s of game.seats) {
      if (s.player_id !== GUEST_PLAYER_ID || !s.guest_deck.trim()) continue;
      const { deck, person } = splitGuestName(s.guest_deck);
      all.push({ game, seat: s.seat, won: s.is_winner, written: s.guest_deck, deck, colors: splitDeckCell(s.guest_deck).colors });
      if (person) (personOf.get(game) ?? personOf.set(game, new Map()).get(game)!).set(s.seat, person);
    }
  const people = new Map<string, GuestPerson>();
  const deckKey = (d: string) => d.trim().toLowerCase();
  // People and their deck names, from the named seats.
  const decksOf = new Map<string, Set<string>>();
  for (const r of all) {
    const person = personOf.get(r.game)?.get(r.seat);
    if (!person) continue;
    const key = person.toLowerCase();
    (decksOf.get(key) ?? decksOf.set(key, new Set()).get(key)!).add(deckKey(r.deck));
    if (!people.has(key))
      people.set(key, { key, name: person, seats: [], decks: [], byWeekday: [0, 0, 0, 0, 0, 0, 0], companions: [], first: r.game.date, last: r.game.date });
  }
  // Which people played each deck name (an unnamed seat is only guessed when exactly one did).
  const playersOfDeck = new Map<string, string[]>();
  for (const [p, ds] of decksOf) for (const d of ds) playersOfDeck.set(d, [...(playersOfDeck.get(d) ?? []), p]);
  for (const r of all) {
    const person = personOf.get(r.game)?.get(r.seat);
    let key = person?.toLowerCase();
    let named = true;
    if (!key) {
      const who = playersOfDeck.get(deckKey(r.deck));
      if (who?.length !== 1) continue;
      key = who[0];
      named = false;
    }
    const p = people.get(key)!;
    p.seats.push({ ...r, named });
    p.byWeekday[weekday(r.game.date)]++;
    if (r.game.date < p.first) p.first = r.game.date;
    if (r.game.date > p.last) p.last = r.game.date;
  }
  for (const p of people.values()) {
    const decks = new Map<string, { deck: string; colors: string; games: number }>();
    const count = new Map<string, number>();
    for (const s of p.seats) {
      const d = decks.get(deckKey(s.deck)) ?? { deck: s.deck, colors: s.colors, games: 0 };
      d.games++;
      if (!d.colors) d.colors = s.colors;
      decks.set(deckKey(s.deck), d);
      for (const o of s.game.seats) if (o.player_id !== GUEST_PLAYER_ID) count.set(o.player_id, (count.get(o.player_id) ?? 0) + 1);
    }
    p.decks = [...decks.values()].sort((a, b) => b.games - a.games);
    p.companions = [...count.entries()].map(([player_id, games]) => ({ player_id, games })).sort((a, b) => b.games - a.games);
    p.seats.sort((a, b) => Number(b.named) - Number(a.named) || b.game.date.localeCompare(a.game.date));
  }
  return [...people.values()].sort((a, b) => b.seats.length - a.seats.length || a.name.localeCompare(b.name));
}
