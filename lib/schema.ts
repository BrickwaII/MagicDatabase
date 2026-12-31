// Spreadsheet layout: one tab per entity, one row per record, a header row,
// no merged cells, no formulas. Column order here is the order written to the
// sheet; reads map columns by header name so a reordered sheet still works.

export const TABS = {
  Players: ["player_id", "display_name", "email", "role", "active", "avatar", "avatar_crop"],
  Decks: [
    "deck_id",
    "owner_player_id",
    "name",
    "colors",
    "bracket",
    "notes",
    "commander_status",
    "active",
    "list_url",
    "precon",
    "art_y",
    "card_art",
    "symbol",
    "short_name",
  ],
  DeckCommanders: ["deck_id", "slot", "role", "scryfall_oracle_id", "card_name", "typed_name", "scryfall_id", "image"],
  Games: [
    "game_id",
    "day_game_no",
    "date",
    "status",
    "result",
    "brackets",
    "win_conditions",
    "additional_rules",
    "notes",
    "submitted_by",
    "approved_by",
    "rev",
    "reject_reason",
  ],
  GameSeats: ["game_id", "seat", "player_id", "deck_id", "is_winner", "guest_deck"],
  WinConditions: ["id", "name"],
  Rules: ["id", "name"],
  /** A deck's history: bracket, commander and decklist changes, and notes. */
  DeckChanges: ["change_id", "deck_id", "date", "kind", "summary", "before", "after", "by", "created_at", "details"],
  /** Saved decklists (one row per snapshot), to see what changed between checks. */
  DeckLists: ["deck_id", "source", "fetched_at", "source_updated", "cards", "maybe"],
  /** Bug reports and feature requests from players; the admin sets status and replies. */
  Feedback: ["feedback_id", "kind", "title", "details", "page", "status", "reply", "submitted_by", "created_at", "updated_at"],
  /** One-time sign-in links: whoever opens one and signs in with Google becomes that player. */
  Invites: ["token", "player_id", "created_by", "created_at", "expires_at", "used_at", "used_email"],
  Comments: ["comment_id", "target_type", "target_id", "parent_id", "player_id", "body", "created_at", "edited_at", "deleted", "hidden_by"],
  JoinRequests: ["request_id", "email", "google_name", "player_id", "new_name", "status", "created_at", "decided_by", "decided_at"],
  AuditLog: ["timestamp", "user", "entity", "entity_id", "action", "before", "after"],
} as const;

export type TabName = keyof typeof TABS;
export type RawRow = Record<string, string>;

/** Guest seats use this player_id and never carry a deck. */
export const GUEST_PLAYER_ID = "RANDOM";

export const BRACKETS = ["1", "2", "3", "4", "5"] as const;
export const POD_SIZES = [3, 4, 5, 6] as const;
export const MIN_SEATS = 3;
export const MAX_SEATS = 6;

export type Role = "player" | "admin";
export type GameStatus = "pending" | "approved" | "rejected";
export type GameResult = "won" | "draw" | "unfinished";
export type CommanderStatus = "resolved" | "unresolved" | "none";
export type CommanderRole = "commander" | "partner" | "companion";

export interface Player {
  player_id: string;
  display_name: string;
  email: string;
  role: Role;
  active: boolean;
  /** Profile picture: a Scryfall card image the player picked ("" = none yet). */
  avatar: string;
  /** How the picture sits in its circle: "x,y,zoom" (x/y 0–100 %, zoom 1–4); "" = centred. */
  avatar_crop: string;
}

export interface Deck {
  deck_id: string;
  owner_player_id: string;
  name: string;
  /** Color identity as letters in WUBRG order, or "C" for colorless. */
  colors: string;
  bracket: string;
  notes: string;
  commander_status: CommanderStatus;
  active: boolean;
  /** Moxfield / Archidekt page for the list ("" = none). */
  list_url: string;
  /** Played as it comes out of the box (an unaltered precon). */
  precon?: boolean;
  /** Where the commander art is framed in wide crops: 0 = top, 100 = bottom ("" / undefined = default). */
  art_y?: number;
  /** The printing (art) of each card in the list: name → Scryfall card id, or "set/collector_number". */
  card_art?: Record<string, string>;
  /** The symbol its owner picked (see lib/symbols.ts); "" / undefined = automatic. */
  symbol?: string;
  /** An optional shorter name for tight spots like game tiles (see compactName). */
  short_name?: string;
  /** Its commander's faction, worked out on reading and never saved. */
  auto_symbol?: string;
}

/** What a deck is called where space is tight: its short nickname if it has one. */
export const compactName = (d: Pick<Deck, "name" | "short_name">) => d.short_name || d.name;
/** The longest short nickname. */
export const SHORT_NAME_MAX = 16;

export type DeckChangeKind = "created" | "bracket" | "commander" | "list" | "note";

export interface DeckChange {
  change_id: string;
  deck_id: string;
  /** The day it took effect (ISO). Games on or after it count as "after". */
  date: string;
  kind: DeckChangeKind;
  summary: string;
  before: string;
  after: string;
  by: string;
  created_at: string;
  /** Decklist changes: JSON {added, removed} as [{name, qty}] (older entries have only the summary). */
  details: string;
}

export type CommentTarget = "game" | "deck";

/** A comment on a game or a deck; parent_id "" = a top-level post, otherwise a reply. */
export interface Comment {
  comment_id: string;
  target_type: CommentTarget;
  target_id: string;
  parent_id: string;
  player_id: string;
  body: string;
  created_at: string;
  edited_at: string;
  /** Deleted but kept (body cleared) because it has replies. */
  deleted: boolean;
  /** Who hid it ("" = shown). Hidden comments, and replies under them, only show to those who can unhide. */
  hidden_by: string;
}

/** Someone who signed in through the shared invite link and is waiting for an admin. */
export interface JoinRequest {
  request_id: string;
  email: string;
  /** The name on their Google account, to help tell who it is. */
  google_name: string;
  /** The player they say they are ("" = they're new: see new_name). */
  player_id: string;
  new_name: string;
  status: "pending" | "approved" | "denied";
  created_at: string;
  decided_by: string;
  decided_at: string;
}

export interface Invite {
  token: string;
  player_id: string;
  created_by: string;
  created_at: string;
  expires_at: string;
  /** Set once claimed; a used link can't be used again. */
  used_at: string;
  used_email: string;
}

export type FeedbackKind = "bug" | "feature";
export const FEEDBACK_STATUSES = ["new", "planned", "done", "wont"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export interface Feedback {
  feedback_id: string;
  kind: FeedbackKind;
  title: string;
  details: string;
  /** Where it happened (a page on the site), optional. */
  page: string;
  status: FeedbackStatus;
  /** The admin's answer, shown to everyone. */
  reply: string;
  submitted_by: string;
  created_at: string;
  updated_at: string;
}

export interface DeckList {
  deck_id: string;
  source: "archidekt" | "moxfield" | "paste";
  fetched_at: string;
  /** When the source says the list last changed (Archidekt's updatedAt), if known. */
  source_updated: string;
  /** One "qty name" per line, sorted. */
  cards: string;
  /** The maybeboard, same format ("" if none or unknown). */
  maybe: string;
}

export interface DeckCommander {
  deck_id: string;
  slot: number;
  role: CommanderRole;
  scryfall_oracle_id: string;
  card_name: string;
  typed_name: string;
  /** The printing picked for its art (Scryfall card id); empty = the default printing. */
  scryfall_id: string;
  /** That printing's card image (Scryfall CDN, "normal" size). */
  image: string;
}

export interface GameSeat {
  game_id: string;
  seat: number;
  player_id: string;
  deck_id: string;
  is_winner: boolean;
  /** For a guest seat: the deck they played, as typed (e.g. "Mr House"). Empty otherwise. */
  guest_deck: string;
}

export interface Game {
  game_id: string;
  day_game_no: number;
  /** ISO date, YYYY-MM-DD */
  date: string;
  status: GameStatus;
  result: GameResult;
  brackets: string[];
  win_conditions: string[];
  additional_rules: string[];
  notes: string;
  submitted_by: string;
  approved_by: string;
  rev: number;
  reject_reason: string;
}

export interface GameWithSeats extends Game {
  seats: GameSeat[];
}

export interface Lookup {
  id: string;
  name: string;
}

export interface AuditEntry {
  timestamp: string;
  user: string;
  entity: string;
  entity_id: string;
  action: string;
  before: string;
  after: string;
}

// ---------------------------------------------------------------------------
// Row <-> record conversion

const bool = (v: string | undefined) => /^(true|yes|1)$/i.test((v ?? "").trim());
const int = (v: string | undefined, fallback = 0) => {
  const n = parseInt((v ?? "").trim(), 10);
  return Number.isFinite(n) ? n : fallback;
};
export const splitList = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const joinList = (v: string[]) => v.join(", ");

function oneOf<T extends string>(v: string | undefined, allowed: readonly T[], fallback: T): T {
  const s = (v ?? "").trim().toLowerCase() as T;
  return allowed.includes(s) ? s : fallback;
}

/** A JSON object of strings from a sheet cell ({} if it isn't one). */
function jsonMap(cell: string): Record<string, string> {
  try {
    const v = JSON.parse(cell);
    if (v && typeof v === "object" && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === "string")) as Record<string, string>;
  } catch {}
  return {};
}

export const parse = {
  player: (r: RawRow): Player => ({
    player_id: r.player_id ?? "",
    display_name: r.display_name ?? "",
    email: (r.email ?? "").trim().toLowerCase(),
    role: oneOf(r.role, ["player", "admin"] as const, "player"),
    active: r.active === undefined || r.active === "" ? true : bool(r.active),
    avatar: r.avatar ?? "",
    avatar_crop: r.avatar_crop ?? "",
  }),
  deck: (r: RawRow): Deck => ({
    deck_id: r.deck_id ?? "",
    owner_player_id: r.owner_player_id ?? "",
    name: r.name ?? "",
    colors: r.colors ?? "",
    bracket: r.bracket ?? "",
    notes: r.notes ?? "",
    commander_status: oneOf(r.commander_status, ["resolved", "unresolved", "none"] as const, "none"),
    active: r.active === undefined || r.active === "" ? true : bool(r.active),
    list_url: r.list_url ?? "",
    precon: bool(r.precon ?? ""),
    ...(r.art_y !== undefined && r.art_y !== "" && !isNaN(Number(r.art_y)) ? { art_y: Math.max(0, Math.min(100, Number(r.art_y))) } : {}),
    ...(r.card_art ? { card_art: jsonMap(r.card_art) } : {}),
    ...(r.symbol ? { symbol: r.symbol } : {}),
    ...(r.short_name ? { short_name: r.short_name } : {}),
  }),
  comment: (r: RawRow): Comment => ({
    comment_id: r.comment_id ?? "",
    target_type: oneOf(r.target_type, ["game", "deck"] as const, "game"),
    target_id: r.target_id ?? "",
    parent_id: r.parent_id ?? "",
    player_id: r.player_id ?? "",
    body: r.body ?? "",
    created_at: r.created_at ?? "",
    edited_at: r.edited_at ?? "",
    deleted: bool(r.deleted ?? ""),
    hidden_by: r.hidden_by ?? "",
  }),
  joinRequest: (r: RawRow): JoinRequest => ({
    request_id: r.request_id ?? "",
    email: r.email ?? "",
    google_name: r.google_name ?? "",
    player_id: r.player_id ?? "",
    new_name: r.new_name ?? "",
    status: oneOf(r.status, ["pending", "approved", "denied"] as const, "pending"),
    created_at: r.created_at ?? "",
    decided_by: r.decided_by ?? "",
    decided_at: r.decided_at ?? "",
  }),
  invite: (r: RawRow): Invite => ({
    token: r.token ?? "",
    player_id: r.player_id ?? "",
    created_by: r.created_by ?? "",
    created_at: r.created_at ?? "",
    expires_at: r.expires_at ?? "",
    used_at: r.used_at ?? "",
    used_email: r.used_email ?? "",
  }),
  feedback: (r: RawRow): Feedback => ({
    feedback_id: r.feedback_id ?? "",
    kind: oneOf(r.kind, ["bug", "feature"] as const, "bug"),
    title: r.title ?? "",
    details: r.details ?? "",
    page: r.page ?? "",
    status: oneOf(r.status, FEEDBACK_STATUSES, "new"),
    reply: r.reply ?? "",
    submitted_by: r.submitted_by ?? "",
    created_at: r.created_at ?? "",
    updated_at: r.updated_at ?? "",
  }),
  deckChange: (r: RawRow): DeckChange => ({
    change_id: r.change_id ?? "",
    deck_id: r.deck_id ?? "",
    date: r.date ?? "",
    kind: oneOf(r.kind, ["created", "bracket", "commander", "list", "note"] as const, "note"),
    summary: r.summary ?? "",
    before: r.before ?? "",
    after: r.after ?? "",
    by: r.by ?? "",
    created_at: r.created_at ?? "",
    details: r.details ?? "",
  }),
  deckList: (r: RawRow): DeckList => ({
    deck_id: r.deck_id ?? "",
    source: oneOf(r.source, ["archidekt", "moxfield", "paste"] as const, "paste"),
    fetched_at: r.fetched_at ?? "",
    source_updated: r.source_updated ?? "",
    cards: r.cards ?? "",
    maybe: r.maybe ?? "",
  }),
  deckCommander: (r: RawRow): DeckCommander => ({
    deck_id: r.deck_id ?? "",
    slot: int(r.slot, 1),
    role: oneOf(r.role, ["commander", "partner", "companion"] as const, "commander"),
    scryfall_oracle_id: r.scryfall_oracle_id ?? "",
    card_name: r.card_name ?? "",
    typed_name: r.typed_name ?? "",
    scryfall_id: r.scryfall_id ?? "",
    image: r.image ?? "",
  }),
  game: (r: RawRow): Game => ({
    game_id: r.game_id ?? "",
    day_game_no: int(r.day_game_no, 1),
    date: r.date ?? "",
    status: oneOf(r.status, ["pending", "approved", "rejected"] as const, "pending"),
    result: oneOf(r.result, ["won", "draw", "unfinished"] as const, "won"),
    brackets: splitList(r.brackets),
    win_conditions: splitList(r.win_conditions),
    additional_rules: splitList(r.additional_rules),
    notes: r.notes ?? "",
    submitted_by: r.submitted_by ?? "",
    approved_by: r.approved_by ?? "",
    rev: int(r.rev, 1),
    reject_reason: r.reject_reason ?? "",
  }),
  seat: (r: RawRow): GameSeat => ({
    game_id: r.game_id ?? "",
    seat: int(r.seat, 1),
    player_id: r.player_id ?? "",
    deck_id: r.deck_id ?? "",
    is_winner: bool(r.is_winner),
    guest_deck: r.guest_deck ?? "",
  }),
  lookup: (r: RawRow): Lookup => ({ id: r.id ?? "", name: r.name ?? "" }),
};

const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));

export const serialize = {
  player: (p: Player): RawRow => ({ ...p, active: s(p.active) }),
  deck: ({ auto_symbol: _auto, ...d }: Deck): RawRow => ({ ...d, symbol: d.symbol ?? "", short_name: d.short_name ?? "", active: s(d.active), precon: d.precon ? "true" : "", art_y: d.art_y === undefined ? "" : String(Math.round(d.art_y)), card_art: d.card_art && Object.keys(d.card_art).length ? JSON.stringify(d.card_art) : "" }),
  deckCommander: (c: DeckCommander): RawRow => ({ ...c, slot: s(c.slot) }),
  deckChange: (c: DeckChange): RawRow => ({ ...c }),
  feedback: (f: Feedback): RawRow => ({ ...f }),
  invite: (i: Invite): RawRow => ({ ...i }),
  joinRequest: (j: JoinRequest): RawRow => ({ ...j }),
  comment: (c: Comment): RawRow => ({ ...c, deleted: c.deleted ? "true" : "" }),
  deckList: (l: DeckList): RawRow => ({ ...l }),
  game: (g: Game): RawRow => ({
    ...g,
    day_game_no: s(g.day_game_no),
    rev: s(g.rev),
    brackets: joinList(g.brackets),
    win_conditions: joinList(g.win_conditions),
    additional_rules: joinList(g.additional_rules),
  }),
  seat: (x: GameSeat): RawRow => ({ ...x, seat: s(x.seat), is_winner: s(x.is_winner) }),
  lookup: (l: Lookup): RawRow => ({ ...l }),
};

export const COLOR_ORDER = ["W", "U", "B", "R", "G"] as const;

/** Normalise any mix of color letters into WUBRG order; empty or only C → "C". */
export function normalizeColors(input: string | string[]): string {
  const letters = new Set(
    (Array.isArray(input) ? input.join("") : input).toUpperCase().replace(/[^WUBRGC]/g, "").split(""),
  );
  const out = COLOR_ORDER.filter((c) => letters.has(c)).join("");
  return out || "C";
}
