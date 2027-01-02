import { describe, expect, it } from "vitest";
import { findDoubles } from "@/lib/doubles";
import type { GameWithSeats } from "@/lib/schema";

let n = 0;
function entry(table: string, by: string, more: Partial<GameWithSeats> = {}): GameWithSeats {
  // "sam:goblins* alex:elves" — seats in turn order, * marks the winner.
  const seats = table.split(" ").map((t, i) => {
    const [player_id, deck] = t.replace("*", "").split(":");
    return { game_id: "", seat: i + 1, player_id, deck_id: player_id === "RANDOM" ? "" : deck, guest_deck: player_id === "RANDOM" ? deck : "", is_winner: t.endsWith("*") };
  });
  n++;
  return { game_id: `g${n}`, day_game_no: n, date: "2027-01-02", status: "approved", result: table.includes("*") ? "won" : "draw", brackets: [], win_conditions: [], additional_rules: [], notes: "", submitted_by: by, approved_by: "", rev: 1, reject_reason: "", seats, ...more };
}
const T = "sam:goblins* alex:elves kim:zombies";
const flagged = (...g: GameWithSeats[]) => findDoubles(g).length;

describe("possible double entries", () => {
  it("flags an identical game that day, from one person or two", () => {
    expect(findDoubles([entry(T, "sam"), entry(T, "sam")])).toMatchObject([{ differentPeople: false, differs: [] }]);
    expect(findDoubles([entry(T, "sam"), entry(T, "alex")])).toMatchObject([{ differentPeople: true, differs: [] }]);
  });
  it("leaves ordinary rematches alone", () => {
    expect(flagged(entry(T, "sam"), entry("sam:goblins alex:elves* kim:zombies", "alex"))).toBe(0);
    expect(flagged(entry(T, "sam"), entry("alex:elves sam:goblins* kim:zombies", "sam"))).toBe(0);
    expect(flagged(entry(T, "sam"), entry(T, "alex", { date: "2027-01-03" }))).toBe(0);
    expect(flagged(entry(T, "sam"), entry("sam:goblins* alex:elves lee:zombies", "alex"))).toBe(0);
  });
  it("is looser when two people logged it: one thing may differ", () => {
    expect(findDoubles([entry(T, "sam"), entry("alex:elves sam:goblins* kim:zombies", "alex")])).toMatchObject([{ differs: ["turn order"] }]);
    expect(findDoubles([entry(T, "sam"), entry("sam:goblins* alex:elves kim:dragons", "alex")])).toMatchObject([{ differs: ["decks"] }]);
    expect(flagged(entry(T, "sam"), entry("alex:elves sam:goblins* kim:dragons", "alex"))).toBe(0);
    const open = entry("sam:goblins alex:elves kim:zombies", "sam", { result: "unfinished" });
    expect(findDoubles([open, entry(T, "alex")])).toMatchObject([{ differs: ["result"] }]);
    expect(flagged(entry("sam:goblins alex:elves kim:zombies", "sam"), entry(T, "alex"))).toBe(0);
  });
  it("compares guests by the deck they played", () => {
    expect(flagged(entry("sam:goblins* alex:elves RANDOM:Dragons", "sam"), entry("sam:goblins* alex:elves RANDOM:dragons", "sam"))).toBe(1);
  });
  it("skips rejected games and pairs an admin has checked, but still finds a third", () => {
    expect(flagged(entry(T, "sam"), entry(T, "alex", { status: "rejected" }))).toBe(0);
    const [a, b, c] = [entry(T, "sam"), entry(T, "alex"), entry(T, "sam")];
    expect(flagged(a, { ...b, separate_from: [a.game_id] })).toBe(0);
    expect(findDoubles([a, { ...b, separate_from: [a.game_id] }, c]).map((d) => d.game.game_id)).toEqual([c.game_id]);
  });
});
