import { colorLabel, colorSequence } from "./colors";
import { SHARD_EMBLEMS } from "./shardEmblems";

/** The ways a deck's colours can be drawn as one symbol. The pie is the default. */
export const COLOR_SYMBOLS = [
  { id: "pie", name: "Pie" },
  { id: "pentagon", name: "Pentagon" },
  { id: "dots", name: "Dim dots" },
  { id: "spaced-pie", name: "Spaced pie" },
  { id: "spaced-pentagon", name: "Spaced pentagon" },
  { id: "row", name: "Color row" },
] as const;
export type ColorSymbolId = (typeof COLOR_SYMBOLS)[number]["id"];

/** Faction symbols: `char` is the glyph in app/fonts/faction-symbols.woff2 ("" = drawn here, see lib/shardEmblems.ts), `colors` the order they're painted in, `scale` enlarges a flat glyph to match the rest. */
interface Faction {
  name: string;
  group: string;
  colors: string;
  char: string;
  scale?: number;
}
export const FACTIONS = {
  azorius: { name: "Azorius", group: "Ravnica guild", colors: "WU", char: "\ue90c" },
  dimir: { name: "Dimir", group: "Ravnica guild", colors: "UB", char: "\ue90e" },
  rakdos: { name: "Rakdos", group: "Ravnica guild", colors: "BR", char: "\ue913" },
  gruul: { name: "Gruul", group: "Ravnica guild", colors: "RG", char: "\ue910" },
  selesnya: { name: "Selesnya", group: "Ravnica guild", colors: "GW", char: "\ue914" },
  orzhov: { name: "Orzhov", group: "Ravnica guild", colors: "WB", char: "\ue912" },
  izzet: { name: "Izzet", group: "Ravnica guild", colors: "UR", char: "\ue911" },
  golgari: { name: "Golgari", group: "Ravnica guild", colors: "BG", char: "\ue90f" },
  boros: { name: "Boros", group: "Ravnica guild", colors: "RW", char: "\ue90d" },
  simic: { name: "Simic", group: "Ravnica guild", colors: "GU", char: "\ue915" },
  silverquill: { name: "Silverquill", group: "Strixhaven college", colors: "WB", char: "\ue9a0" },
  prismari: { name: "Prismari", group: "Strixhaven college", colors: "UR", char: "\ue99c" },
  witherbloom: { name: "Witherbloom", group: "Strixhaven college", colors: "BG", char: "\ue9a2" },
  lorehold: { name: "Lorehold", group: "Strixhaven college", colors: "RW", char: "\ue99a" },
  quandrix: { name: "Quandrix", group: "Strixhaven college", colors: "GU", char: "\ue99e" },
  obscura: { name: "Obscura", group: "New Capenna family", colors: "WUB", char: "\uea10" },
  maestros: { name: "Maestros", group: "New Capenna family", colors: "UBR", char: "\uea0f" },
  riveteers: { name: "Riveteers", group: "New Capenna family", colors: "BRG", char: "\uea11" },
  cabaretti: { name: "Cabaretti", group: "New Capenna family", colors: "RGW", char: "\uea0e" },
  brokers: { name: "Brokers", group: "New Capenna family", colors: "GWU", char: "\uea0d" },
  abzan: { name: "Abzan", group: "Tarkir clan", colors: "WBG", char: "\ue916" },
  jeskai: { name: "Jeskai", group: "Tarkir clan", colors: "URW", char: "\ue917" },
  sultai: { name: "Sultai", group: "Tarkir clan", colors: "BGU", char: "\ue919" },
  mardu: { name: "Mardu", group: "Tarkir clan", colors: "RWB", char: "\ue918", scale: 1.4 },
  temur: { name: "Temur", group: "Tarkir clan", colors: "GUR", char: "\ue91a" },
  bant: { name: "Bant", group: "Alara shard", colors: "GWU", char: "" },
  esper: { name: "Esper", group: "Alara shard", colors: "WUB", char: "" },
  grixis: { name: "Grixis", group: "Alara shard", colors: "UBR", char: "" },
  jund: { name: "Jund", group: "Alara shard", colors: "BRG", char: "" },
  naya: { name: "Naya", group: "Alara shard", colors: "RGW", char: "" },
} as const satisfies Record<string, Faction>;
export type FactionId = keyof typeof FACTIONS;
export type SymbolId = ColorSymbolId | FactionId;

export const isFaction = (id: string): id is FactionId => Object.hasOwn(FACTIONS, id);
const isColorSymbol = (id: string): id is ColorSymbolId => COLOR_SYMBOLS.some((s) => s.id === id);
export const isSymbol = (id: string): id is SymbolId => isColorSymbol(id) || isFaction(id);

/** A faction's symbol only suits decks in exactly its colours. */
export const factionFits = (id: FactionId, colors: string) => colorSequence(FACTIONS[id].colors) === colorSequence(colors);
const usable = (id: string | undefined, colors: string): id is SymbolId => !!id && (isColorSymbol(id) || (isFaction(id) && factionFits(id, colors)));

/** What a deck shows: the symbol its owner picked, else its commander's faction, else the pie. */
export function deckSymbol(d: { colors: string; symbol?: string; auto_symbol?: string }): SymbolId {
  if (usable(d.symbol, d.colors)) return d.symbol;
  if (usable(d.auto_symbol, d.colors)) return d.auto_symbol;
  return "pie";
}

/** The symbols a deck of these colours can pick from. A colourless symbol has no gaps, so its spaced versions are left out. */
export function symbolChoices(colors: string): { colorSymbols: ColorSymbolId[]; factions: FactionId[] } {
  const colorless = colorSequence(colors) === "C";
  return {
    colorSymbols: COLOR_SYMBOLS.map((s) => s.id).filter((id) => !colorless || !id.startsWith("spaced-")),
    factions: (Object.keys(FACTIONS) as FactionId[]).filter((id) => factionFits(id, colors)),
  };
}

export const symbolName = (id: SymbolId) => (isFaction(id) ? FACTIONS[id].name : COLOR_SYMBOLS.find((s) => s.id === id)!.name);

/** Hover text: the faction's name, or the usual colour name. */
export const symbolLabel = (id: SymbolId, colors: string) => (isFaction(id) ? FACTIONS[id].name : colorLabel(colors));

// ---------------------------------------------------------------------------
// Drawing, in a 100×100 box

/** One filled piece: `color` is a mana letter, C for colourless, or "off" for a colour the deck doesn't have. */
export interface Piece {
  d: string;
  color: string;
  /** Painted fainter, behind the rest. */
  faded?: boolean;
}
/** The pieces of a faction that's drawn here instead of being a glyph. */
export const drawnFaction = (id: SymbolId): Piece[] | undefined => (SHARD_EMBLEMS as Partial<Record<SymbolId, Piece[]>>)[id];


type Point = [number, number];
/** The order around the card back: white on top, then clockwise. */
const WHEEL = ["W", "U", "B", "R", "G"];

const at = (r: number, degrees: number, [x, y]: Point): Point => {
  const t = (degrees * Math.PI) / 180;
  return [x + r * Math.sin(t), y - r * Math.cos(t)];
};
const pt = (p: Point) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
const circle = (r: number, [x, y]: Point) => `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;

function pie(colors: string[], spaced: boolean): Piece[] {
  const c: Point = [50, 50];
  if (colors.length === 1) return [{ d: circle(46, c), color: colors[0] }];
  const step = 360 / colors.length;
  // Two colours split left and right, four into quarters; three and five have the first on top.
  const from = colors.length === 2 ? 180 : colors.length === 4 ? -90 : -step / 2;
  const off = spaced ? 4.2 / Math.sin((step * Math.PI) / 360) : 0;
  const r = spaced ? 45 - off : 46;
  return colors.map((color, i) => {
    const a = from + i * step;
    const o = at(off, a + step / 2, c);
    return { color, d: `M${pt(o)}L${pt(at(r, a, o))}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${pt(at(r, a + step, o))}Z` };
  });
}

function pentagon(colors: string[], spaced: boolean): Piece[] {
  const c: Point = [50, 53];
  const whole = `M${WHEEL.map((_, i) => pt(at(49, i * 72, c))).join("L")}Z`;
  if (colors[0] === "C") return [{ d: whole, color: "C" }];
  const R = spaced ? 43 : 49;
  const side = R * Math.cos(Math.PI / 5);
  const sections = WHEEL.map((color, i) => {
    const a = i * 72;
    const o = at(spaced ? 5.4 : 0, a, c);
    return { color: colors.includes(color) ? color : "off", d: `M${pt(o)}L${pt(at(side, a - 36, o))}L${pt(at(R, a, o))}L${pt(at(side, a + 36, o))}Z` };
  });
  // Joined: one dark pentagon with the deck's sections on top, so dark neighbours show no seam.
  return spaced ? sections : [{ d: whole, color: "off" }, ...sections.filter((s) => s.color !== "off")];
}

function dots(colors: string[]): Piece[] {
  return WHEEL.map((color, i) => ({ d: circle(13, at(31, i * 72, [50, 53])), color: colors[0] === "C" ? "C" : colors.includes(color) ? color : "off" }));
}

/** The pieces of a colour symbol, and the outline (in each piece's own colour) that rounds its corners or closes hairline seams. */
export function drawSymbol(id: Exclude<ColorSymbolId, "row">, deckColors: string): { pieces: Piece[]; stroke: number } {
  const colors = colorSequence(deckColors).split("");
  const spaced = id.startsWith("spaced-") && colors[0] !== "C" && !(id === "spaced-pie" && colors.length === 1);
  const pieces = id === "dots" ? dots(colors) : id.endsWith("pentagon") ? pentagon(colors, spaced) : pie(colors, spaced);
  return { pieces, stroke: spaced || id === "dots" ? 3.5 : 0.6 };
}
