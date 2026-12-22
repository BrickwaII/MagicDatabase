import { describe, expect, it } from "vitest";
import type { GameWithSeats } from "@/lib/schema";
import { cholSolve, cholesky, fitRatings, ratableGames, runningElo, winChance } from "@/lib/ratings";

let n = 0;
function game(seats: [string, string, boolean][], over: Partial<GameWithSeats> = {}): GameWithSeats {
  const id = `g${n++}`;
  return {
    game_id: id, day_game_no: n, date: "2026-01-03", status: "approved", result: "won", brackets: [], win_conditions: [],
    additional_rules: [], notes: "", submitted_by: "a", approved_by: "a", rev: 1, reject_reason: "",
    seats: seats.map(([player_id, deck_id, is_winner], i) => ({ game_id: id, seat: i + 1, player_id, deck_id, is_winner, guest_deck: "" })),
    ...over,
  };
}

describe("cholesky", () => {
  it("solves a small system", () => {
    const A = Float64Array.from([4, 2, 2, 3]);
    cholesky(A, 2);
    const x = cholSolve(A, 2, Float64Array.from([2, 1]));
    expect(x[0]).toBeCloseTo(0.5);
    expect(x[1]).toBeCloseTo(0);
  });
});

describe("fitRatings", () => {
  it("only rates approved games with one winner and seats 1..n", () => {
    const gs = [
      game([["a", "da", true], ["b", "db", false]]),
      game([["a", "da", true], ["b", "db", true]]),
      game([["a", "da", true], ["b", "db", false]], { result: "draw" }),
      game([["a", "da", true], ["b", "db", false]], { status: "pending" }),
    ];
    expect(ratableGames(gs)).toHaveLength(1);
  });

  it("evenly matched players sit at 1500 and a steady winner rates higher", () => {
    const even: GameWithSeats[] = [];
    for (let i = 0; i < 12; i++) {
      // a, b, c rotate seats and wins evenly.
      const order = [["a", "da"], ["b", "db"], ["c", "dc"]];
      const rot = [...order.slice(i % 3), ...order.slice(0, i % 3)];
      even.push(game(rot.map(([p, d], k) => [p, d, k === (Math.floor(i / 3) % 3)])));
    }
    const r = fitRatings(even);
    expect(r.games).toBe(12);
    for (const p of r.players) expect(Math.abs(p.rating - 1500)).toBeLessThan(40);

    const lopsided = [...even, ...Array.from({ length: 10 }, () => game([["a", "da", true], ["b", "db", false], ["c", "dc", false]]))];
    const r2 = fitRatings(lopsided);
    const a = r2.players.find((p) => p.player_id === "a")!;
    expect(r2.players[0].player_id).toBe("a");
    expect(a.lo).toBeLessThan(a.rating);
    expect(a.hi).toBeGreaterThan(a.rating);
    // Shrinkage keeps it from running off to infinity.
    expect(a.rating).toBeLessThan(2000);
  });

  it("gives each deck a pilot and a gap from the pilot's usual", () => {
    const gs = Array.from({ length: 6 }, (_, i) => game([["a", i % 2 ? "a1" : "a2", i % 2 === 1], ["b", "b1", i % 2 === 0]]));
    const r = fitRatings(gs);
    const a1 = r.decks.find((d) => d.key === "a1")!;
    const a2 = r.decks.find((d) => d.key === "a2")!;
    expect(a1.pilot).toBe("a");
    expect(a1.vsPilot).toBeGreaterThan(0);
    expect(a2.vsPilot).toBeLessThan(0);
  });

  it("winChance is the even share at 1500", () => {
    expect(winChance(1500, 3)).toBeCloseTo(0.25);
    expect(winChance(1618, 3)).toBeGreaterThan(0.25);
  });
});

describe("runningElo", () => {
  it("moves the winner up and the others down, zero-sum at an even table", () => {
    const r = runningElo([game([["a", "da", true], ["b", "db", false], ["c", "dc", false], ["d", "dd", false]])]);
    expect(r.games).toBe(1);
    expect(r.lines.get("a")![0].rating).toBeCloseTo(1500 + 32 * 0.75);
    expect(r.lines.get("b")![0].rating).toBeCloseTo(1500 - 8);
  });
  it("adds one point per game a player was in, at the game's index", () => {
    const r = runningElo([
      game([["a", "da", true], ["b", "db", false]], { date: "2026-01-01", day_game_no: 1 }),
      game([["b", "db", true], ["c", "dc", false]], { date: "2026-01-01", day_game_no: 2 }),
    ]);
    expect(r.lines.get("a")!.map((p) => p.index)).toEqual([0]);
    expect(r.lines.get("b")!.map((p) => p.index)).toEqual([0, 1]);
    expect(r.lines.get("b")![1].rating).toBeGreaterThan(1500);
  });
});
