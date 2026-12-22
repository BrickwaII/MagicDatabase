import { describe, expect, it } from "vitest";
import { archidektId, describeDiff, diffLists, parseDeckText, parseListText } from "@/lib/decklist";
import { stretches } from "@/lib/deckHistory";
import type { DeckChange, GameWithSeats } from "@/lib/schema";

describe("decklists", () => {
  it("reads Moxfield/Archidekt style text and stops at the sideboard", () => {
    const l = parseListText("Commander\n1 Tifa Lockhart\n1x Sol Ring (CMM) 400 *F*\n2 Forest\nForest\n\nSIDEBOARD:\n1 Lightning Bolt");
    expect([...l.entries()]).toEqual([
      ["Tifa Lockhart", 1],
      ["Sol Ring", 1],
      ["Forest", 3],
    ]);
  });

  it("describes what changed", () => {
    const a = parseListText("1 Sol Ring\n1 Arcane Signet\n3 Forest");
    const b = parseListText("1 Sol Ring\n1 Cultivate\n1 Kodama's Reach\n2 Forest");
    expect(describeDiff(diffLists(a, b))).toBe("+2 −2: added Cultivate, Kodama's Reach; removed Arcane Signet, Forest");
    expect(describeDiff(diffLists(a, a))).toBe("");
  });

  it("finds the Archidekt deck id", () => {
    expect(archidektId("https://archidekt.com/decks/123456/tifa_punch")).toBe("123456");
    expect(archidektId("https://moxfield.com/decks/abc")).toBeNull();
  });
});

describe("history stretches", () => {
  const game = (date: string, win: boolean) =>
    ({ game_id: date, date, day_game_no: 1, status: "approved", seats: [{ deck_id: "d", is_winner: win }, { deck_id: "x", is_winner: !win }] }) as unknown as GameWithSeats;
  const ch = (date: string, kind: DeckChange["kind"] = "bracket") => ({ change_id: date, deck_id: "d", date, kind, summary: kind, before: "", after: "", by: "", created_at: "", details: "" });

  it("splits the record at each change, newest first; a game on the change day counts after", () => {
    const out = stretches("d", [ch("2026-03-01")], [game("2026-01-01", false), game("2026-02-01", false), game("2026-03-01", true), game("2026-04-01", true)]);
    expect(out.map((s) => [s.from, s.to, s.games, s.wins])).toEqual([
      ["2026-03-01", "", 2, 2],
      ["", "2026-03-01", 2, 0],
    ]);
  });

  it("groups same-day changes into one stretch", () => {
    const out = stretches("d", [ch("2026-03-01"), ch("2026-03-01", "commander")], [game("2026-03-05", true)]);
    expect(out).toHaveLength(1);
    expect(out[0].changes).toHaveLength(2);
  });
});

describe("pasted exports with a maybeboard", () => {
  it("splits Moxfield and Archidekt exports into the deck and the maybeboard", async () => {
    const { parseDeckText, cleanDeckUrl } = await import("@/lib/decklist");
    const mox = parseDeckText("1 Sol Ring\n1 Arcane Signet\n\nSIDEBOARD:\n1 Duress\n\nMAYBEBOARD:\n1 Mana Crypt\n2 Island");
    expect([...mox.main.keys()]).toEqual(["Sol Ring", "Arcane Signet"]);
    expect([...mox.maybe]).toEqual([["Mana Crypt", 1], ["Island", 2]]);
    const arch = parseDeckText("1x Sol Ring (cmm) 400 [Ramp]\n1x Mana Crypt (2xm) 1 [Maybeboard{noDeck}{noPrice}]\n1x Token Thing (t) 1 [Tokens{noDeck}]");
    expect([...arch.main.keys()]).toEqual(["Sol Ring"]);
    expect([...arch.maybe.keys()]).toEqual(["Mana Crypt"]);
    expect(cleanDeckUrl("moxfield.com/decks/N3BTtwkvrkKVbqzevPskhw/history?x=1")).toBe("https://moxfield.com/decks/N3BTtwkvrkKVbqzevPskhw");
    expect(cleanDeckUrl("https://archidekt.com/decks/123/my_deck#top")).toBe("https://archidekt.com/decks/123/my_deck");
  });
});

describe("printings in pasted lists", () => {
  it("keeps (SET) number as the card's printing", () => {
    const { main, prints } = parseDeckText("1 Sol Ring (CMM) 400\n1x Arcane Signet (cmd) 1 *F*\n1 Command Tower");
    expect([...main.keys()]).toEqual(["Sol Ring", "Arcane Signet", "Command Tower"]);
    expect(prints).toEqual({ "Sol Ring": "cmm/400", "Arcane Signet": "cmd/1" });
  });
});
