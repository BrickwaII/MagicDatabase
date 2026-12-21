// Colour identity order, copied from the old sheet's Extras tab: colourless,
// mono, allied pairs, enemy pairs, shards, wedges, four-colour, five-colour.
// Each entry is also the order its pips are drawn in (🟥🟩⬜ reads R G W).
export const COLOR_ORDER = [
  "C",
  "W", "U", "B", "R", "G",
  "WU", "UB", "BR", "RG", "GW",
  "WB", "UR", "BG", "RW", "GU",
  "WUB", "UBR", "BRG", "RGW", "GWU",
  "WBG", "URW", "BGU", "RWB", "GUR",
  "WUBR", "UBRG", "BRGW", "RGWU", "GWUB",
  "WUBRG",
] as const;

const key = (colors: string) => {
  const set = new Set((colors || "C").toUpperCase().replace(/[^WUBRG]/g, ""));
  return ["W", "U", "B", "R", "G"].filter((c) => set.has(c)).join("") || "C";
};
const byKey = new Map(COLOR_ORDER.map((seq, i) => [key(seq), { rank: i, seq }]));

/** Position in the Extras order (0 = colourless … 31 = five-colour). */
export function colorRank(colors: string): number {
  return byKey.get(key(colors))?.rank ?? COLOR_ORDER.length;
}

/** The colours in the order the old sheet draws them, e.g. "WRG" → "RGW". */
export function colorSequence(colors: string): string {
  return byKey.get(key(colors))?.seq ?? key(colors);
}

const NAMES: Record<string, string> = {
  C: "Colorless",
  W: "White", U: "Blue", B: "Black", R: "Red", G: "Green",
  WU: "Azorius", UB: "Dimir", BR: "Rakdos", RG: "Gruul", GW: "Selesnya",
  WB: "Orzhov", UR: "Izzet", BG: "Golgari", RW: "Boros", GU: "Simic",
  WUB: "Esper", UBR: "Grixis", BRG: "Jund", RGW: "Naya", GWU: "Bant",
  WBG: "Abzan", URW: "Jeskai", BGU: "Sultai", RWB: "Mardu", GUR: "Temur",
  WUBRG: "Five colors",
};
const FULL: Record<string, string> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };

/**
 * The name players use: "Sultai", "Colorless", "Five colors". Four-colour decks
 * have no name the group likes, so they get "" (see colorLabel for a description).
 */
export function colorName(colors: string): string {
  return NAMES[colorSequence(colors)] ?? "";
}

/** For hover text and screen readers: the name, or "Four colors (no white)". */
export function colorLabel(colors: string): string {
  const k = key(colors);
  if (k.length === 4) return `Four colors (no ${FULL["WUBRG".split("").find((c) => !k.includes(c))!]})`;
  return colorName(colors) || k;
}
