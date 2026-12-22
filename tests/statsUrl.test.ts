import { describe, expect, it } from "vitest";
import { compareWith, deckScope, minGames, playerHref, statsHref, tabHref, toggleCompare, whoParam } from "@/lib/statsUrl";

describe("stats links", () => {
  it("a player's name links to their profile, never to the Turn order tab", () => {
    const href = playerHref("henry");
    expect(href).toBe("/players/henry");
    expect(href).not.toContain("view=seats");
  });

  it("escapes odd characters in a player id", () => {
    expect(playerHref("a b/c")).toBe("/players/a%20b%2Fc");
  });

  it("keeps the current query and applies changes", () => {
    expect(statsHref({ view: "players", pod: ["3", "4"] }, { view: "decks" })).toBe("/stats?pod=3&pod=4&view=decks");
    expect(statsHref({ view: "compare", players: ["a", "b"] }, { players: null })).toBe("/stats?view=compare");
    expect(statsHref({}, {})).toBe("/stats");
  });
});


describe("stats tabs own their filters", () => {
  it("tab links carry nothing but the tab", () => {
    expect(tabHref("players")).toBe("/stats");
    expect(tabHref("compare")).toBe("/stats?view=compare");
  });
  it("Compare keeps click order, never lists you, drops unknowns and repeats", () => {
    const valid = (id: string) => ["henry", "curtis", "steve"].includes(id);
    expect(compareWith(["steve", "henry", "curtis", "steve", "bob"], "henry", valid)).toEqual(["steve", "curtis"]);
    expect(compareWith(undefined, "henry", valid)).toEqual([]);
    expect(toggleCompare(["steve"], "curtis")).toEqual(["steve", "curtis"]);
    expect(toggleCompare(["steve", "curtis"], "steve")).toEqual(["curtis"]);
  });
  it("Turn order: everyone by default, 'me' is you, the last pick wins", () => {
    const valid = (id: string) => ["henry", "curtis"].includes(id);
    expect(whoParam(undefined, "henry", valid)).toBe("");
    expect(whoParam("me", "henry", valid)).toBe("henry");
    expect(whoParam(["me", "curtis"], "henry", valid)).toBe("curtis");
    expect(whoParam(["me", ""], "henry", valid)).toBe("henry");
    expect(whoParam("nobody", "henry", valid)).toBe("");
  });
});

describe("Decks scope and minimum games", () => {
  const valid = (id: string) => ["henry", "curtis"].includes(id);
  it("defaults to your decks; 'all' is everyone; the last pick wins", () => {
    expect(deckScope(undefined, "henry", valid)).toBe("henry");
    expect(deckScope("all", "henry", valid)).toBe("all");
    expect(deckScope(["all", "curtis"], "henry", valid)).toBe("curtis");
    expect(deckScope(["all", ""], "henry", valid)).toBe("all");
    expect(deckScope("nobody", "henry", valid)).toBe("henry");
  });
  it("reads min games with a per-tab default", () => {
    expect(minGames(undefined, 5)).toBe(5);
    expect(minGames("0", 5)).toBe(0);
    expect(minGames("10", 3)).toBe(10);
    expect(minGames("x", 3)).toBe(3);
  });
});
