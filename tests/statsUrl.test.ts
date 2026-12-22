import { describe, expect, it } from "vitest";
import { playerHref, statsHref } from "@/lib/statsUrl";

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
