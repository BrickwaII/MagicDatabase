import { describe, expect, it } from "vitest";
import type { GameWithSeats } from "@/lib/schema";
import { binomialP, playerStats, bracketStats, colorStats, chiSquareP, gamesByMonth, headToHead, headToHeadGrid, playerSeries, rollingRate, seat1Series, seatTest, verdict, wilson, type SeatTable } from "@/lib/stats";

let n = 0;
function game(seats: [string, boolean][], over: Partial<GameWithSeats> = {}): GameWithSeats {
  const id = `g${n++}`;
  return {
    game_id: id, day_game_no: 1, date: "2026-01-03", status: "approved", result: "won", brackets: [], win_conditions: [],
    additional_rules: [], notes: "", submitted_by: "a", approved_by: "a", rev: 1, reject_reason: "",
    seats: seats.map(([player_id, is_winner], i) => ({ game_id: id, seat: i + 1, player_id, deck_id: "", is_winner, guest_deck: "" })),
    ...over,
  };
}

const table = (podSize: number, wins: number[], played?: number[]): SeatTable => {
  const games = wins.reduce((a, b) => a + b, 0);
  return {
    podSize,
    games,
    seats: wins.map((w, i) => {
      const p = played ? played[i] : games;
      return { seat: i + 1, played: p, wins: w, winRate: p ? w / p : 0, pctPlayed: 0, pctWon: 0 };
    }),
  };
};

describe("p-values", () => {
  it("chi-square matches known values", () => {
    expect(chiSquareP(3.841, 1)).toBeCloseTo(0.05, 3);
    expect(chiSquareP(7.815, 3)).toBeCloseTo(0.05, 3);
    expect(chiSquareP(12.23, 3)).toBeCloseTo(0.0066, 3);
    expect(chiSquareP(0, 2)).toBe(1);
  });
  it("binomial test is two-sided and exact", () => {
    expect(binomialP(5, 10, 0.5)).toBeCloseTo(1, 6);
    expect(binomialP(9, 10, 0.5)).toBeCloseTo(0.0215, 4); // P(X<=1 or X>=9)
    expect(binomialP(85, 258, 0.25)).toBeLessThan(0.01);
    expect(binomialP(0, 0, 0.25)).toBe(1);
  });
  it("puts p in plain words", () => {
    expect(verdict(0.005)).toBe("strong");
    expect(verdict(0.03)).toBe("likely");
    expect(verdict(0.4)).toBe("luck");
    expect(verdict(null)).toBe("few");
  });
});

describe("seat test", () => {
  it("everyone: seats against an even 1/N share (the local 4-player data)", () => {
    const t = seatTest(table(4, [85, 52, 70, 51]));
    expect(t.fair).toBe(0.25);
    expect(t.seat1.wins).toBe(85);
    expect(t.seat1.played).toBe(258);
    expect(t.allSeats.chi2).toBeCloseTo(12.23, 2);
    expect(t.allSeats.p!).toBeCloseTo(0.0066, 3);
  });
  it("everyone: too few games for chi-square gives no p", () => {
    expect(seatTest(table(5, [6, 7, 5, 5, 3])).allSeats.p).not.toBeNull(); // 26 games, expected 5.2
    expect(seatTest(table(5, [2, 1, 1, 0, 1])).allSeats.p).toBeNull();
  });
  it("one player: compares seats with their own win rate", () => {
    const t = seatTest(table(4, [20, 5, 5, 5], [40, 40, 40, 40]), true);
    expect(t.fair).toBeCloseTo(35 / 160);
    expect(t.seat1.rate).toBe(0.5);
    expect(t.seat1.p!).toBeLessThan(0.001);
    expect(t.allSeats.df).toBe(3);
    expect(t.allSeats.p!).toBeLessThan(0.001);
  });
});

describe("head to head", () => {
  const games = [
    game([["a", true], ["b", false], ["c", false]]),
    game([["a", false], ["b", true]]),
    game([["a", false], ["b", false], ["c", true]]),
    game([["a", true], ["c", false]]),
    game([["a", true], ["b", false]], { status: "pending" }),
    game([["a", true], ["b", false], ["c", false], ["d", false], ["e", false]]),
  ];
  it("counts only games both played, and who won them", () => {
    expect(headToHead(games, "a", "b")).toEqual({ a: "a", b: "b", together: 4, aWins: 2, bWins: 1, otherWins: 1 });
  });
  it("follows the filters", () => {
    expect(headToHead(games, "a", "b", { podSizes: [3] }).together).toBe(2);
  });
});


describe("likely range (Wilson)", () => {
  it("matches worked examples", () => {
    const h = wilson(103, 225);
    expect(h.lo).toBeCloseTo(0.394, 3);
    expect(h.hi).toBeCloseTo(0.523, 3);
    const z = wilson(0, 15);
    expect(z.lo).toBe(0);
    expect(z.hi).toBeCloseTo(0.204, 3);
    expect(wilson(0, 0)).toEqual({ lo: 0, hi: 1 });
  });
  it("narrows as games grow", () => {
    const small = wilson(2, 5);
    const big = wilson(200, 500);
    expect(big.hi - big.lo).toBeLessThan(small.hi - small.lo);
  });
});

describe("games by month", () => {
  it("fills gaps, counts your games, follows filters", () => {
    const gs = [
      game([["a", true], ["b", false], ["c", false]], { date: "2025-11-03" }),
      game([["b", true], ["c", false], ["d", false]], { date: "2026-01-10" }),
      game([["a", true], ["b", false], ["c", false], ["d", false]], { date: "2026-01-20" }),
      game([["a", true], ["b", false]], { date: "2026-02-01", status: "pending" }),
    ];
    expect(gamesByMonth(gs, "a")).toEqual([
      { month: "2025-11", games: 1, mine: 1 },
      { month: "2025-12", games: 0, mine: 0 },
      { month: "2026-01", games: 2, mine: 1 },
    ]);
    expect(gamesByMonth(gs, "a", { podSizes: [4] })).toEqual([{ month: "2026-01", games: 1, mine: 1 }]);
    expect(gamesByMonth(gs, "a", {}, 2).map((m) => m.month)).toEqual(["2025-12", "2026-01"]);
    expect(gamesByMonth([], "a")).toEqual([]);
  });
});

describe("trends", () => {
  const s = (wins: string) => [...wins].map((c, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, won: c === "1" }));
  it("rollingRate covers each full window", () => {
    const r = rollingRate(s("110100"), 3);
    expect(r.map((p) => p.rate)).toEqual([2 / 3, 2 / 3, 1 / 3, 1 / 3]);
    expect(r[0].date).toBe("2026-01-03");
    expect(rollingRate(s("11"), 3)).toEqual([]);
  });
});

describe("series and grid", () => {
  const gs = [
    game([["a", false], ["b", true], ["c", false]], { date: "2026-02-01", day_game_no: 2 }),
    game([["a", true], ["b", false], ["c", false]], { date: "2026-02-01", day_game_no: 1 }),
    game([["b", true], ["c", false], ["d", false]], { date: "2026-01-15" }),
    game([["a", true], ["b", false], ["c", false]], { date: "2026-01-20", result: "draw" }),
  ];
  it("playerSeries is in game order and skips uncounted games", () => {
    expect(playerSeries(gs, "a").map((x) => x.won)).toEqual([true, false]);
    expect(playerSeries(gs, "b").map((x) => x.date)).toEqual(["2026-01-15", "2026-02-01", "2026-02-01"]);
  });
  it("seat1Series follows seat 1 of one pod size", () => {
    expect(seat1Series(gs, 3).map((x) => x.won)).toEqual([true, true, false]);
    expect(seat1Series(gs, 4)).toEqual([]);
  });
  it("headToHeadGrid is rows vs columns", () => {
    const g = headToHeadGrid(gs, ["a", "b"]);
    expect(g[0][1]).toMatchObject({ together: 2, aWins: 1, bWins: 1 });
    expect(g[1][0]).toMatchObject({ a: "b", b: "a", aWins: 1 });
  });
});

describe("deck groupings", () => {
  const ds = (deck_id: string, games: number, wins: number) => ({ deck_id, player_id: "a", games, wins, winRate: wins / games, lastPlayed: "", lastKey: "" });
  const stats = [ds("wu", 10, 4), ds("r", 5, 1), ds("c", 2, 2), ds("x", 3, 0)];
  const colors: Record<string, string> = { wu: "WU", r: "R", c: "C" };
  const brackets: Record<string, string> = { wu: "3", r: "2", c: "" };
  it("colorStats counts a deck once per colour, WUBRG then colourless", () => {
    expect(colorStats(stats, (id) => colors[id]).map((g) => [g.key, g.games, g.wins])).toEqual([
      ["W", 10, 4], ["U", 10, 4], ["R", 5, 1], ["C", 2, 2],
    ]);
  });
  it("bracketStats sorts brackets with unset last", () => {
    expect(bracketStats(stats, (id) => brackets[id]).map((g) => [g.key, g.games, g.decks])).toEqual([
      ["2", 5, 1], ["3", 10, 1], ["", 5, 2],
    ]);
  });
});

describe("fair share", () => {
  it("playerStats counts expected wins as 1/N per game", () => {
    const gs = [game([["a", true], ["b", false], ["c", false]]), game([["a", false], ["b", true], ["c", false], ["d", false]])];
    const a = playerStats(gs).find((p) => p.player_id === "a")!;
    expect(a.expected).toBeCloseTo(1 / 3 + 1 / 4);
    expect(a.wins / a.expected).toBeCloseTo(12 / 7);
  });
});
