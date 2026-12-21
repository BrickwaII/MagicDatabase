import { describe, expect, it } from "vitest";
import { borrowSuggestions, splitOwnerSuffix } from "../lib/borrowed";
import type { Deck, GameWithSeats, Player } from "../lib/schema";

const deck = (id: string, owner: string, name: string, colors = "UBG", precon = false) =>
  ({ deck_id: id, owner_player_id: owner, name, colors, bracket: "", notes: "", commander_status: "resolved", active: true, list_url: "", power: "", precon }) as Deck;
const player = (id: string, name: string) => ({ player_id: id, display_name: name }) as Player;
const game = (id: string, deckIds: string[], day = 1) =>
  ({ game_id: id, date: "2026-12-19", day_game_no: day, status: "approved", seats: deckIds.map((d, i) => ({ game_id: id, seat: i + 1, player_id: d.split("_")[1], deck_id: d, is_winner: i === 0 })) }) as unknown as GameWithSeats;

describe("borrowed decks", () => {
  it("splits the owner in brackets", () => {
    expect(splitOwnerSuffix("Rashmi&Ragavan(Curtis)")).toEqual({ base: "Rashmi&Ragavan", owner: "Curtis" });
    expect(splitOwnerSuffix("Sokka (Steve)")).toEqual({ base: "Sokka", owner: "Steve" });
    expect(splitOwnerSuffix("Muldrotha")).toEqual({ base: "Muldrotha", owner: "" });
  });

  const players = [player("mikey", "Mikey"), player("steve", "Steve"), player("henry", "Henry")];

  it("suggests the bracketed owner, and their deck of that name", () => {
    const decks = [deck("d_mikey_sokka", "mikey", "Sokka (Steve)", "WUR"), deck("d_steve_sokka", "steve", "Sokka", "WUR")];
    const [s] = borrowSuggestions(decks, players, [game("g1", ["d_mikey_sokka"])]);
    expect(s.why).toBe("named");
    expect(s.owner.player_id).toBe("steve");
    expect(s.into?.deck_id).toBe("d_steve_sokka");
  });

  it("suggests the more-played copy of the same deck, but not when both are precons", () => {
    const decks = [deck("d_mikey_m", "mikey", "Muldrotha"), deck("d_henry_m", "henry", "Muldrotha")];
    const games = [game("g1", ["d_mikey_m"]), game("g2", ["d_henry_m"]), game("g3", ["d_henry_m"])];
    const s = borrowSuggestions(decks, players, games);
    expect(s.map((x) => [x.from.deck_id, x.into?.deck_id])).toEqual([["d_mikey_m", "d_henry_m"]]);
    const precons = [deck("d_mikey_m", "mikey", "Muldrotha", "UBG", true), deck("d_henry_m", "henry", "Muldrotha", "UBG", true)];
    expect(borrowSuggestions(precons, players, games)).toEqual([]);
  });
});
