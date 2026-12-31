import { describe, expect, it } from "vitest";
import { commanderFaction } from "@/lib/commanderFaction";
import table from "@/lib/factionCommanders.json";
import { COLOR_ORDER } from "@/lib/colors";
import { deckSymbol, drawnFaction, drawSymbol, FACTIONS, factionFits, isFaction, symbolChoices } from "@/lib/symbols";
import { parse, serialize } from "@/lib/schema";

const id = (name: string) => Object.entries(table).find(([, v]) => v.name === name)![0];

describe("commander factions", () => {
  it("reads the faction from the watermark or the first printing's set and colours", () => {
    expect(commanderFaction([id("Feather, the Redeemed")], "WR")).toBe("boros");
    expect(commanderFaction([id("Quintorius, Field Historian")], "WR")).toBe("lorehold");
    expect(commanderFaction([id('Henzie "Toolbox" Torre')], "BRG")).toBe("riveteers");
    expect(commanderFaction([id("Alesha, Who Smiles at Death")], "WBR")).toBe("mardu");
  });
  it("keeps Kianne with Quandrix away from Strixhaven", () => {
    expect(commanderFaction(["7fc9e800-da66-4dda-a56d-79daec9e943e"], "UG")).toBe("quandrix");
  });
  it("treats Alara's shards like any other faction", () => {
    expect(commanderFaction([id("Mayael the Anima")], "WRG")).toBe("naya");
    expect(commanderFaction([id("Sharuum the Hegemon")], "WUB")).toBe("esper");
    expect(symbolChoices("WRG").factions).toEqual(["cabaretti", "naya"]);
  });
  it("can draw every faction, as a glyph or as pieces in its colours", () => {
    for (const [f, v] of Object.entries(FACTIONS)) {
      const drawn = drawnFaction(f as keyof typeof FACTIONS);
      expect(!!v.char !== !!drawn, f).toBe(true);
      if (drawn) expect([...new Set(drawn.map((p) => p.color))].sort().join("")).toBe([...v.colors].sort().join(""));
    }
  });
  it("has none for unknown commanders, or when a partner changes the deck's colours", () => {
    expect(commanderFaction(["nope"], "WR")).toBe("");
    expect(commanderFaction([id("Feather, the Redeemed")], "WUR")).toBe("");
  });
  it("only lists known factions", () => {
    for (const v of Object.values(table)) expect(isFaction(v.faction), v.name).toBe(true);
  });
});

describe("deck symbols", () => {
  it("prefers the owner's pick, then the faction, then the pie", () => {
    expect(deckSymbol({ colors: "WR" })).toBe("pie");
    expect(deckSymbol({ colors: "WR", auto_symbol: "boros" })).toBe("boros");
    expect(deckSymbol({ colors: "WR", auto_symbol: "boros", symbol: "pentagon" })).toBe("pentagon");
    expect(deckSymbol({ colors: "WR", auto_symbol: "boros", symbol: "pie" })).toBe("pie");
  });
  it("ignores a picked faction that no longer matches the colours", () => {
    expect(deckSymbol({ colors: "UG", symbol: "boros" })).toBe("pie");
  });
  it("offers guilds and colleges for pairs, one or two factions per trio, and no spaced versions for colourless", () => {
    const at = (c: string) => symbolChoices(c).factions.length;
    expect(at("GW")).toBe(1);
    expect(at("WR")).toBe(2);
    expect(at("UBR")).toBe(2);
    expect(at("WBG")).toBe(1);
    expect(at("WUBG")).toBe(0);
    expect(symbolChoices("C").colorSymbols).toEqual(["pie", "pentagon", "dots", "row"]);
  });
  it("draws every colour combination", () => {
    for (const c of COLOR_ORDER)
      for (const s of ["pie", "pentagon", "dots", "spaced-pie", "spaced-pentagon"] as const) {
        const { pieces } = drawSymbol(s, c);
        const shown = new Set(pieces.map((p) => p.color).filter((x) => x !== "off"));
        expect([...shown].sort().join(""), `${s} ${c}`).toBe([...c].sort().join(""));
        expect(pieces.every((p) => !p.d.includes("NaN"))).toBe(true);
      }
    expect(drawSymbol("spaced-pentagon", "C").pieces).toHaveLength(1);
  });
  it("matches faction colours in any order", () => {
    expect(factionFits("temur", "URG")).toBe(true);
    expect(Object.keys(FACTIONS)).toHaveLength(30);
  });
  it("saves the pick but never the automatic symbol", () => {
    const row = serialize.deck({ ...parse.deck({ deck_id: "d", colors: "WR", symbol: "lorehold" }), auto_symbol: "boros" });
    expect(row.symbol).toBe("lorehold");
    expect(row).not.toHaveProperty("auto_symbol");
  });
});
