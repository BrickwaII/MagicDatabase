import { describe, expect, it } from "vitest";
import { COLOR_ORDER, colorRank, colorSequence } from "@/lib/colors";

describe("colour order (old sheet's Extras tab)", () => {
  it("has all 32 identities once", () => {
    expect(new Set(COLOR_ORDER.map((c) => [...c].sort().join(""))).size).toBe(32);
  });
  it("sorts colourless, mono, allied, enemy, shards, wedges, four, five", () => {
    const shuffled = ["WUBRG", "GW", "WB", "C", "RGW", "G", "WBG", "WUBR", "W", "WU"];
    expect([...shuffled].sort((a, b) => colorRank(a) - colorRank(b))).toEqual(["C", "W", "G", "WU", "GW", "WB", "RGW", "WBG", "WUBR", "WUBRG"]);
  });
  it("ignores letter order and draws pips the sheet's way", () => {
    expect(colorRank("WG")).toBe(colorRank("GW"));
    expect(colorSequence("WRG")).toBe("RGW");
    expect(colorSequence("")).toBe("C");
  });
});

describe("ago", () => {
  it("says how long ago in words", async () => {
    const { ago } = await import("@/lib/deckView");
    const today = new Date(2026, 11, 19);
    expect([ago("", today), ago("2026-12-19", today), ago("2026-12-18", today), ago("2026-11-21", today), ago("2026-06-19", today)]).toEqual([
      "never",
      "today",
      "yesterday",
      "28 days ago",
      "6 months ago",
    ]);
  });
});

describe("profile picture framing", () => {
  it("treats a blank or broken position as centred, unzoomed", async () => {
    const { parseCrop, cropToString } = await import("@/components/Avatar");
    expect(parseCrop("")).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(parseCrop(undefined)).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(parseCrop("30,abc,2")).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(parseCrop(cropToString({ x: 30, y: 20, zoom: 1.5 }))).toEqual({ x: 30, y: 20, zoom: 1.5 });
  });
});

describe("colour names", () => {
  it("names guilds, shards, wedges, colorless and five colours, in any letter order", async () => {
    const { colorName, colorLabel } = await import("@/lib/colors");
    expect(colorName("UBG")).toBe("Sultai");
    expect(colorName("GBU")).toBe("Sultai");
    expect(colorName("WU")).toBe("Azorius");
    expect(colorName("RG")).toBe("Gruul");
    expect(colorName("WUB")).toBe("Esper");
    expect(colorName("")).toBe("Colorless");
    expect(colorName("C")).toBe("Colorless");
    expect(colorName("WUBRG")).toBe("Five colors");
    expect(colorName("R")).toBe("Red");
    expect(colorName("UBRG")).toBe("");
    expect(colorLabel("UBRG")).toBe("Four colors (no white)");
  });
});
