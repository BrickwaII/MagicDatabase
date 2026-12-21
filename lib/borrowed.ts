// Spotting games where someone played another player's deck: the import filed
// them as the pilot's own deck ("Mikey's Muldrotha"), when it was Henry's.
import type { Deck, GameWithSeats, Player } from "./schema";

/** "Rashmi&Ragavan(Curtis)" → { base: "Rashmi&Ragavan", owner: "Curtis" }; owner "" when there are no brackets. */
export function splitOwnerSuffix(name: string): { base: string; owner: string } {
  const m = name.match(/^(.*?\S)\s*\(([^()]+)\)\s*$/);
  return m ? { base: m[1].trim(), owner: m[2].trim() } : { base: name.trim(), owner: "" };
}

export interface BorrowSeat {
  game_id: string;
  date: string;
  day_game_no: number;
  won: boolean;
}

export interface BorrowSuggestion {
  /** The deck the games are filed under now (the borrower's). */
  from: Deck;
  /** Who it probably belongs to, and their deck of that name if they have one. */
  owner: Player;
  into: Deck | null;
  /** Why it's suggested: the owner is written in brackets ("Sokka (Steve)"). */
  why: "named";
  seats: BorrowSeat[];
  /** How many games the owner played their own copy. */
  ownerGames: number;
}

const norm = (s: string) => s.trim().toLowerCase();

export function borrowSuggestions(decks: Deck[], players: Player[], games: GameWithSeats[]): BorrowSuggestion[] {
  const seatsOf = new Map<string, BorrowSeat[]>();
  for (const g of games)
    for (const s of g.seats)
      if (s.deck_id) seatsOf.set(s.deck_id, [...(seatsOf.get(s.deck_id) ?? []), { game_id: g.game_id, date: g.date, day_game_no: g.day_game_no, won: s.is_winner }]);
  const byName = new Map(players.map((p) => [norm(p.display_name), p]));
  const out: BorrowSuggestion[] = [];
  for (const d of decks) {
    const seats = (seatsOf.get(d.deck_id) ?? []).sort((a, b) => b.date.localeCompare(a.date) || b.day_game_no - a.day_game_no);
    if (seats.length === 0) continue;
    const { base, owner } = splitOwnerSuffix(d.name);
    const named = owner ? byName.get(norm(owner)) : undefined;
    if (named && named.player_id !== d.owner_player_id) {
      const into =
        decks.find((x) => x.owner_player_id === named.player_id && norm(x.name) === norm(base) && x.colors === d.colors) ??
        decks.find((x) => x.owner_player_id === named.player_id && norm(x.name) === norm(base)) ??
        null;
      out.push({ from: d, owner: named, into, why: "named", seats, ownerGames: into ? (seatsOf.get(into.deck_id)?.length ?? 0) : 0 });
    }
    // No owner written: two people often own the same deck (Kefka, Bumbleflower…), so it isn't treated as borrowed.
  }
  return out.sort((a, b) => b.seats.length - a.seats.length);
}
