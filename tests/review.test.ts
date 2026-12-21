import { describe, expect, it } from "vitest";
import { reviewData, reviewHtml, reviewOpen } from "../lib/review/data";
import type { Deck, GameWithSeats, Player } from "../lib/schema";

const p = (id: string, name: string) => ({ player_id: id, display_name: name }) as Player;
const d = (id: string, owner: string, name: string, colors: string, active = true) => ({ deck_id: id, owner_player_id: owner, name, colors, active }) as Deck;
const g = (id: string, date: string, no: number, seats: [string, string, boolean][], result = "won") =>
  ({ game_id: id, date, day_game_no: no, status: "approved", result, seats: seats.map(([player_id, deck_id, is_winner], i) => ({ seat: i + 1, player_id, deck_id, is_winner })) }) as unknown as GameWithSeats;

describe("year in review", () => {
  const players = [p("henry", "Henry"), p("mikey", "Mikey")];
  const decks = [d("h1", "henry", "Wort", "RG"), d("h2", "henry", "Wraith", "B"), d("h3", "henry", "Shelf", "W"), d("m1", "mikey", "Tidus", "WUG")];
  const games = [
    g("a", "2026-12-19", 8, [["henry", "h1", true], ["mikey", "m1", false], ["RANDOM", "", false]]),
    g("b", "2026-12-19", 4, [["henry", "h2", false], ["mikey", "m1", true]]),
    g("c", "2025-12-01", 1, [["henry", "h1", true]]),
    g("d", "2026-05-01", 1, [["henry", "m1", false], ["mikey", "h2", true]], "draw"),
  ];
  it("counts this year's finished games in play order, with borrowed decks and rivals", () => {
    const r = reviewData("henry", "2026", games, decks, players, [])!;
    expect(r.games).toEqual([["2026-12-19", 0, 0], ["2026-12-19", 1, 1]]);
    expect(r.decks).toEqual([{ n: "Wraith", k: "B", own: "" }, { n: "Wort", k: "RG", own: "" }]);
    expect(r.rivals).toEqual([["Mikey", 2]]);
    expect(r.guestGames).toBe(1);
    expect(r.benched).toEqual(["Shelf"]);
    expect(reviewData("nobody", "2026", games, decks, players, [])).toBeNull();
  });
  it("fills the template and shows until the end of January", () => {
    const html = reviewHtml(reviewData("mikey", "2026", games, decks, players, [])!);
    expect(html).toContain("Mikey's 2026");
    expect(html).not.toContain("/*DATA*/null");
    expect(reviewOpen(new Date("2027-01-31T12:00:00-08:00"))).toBe(true);
    expect(reviewOpen(new Date("2027-02-01T12:00:00-08:00"))).toBe(false);
  });
});
