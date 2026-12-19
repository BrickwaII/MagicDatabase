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
