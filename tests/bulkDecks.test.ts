import { describe, expect, it } from "vitest";
import { checkRow, clearMatch, parseRows, resolveNames, splitPartners, toPick, type Lookups } from "@/lib/bulkDecks";
import type { ScryCard } from "@/lib/scryfall";

const card = (name: string, ci = "", oracle_text = ""): ScryCard => ({ id: `id-${name}`, oracle_id: `o-${name}`, name, type_line: "Legendary Creature", oracle_text, color_identity: [...ci], keywords: [] });
const pako = card("Pako, Arcane Retriever", "RG", "Partner with Haldan, Avid Arcanist");
const haldan = card("Haldan, Avid Arcanist", "U", "Partner with Pako, Arcane Retriever");
const minsc = card("Minsc & Boo, Timeless Heroes", "RG");
const pool = [pako, haldan, minsc, card("Atraxa, Praetors' Voice", "WUBG"), card("Atraxa, Grand Unifier", "WUBG"), card("Tifa Lockhart", "G"), card("Krenko, Mob Boss", "R")];

const look: Lookups = {
  search: async (q) => {
    const name = q.match(/name:"([^"]*)"/)?.[1].toLowerCase();
    if (name === undefined) return pool.filter((c) => q.includes(`"${c.name}"`));
    return pool.filter((c) => c.name.toLowerCase().includes(name) && (!q.includes("!") || q.includes(`!"${c.name}"`)));
  },
  named: async (n) => (n === "Krenkoo" || n === "krenko mob boss" ? pool[6] : n === "Sol Rng" ? card("Sol Ring") : null),
  byOracleId: async (id) => pool.find((c) => c.oracle_id === id) ?? null,
  readLink: async (url) =>
    url.includes("/1")
      ? { ok: true, commanders: [{ name: "Tifa Lockhart", oracle_id: "o-Tifa Lockhart", scryfall_id: "their-art", image: "https://cards.scryfall.io/x.jpg", identity: "G" }] }
      : url.includes("/2")
        ? { ok: true, commanders: [] }
        : { ok: false, error: "Archidekt can't find that deck (is it private?)" },
};
const check = (commander: string, link = "") => checkRow({ commander, link }, look);

describe("pasted rows", () => {
  it("reads commander and link in either order, with tabs, commas or spaces", () => {
    expect(
      parseRows("Tifa Lockhart\thttps://archidekt.com/decks/1/tifa\nhttps://moxfield.com/decks/abcdefghijk, Pako + Haldan\r\n\nKrenko, Mob Boss moxfield.com/decks/abcdefghijk\nAtraxa, Grand Unifier"),
    ).toEqual([
      { commander: "Tifa Lockhart", link: "https://archidekt.com/decks/1/tifa" },
      { commander: "Pako + Haldan", link: "https://moxfield.com/decks/abcdefghijk," },
      { commander: "Krenko, Mob Boss", link: "moxfield.com/decks/abcdefghijk" },
      { commander: "Atraxa, Grand Unifier", link: "" },
    ].map((r) => ({ ...r, link: r.link.replace(/,$/, "") })));
  });
  it("splits partners but not double-faced cards", () => {
    expect(splitPartners("Pako + Haldan")).toEqual(["Pako", "Haldan"]);
    expect(splitPartners("Pako/Haldan")).toEqual(["Pako", "Haldan"]);
    expect(splitPartners("Esika, God of the Tree // The Prismatic Bridge")).toEqual(["Esika, God of the Tree // The Prismatic Bridge"]);
  });
});

describe("checking a row", () => {
  it("takes a name only one commander fits", async () => {
    expect(await check("tifa")).toMatchObject({ status: "ready", fromLink: false, picks: [{ card: { name: "Tifa Lockhart" } }] });
  });
  it("asks when several fit, unless one is exact", async () => {
    expect(await check("Atraxa")).toMatchObject({ status: "choose", typed: "Atraxa", candidates: [{}, {}] });
    expect(await check("Atraxa, Praetors' Voice")).toMatchObject({ status: "ready" });
  });
  it("asks before using a guess at a misspelled name, and ignores cards that can't be commanders", async () => {
    expect(await check("Krenkoo")).toMatchObject({ status: "choose", candidates: [{ name: "Krenko, Mob Boss" }] });
    expect(await check("Sol Rng")).toMatchObject({ status: "problem" });
  });
  it("doesn't need the comma, or the rest of the name when only one has that first name", async () => {
    expect(await check("krenko mob boss")).toMatchObject({ status: "ready", picks: [{ card: { name: "Krenko, Mob Boss" } }] });
    const wilson = card("Wilson, Refined Grizzly", "G");
    expect(clearMatch("wilson", [card("Kingpin, Wilson Fisk", "B"), wilson])).toBe(wilson);
  });
  it("finds partners, and keeps one card with & in its name whole", async () => {
    expect(await check("Pako + Haldan")).toMatchObject({ status: "ready", picks: [{ card: pako }, { card: haldan }] });
    expect(await check("Minsc & Boo")).toMatchObject({ status: "ready", picks: [{ card: minsc }] });
    expect(await check("Tifa + Krenko")).toMatchObject({ status: "problem" });
    expect(await resolveNames([toPick(pako, "Pako")], ["Haldan"], "", look)).toMatchObject({ status: "ready", picks: [{ card: pako }, { card: haldan }] });
  });
  it("fills in from Archidekt with its art, and says when the typed name differs", async () => {
    expect(await check("", "https://archidekt.com/decks/1/x")).toMatchObject({ status: "ready", fromLink: true, picks: [{ scryfall_id: "their-art" }] });
    expect(await check("https://archidekt.com/decks/1/x")).toMatchObject({ status: "ready", fromLink: true });
    expect(await check("Krenko", "https://archidekt.com/decks/1/x")).toMatchObject({ status: "ready", note: expect.stringContaining("Krenko") });
    expect(await check("Krenko", "https://archidekt.com/decks/2/x")).toMatchObject({ status: "ready", fromLink: false });
    expect(await check("", "https://archidekt.com/decks/2/x")).toMatchObject({ status: "problem" });
    expect(await check("Krenko", "https://archidekt.com/decks/3/x")).toMatchObject({ status: "problem" });
  });
  it("needs the commander typed for Moxfield, and refuses other links", async () => {
    expect(await check("", "https://moxfield.com/decks/abcdefghijk")).toMatchObject({ status: "problem", message: expect.stringContaining("type the commander") });
    expect(await check("Krenko", "https://moxfield.com/decks/abcdefghijk?x=1")).toMatchObject({ status: "ready", url: "https://moxfield.com/decks/abcdefghijk" });
    expect(await check("Krenko", "https://example.com/1")).toMatchObject({ status: "problem" });
  });
});
