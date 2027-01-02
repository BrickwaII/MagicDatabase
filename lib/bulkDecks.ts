// "Add several decks": turning two typed columns (commander, deck link) into decks.
// Pure apart from the lookups passed in, so it can be tested without Scryfall.
import { archidektId, cleanDeckUrl, isMoxfield, type ArchidektCommander } from "./decklist";
import { canPair, commanderQuery, identityOf, partnerQuery, type ScryCard } from "./scryfall";

export interface BulkRow {
  commander: string;
  link: string;
}

export interface Pick {
  card: ScryCard;
  typed: string;
  scryfall_id: string;
  image: string;
}

/** What checking a row found. "choose": several cards fit, so a person picks one. */
export type Checked =
  | { status: "ready"; picks: Pick[]; url: string; fromLink: boolean; note?: string }
  | { status: "choose"; picks: Pick[]; typed: string; rest: string[]; candidates: ScryCard[]; url: string }
  | { status: "problem"; message: string };

export interface Lookups {
  search: (q: string, limit: number) => Promise<ScryCard[]>;
  named: (name: string) => Promise<ScryCard | null>;
  byOracleId: (id: string) => Promise<ScryCard | null>;
  readLink: (url: string) => Promise<{ ok: true; commanders: ArchidektCommander[] } | { ok: false; error: string }>;
}

const isLink = (s: string) => /(?:moxfield|archidekt)\.com\//i.test(s);

/**
 * Rows from pasted text: one deck per line, with the commander and link in
 * either order, split by a tab (a spreadsheet), or just a space before the link.
 */
export function parseRows(text: string): BulkRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const link = line.match(/(?:https?:\/\/)?(?:www\.)?(?:moxfield|archidekt)\.com\/[^\s,;]+/i)?.[0] ?? "";
      const commander = line
        .replace(link, " ")
        .replace(/\t/g, " ")
        .replace(/\s+/g, " ")
        .replace(/^[\s,;|]+|[\s,;|]+$/g, "");
      return { commander, link };
    })
    .filter((r) => r.commander || r.link);
}

/** "Pako + Haldan", "Pako / Haldan" or "Pako & Haldan" → both names. "Front // Back" is one card. */
export function splitPartners(text: string): string[] {
  const parts = text
    .split(/\s*\+\s*|\s+&\s+|(?<!\/)\s*\/\s*(?!\/)/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length === 2 ? parts : [text.trim()];
}

export const toPick = (card: ScryCard, typed: string): Pick => ({ card, typed, scryfall_id: card.id, image: card.imageNormal ?? "" });

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9/ ]/g, "")
    .trim();

/**
 * The one card a typed name clearly means, if there is one: the full name
 * (commas and accents don't matter), the name before the comma ("Wilson"), or
 * the only match. A guess at a misspelled name has to match in full.
 */
export function clearMatch(typed: string, cards: ScryCard[], guessed = false): ScryCard | null {
  const t = plain(typed);
  const only = (test: (face: string) => boolean) => {
    const hits = cards.filter((c) => [c.name, ...c.name.split(" // ")].some(test));
    return hits.length === 1 ? hits[0] : null;
  };
  const exact = only((f) => plain(f) === t);
  if (exact || guessed) return exact;
  return cards.length === 1 ? cards[0] : only((f) => plain(f.split(",")[0]) === t);
}

/** Commanders matching a typed name; a misspelled name falls back to Scryfall's best guess. */
async function findCommanders(typed: string, look: Lookups): Promise<{ cards: ScryCard[]; guessed: boolean }> {
  const cards = await look.search(commanderQuery(typed), 12);
  if (cards.length) return { cards, guessed: false };
  const guess = await look.named(typed);
  // The guess can be any card at all, so keep it only if it can be a commander.
  return { cards: guess ? await look.search(commanderQuery(guess.name.split(" // ")[0]), 12) : [], guessed: true };
}

async function findPartners(first: ScryCard, typed: string, look: Lookups): Promise<ScryCard[]> {
  const q = partnerQuery(first, typed);
  return q ? (await look.search(q, 30)).filter((c) => canPair(first, c)) : [];
}

/** Work through the typed names still to find, stopping to ask when one is unclear. */
export async function resolveNames(picks: Pick[], names: string[], url: string, look: Lookups): Promise<Checked> {
  const done = [...picks];
  for (let i = 0; i < names.length; i++) {
    const typed = names[i];
    let cards: ScryCard[];
    let guessed = false;
    if (done.length) cards = await findPartners(done[0].card, typed, look);
    else ({ cards, guessed } = await findCommanders(typed, look));
    if (!cards.length)
      return {
        status: "problem",
        message: done.length ? `No “${typed}” that can partner with ${done[0].card.name}. Check the name.` : `No commander found for “${typed}”. Check the name.`,
      };
    const hit = clearMatch(typed, cards, guessed);
    if (!hit) return { status: "choose", picks: done, typed, rest: names.slice(i + 1), candidates: cards, url };
    done.push(toPick(hit, typed));
  }
  return { status: "ready", picks: done, url, fromLink: false };
}

export async function checkRow(row: BulkRow, look: Lookups): Promise<Checked> {
  let typed = row.commander.trim();
  let link = row.link.trim();
  // A link pasted into the commander box still works.
  if (!link && isLink(typed)) [typed, link] = ["", typed];
  const url = cleanDeckUrl(link);
  const arch = archidektId(url);
  if (url && !arch && !isMoxfield(url)) return { status: "problem", message: "That link isn't a Moxfield or Archidekt deck." };

  let linkProblem = "";
  if (arch) {
    const res = await look.readLink(url);
    if (res.ok) {
      const picks: Pick[] = [];
      for (const c of res.commanders.slice(0, 2)) {
        const card = c.oracle_id ? await look.byOracleId(c.oracle_id) : null;
        if (card) picks.push({ card, typed: "", scryfall_id: c.scryfall_id || card.id, image: c.image || card.imageNormal || "" });
      }
      if (picks.length && picks.length === Math.min(2, res.commanders.length)) {
        const differs = typed && !splitPartners(typed).some((t) => picks.some((p) => plain(p.card.name).includes(plain(t))));
        return { status: "ready", picks, url, fromLink: true, note: differs ? `You typed “${typed}”, but the link's commander is this one.` : undefined };
      }
      linkProblem = "That Archidekt deck has no commander set, so type it in.";
    } else linkProblem = `${res.error}. Fix the link, or remove it and type the commander.`;
    if (!typed || !res.ok) return { status: "problem", message: linkProblem };
  }
  if (!typed) return { status: "problem", message: "Moxfield doesn't share its lists, so type the commander too." };

  // Try the whole text first: some single cards have a "&" in their name (Minsc & Boo).
  const parts = splitPartners(typed);
  if (parts.length === 2) {
    const whole = await look.search(commanderQuery(typed), 12);
    if (!whole.length) return resolveNames([], parts, url, look);
    const hit = clearMatch(typed, whole);
    return hit ? { status: "ready", picks: [toPick(hit, typed)], url, fromLink: false } : { status: "choose", picks: [], typed, rest: [], candidates: whole, url };
  }
  return resolveNames([], [typed], url, look);
}

export const deckColors = (picks: Pick[]) => identityOf(picks.map((p) => p.card));
export const deckName = (picks: Pick[]) => picks.map((p) => p.card.name).join(" + ");
/** Same owner, same name, same colors = the same deck, so the second one needs a nickname. */
export const deckKey = (name: string, colors: string) => `${name.trim().toLowerCase()}|${colors}`;
