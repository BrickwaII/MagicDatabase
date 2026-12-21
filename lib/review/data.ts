// A player's year in review: the numbers lib/review/template.html draws from.
import { splitOwnerSuffix } from "../borrowed";
import fs from "node:fs";
import path from "node:path";
import { GUEST_PLAYER_ID, type Deck, type DeckCommander, type GameWithSeats, type Player } from "../schema";

/** The review tab shows until the end of January after the year. */
export const REVIEW_YEAR = "2026";
export const reviewOpen = (now = new Date()) => now < new Date("2027-02-01T00:00:00-08:00");

const key = (c: string) => {
  const s = new Set((c || "C").toUpperCase().replace(/[^WUBRG]/g, ""));
  return ["W", "U", "B", "R", "G"].filter((x) => s.has(x)).join("") || "C";
};

export interface ReviewData {
  name: string;
  year: string;
  /** [date, index into decks, won 1/0], in play order. */
  games: [string, number, number][];
  /** n: name, k: colors, own: owner's name when borrowed. */
  decks: { n: string; k: string; own: string; none?: boolean }[];
  commanders: number;
  rivals: [string, number][];
  guestGames: number;
  benched: string[];
}

export function reviewData(
  playerId: string,
  year: string,
  all: GameWithSeats[],
  decks: Deck[],
  players: Player[],
  cmds: DeckCommander[],
): ReviewData | null {
  const player = players.find((p) => p.player_id === playerId);
  if (!player) return null;
  const pname = new Map(players.map((p) => [p.player_id, p.display_name]));
  const deckById = new Map(decks.map((d) => [d.deck_id, d]));
  // Same rule as lib/stats: approved games with a winner. Same-day games by game number.
  const games = all
    .filter((g) => g.status === "approved" && g.result === "won" && g.date.startsWith(year))
    .filter((g) => g.seats.some((s) => s.player_id === playerId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.day_game_no - b.day_game_no);

  const deckIdx = new Map<string, number>();
  const deckList: ReviewData["decks"] = [];
  const rows = games.map((g): [string, number, number] => {
    const seat = g.seats.find((s) => s.player_id === playerId)!;
    if (!deckIdx.has(seat.deck_id)) {
      const d = deckById.get(seat.deck_id);
      deckIdx.set(seat.deck_id, deckList.length);
      // Borrowed: someone else's deck, or one filed as the player's own with the owner in brackets ("Kosei (Steve)").
      const named = splitOwnerSuffix(d?.name ?? "");
      const lender = named.owner ? players.find((p) => p.display_name.toLowerCase() === named.owner.toLowerCase() && p.player_id !== playerId) : undefined;
      const owner = d && d.owner_player_id !== playerId ? (pname.get(d.owner_player_id) ?? "") : (lender?.display_name ?? "");
      deckList.push({ n: lender ? named.base : (d?.name ?? (seat.deck_id || "Deck not recorded")), ...(seat.deck_id ? {} : { none: true }), k: key(d?.colors ?? ""), own: owner });
    }
    return [g.date, deckIdx.get(seat.deck_id)!, seat.is_winner ? 1 : 0];
  });

  const commanders = new Set(
    cmds.filter((c) => deckIdx.has(c.deck_id)).map((c) => c.scryfall_oracle_id || c.card_name || c.typed_name),
  );

  const together = new Map<string, number>();
  let guestGames = 0;
  for (const g of games) {
    if (g.seats.some((s) => s.player_id === GUEST_PLAYER_ID)) guestGames++;
    for (const id of new Set(g.seats.map((s) => s.player_id))) {
      if (id === playerId || id === GUEST_PLAYER_ID) continue;
      together.set(id, (together.get(id) ?? 0) + 1);
    }
  }
  const rivals = [...together].sort((a, b) => b[1] - a[1]).map(([id, n]): [string, number] => [pname.get(id) ?? id, n]);

  const benched = decks
    .filter((d) => d.owner_player_id === playerId && d.active && !deckIdx.has(d.deck_id))
    .map((d) => d.name)
    .sort();

  return { name: player.display_name, year, games: rows, decks: deckList, commanders: commanders.size, rivals, guestGames, benched };
}

/** The finished page for one player. */
export function reviewHtml(data: ReviewData): string {
  const template = fs.readFileSync(path.join(process.cwd(), "lib", "review", "template.html"), "utf8");
  const name = data.name.replace(/[&<>"']/g, "");
  return template
    .replace("/*DATA*/null", JSON.stringify(data).replace(/</g, "\\u003c"))
    .replaceAll("{{NAME}}", name)
    .replaceAll("{{YEAR}}", data.year);
}
