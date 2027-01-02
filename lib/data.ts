import { revalidateTag, unstable_cache } from "next/cache";
import { TABS } from "./schema";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { canAddDeckFor, canApprove, canEditDeck, canEditGame, canManageLookups, canManagePlayers, isAdmin } from "./permissions";
import {
  BRACKETS,
  FEEDBACK_STATUSES,
  GUEST_PLAYER_ID,
  MAX_SEATS,
  MIN_SEATS,
  normalizeColors,
  parse,
  serialize,
  type CommanderStatus,
  type Deck,
  type DeckChange,
  type DeckCommander,
  type DeckList,
  type Feedback,
  type Invite,
  type JoinRequest,
  type Comment,
  type CommentTarget,
  type FeedbackStatus,
  type Game,
  type GameSeat,
  type GameWithSeats,
  type Lookup,
  type Player,
  type RawRow,
  type TabName,
} from "./schema";
import { archidektId, cardTotal, cleanDeckUrl, parseDeckText, describeDiff, diffLists, fetchArchidekt, listToText, parseListText, type ArchidektDeck, type CardCounts } from "./decklist";
import { splitOwnerSuffix } from "./borrowed";
import { guestDeckKey, splitGuestName } from "./guests";
import { splitDeckCell } from "./migrate";
import { getStore, onWrite, type RowChange } from "./store";
import { findDoubles } from "./doubles";
import { commanderFaction } from "./commanderFaction";
import { isSymbol } from "./symbols";
import { slugify } from "./util";

export class AppError extends Error {}
/** Thrown when a save is based on an older rev than the sheet holds. */
export class StaleError extends AppError {
  constructor() {
    super("Someone else changed this game since you opened it. Reload and try again.");
  }
}

export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 10)}`;

export { slugify };

// ---------------------------------------------------------------------------
// Reference-data cache. Players, decks and lookups change rarely and are read
// on every page; games are always read fresh.

// Two layers:
// 1. Vercel's shared data cache (unstable_cache, one entry per tab, tagged "tab:<name>"). Every copy of the
//    site reads it, and a save clears it for all of them at once (revalidateTag), so a game logged on one
//    phone shows up everywhere straight away. Edits made directly in the Google Sheet show within SHARED_S.
// 2. A short in-memory copy per server, so one page's many reads of a tab cost one fetch.
// Kept on globalThis: Next.js can load this module more than once in one server
// (server actions and pages in separate bundles), and each copy would otherwise
// hold its own cache, so a save cleared one copy while pages kept showing the old rows.
const CACHE_MS = 15_000;
const SHARED_S = 300;
type Rows = { index: number; data: RawRow }[];
type CacheMap = Map<TabName, { at: number; rows: Promise<Rows> }>;
const g = globalThis as unknown as { __commanderTrackerCache?: CacheMap };
const cache: CacheMap = (g.__commanderTrackerCache ??= new Map());
// Every tab but the audit log is cached for reading; any write to a tab clears
// it (see onWrite). Saves still read fresh rows before writing, so a row's
// position is never taken from the cache. Saved lists can be large, so they skip the shared cache.
const UNCACHED: TabName[] = ["AuditLog"];
const NOT_SHARED: TabName[] = ["DeckLists"];
// The shared cache only exists inside the Next.js server with the Sheets backend (not in tests or scripts).
const shared = () =>
  !!process.env.NEXT_RUNTIME && (process.env.STORAGE_BACKEND ?? (process.env.SPREADSHEET_ID ? "sheets" : "local")) === "sheets";

function fetchRows(tab: TabName): Promise<Rows> {
  if (!shared() || NOT_SHARED.includes(tab)) return getStore().getRows(tab);
  return unstable_cache(() => getStore().getRows(tab), ["tab-rows", tab], { revalidate: SHARED_S, tags: [`tab:${tab}`] })();
}

async function rows(tab: TabName) {
  if (UNCACHED.includes(tab)) return getStore().getRows(tab);
  const hit = cache.get(tab);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
  const p = fetchRows(tab);
  cache.set(tab, { at: Date.now(), rows: p });
  p.catch(() => cache.delete(tab));
  return p;
}

export function invalidate(...tabs: TabName[]) {
  if (tabs.length === 0) cache.clear();
  for (const t of tabs) cache.delete(t);
  if (shared())
    for (const t of tabs.length ? tabs : (Object.keys(TABS) as TabName[])) {
      try {
        revalidateTag(`tab:${t}`);
      } catch {
        // Outside a request (a script): nothing shared to clear.
      }
    }
}
onWrite((tab) => invalidate(tab));

interface AuditItem {
  entity: string;
  entityId: string;
  action: string;
  before?: unknown;
  after?: unknown;
}

async function auditMany(actor: Player | string, items: AuditItem[]) {
  const timestamp = new Date().toISOString();
  await getStore().appendRows(
    "AuditLog",
    items.map((i) => ({
      timestamp,
      user: typeof actor === "string" ? actor : actor.player_id,
      entity: i.entity,
      entity_id: i.entityId,
      action: i.action,
      before: i.before === undefined ? "" : JSON.stringify(i.before),
      after: i.after === undefined ? "" : JSON.stringify(i.after),
    })),
  );
}

const audit = (actor: Player | string, entity: string, entityId: string, action: string, before: unknown, after: unknown) =>
  auditMany(actor, [{ entity, entityId, action, before, after }]);

// ---------------------------------------------------------------------------
// Reads

export async function listPlayers(opts: { includeInactive?: boolean } = {}): Promise<Player[]> {
  const all = (await rows("Players")).map((r) => parse.player(r.data)).filter((p) => p.player_id);
  return all
    .filter((p) => opts.includeInactive || p.active)
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
}

export async function getPlayerByEmail(email: string): Promise<Player | null> {
  const e = email.trim().toLowerCase();
  return (await listPlayers({ includeInactive: true })).find((p) => p.email === e && p.active) ?? null;
}

export async function getPlayer(id: string): Promise<Player | null> {
  return (await listPlayers({ includeInactive: true })).find((p) => p.player_id === id) ?? null;
}

export async function listDecks(opts: { owner?: string; includeInactive?: boolean } = {}): Promise<Deck[]> {
  const [deckRows, cmds] = await Promise.all([rows("Decks"), listDeckCommanders()]);
  const oracleIds = new Map<string, string[]>();
  for (const c of cmds) if (c.role !== "companion" && c.scryfall_oracle_id) oracleIds.set(c.deck_id, [...(oracleIds.get(c.deck_id) ?? []), c.scryfall_oracle_id]);
  return deckRows
    .map((r) => parse.deck(r.data))
    .map((d) => {
      const auto_symbol = commanderFaction(oracleIds.get(d.deck_id) ?? [], d.colors);
      return auto_symbol ? { ...d, auto_symbol } : d;
    })
    .filter((d) => d.deck_id && (opts.includeInactive || d.active) && (!opts.owner || d.owner_player_id === opts.owner))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getDeck(id: string): Promise<Deck | null> {
  return (await listDecks({ includeInactive: true })).find((d) => d.deck_id === id) ?? null;
}

export async function listDeckCommanders(deckId?: string): Promise<DeckCommander[]> {
  // One row per deck and slot: if a sheet ever holds a duplicate, the first one wins.
  const seen = new Set<string>();
  return (await rows("DeckCommanders"))
    .map((r) => parse.deckCommander(r.data))
    .filter((c) => (!deckId || c.deck_id === deckId) && !seen.has(`${c.deck_id}#${c.slot}`) && seen.add(`${c.deck_id}#${c.slot}`))
    .sort((a, b) => a.slot - b.slot);
}

export async function listWinConditions(): Promise<Lookup[]> {
  return (await rows("WinConditions")).map((r) => parse.lookup(r.data)).filter((l) => l.id);
}

export async function listRules(): Promise<Lookup[]> {
  return (await rows("Rules")).map((r) => parse.lookup(r.data)).filter((l) => l.id);
}

function attachSeats(games: Game[], seats: GameSeat[]): GameWithSeats[] {
  const byGame = new Map<string, GameSeat[]>();
  for (const s of seats) {
    const list = byGame.get(s.game_id) ?? [];
    list.push(s);
    byGame.set(s.game_id, list);
  }
  return games.map((g) => ({ ...g, seats: (byGame.get(g.game_id) ?? []).sort((a, b) => a.seat - b.seat) }));
}

/**
 * Two games logged at the same moment can be saved with the same number for the
 * day. Every page counts the second one as the next number along.
 */
export function numberGames(games: Game[]): Game[] {
  const last = new Map<string, number>();
  const number = new Map<string, number>();
  for (const g of games.map((g, i) => ({ g, i })).sort((a, b) => a.g.date.localeCompare(b.g.date) || a.g.day_game_no - b.g.day_game_no || a.i - b.i).map((x) => x.g)) {
    const n = Math.max(g.day_game_no, (last.get(g.date) ?? 0) + 1);
    last.set(g.date, n);
    number.set(g.game_id, n);
  }
  return games.map((g) => (number.get(g.game_id) === g.day_game_no ? g : { ...g, day_game_no: number.get(g.game_id)! }));
}

export interface GameFilter {
  from?: string;
  to?: string;
  playerId?: string;
  status?: Game["status"] | Game["status"][];
}

export async function listGames(filter: GameFilter = {}): Promise<GameWithSeats[]> {
  const [gameRows, seatRows] = await Promise.all([rows("Games"), rows("GameSeats")]);
  const statuses = filter.status ? [filter.status].flat() : undefined;
  const games = numberGames(gameRows.map((r) => parse.game(r.data)))
    .filter(
      (g) =>
        g.game_id &&
        (!statuses || statuses.includes(g.status)) &&
        (!filter.from || g.date >= filter.from) &&
        (!filter.to || g.date <= filter.to),
    );
  let out = attachSeats(games, seatRows.map((r) => parse.seat(r.data)));
  if (filter.playerId) out = out.filter((g) => g.seats.some((s) => s.player_id === filter.playerId));
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.day_game_no - a.day_game_no);
}

export async function getGame(id: string): Promise<GameWithSeats | null> {
  const [gameRows, seatRows] = await Promise.all([rows("Games"), rows("GameSeats")]);
  const g = numberGames(gameRows.map((r) => parse.game(r.data))).find((x) => x.game_id === id);
  if (!g) return null;
  return attachSeats([g], seatRows.map((r) => parse.seat(r.data)).filter((s) => s.game_id === id))[0];
}

// ---------------------------------------------------------------------------
// Games

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

export const gameInputSchema = z.object({
  date: isoDate,
  result: z.enum(["won", "draw", "unfinished"]),
  brackets: z.array(z.enum(BRACKETS)).default([]),
  win_conditions: z.array(z.string()).default([]),
  additional_rules: z.array(z.string()).default([]),
  notes: z.string().max(2000).default(""),
  seats: z
    .array(
      z.object({
        player_id: z.string().min(1, "Every seat needs a player"),
        deck_id: z.string().default(""),
        is_winner: z.boolean().default(false),
        guest_deck: z.string().max(80).default(""),
      }),
    )
    .min(MIN_SEATS, `A game needs at least ${MIN_SEATS} players`)
    .max(MAX_SEATS, `A game can have at most ${MAX_SEATS} players`),
});
export type GameInput = z.input<typeof gameInputSchema>;

/** Validate and normalise a game against current players, decks and lookups. */
export async function validateGame(input: GameInput) {
  const parsed = gameInputSchema.safeParse(input);
  if (!parsed.success) throw new AppError(parsed.error.issues.map((i) => i.message).join("; "));
  const g = parsed.data;
  // A player or deck added moments ago on another server may not be in this one's copy yet.
  const known = new Set([...(await rows("Players")).map((r) => r.data.player_id), ...(await rows("Decks")).map((r) => r.data.deck_id)]);
  if (g.seats.some((s) => s.player_id !== GUEST_PLAYER_ID && (!known.has(s.player_id) || (s.deck_id && !known.has(s.deck_id))))) {
    cache.delete("Players");
    cache.delete("Decks");
  }
  const [players, decks, wcs, rules] = await Promise.all([
    listPlayers({ includeInactive: true }),
    listDecks({ includeInactive: true }),
    listWinConditions(),
    listRules(),
  ]);
  const playerIds = new Set(players.map((p) => p.player_id));
  const deckById = new Map(decks.map((d) => [d.deck_id, d]));
  const seen = new Set<string>();

  const seats = g.seats.map((s, i) => {
    const guest = s.player_id === GUEST_PLAYER_ID;
    if (!guest && !playerIds.has(s.player_id)) throw new AppError(`Seat ${i + 1}: unknown player`);
    if (!guest && seen.has(s.player_id)) throw new AppError(`Seat ${i + 1}: a player can only sit once`);
    seen.add(s.player_id);
    if (!guest) {
      if (!s.deck_id) throw new AppError(`Seat ${i + 1}: choose a deck`);
      if (!deckById.has(s.deck_id)) throw new AppError(`Seat ${i + 1}: unknown deck`);
    }
    return {
      seat: i + 1,
      player_id: s.player_id,
      deck_id: guest ? "" : s.deck_id,
      is_winner: g.result === "won" ? s.is_winner : false,
      guest_deck: guest ? s.guest_deck.trim() : "",
    };
  });

  if (g.result === "won" && !seats.some((s) => s.is_winner)) {
    throw new AppError("Pick the winner, or mark the game as a draw or unfinished");
  }
  if (seats.filter((s) => s.is_winner).length > 1) throw new AppError("Only one player can win a game");
  const wcIds = new Set(wcs.map((w) => w.id));
  const ruleIds = new Set(rules.map((r) => r.id));
  const badWc = g.win_conditions.find((w) => !wcIds.has(w));
  if (badWc) throw new AppError(`Unknown win condition ${badWc}`);
  const badRule = g.additional_rules.find((r) => !ruleIds.has(r));
  if (badRule) throw new AppError(`Unknown rule ${badRule}`);

  return {
    date: g.date,
    result: g.result,
    brackets: [...new Set(g.brackets)].sort(),
    win_conditions: g.result === "won" ? [...new Set(g.win_conditions)] : [],
    additional_rules: [...new Set(g.additional_rules)],
    notes: g.notes.trim(),
    seats,
  };
}

/** Next number for a date: the previous game that day plus 1, starting at 1. */
export function nextDayGameNo(games: Pick<Game, "date" | "day_game_no">[], date: string) {
  return games.filter((g) => g.date === date).reduce((max, g) => Math.max(max, g.day_game_no), 0) + 1;
}

/** The game looks like one already logged: `like` is that one. */
export class DoubleEntryError extends AppError {
  constructor(public like: GameWithSeats) {
    super("This game looks like one that's already logged.");
  }
}

/** Log a game. One that looks already logged is refused unless `evenIfDouble`, and then it's listed for an admin to check. */
export const createGame = (input: GameInput, actor: Player, opts: { evenIfDouble?: boolean } = {}) =>
  oneAtATime("new-game", () => saveNewGame(input, actor, !!opts.evenIfDouble));

async function saveNewGame(input: GameInput, actor: Player, evenIfDouble: boolean): Promise<GameWithSeats> {
  // Read fresh, so a game someone else just logged gets its own number.
  const [v, gameRows, seatRows] = await Promise.all([validateGame(input), getStore().getRows("Games"), getStore().getRows("GameSeats")]);
  const existing = numberGames(gameRows.map((r) => parse.game(r.data)));
  const admin = isAdmin(actor);
  const game: Game = {
    game_id: newId("g"),
    day_game_no: nextDayGameNo(existing, v.date),
    date: v.date,
    // Everyone who can sign in was approved as a player, so their games count straight away.
    status: "approved",
    result: v.result,
    brackets: v.brackets,
    win_conditions: v.win_conditions,
    additional_rules: v.additional_rules,
    notes: v.notes,
    submitted_by: actor.player_id,
    approved_by: admin ? actor.player_id : "",
    rev: 1,
    reject_reason: "",
  };
  const seats: GameSeat[] = v.seats.map((s) => ({ ...s, game_id: game.game_id }));
  if (!evenIfDouble) {
    const today = attachSeats(existing.filter((g) => g.date === v.date), seatRows.map((r) => parse.seat(r.data)));
    const double = findDoubles([...today, { ...game, seats }]).find((d) => d.game.game_id === game.game_id);
    if (double) throw new DoubleEntryError(double.like);
  }
  const store = getStore();
  await Promise.all([store.appendRows("Games", [serialize.game(game)]), store.appendRows("GameSeats", seats.map(serialize.seat))]);
  await audit(actor, "game", game.game_id, "create", undefined, { ...game, seats });
  return { ...game, seats };
}

async function findGameRow(id: string) {
  const r = (await getStore().getRows("Games")).find((x) => x.data.game_id === id);
  if (!r) throw new AppError("Game not found");
  return r;
}

/** Put `next` in the rows `old` held: overwrite in place, delete any left over, and add any extra. */
function rowsInPlace(tab: TabName, old: number[], next: RawRow[]): { changes: RowChange[]; extra: RawRow[] } {
  return { changes: old.map((index, i) => ({ tab, index, row: next[i] ?? null })), extra: next.slice(old.length) };
}

/** Save a game's row and its seats together, so nobody reads (or is left with) half a game. `game: null` deletes it. */
async function writeGame(rowIndex: number, id: string, game: Game | null, seats: GameSeat[]) {
  const store = getStore();
  const old = (await store.getRows("GameSeats")).filter((r) => r.data.game_id === id).map((r) => r.index);
  const { changes, extra } = rowsInPlace("GameSeats", old, seats.map(serialize.seat));
  if (extra.length) await store.appendRows("GameSeats", extra);
  await store.writeRows([{ tab: "Games", index: rowIndex, row: game && serialize.game(game) }, ...changes]);
}

/**
 * Saves of one game wait for each other. This only covers saves handled by the
 * same server; `assertSaved` catches the rest.
 */
const g2 = globalThis as unknown as { __commanderTrackerLocks?: Map<string, Promise<unknown>> };
const locks = (g2.__commanderTrackerLocks ??= new Map());
async function oneAtATime<T>(key: string, run: () => Promise<T>): Promise<T> {
  const mine = (locks.get(key) ?? Promise.resolve()).catch(() => {}).then(run);
  locks.set(key, mine);
  try {
    return await mine;
  } finally {
    if (locks.get(key) === mine) locks.delete(key);
  }
}

/** What a game says, ignoring how the sheet may tidy spaces and punctuation in its notes. */
const gameContent = (g: Game, seats: GameSeat[]) =>
  JSON.stringify([
    g.date, g.status, g.result, g.brackets, g.win_conditions, g.additional_rules, g.notes.replace(/[^\p{L}\p{N}]/gu, ""), g.rev,
    [...seats].sort((a, b) => a.seat - b.seat).map((s) => [s.seat, s.player_id, s.deck_id, s.is_winner]),
  ]);

/** Two people can save the same version of a game at the same instant. Look again, so the one whose save was replaced is told. */
async function assertSaved(game: Game, seats: GameSeat[]) {
  const [gameRows, seatRows] = await Promise.all([getStore().getRows("Games"), getStore().getRows("GameSeats")]);
  const row = gameRows.find((r) => r.data.game_id === game.game_id);
  const now = row && gameContent(parse.game(row.data), seatRows.map((r) => parse.seat(r.data)).filter((s) => s.game_id === game.game_id));
  if (now !== gameContent(game, seats)) throw new AppError("Someone else saved this game at the same moment, and theirs was kept. Reload to see it, then make your change again.");
}

export const updateGame = (id: string, input: GameInput, expectedRev: number, actor: Player) =>
  oneAtATime(id, () => saveGameEdit(id, input, expectedRev, actor));

async function saveGameEdit(id: string, input: GameInput, expectedRev: number, actor: Player) {
  const before = await getGame(id);
  if (!before) throw new AppError("Game not found");
  if (!canEditGame(actor, before)) throw new AppError("You can only edit games you played in");
  const v = await validateGame(input);

  const row = await findGameRow(id);
  const current = parse.game(row.data);
  if (current.rev !== expectedRev) throw new StaleError();

  const admin = isAdmin(actor);
  const existing = (await rows("Games")).map((r) => parse.game(r.data)).filter((g) => g.game_id !== id);
  // Edits keep the game's state; a player's fix to a rejected game goes back to the queue for another look.
  const status = !admin && current.status === "rejected" ? "pending" : current.status;
  const next: Game = {
    ...current,
    date: v.date,
    day_game_no: v.date === current.date ? current.day_game_no : nextDayGameNo(existing, v.date),
    result: v.result,
    brackets: v.brackets,
    win_conditions: v.win_conditions,
    additional_rules: v.additional_rules,
    notes: v.notes,
    status,
    approved_by: status === "approved" ? current.approved_by : "",
    reject_reason: status === "rejected" ? current.reject_reason : "",
    rev: current.rev + 1,
  };
  const seats: GameSeat[] = v.seats.map((s) => ({ ...s, game_id: id }));
  await writeGame(row.index, id, next, seats);
  await Promise.all([audit(actor, "game", id, "update", before, { ...next, seats }), assertSaved(next, seats)]);
  return { ...next, seats };
}

const setGameStatus = (id: string, actor: Player, status: Game["status"], reason = "") => oneAtATime(id, () => saveGameStatus(id, actor, status, reason));

async function saveGameStatus(id: string, actor: Player, status: Game["status"], reason: string) {
  if (!canApprove(actor)) throw new AppError("Only admins can approve or reject games");
  const row = await findGameRow(id);
  const before = parse.game(row.data);
  const next: Game = {
    ...before,
    status,
    approved_by: status === "approved" ? actor.player_id : "",
    reject_reason: status === "rejected" ? reason.trim() : "",
    rev: before.rev + 1,
  };
  await getStore().updateRow("Games", row.index, serialize.game(next));
  await audit(actor, "game", id, status === "approved" ? "approve" : status === "rejected" ? "reject" : "reopen", before, next);
  return next;
}

export const approveGame = (id: string, actor: Player) => setGameStatus(id, actor, "approved");
export async function rejectGame(id: string, actor: Player, reason: string) {
  if (!reason.trim()) throw new AppError("Give a reason for rejecting");
  return setGameStatus(id, actor, "rejected", reason);
}

/** An admin checked two games that look alike: both were really played. */
export async function keepBothGames(id: string, otherId: string, actor: Player) {
  if (!isAdmin(actor)) throw new AppError("Only admins can review double entries");
  await oneAtATime(id, async () => {
    const [row] = await Promise.all([findGameRow(id), findGameRow(otherId)]);
    const before = parse.game(row.data);
    const after: Game = { ...before, separate_from: [...new Set([...(before.separate_from ?? []), otherId])] };
    await getStore().updateRow("Games", row.index, serialize.game(after));
    await audit(actor, "game", id, "not-a-double", undefined, { other: otherId });
  });
}

export async function deleteGame(id: string, actor: Player) {
  if (!isAdmin(actor)) throw new AppError("Only admins can delete games");
  const before = await getGame(id);
  if (!before) throw new AppError("Game not found");
  const row = await findGameRow(id);
  await writeGame(row.index, id, null, []);
  await audit(actor, "game", id, "delete", before, undefined);
}

// ---------------------------------------------------------------------------
// Decks

const commanderInput = z.object({
  role: z.enum(["commander", "partner", "companion"]),
  scryfall_oracle_id: z.string().default(""),
  card_name: z.string().default(""),
  typed_name: z.string().default(""),
  scryfall_id: z.string().max(64).default(""),
  // Only Scryfall's image CDN, so a deck can't point the app at any other site.
  image: z
    .string()
    .default("")
    .refine((u) => u === "" || u.startsWith("https://cards.scryfall.io/"), "Card images must come from Scryfall"),
});

export const deckInputSchema = z.object({
  owner_player_id: z.string().min(1),
  name: z.string().trim().min(1, "Give the deck a nickname or a commander").max(80),
  colors: z.string().default(""),
  bracket: z.union([z.enum(BRACKETS), z.literal("")]).default(""),
  notes: z.string().max(2000).default(""),
  commanders: z.array(commanderInput).max(3).default([]),
  list_url: z
    .string()
    .trim()
    .max(300)
    .default("")
    .transform(cleanDeckUrl)
    .refine((u) => u === "" || /^https:\/\/(www\.)?(moxfield\.com|archidekt\.com)\//i.test(u), "Deck links must be a Moxfield or Archidekt page"),
  precon: z.boolean().optional(),
  /** "" = automatic: the commander's faction, else the pie. Left out = unchanged. */
  symbol: z
    .string()
    .refine((v) => v === "" || isSymbol(v), "Unknown symbol")
    .optional(),
  /** New decks only: just built, rather than an older deck newly tracked. */
  brand_new: z.boolean().default(false),
});
export type DeckInput = z.input<typeof deckInputSchema>;

/** A deck with no nickname is called by its commander(s): "Tifa Lockhart", or "Pir + Toothy". */
export function defaultDeckName(cmds: { role: string; card_name?: string; typed_name?: string }[] = []) {
  return cmds
    .filter((c) => c.role !== "companion")
    .map((c) => (c.card_name || c.typed_name || "").trim())
    .filter(Boolean)
    .join(" + ");
}
const withDefaultName = <T extends DeckInput>(input: T): T =>
  input.name?.trim() ? input : { ...input, name: defaultDeckName(input.commanders) };

export function commanderStatusFor(cmds: Pick<DeckCommander, "role" | "scryfall_oracle_id">[]): CommanderStatus {
  const main = cmds.filter((c) => c.role !== "companion");
  if (main.length === 0) return "unresolved";
  return main.every((c) => c.scryfall_oracle_id) ? "resolved" : "unresolved";
}

function normalizeCommanders(deckId: string, cmds: z.infer<typeof commanderInput>[]): DeckCommander[] {
  const main = cmds.filter((c) => c.role !== "companion" && (c.card_name || c.typed_name));
  const companion = cmds.find((c) => c.role === "companion" && (c.card_name || c.typed_name));
  if (main.length > 2) throw new AppError("A deck has at most two commanders");
  const out: DeckCommander[] = main.map((c, i) => ({
    deck_id: deckId,
    slot: i + 1,
    role: i === 0 ? "commander" : "partner",
    scryfall_oracle_id: c.scryfall_oracle_id,
    card_name: c.scryfall_oracle_id ? c.card_name : "",
    typed_name: c.typed_name || c.card_name,
    scryfall_id: c.scryfall_oracle_id ? c.scryfall_id : "",
    image: c.scryfall_oracle_id ? c.image : "",
  }));
  if (companion) {
    out.push({
      deck_id: deckId,
      slot: 3,
      role: "companion",
      scryfall_oracle_id: companion.scryfall_oracle_id,
      card_name: companion.scryfall_oracle_id ? companion.card_name : "",
      typed_name: companion.typed_name || companion.card_name,
      scryfall_id: companion.scryfall_oracle_id ? companion.scryfall_id : "",
      image: companion.scryfall_oracle_id ? companion.image : "",
    });
  }
  return out;
}

/** A player can have decks with the same name (a red and a blue "Iron Man"), but not in the same colours. */
async function assertUniqueDeckName(owner: string, name: string, colors: string, exceptId?: string) {
  const clash = (await listDecks({ owner, includeInactive: true })).find(
    (d) =>
      d.deck_id !== exceptId &&
      d.name.trim().toLowerCase() === name.trim().toLowerCase() &&
      normalizeColors(d.colors) === normalizeColors(colors),
  );
  if (clash) throw new AppError(`That player already has a ${clash.colors} deck called ${clash.name}`);
}

async function replaceCommanders(deckId: string, cmds: DeckCommander[]) {
  const store = getStore();
  const old = (await store.getRows("DeckCommanders")).filter((r) => r.data.deck_id === deckId).map((r) => r.index);
  const { changes, extra } = rowsInPlace("DeckCommanders", old, cmds.map(serialize.deckCommander));
  if (changes.length) await store.writeRows(changes);
  await store.appendRows("DeckCommanders", extra);
  invalidate("DeckCommanders");
}

export async function createDeck(input: DeckInput, actor: Player, opts: { trusted?: boolean } = {}): Promise<Deck> {
  const parsed = deckInputSchema.safeParse(withDefaultName(input));
  if (!parsed.success) throw new AppError(parsed.error.issues.map((i) => i.message).join("; "));
  const d = parsed.data;
  const owner = await getPlayer(d.owner_player_id);
  if (!owner) throw new AppError("Unknown owner");
  if (!opts.trusted && !canAddDeckFor(actor, owner)) throw new AppError("You can only add your own decks");
  await assertUniqueDeckName(d.owner_player_id, d.name, d.colors);
  const deck_id = newId("d");
  const cmds = normalizeCommanders(deck_id, d.commanders);
  const deck: Deck = {
    deck_id,
    owner_player_id: d.owner_player_id,
    name: d.name.trim(),
    colors: normalizeColors(d.colors),
    bracket: d.bracket,
    notes: d.notes.trim(),
    commander_status: commanderStatusFor(cmds),
    active: true,
    list_url: d.list_url,
    precon: !!d.precon,
    ...(d.symbol ? { symbol: d.symbol } : {}),
  };
  const store = getStore();
  await store.appendRows("Decks", [serialize.deck(deck)]);
  await store.appendRows("DeckCommanders", cmds.map(serialize.deckCommander));
  invalidate("Decks", "DeckCommanders");
  await audit(actor, "deck", deck_id, "create", undefined, { ...deck, commanders: cmds });
  await addDeckChanges([
    change(deck_id, "created", d.brand_new ? "Brand new deck, added to the tracker" : "Added to the tracker", "", d.brand_new ? "new" : "existing", actor),
  ]);
  return deck;
}

export interface BulkDeckItem extends Pick<DeckInput, "name" | "colors" | "list_url" | "commanders"> {}
export const MAX_BULK_DECKS = 60;

/**
 * Add many decks for one player at once (the "Add several decks" page). Each
 * sheet tab is written once however many decks there are. A deck with a problem
 * is left out and reported, and the rest are still added. Archidekt decks also
 * get their list, card art and bracket, if Archidekt answers.
 */
export const createDecks = (ownerId: string, items: BulkDeckItem[], actor: Player, readList: (id: string) => Promise<ArchidektDeck> = fetchArchidekt) =>
  oneAtATime(`decks-${ownerId}`, () => saveNewDecks(ownerId, items, actor, readList));

async function saveNewDecks(
  ownerId: string,
  items: BulkDeckItem[],
  actor: Player,
  readList: (id: string) => Promise<ArchidektDeck>,
): Promise<({ ok: true; deck: Deck } | { ok: false; error: string })[]> {
  if (items.length > MAX_BULK_DECKS) throw new AppError(`Add up to ${MAX_BULK_DECKS} decks at a time`);
  const owner = await getPlayer(ownerId);
  if (!owner) throw new AppError("Unknown owner");
  if (!canAddDeckFor(actor, owner)) throw new AppError("You can only add your own decks");
  const nameKey = (name: string, colors: string) => `${name.trim().toLowerCase()}|${normalizeColors(colors)}`;
  const store = getStore();
  // Read fresh, so a deck added a moment ago on another phone isn't added twice.
  const taken = new Set(
    (await store.getRows("Decks")).map((r) => parse.deck(r.data)).filter((d) => d.owner_player_id === ownerId).map((d) => nameKey(d.name, d.colors)),
  );

  const added: { deck: Deck; cmds: DeckCommander[] }[] = [];
  const results = items.map((item): { ok: true; deck: Deck } | { ok: false; error: string } => {
    const parsed = deckInputSchema.safeParse(withDefaultName({ ...item, owner_player_id: ownerId }));
    if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") };
    const d = parsed.data;
    const key = nameKey(d.name, d.colors);
    if (taken.has(key)) return { ok: false, error: `There's already a deck called ${d.name} in those colors. Give this one a nickname.` };
    const deck_id = newId("d");
    let cmds: DeckCommander[];
    try {
      cmds = normalizeCommanders(deck_id, d.commanders);
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: e.message };
      throw e;
    }
    taken.add(key);
    const deck: Deck = {
      deck_id,
      owner_player_id: ownerId,
      name: d.name,
      colors: normalizeColors(d.colors),
      bracket: d.bracket,
      notes: d.notes.trim(),
      commander_status: commanderStatusFor(cmds),
      active: true,
      list_url: d.list_url,
      precon: !!d.precon,
    };
    added.push({ deck, cmds });
    return { ok: true, deck };
  });
  if (added.length === 0) return results;

  // Archidekt lists, a few at a time. One that can't be read just has no saved list yet.
  const lists: DeckList[] = [];
  const queue = added.filter((a) => archidektId(a.deck.list_url));
  const worker = async () => {
    for (let a = queue.shift(); a; a = queue.shift()) {
      try {
        const remote = await readList(archidektId(a.deck.list_url)!);
        for (const c of a.cmds) remote.cards.delete(c.card_name);
        if ((BRACKETS as readonly string[]).includes(remote.bracket)) a.deck.bracket = remote.bracket;
        const art = cleanPrints(remote.prints);
        if (Object.keys(art).length) a.deck.card_art = art;
        lists.push({
          deck_id: a.deck.deck_id,
          source: "archidekt",
          fetched_at: new Date().toISOString(),
          source_updated: remote.updatedAt,
          cards: listToText(remote.cards),
          maybe: listToText(remote.maybe),
        });
      } catch {}
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  const listed = new Map(lists.map((l) => [l.deck_id, cardTotal(parseListText(l.cards))]));
  const changes = added.flatMap(({ deck }) => {
    const n = listed.get(deck.deck_id);
    return [
      change(deck.deck_id, "created", "Added to the tracker", "", "existing", actor),
      ...(n === undefined ? [] : [change(deck.deck_id, "list", `Decklist first saved (${n} cards)`, "", String(n), actor)]),
    ];
  });
  await Promise.all([
    store.appendRows("Decks", added.map((a) => serialize.deck(a.deck))),
    store.appendRows("DeckCommanders", added.flatMap((a) => a.cmds.map(serialize.deckCommander))),
  ]);
  await Promise.all([
    addDeckChanges(changes),
    lists.length ? store.appendRows("DeckLists", lists.map(serialize.deckList)) : undefined,
    auditMany(actor, added.map((a) => ({ entity: "deck", entityId: a.deck.deck_id, action: "create", after: { ...a.deck, card_art: undefined, commanders: a.cmds } }))),
  ]);
  return results;
}

/** Set the art of several decks' commanders at once (the step after adding decks in bulk). */
export async function setCommanderArt(picks: { deck_id: string; slot: number; scryfall_id: string; image: string }[], actor: Player): Promise<void> {
  if (picks.length > MAX_BULK_DECKS * 2) throw new AppError("That's too many at once");
  const decks = new Map((await listDecks({ includeInactive: true })).map((d) => [d.deck_id, d]));
  const players = new Map((await listPlayers({ includeInactive: true })).map((p) => [p.player_id, p]));
  const store = getStore();
  const cmdRows = await store.getRows("DeckCommanders");
  const updates = picks.map((p) => {
    const deck = decks.get(p.deck_id);
    const row = cmdRows.find((r) => r.data.deck_id === p.deck_id && parse.deckCommander(r.data).slot === p.slot);
    if (!deck || !row) throw new AppError("Deck not found");
    const owner = players.get(deck.owner_player_id);
    if (!owner || !canAddDeckFor(actor, owner)) throw new AppError("You can only edit your own decks");
    const art = commanderInput.pick({ scryfall_id: true, image: true }).safeParse(p);
    if (!art.success) throw new AppError(art.error.issues[0].message);
    return { index: row.index, before: parse.deckCommander(row.data), art: art.data };
  });
  await store.writeRows(updates.map((u) => ({ tab: "DeckCommanders" as const, index: u.index, row: serialize.deckCommander({ ...u.before, ...u.art }) })));
}

export async function updateDeck(id: string, input: DeckInput & { active?: boolean }, actor: Player): Promise<Deck> {
  const parsed = deckInputSchema.safeParse(withDefaultName(input));
  if (!parsed.success) throw new AppError(parsed.error.issues.map((i) => i.message).join("; "));
  const d = parsed.data;
  const store = getStore();
  const row = (await store.getRows("Decks")).find((r) => r.data.deck_id === id);
  if (!row) throw new AppError("Deck not found");
  const before = parse.deck(row.data);
  if (!canEditDeck(actor, before) || !canEditDeck(actor, d)) throw new AppError("You can only edit your own decks");
  await assertUniqueDeckName(d.owner_player_id, d.name, d.colors, id);
  const cmds = normalizeCommanders(id, d.commanders);
  const next: Deck = {
    ...before,
    owner_player_id: d.owner_player_id,
    name: d.name.trim(),
    colors: normalizeColors(d.colors),
    bracket: d.bracket,
    notes: d.notes.trim(),
    commander_status: commanderStatusFor(cmds),
    active: input.active ?? before.active,
    list_url: d.list_url,
    precon: d.precon ?? before.precon,
    symbol: d.symbol ?? before.symbol,
  };
  const beforeCmds = await listDeckCommanders(id);
  await store.updateRow("Decks", row.index, serialize.deck(next));
  await replaceCommanders(id, cmds);
  invalidate("Decks", "DeckCommanders");
  await audit(actor, "deck", id, "update", { ...before, commanders: beforeCmds }, { ...next, commanders: cmds });
  await addDeckChanges(changesBetween(before, next, beforeCmds, cmds, actor));
  return next;
}

// ---------------------------------------------------------------------------
// Players and lookups (admin)

export async function upsertPlayer(
  input: { player_id?: string; display_name: string; email: string; role: Player["role"]; active: boolean },
  actor: Player,
): Promise<Player> {
  if (!canManagePlayers(actor)) throw new AppError("Only admins can manage players");
  const name = input.display_name.trim();
  if (!name) throw new AppError("Name is required");
  const email = input.email.trim().toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+$/.test(email)) throw new AppError("That email doesn't look right");
  const store = getStore();
  const all = await store.getRows("Players");
  const players = all.map((r) => parse.player(r.data));
  if (email && players.some((p) => p.email === email && p.player_id !== input.player_id)) {
    throw new AppError("Another player already uses that email");
  }
  assertDistinctName(players, name, input.player_id);
  if (input.player_id) {
    const row = all.find((r) => r.data.player_id === input.player_id);
    if (!row) throw new AppError("Player not found");
    const before = parse.player(row.data);
    if (before.player_id === actor.player_id && (input.role !== "admin" || !input.active)) {
      throw new AppError("You can't remove your own admin access");
    }
    const next: Player = { ...before, display_name: name, email, role: input.role, active: input.active };
    await store.updateRow("Players", row.index, serialize.player(next));
    invalidate("Players");
    await audit(actor, "player", next.player_id, "update", before, next);
    return next;
  }
  let id = slugify(name);
  const taken = new Set([...players.map((p) => p.player_id), GUEST_PLAYER_ID.toLowerCase()]);
  for (let i = 2; taken.has(id); i++) id = `${slugify(name)}-${i}`;
  const p: Player = { player_id: id, display_name: name, email, role: input.role, active: input.active, avatar: "", avatar_crop: "" };
  await store.appendRows("Players", [serialize.player(p)]);
  invalidate("Players");
  await audit(actor, "player", id, "create", undefined, p);
  return p;
}

/**
 * Any signed-in player can add a new player while logging a game (a newcomer
 * to the group). They get no email, so they can't sign in until an admin adds one.
 */
export interface CommanderLink {
  slot: number;
  scryfall_oracle_id: string;
  card_name: string;
  scryfall_id: string;
  image: string;
  /** The card's colour identity, e.g. "WB". */
  identity: string;
}

/**
 * Link some of a deck's typed commanders to Scryfall cards (the queue's bulk
 * linking). Other slots are kept. Once every commander is linked, the deck's
 * colours become their combined colour identity.
 */
export async function linkDeckCommanders(deckId: string, links: CommanderLink[], actor: Player): Promise<Deck> {
  const deck = await getDeck(deckId);
  if (!deck) throw new AppError("Deck not found");
  const cmds = await listDeckCommanders(deckId);
  const bySlot = new Map(links.map((l) => [l.slot, l]));
  const next = cmds.map((c) => {
    const l = bySlot.get(c.slot);
    return l
      ? { role: c.role, typed_name: c.typed_name, scryfall_oracle_id: l.scryfall_oracle_id, card_name: l.card_name, scryfall_id: l.scryfall_id, image: l.image }
      : { role: c.role, typed_name: c.typed_name, scryfall_oracle_id: c.scryfall_oracle_id, card_name: c.card_name, scryfall_id: c.scryfall_id, image: c.image };
  });
  const main = cmds.filter((c) => c.role !== "companion");
  const allNew = main.length > 0 && main.every((c) => bySlot.has(c.slot));
  const colors = allNew ? normalizeColors(main.map((c) => bySlot.get(c.slot)!.identity).join("")) || "C" : deck.colors;
  return updateDeck(deckId, { owner_player_id: deck.owner_player_id, name: deck.name, colors, bracket: deck.bracket as DeckInput["bracket"], notes: deck.notes, list_url: deck.list_url, commanders: next }, actor);
}

/**
 * Delete a deck that was never played (a test, a typo, a duplicate). A deck
 * with games can't be deleted, since that would change past games: retire it.
 */
export async function deleteDeck(id: string, actor: Player) {
  const deck = await getDeck(id);
  if (!deck) throw new AppError("Deck not found");
  if (!canEditDeck(actor, deck)) throw new AppError("You can only delete your own decks");
  const store = getStore();
  const seats = (await store.getRows("GameSeats")).filter((r) => r.data.deck_id === id).length;
  if (seats > 0)
    throw new AppError(`${deck.name} has been played in ${seats} game${seats === 1 ? "" : "s"}, so it can't be deleted. Untick Active to retire it instead.`);
  const cmds = await listDeckCommanders(id);
  const deckRow = (await store.getRows("Decks")).find((r) => r.data.deck_id === id)!;
  await store.deleteRows("Decks", [deckRow.index]);
  await replaceCommanders(id, []);
  for (const tab of ["DeckChanges", "DeckLists"] as const) {
    const rows = (await store.getRows(tab)).filter((r) => r.data.deck_id === id).map((r) => r.index);
    if (rows.length) await store.deleteRows(tab, rows);
  }
  invalidate("Decks", "DeckCommanders", "DeckChanges");
  await audit(actor, "deck", id, "delete", { ...deck, commanders: cmds }, undefined);
}

// ---------------------------------------------------------------------------
// Deck history

/** Today as an ISO date in the server's time zone. */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function change(deckId: string, kind: DeckChange["kind"], summary: string, before: string, after: string, actor: Player, date = todayIso(), details = ""): DeckChange {
  return { change_id: newId("c"), deck_id: deckId, date, kind, summary, before, after, by: actor.player_id, created_at: new Date().toISOString(), details };
}

async function addDeckChanges(changes: DeckChange[]) {
  if (changes.length === 0) return;
  await getStore().appendRows("DeckChanges", changes.map(serialize.deckChange));
  invalidate("DeckChanges");
}

const commanderLabel = (cmds: Pick<DeckCommander, "role" | "card_name" | "typed_name">[]) => defaultDeckName(cmds);

/** What a deck edit changed that belongs in its history: bracket, commanders. */
export function changesBetween(before: Deck, after: Deck, beforeCmds: DeckCommander[], afterCmds: DeckCommander[], actor: Player): DeckChange[] {
  const out: DeckChange[] = [];
  const id = after.deck_id;
  if (before.bracket !== after.bracket)
    out.push(change(id, "bracket", `Bracket ${before.bracket || "not set"} → ${after.bracket || "not set"}`, before.bracket, after.bracket, actor));
  // Linking a typed name to its card isn't a change of commander; a different card is.
  const key = (cmds: DeckCommander[]) =>
    cmds
      .filter((c) => c.role !== "companion")
      .map((c) => (c.card_name || c.typed_name).toLowerCase())
      .sort()
      .join("|");
  const typedKey = (cmds: DeckCommander[]) =>
    cmds
      .filter((c) => c.role !== "companion")
      .map((c) => c.typed_name.toLowerCase())
      .sort()
      .join("|");
  const wasLinking = beforeCmds.some((c) => c.role !== "companion" && !c.scryfall_oracle_id) && typedKey(beforeCmds) === typedKey(afterCmds);
  if (key(beforeCmds) !== key(afterCmds) && !wasLinking) {
    const b = commanderLabel(beforeCmds);
    const a = commanderLabel(afterCmds);
    out.push(change(id, "commander", `Commander ${b || "none"} → ${a || "none"}`, b, a, actor));
  }
  return out;
}

export async function listDeckChanges(deckId: string): Promise<DeckChange[]> {
  return (await rows("DeckChanges"))
    .map((r) => parse.deckChange(r.data))
    .filter((c) => c.deck_id === deckId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
}

/** A note in a deck's history ("swapped in more ramp"), on a chosen day. */
export async function addDeckNote(deckId: string, input: { date: string; summary: string }, actor: Player) {
  const deck = await getDeck(deckId);
  if (!deck) throw new AppError("Deck not found");
  if (!canEditDeck(actor, deck)) throw new AppError("You can only edit your own decks");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new AppError("Pick a date");
  if (input.date > todayIso()) throw new AppError("That date hasn't happened yet");
  const summary = input.summary.trim().slice(0, 500);
  if (!summary) throw new AppError("Say what changed");
  await addDeckChanges([change(deckId, "note", summary, "", "", actor, input.date)]);
}

export async function deleteDeckChange(changeId: string, actor: Player) {
  const store = getStore();
  const row = (await store.getRows("DeckChanges")).find((r) => r.data.change_id === changeId);
  if (!row) throw new AppError("Already gone");
  const c = parse.deckChange(row.data);
  const deck = await getDeck(c.deck_id);
  if (!deck || !canEditDeck(actor, deck)) throw new AppError("You can only edit your own decks");
  await store.deleteRows("DeckChanges", [row.index]);
  invalidate("DeckChanges");
  await audit(actor, "deck-change", changeId, "delete", c, undefined);
}

/** The deck's most recently saved list (main deck and maybeboard), if any. */
export async function latestDeckList(deckId: string): Promise<DeckList | null> {
  const lists = (await rows("DeckLists").catch(() => [])).map((r) => parse.deckList(r.data)).filter((l) => l.deck_id === deckId);
  return lists.sort((a, b) => a.fetched_at.localeCompare(b.fetched_at)).at(-1) ?? null;
}

async function latestList(deckId: string): Promise<CardCounts | null> {
  const last = await latestDeckList(deckId);
  return last ? parseListText(last.cards) : null;
}

/**
 * Compare a deck's current list (from its Archidekt link, or pasted text) with
 * the last one saved, save it, and log what changed. Archidekt's bracket, if
 * set and different, becomes the deck's bracket.
 */
export async function syncDeckList(deckId: string, input: { pasted?: string }, actor: Player): Promise<{ summary: string }> {
  const deck = await getDeck(deckId);
  if (!deck) throw new AppError("Deck not found");
  if (!canEditDeck(actor, deck)) throw new AppError("You can only edit your own decks");
  let cards: CardCounts;
  let maybe: CardCounts = new Map();
  let source: DeckList["source"] = "paste";
  let sourceUpdated = "";
  let remoteBracket = "";
  let prints: Record<string, string> = {};
  if (input.pasted !== undefined) {
    ({ main: cards, maybe, prints } = parseDeckText(input.pasted));
    if (cards.size === 0) throw new AppError("Paste a decklist: one card per line, like “1 Sol Ring”");
  } else {
    const id = archidektId(deck.list_url);
    if (!id) throw new AppError("Only Archidekt lists can be checked automatically. Paste the list instead.");
    try {
      const a = await fetchArchidekt(id);
      cards = a.cards;
      maybe = a.maybe;
      prints = a.prints;
      sourceUpdated = a.updatedAt;
      remoteBracket = a.bracket;
    } catch (e) {
      throw new AppError((e as Error).message);
    }
    source = "archidekt";
  }
  // Commanders aren't part of the 99: a pasted export that lists them doesn't count them as added.
  const cmdNames = new Set((await listDeckCommanders(deckId)).map((c) => c.card_name).filter(Boolean));
  for (const n of cmdNames) cards.delete(n);
  const prev = await latestList(deckId);
  // The day it changed: Archidekt's last edit if it's known, else today.
  const date = sourceUpdated && /^\d{4}-\d{2}-\d{2}/.test(sourceUpdated) ? sourceUpdated.slice(0, 10) : todayIso();
  const logs: DeckChange[] = [];
  let summary: string;
  if (!prev) {
    summary = `Decklist saved (${cardTotal(cards)} cards); later changes will be compared with it.`;
    logs.push(change(deckId, "list", `Decklist first saved (${cardTotal(cards)} cards)`, "", String(cardTotal(cards)), actor, todayIso()));
  } else {
    const d = diffLists(prev, cards);
    const diff = describeDiff(d);
    summary = diff ? `Changes found: ${diff}` : "No changes since the last check.";
    if (diff) logs.push(change(deckId, "list", diff, String(cardTotal(prev)), String(cardTotal(cards)), actor, date > todayIso() ? todayIso() : date, JSON.stringify(d)));
  }
  // Save a new snapshot when the deck changed, or only the maybeboard did.
  const prevMaybe = (await latestDeckList(deckId))?.maybe ?? "";
  if (!prev || logs.length || listToText(maybe) !== prevMaybe)
    await getStore().appendRows("DeckLists", [
      serialize.deckList({ deck_id: deckId, source, fetched_at: new Date().toISOString(), source_updated: sourceUpdated, cards: listToText(cards), maybe: listToText(maybe) }),
    ]);
  await addDeckChanges(logs);
  if (Object.keys(prints).length) await mergeCardArt(deckId, prints, actor);
  if (remoteBracket && remoteBracket !== deck.bracket && (BRACKETS as readonly string[]).includes(remoteBracket)) {
    const cmds = await listDeckCommanders(deckId);
    await updateDeck(deckId, { ...deck, bracket: remoteBracket as DeckInput["bracket"], commanders: cmds }, actor);
    summary += ` Bracket updated to ${remoteBracket} from Archidekt.`;
  }
  return { summary };
}

/**
 * Partner decks: make the second commander the first (it's listed and
 * pictured first). A name like "Haldan/Pako" flips to "Pako/Haldan".
 */
export async function swapPartners(deckId: string, actor: Player): Promise<void> {
  const deck = await getDeck(deckId);
  if (!deck) throw new AppError("Deck not found");
  if (!canEditDeck(actor, deck)) throw new AppError("You can only edit your own decks");
  const cmds = await listDeckCommanders(deckId);
  const first = cmds.find((c) => c.slot === 1);
  const second = cmds.find((c) => c.slot === 2);
  if (!first || !second) throw new AppError("This deck has only one commander");
  const next = cmds.map((c) =>
    c === first ? { ...second, slot: 1, role: "commander" as const } : c === second ? { ...first, slot: 2, role: "partner" as const } : c,
  );
  await replaceCommanders(deckId, next.sort((a, b) => a.slot - b.slot));
  // Flip a two-part name whose parts follow the commanders' order.
  const word = (c: DeckCommander) => (c.card_name || c.typed_name).split(/[ ,]/)[0].toLowerCase();
  const m = deck.name.match(/^(.+?)(\s*(?:\/|\+|&| and )\s*)(.+)$/i);
  if (m && m[1].toLowerCase().startsWith(word(first)) && m[3].toLowerCase().startsWith(word(second))) {
    const store = getStore();
    const row = (await store.getRows("Decks")).find((r) => r.data.deck_id === deckId);
    if (row) {
      await store.updateRow("Decks", row.index, serialize.deck({ ...deck, name: `${m[3]}${m[2]}${m[1]}` }));
      invalidate("Decks");
    }
  }
  await audit(actor, "deck", deckId, "swap partners", { first: first.card_name || first.typed_name }, { first: second.card_name || second.typed_name });
}

/** Frame the commander art in wide crops (deck banner, game tiles): 0 = top, 100 = bottom. Owner or admin. */
export async function setDeckArtPosition(deckId: string, y: number, actor: Player): Promise<void> {
  const deck = await getDeck(deckId);
  if (!deck) throw new AppError("Deck not found");
  if (!canEditDeck(actor, deck)) throw new AppError("You can only edit your own decks");
  const store = getStore();
  const row = (await store.getRows("Decks")).find((r) => r.data.deck_id === deckId);
  if (!row) throw new AppError("Deck not found");
  await store.updateRow("Decks", row.index, serialize.deck({ ...deck, art_y: Math.max(0, Math.min(100, Math.round(y))) }));
  invalidate("Decks");
}

/** Only real printings: a Scryfall card id, or "set/collector_number". */
const cleanPrints = (prints: Record<string, string>) =>
  Object.fromEntries(Object.entries(prints).filter(([n, p]) => n && n.length < 200 && /^([0-9a-f-]{36}|[a-z0-9]{2,6}\/[\w★-]+)$/i.test(p)));

/**
 * Save the printing (art) of some of a deck's cards: name → Scryfall card id or "set/collector_number".
 * New values win; cards not given keep theirs; "" goes back to the default art. Owner or admin.
 */
export async function mergeCardArt(deckId: string, prints: Record<string, string>, actor: Player): Promise<void> {
  const store = getStore();
  const row = (await store.getRows("Decks")).find((r) => r.data.deck_id === deckId);
  if (!row) throw new AppError("Deck not found");
  const deck = parse.deck(row.data);
  if (!canEditDeck(actor, deck)) throw new AppError("You can only edit your own decks");
  const clean = cleanPrints(prints);
  const next: Record<string, string> = { ...(deck.card_art ?? {}), ...clean };
  for (const [n, p] of Object.entries(prints)) if (p === "") delete next[n];
  if (JSON.stringify(next) === JSON.stringify(deck.card_art ?? {})) return;
  await store.updateRow("Decks", row.index, serialize.deck({ ...deck, card_art: next }));
  invalidate("Decks");
}

/** Set or clear a deck's Moxfield/Archidekt link (owner or admin). */
export async function setDeckListUrl(deckId: string, url: string, actor: Player): Promise<Deck> {
  const deck = await getDeck(deckId);
  if (!deck) throw new AppError("Deck not found");
  if (!canEditDeck(actor, deck)) throw new AppError("You can only edit your own decks");
  const cmds = await listDeckCommanders(deckId);
  return updateDeck(deckId, { ...deck, bracket: deck.bracket as DeckInput["bracket"], commanders: cmds, list_url: url }, actor);
}

/** A player picks their own profile picture (admins can set anyone's). Scryfall images only. */
export async function setPlayerAvatar(playerId: string, image: string, actor: Player, crop = ""): Promise<Player> {
  if (crop && !/^\d{1,3}(\.\d+)?,\d{1,3}(\.\d+)?,[1-4](\.\d+)?$/.test(crop)) throw new AppError("Bad picture position");
  if (actor.player_id !== playerId && !isAdmin(actor)) throw new AppError("You can only change your own picture");
  if (image && !image.startsWith("https://cards.scryfall.io/")) throw new AppError("Pictures must come from Scryfall");
  const store = getStore();
  const row = (await store.getRows("Players")).find((r) => r.data.player_id === playerId);
  if (!row) throw new AppError("Unknown player");
  const before = parse.player(row.data);
  const next = { ...before, avatar: image, avatar_crop: image ? crop : "" };
  await store.updateRow("Players", row.index, serialize.player(next));
  invalidate("Players");
  await audit(actor, "player", playerId, "avatar", { avatar: before.avatar, crop: before.avatar_crop }, { avatar: image, crop });
  return next;
}

/**
 * Names are how players are told apart on screen (behind the scenes each has a
 * unique id), so no two players, retired ones included, may share one.
 */
function assertDistinctName(players: Player[], name: string, exceptId?: string) {
  const same = players.find((p) => p.player_id !== exceptId && p.display_name.trim().toLowerCase() === name.trim().toLowerCase());
  if (same)
    throw new AppError(
      `There's already a${same.active ? "" : " retired"} player called ${same.display_name}. If this is someone else, add a last initial, like “${name} B.”`,
    );
}

export async function addPlayerQuick(displayName: string, actor: Player): Promise<Player> {
  const name = displayName.trim().replace(/\s+/g, " ");
  if (!name) throw new AppError("Type the new player's name");
  if (name.length > 40) throw new AppError("That name is too long");
  if (/^(random|guest)$/i.test(name)) throw new AppError("Use the Guest option for untracked players");
  const store = getStore();
  const players = (await store.getRows("Players")).map((r) => parse.player(r.data));
  const same = players.find((p) => p.display_name.toLowerCase() === name.toLowerCase());
  if (same) {
    throw new AppError(
      same.active
        ? `${same.display_name} is already a player: pick them from the list. If this is someone else, add a last initial, like “${name} B.”`
        : `${same.display_name} is a retired player: ask an admin to bring them back. If this is someone else, add a last initial, like “${name} B.”`,
    );
  }
  let id = slugify(name);
  const taken = new Set([...players.map((p) => p.player_id), GUEST_PLAYER_ID.toLowerCase()]);
  for (let i = 2; taken.has(id); i++) id = `${slugify(name)}-${i}`;
  const p: Player = { player_id: id, display_name: name, email: "", role: "player", active: true, avatar: "", avatar_crop: "" };
  await store.appendRows("Players", [serialize.player(p)]);
  invalidate("Players");
  await audit(actor, "player", id, "create", undefined, p);
  return p;
}

/**
 * Hand some guest seats to a real player (existing, or new by name). Each seat's
 * written deck ("Kefka - David" → "Kefka") becomes one of the player's decks,
 * reused if they already have one of that name, and those games move onto
 * their record. Admins can do this for any game; players for games they sat in.
 * A game the player already sat in is skipped.
 */
export async function assignGuestSeatList(
  input: { seats: { game_id: string; seat: number }[]; playerId?: string; newPlayerName?: string },
  actor: Player,
): Promise<{ playerId: string; deckIds: string[]; moved: number; skipped: string[] }> {
  if (input.seats.length === 0) throw new AppError("Tick at least one game");
  let player = input.playerId ? await getPlayer(input.playerId) : null;
  if (input.playerId && !player) throw new AppError("Unknown player");
  if (!player) {
    if (!input.newPlayerName?.trim()) throw new AppError("Pick a player or type a new player's name");
    player = await addPlayerQuick(input.newPlayerName, actor);
  }
  const owner = player;
  const deckFor = new Map<string, Deck>();
  const deckOf = async (written: string) => {
    const { colors } = splitDeckCell(written);
    const name = splitGuestName(written).deck;
    const key = `${name.toLowerCase()}|${normalizeColors(colors)}`;
    if (deckFor.has(key)) return deckFor.get(key)!;
    const theirs = (await listDecks({ owner: owner.player_id, includeInactive: true })).filter((d) => d.name.trim().toLowerCase() === name.toLowerCase());
    const deck =
      theirs.find((d) => !colors || normalizeColors(d.colors) === normalizeColors(colors)) ??
      // Unlinked; the commander gets linked later. Allowed here even for someone else's
      // player, since it only records what the guest seat already says.
      (await createDeck({ owner_player_id: owner.player_id, name, colors: colors || "C", commanders: [{ role: "commander", typed_name: name }] }, actor, { trusted: true }));
    deckFor.set(key, deck);
    return deck;
  };

  let moved = 0;
  const skipped: string[] = [];
  const store = getStore();
  const byGame = new Map<string, number[]>();
  for (const s of input.seats) byGame.set(s.game_id, [...(byGame.get(s.game_id) ?? []), s.seat]);
  for (const [id, seatNos] of byGame) {
    const game = await getGame(id);
    if (!game) continue;
    const label = `${game.date} game ${game.day_game_no}`;
    if (!canEditGame(actor, game)) {
      skipped.push(`${label}: only players in that game (or an admin) can change it`);
      continue;
    }
    if (game.seats.some((s) => s.player_id === owner.player_id)) {
      skipped.push(`${label}: ${owner.display_name} already sat in it`);
      continue;
    }
    // One player can't fill two seats of one game: take the first ticked guest seat.
    const seat = game.seats.find((s) => s.player_id === GUEST_PLAYER_ID && seatNos.includes(s.seat));
    if (!seat) continue;
    if (seatNos.length > 1) skipped.push(`${label}: two seats ticked for one player; only seat ${seat.seat} moved`);
    const deck = await deckOf(seat.guest_deck);
    const seats = game.seats.map((s) => (s === seat ? { ...s, player_id: owner.player_id, deck_id: deck.deck_id, guest_deck: "" } : s));
    const taken = await oneAtATime(id, async () => {
      const row = await findGameRow(id);
      const current = parse.game(row.data);
      if (current.rev !== game.rev) return true;
      await writeGame(row.index, id, { ...current, rev: current.rev + 1 }, seats.map(({ game_id, seat: n, player_id, deck_id, is_winner, guest_deck }) => ({ game_id, seat: n, player_id, deck_id, is_winner, guest_deck })));
      return false;
    });
    if (taken) {
      skipped.push(`${label}: someone else just changed it, so try it again`);
      continue;
    }
    await audit(actor, "game", id, "assign-guest", { seat: seat.seat, guest_deck: seat.guest_deck }, { seat: seat.seat, player_id: owner.player_id, deck_id: deck.deck_id });
    moved++;
  }
  return { playerId: owner.player_id, deckIds: [...new Set([...deckFor.values()].map((d) => d.deck_id))], moved, skipped };
}

/** The guest seats that played one guest deck, in the chosen games, to a player. */
export async function assignGuestSeats(
  input: { guestDeck: string; gameIds: string[]; playerId?: string; newPlayerName?: string },
  actor: Player,
): Promise<{ playerId: string; deckId: string; moved: number; skipped: string[] }> {
  const key = guestDeckKey(input.guestDeck);
  if (!key) throw new AppError("Which guest deck?");
  if (input.gameIds.length === 0) throw new AppError("Tick at least one game");
  const seats: { game_id: string; seat: number }[] = [];
  for (const id of input.gameIds) {
    const g = await getGame(id);
    const s = g?.seats.find((x) => x.player_id === GUEST_PLAYER_ID && guestDeckKey(x.guest_deck) === key);
    if (s) seats.push({ game_id: id, seat: s.seat });
  }
  const res = await assignGuestSeatList({ seats, playerId: input.playerId, newPlayerName: input.newPlayerName }, actor);
  return { playerId: res.playerId, deckId: res.deckIds[0] ?? "", moved: res.moved, skipped: res.skipped };
}

export async function upsertLookup(tab: "WinConditions" | "Rules", input: { id?: string; name: string }, actor: Player) {
  if (!canManageLookups(actor)) throw new AppError("Only admins can manage lookups");
  const name = input.name.trim();
  if (!name) throw new AppError("Name is required");
  const store = getStore();
  const all = await store.getRows(tab);
  if (input.id) {
    const row = all.find((r) => r.data.id === input.id);
    if (!row) throw new AppError("Not found");
    const next = { id: input.id, name };
    await store.updateRow(tab, row.index, next);
    invalidate(tab);
    await audit(actor, tab, input.id, "update", row.data, next);
    return next;
  }
  let id = slugify(name);
  const taken = new Set(all.map((r) => r.data.id));
  for (let i = 2; taken.has(id); i++) id = `${slugify(name)}-${i}`;
  const next = { id, name };
  await store.appendRows(tab, [next]);
  invalidate(tab);
  await audit(actor, tab, id, "create", undefined, next);
  return next;
}

export async function listAudit(limit = 200) {
  const all = await getStore().getRows("AuditLog");
  return all
    .map((r) => r.data)
    .reverse()
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Feedback: bug reports and feature requests

export async function listFeedback(): Promise<Feedback[]> {
  // A sheet set up before this tab existed has none until setup-sheet runs: show an empty list, not an error.
  const all = await rows("Feedback").catch(() => []);
  return all.map((r) => parse.feedback(r.data)).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Any signed-in player can send a bug report or a feature request. */
export async function addFeedback(input: { kind: string; title: string; details: string; page?: string }, actor: Player): Promise<Feedback> {
  const kind = input.kind === "feature" ? "feature" : input.kind === "bug" ? "bug" : null;
  if (!kind) throw new AppError("Is it a bug or a feature request?");
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new AppError("Give it a short title");
  const now = new Date().toISOString();
  const f: Feedback = {
    feedback_id: newId("f"),
    kind,
    title,
    details: input.details.trim().slice(0, 4000),
    page: (input.page ?? "").trim().slice(0, 300),
    status: "new",
    reply: "",
    submitted_by: actor.player_id,
    created_at: now,
    updated_at: now,
  };
  await getStore().appendRows("Feedback", [serialize.feedback(f)]);
  await audit(actor, "feedback", f.feedback_id, "create", undefined, f);
  return f;
}

/** Admin: set the status and the reply everyone sees. */
export async function updateFeedback(id: string, input: { status: string; reply: string }, actor: Player) {
  if (!isAdmin(actor)) throw new AppError("Only admins can change feedback");
  const store = getStore();
  const row = (await store.getRows("Feedback")).find((r) => r.data.feedback_id === id);
  if (!row) throw new AppError("Feedback not found");
  const before = parse.feedback(row.data);
  if (!(FEEDBACK_STATUSES as readonly string[]).includes(input.status)) throw new AppError("Unknown status");
  const after: Feedback = { ...before, status: input.status as FeedbackStatus, reply: input.reply.trim().slice(0, 2000), updated_at: new Date().toISOString() };
  await store.updateRow("Feedback", row.index, serialize.feedback(after));
  await audit(actor, "feedback", id, "update", before, after);
}

/** The sender (while it's still new) or an admin can delete it. */
export async function deleteFeedback(id: string, actor: Player) {
  const store = getStore();
  const row = (await store.getRows("Feedback")).find((r) => r.data.feedback_id === id);
  if (!row) throw new AppError("Already gone");
  const f = parse.feedback(row.data);
  if (!isAdmin(actor) && !(f.submitted_by === actor.player_id && f.status === "new"))
    throw new AppError("You can only delete your own reports, before an admin has looked at them");
  await store.deleteRows("Feedback", [row.index]);
  await audit(actor, "feedback", id, "delete", f, undefined);
}

// ---------------------------------------------------------------------------
// Invite links

const INVITE_DAYS = 14;

/** player_id of the shared link anyone in the group can use (they pick their name, an admin approves). */
export const GROUP_INVITE = "*";
const GROUP_INVITE_DAYS = 60;

/** Open invites (unused, not expired), player links and the shared link. */
export async function openInvites(): Promise<Invite[]> {
  const now = new Date().toISOString();
  const all = await rows("Invites").catch(() => []);
  return all.map((r) => parse.invite(r.data)).filter((i) => !i.used_at && i.expires_at > now);
}

/** Admin: a new shared link (the old one stops working). */
export async function createGroupInvite(actor: Player): Promise<Invite> {
  if (!canManagePlayers(actor)) throw new AppError("Only admins can invite players");
  await cancelInvites(GROUP_INVITE, actor, { quiet: true });
  const now = new Date();
  const inv: Invite = {
    token: randomBytes(12).toString("base64url"),
    player_id: GROUP_INVITE,
    created_by: actor.player_id,
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + GROUP_INVITE_DAYS * 86_400_000).toISOString(),
    used_at: "",
    used_email: "",
  };
  await getStore().appendRows("Invites", [serialize.invite(inv)]);
  await audit(actor, "invite", GROUP_INVITE, "create", undefined, { expires_at: inv.expires_at });
  return inv;
}

/** Is this an open shared link? */
export async function groupInviteOk(token: string): Promise<boolean> {
  const now = new Date().toISOString();
  return (await openInvites()).some((i) => i.token === token && i.player_id === GROUP_INVITE && i.expires_at > now);
}

/** Players someone can say they are on the shared link: active, not signed in yet. */
export async function unclaimedPlayers(): Promise<Player[]> {
  return (await listPlayers()).filter((p) => !p.email && p.player_id !== GUEST_PLAYER_ID).sort((a, b) => a.display_name.localeCompare(b.display_name));
}

/** Waiting join requests, oldest first. */
export async function listJoinRequests(): Promise<JoinRequest[]> {
  const all = await rows("JoinRequests").catch(() => []);
  return all.map((r) => parse.joinRequest(r.data)).filter((j) => j.status === "pending");
}

/**
 * At sign-in through the shared link: remember who they say they are for an
 * admin to approve. One waiting request per Google account (a new one replaces it).
 */
export async function requestJoin(
  token: string,
  email: string,
  googleName: string,
  choice: { player_id?: string; new_name?: string },
): Promise<JoinRequest> {
  if (!(await groupInviteOk(token))) throw new AppError("This invite link has expired. Ask for a new one.");
  const e = email.trim().toLowerCase();
  let playerId = (choice.player_id ?? "").trim();
  const newName = (choice.new_name ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (playerId) {
    if (!(await unclaimedPlayers()).some((p) => p.player_id === playerId)) throw new AppError("That player has already signed in. Pick another name.");
  } else if (!newName) throw new AppError("Pick your name, or type it if you're not on the list.");
  else playerId = "";
  const store = getStore();
  const rows = await store.getRows("JoinRequests");
  const old = rows.filter((r) => r.data.email === e && r.data.status === "pending").map((r) => r.index);
  if (old.length) await store.deleteRows("JoinRequests", old);
  const req: JoinRequest = {
    request_id: `j_${randomBytes(6).toString("hex")}`,
    email: e,
    google_name: googleName.slice(0, 80),
    player_id: playerId,
    new_name: playerId ? "" : newName,
    status: "pending",
    created_at: new Date().toISOString(),
    decided_by: "",
    decided_at: "",
  };
  await store.appendRows("JoinRequests", [serialize.joinRequest(req)]);
  return req;
}

/**
 * Admin: approve (the Google account becomes that player, or a new player is
 * added) or turn down a join request. `playerId` can correct who they are.
 */
export async function decideJoinRequest(id: string, approve: boolean, actor: Player, playerId?: string): Promise<Player | null> {
  if (!canManagePlayers(actor)) throw new AppError("Only admins can approve players");
  const store = getStore();
  const row = (await store.getRows("JoinRequests")).find((r) => r.data.request_id === id);
  if (!row) throw new AppError("That request is gone");
  const req = parse.joinRequest(row.data);
  if (req.status !== "pending") throw new AppError("That request was already handled");
  let player: Player | null = null;
  if (approve) {
    const target = playerId ?? req.player_id;
    if (target) {
      const p = await getPlayer(target);
      if (!p) throw new AppError("Player not found");
      if (p.email && p.email !== req.email) throw new AppError(`${p.display_name} already signs in with another Google account`);
      player = await upsertPlayer({ player_id: p.player_id, display_name: p.display_name, email: req.email, role: p.role, active: true }, actor);
    } else {
      player = await upsertPlayer({ display_name: req.new_name, email: req.email, role: "player", active: true }, actor);
    }
  }
  const next: JoinRequest = { ...req, status: approve ? "approved" : "denied", decided_by: actor.player_id, decided_at: new Date().toISOString(), player_id: player?.player_id ?? req.player_id };
  await store.updateRow("JoinRequests", row.index, serialize.joinRequest(next));
  await audit(actor, "join", req.email, approve ? "approve" : "deny", req, next);
  return player;
}

/**
 * Admin: a fresh one-time link for a player. Any earlier open link for them
 * stops working. Whoever opens it and signs in with Google becomes that player.
 */
export async function createInvite(playerId: string, actor: Player): Promise<Invite> {
  if (!canManagePlayers(actor)) throw new AppError("Only admins can invite players");
  const player = await getPlayer(playerId);
  if (!player) throw new AppError("Player not found");
  if (!player.active) throw new AppError(`${player.display_name} is retired: tick Active first`);
  await cancelInvites(playerId, actor, { quiet: true });
  const now = new Date();
  const inv: Invite = {
    token: randomBytes(18).toString("base64url"),
    player_id: playerId,
    created_by: actor.player_id,
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString(),
    used_at: "",
    used_email: "",
  };
  await getStore().appendRows("Invites", [serialize.invite(inv)]);
  await audit(actor, "invite", playerId, "create", undefined, { player_id: playerId, expires_at: inv.expires_at });
  return inv;
}

/** Admin: stop a player's open links working. */
export async function cancelInvites(playerId: string, actor: Player, opts: { quiet?: boolean } = {}) {
  if (!canManagePlayers(actor)) throw new AppError("Only admins can invite players");
  const store = getStore();
  const rows = (await store.getRows("Invites").catch(() => [])).filter((r) => r.data.player_id === playerId && !r.data.used_at);
  if (rows.length) await store.deleteRows("Invites", rows.map((r) => r.index));
  if (!opts.quiet && rows.length) await audit(actor, "invite", playerId, "cancel", undefined, undefined);
}

/** The player an open link is for, or why it can't be used. */
export async function inviteInfo(token: string): Promise<{ player: Player } | { error: string }> {
  const row = (await rows("Invites").catch(() => [])).find((r) => r.data.token === token && token);
  if (!row) return { error: "This invite link isn't valid. Ask for a new one." };
  const inv = parse.invite(row.data);
  if (inv.used_at) return { error: "This invite link has already been used. Ask for a new one if that wasn't you." };
  if (inv.expires_at <= new Date().toISOString()) return { error: "This invite link has expired. Ask for a new one." };
  const player = await getPlayer(inv.player_id);
  if (!player || !player.active) return { error: "This invite link isn't valid any more. Ask for a new one." };
  return { player };
}

/**
 * At sign-in: attach this Google email to the invite's player and use up the
 * link. Refused if the email already belongs to another player.
 */
export async function claimInvite(token: string, email: string): Promise<Player> {
  const e = email.trim().toLowerCase();
  const info = await inviteInfo(token);
  if ("error" in info) throw new AppError(info.error);
  const store = getStore();
  const players = await store.getRows("Players");
  const other = players.map((r) => parse.player(r.data)).find((p) => p.email === e && p.player_id !== info.player.player_id);
  if (other) throw new AppError(`That Google account is already ${other.display_name}'s.`);
  const prow = players.find((r) => r.data.player_id === info.player.player_id)!;
  const before = parse.player(prow.data);
  const after: Player = { ...before, email: e };
  await store.updateRow("Players", prow.index, serialize.player(after));
  invalidate("Players");
  const irow = (await store.getRows("Invites")).find((r) => r.data.token === token)!;
  await store.updateRow("Invites", irow.index, serialize.invite({ ...parse.invite(irow.data), used_at: new Date().toISOString(), used_email: e }));
  await audit(after.display_name, "invite", after.player_id, "claim", { email: before.email }, { email: e });
  return after;
}

// ---------------------------------------------------------------------------
// Borrowed decks

/**
 * Admin: the ticked games were played with another player's deck. Their seats
 * move onto that owner's deck (the pilot stays the same). With no deck to move
 * onto, the borrower's deck itself is handed to the owner (renamed without the
 * "(Owner)" part). A deck left with no games is deleted.
 */
export async function moveBorrowedGames(
  input: { fromDeckId: string; ownerId: string; intoDeckId?: string; gameIds: string[] },
  actor: Player,
): Promise<{ moved: number; into: Deck; deletedFrom: boolean }> {
  if (!isAdmin(actor)) throw new AppError("Only admins can move borrowed games");
  if (input.gameIds.length === 0) throw new AppError("Tick at least one game");
  const from = await getDeck(input.fromDeckId);
  if (!from) throw new AppError("Deck not found");
  const owner = await getPlayer(input.ownerId);
  if (!owner) throw new AppError("Unknown owner");
  const store = getStore();
  const seatRows = (await store.getRows("GameSeats")).filter((r) => r.data.deck_id === from.deck_id);
  const ticked = seatRows.filter((r) => input.gameIds.includes(r.data.game_id));
  if (ticked.length === 0) throw new AppError("Those games aren't on that deck any more");

  let into = input.intoDeckId ? await getDeck(input.intoDeckId) : null;
  if (input.intoDeckId && (!into || into.owner_player_id !== owner.player_id)) throw new AppError("That deck isn't theirs");
  if (!into && ticked.length === seatRows.length) {
    // Every game moves and the owner has no copy: the deck itself is theirs.
    const row = (await store.getRows("Decks")).find((r) => r.data.deck_id === from.deck_id)!;
    const name = splitOwnerSuffix(from.name).base;
    const after: Deck = { ...from, owner_player_id: owner.player_id, name };
    await store.updateRow("Decks", row.index, serialize.deck(after));
    invalidate("Decks");
    await audit(actor, "deck", from.deck_id, "borrowed-owner", from, after);
    return { moved: ticked.length, into: after, deletedFrom: false };
  }
  if (!into) {
    const cmds = await listDeckCommanders(from.deck_id);
    into = await createDeck(
      {
        owner_player_id: owner.player_id,
        name: splitOwnerSuffix(from.name).base,
        colors: from.colors,
        commanders: cmds.map((c) => ({ role: c.role, scryfall_oracle_id: c.scryfall_oracle_id, card_name: c.card_name, typed_name: c.typed_name, scryfall_id: c.scryfall_id, image: c.image })),
      },
      actor,
      { trusted: true },
    );
  }
  // Read again: adding the deck took a moment, and a seat may have changed since.
  const targetId = into.deck_id;
  const still = (await store.getRows("GameSeats")).filter((r) => r.data.deck_id === from.deck_id && input.gameIds.includes(r.data.game_id));
  await store.writeRows(still.map((r) => ({ tab: "GameSeats" as const, index: r.index, row: serialize.seat({ ...parse.seat(r.data), deck_id: targetId }) })));
  await audit(actor, "deck", from.deck_id, "borrowed-move", { deck_id: from.deck_id, games: input.gameIds }, { deck_id: into.deck_id });
  let deletedFrom = false;
  if (ticked.length === seatRows.length) {
    await deleteDeck(from.deck_id, actor);
    deletedFrom = true;
  }
  return { moved: ticked.length, into, deletedFrom };
}

// ---------------------------------------------------------------------------
// Comments on games and decks: top-level posts and replies, like a forum thread.

const MAX_COMMENT = 2000;

export async function listComments(type: CommentTarget, targetId: string): Promise<Comment[]> {
  const all = await rows("Comments").catch(() => []);
  return all
    .map((r) => parse.comment(r.data))
    .filter((c) => c.target_type === type && c.target_id === targetId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Who can hide comments here: admins anywhere, and a deck's owner on their deck. */
export async function canModerateComments(type: CommentTarget, targetId: string, actor: Player): Promise<boolean> {
  if (isAdmin(actor)) return true;
  if (type === "deck") return (await getDeck(targetId))?.owner_player_id === actor.player_id;
  return false;
}

/** Any signed-in player can post on a game or deck, or reply to a comment there. */
export async function addComment(input: { type: CommentTarget; targetId: string; parentId?: string; body: string }, actor: Player): Promise<Comment> {
  const body = input.body.trim().slice(0, MAX_COMMENT);
  if (!body) throw new AppError("Write something first");
  const exists = input.type === "deck" ? await getDeck(input.targetId) : await getGame(input.targetId);
  if (!exists) throw new AppError(input.type === "deck" ? "Deck not found" : "Game not found");
  const parentId = input.parentId ?? "";
  if (parentId && !(await listComments(input.type, input.targetId)).some((c) => c.comment_id === parentId)) throw new AppError("That comment is gone");
  const c: Comment = {
    comment_id: newId("c"),
    target_type: input.type,
    target_id: input.targetId,
    parent_id: parentId,
    player_id: actor.player_id,
    body,
    created_at: new Date().toISOString(),
    edited_at: "",
    deleted: false,
    hidden_by: "",
  };
  await getStore().appendRows("Comments", [serialize.comment(c)]);
  return c;
}

async function commentRow(id: string) {
  const store = getStore();
  const rows = await store.getRows("Comments");
  const row = rows.find((r) => r.data.comment_id === id);
  if (!row) throw new AppError("That comment is gone");
  return { store, rows, row, c: parse.comment(row.data) };
}

/** The writer can edit their own comment. */
export async function editComment(id: string, body: string, actor: Player): Promise<Comment> {
  const { store, row, c } = await commentRow(id);
  if (c.player_id !== actor.player_id) throw new AppError("You can only edit your own comments");
  if (c.deleted) throw new AppError("That comment was deleted");
  const text = body.trim().slice(0, MAX_COMMENT);
  if (!text) throw new AppError("Write something first");
  const next = { ...c, body: text, edited_at: new Date().toISOString() };
  await store.updateRow("Comments", row.index, serialize.comment(next));
  return next;
}

/**
 * The writer or an admin can delete a comment. One with replies stays as
 * "[deleted]" so the thread under it still makes sense.
 */
export async function deleteComment(id: string, actor: Player): Promise<Comment> {
  const { store, rows, row, c } = await commentRow(id);
  if (c.player_id !== actor.player_id && !isAdmin(actor)) throw new AppError("You can only delete your own comments");
  if (rows.some((r) => r.data.parent_id === id)) await store.updateRow("Comments", row.index, serialize.comment({ ...c, body: "", deleted: true }));
  else await store.deleteRows("Comments", [row.index]);
  if (c.player_id !== actor.player_id) await audit(actor, "comment", id, "delete", c, undefined);
  return c;
}

/** A deck's owner (on their deck) or an admin hides a comment, or shows it again. It stays saved either way. */
export async function setCommentHidden(id: string, hidden: boolean, actor: Player): Promise<Comment> {
  const { store, row, c } = await commentRow(id);
  if (!(await canModerateComments(c.target_type, c.target_id, actor))) throw new AppError("Only the deck's owner or an admin can hide comments");
  const next = { ...c, hidden_by: hidden ? actor.player_id : "" };
  await store.updateRow("Comments", row.index, serialize.comment(next));
  await audit(actor, "comment", id, hidden ? "hide" : "unhide", { hidden_by: c.hidden_by }, { hidden_by: next.hidden_by });
  return next;
}
