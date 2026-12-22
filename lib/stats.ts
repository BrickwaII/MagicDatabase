import { GUEST_PLAYER_ID, POD_SIZES, type GameWithSeats } from "./schema";

export interface StatsFilter {
  /** Only count games with these pod sizes; empty = all. */
  podSizes?: number[];
  /**
   * Only count games tagged with at least one of these brackets; empty = all.
   * Games with no bracket at all (most imported ones) always pass.
   */
  brackets?: string[];
  /** Drop games that used any of these additional rules. */
  ignoredRules?: string[];
  /** Hide these players from the tables (their games still count for others). */
  ignoredPlayers?: string[];
}

export const DEFAULT_FILTER: Required<StatsFilter> = {
  podSizes: [],
  brackets: [],
  ignoredRules: [],
  ignoredPlayers: [GUEST_PLAYER_ID],
};

/**
 * Games that count: approved and with a result of "won". Draws and unfinished
 * games are kept for history but excluded from every stat, as if never played.
 */
export function countedGames(games: GameWithSeats[], filter: StatsFilter = {}) {
  const f = { ...DEFAULT_FILTER, ...filter };
  return games.filter(
    (g) =>
      g.status === "approved" &&
      g.result === "won" &&
      (f.podSizes.length === 0 || f.podSizes.includes(g.seats.length)) &&
      (f.brackets.length === 0 || g.brackets.length === 0 || g.brackets.some((b) => f.brackets.includes(b))) &&
      !g.additional_rules.some((r) => f.ignoredRules.includes(r)),
  );
}

const rate = (wins: number, games: number) => (games === 0 ? 0 : wins / games);

export interface PlayerStat {
  player_id: string;
  games: number;
  wins: number;
  winRate: number;
  /** Wins they'd have with even chances: the sum of 1/N over their games (N = pod size). */
  expected: number;
}

export function playerStats(games: GameWithSeats[], filter: StatsFilter = {}): PlayerStat[] {
  const f = { ...DEFAULT_FILTER, ...filter };
  const map = new Map<string, PlayerStat>();
  for (const g of countedGames(games, f)) {
    for (const s of g.seats) {
      if (f.ignoredPlayers.includes(s.player_id)) continue;
      const st = map.get(s.player_id) ?? { player_id: s.player_id, games: 0, wins: 0, winRate: 0, expected: 0 };
      st.games++;
      st.expected += 1 / g.seats.length;
      if (s.is_winner) st.wins++;
      map.set(s.player_id, st);
    }
  }
  return [...map.values()]
    .map((s) => ({ ...s, winRate: rate(s.wins, s.games) }))
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games);
}

export interface DeckStat {
  deck_id: string;
  player_id: string;
  games: number;
  wins: number;
  winRate: number;
  lastPlayed: string;
  /** Date and game number ("2026-12-19#008"), for sorting games on the same day. */
  lastKey: string;
}

/** Per deck, per pilot (a borrowed deck shows up once per player). */
export function deckStats(games: GameWithSeats[], filter: StatsFilter = {}): DeckStat[] {
  const f = { ...DEFAULT_FILTER, ...filter };
  const map = new Map<string, DeckStat>();
  for (const g of countedGames(games, f)) {
    for (const s of g.seats) {
      if (!s.deck_id || f.ignoredPlayers.includes(s.player_id)) continue;
      const key = `${s.player_id}|${s.deck_id}`;
      const st = map.get(key) ?? {
        deck_id: s.deck_id,
        player_id: s.player_id,
        games: 0,
        wins: 0,
        winRate: 0,
        lastPlayed: "",
        lastKey: "",
      };
      st.games++;
      if (s.is_winner) st.wins++;
      const k = `${g.date}#${String(g.day_game_no).padStart(3, "0")}`;
      if (k > st.lastKey) {
        st.lastKey = k;
        st.lastPlayed = g.date;
      }
      map.set(key, st);
    }
  }
  return [...map.values()]
    .map((s) => ({ ...s, winRate: rate(s.wins, s.games) }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);
}

export interface SeatRow {
  seat: number;
  played: number;
  wins: number;
  /** wins in this seat / games played in this seat */
  winRate: number;
  /** share of all games of this pod size played from this seat */
  pctPlayed: number;
  /** share of all wins of this pod size that came from this seat */
  pctWon: number;
}

export interface SeatTable {
  podSize: number;
  games: number;
  seats: SeatRow[];
}

function seatTable(podSize: number, entries: { seat: number; won: boolean }[], games: number): SeatTable {
  const totalWins = entries.filter((e) => e.won).length;
  const seats: SeatRow[] = [];
  for (let seat = 1; seat <= podSize; seat++) {
    const here = entries.filter((e) => e.seat === seat);
    const wins = here.filter((e) => e.won).length;
    seats.push({
      seat,
      played: here.length,
      wins,
      winRate: rate(wins, here.length),
      pctPlayed: rate(here.length, entries.length),
      pctWon: rate(wins, totalWins),
    });
  }
  return { podSize, games, seats };
}

/** Seat win rates for each pod size, across all players. */
export function seatStats(games: GameWithSeats[], filter: StatsFilter = {}): SeatTable[] {
  const counted = countedGames(games, filter);
  return POD_SIZES.map((n) => {
    const pod = counted.filter((g) => g.seats.length === n);
    const entries = pod.flatMap((g) => g.seats.map((s) => ({ seat: s.seat, won: s.is_winner })));
    return seatTable(n, entries, pod.length);
  }).filter((t) => t.games > 0);
}

/** One player's seat split: how often they sat in each seat vs where their wins came from. */
export function playerSeatStats(games: GameWithSeats[], playerId: string, filter: StatsFilter = {}): SeatTable[] {
  const counted = countedGames(games, filter);
  return POD_SIZES.map((n) => {
    const entries = counted
      .filter((g) => g.seats.length === n)
      .flatMap((g) => g.seats.filter((s) => s.player_id === playerId).map((s) => ({ seat: s.seat, won: s.is_winner })));
    return seatTable(n, entries, entries.length);
  }).filter((t) => t.games > 0);
}

export function summary(games: GameWithSeats[], filter: StatsFilter = {}) {
  const counted = countedGames(games, filter);
  return {
    counted: counted.length,
    draws: games.filter((g) => g.status === "approved" && g.result === "draw").length,
    unfinished: games.filter((g) => g.status === "approved" && g.result === "unfinished").length,
    pending: games.filter((g) => g.status === "pending").length,
  };
}

/** Two players in games they both played: how many, and who won them. */
export interface HeadToHead {
  a: string;
  b: string;
  together: number;
  aWins: number;
  bWins: number;
  /** Won by someone else at the table. */
  otherWins: number;
}

export function headToHead(games: GameWithSeats[], a: string, b: string, filter: StatsFilter = {}): HeadToHead {
  const both = countedGames(games, filter).filter((g) => g.seats.some((s) => s.player_id === a) && g.seats.some((s) => s.player_id === b));
  const won = (id: string) => both.filter((g) => g.seats.some((s) => s.player_id === id && s.is_winner)).length;
  const aWins = won(a);
  const bWins = won(b);
  return { a, b, together: both.length, aWins, bWins, otherWins: both.length - aWins - bWins };
}

// ---- Significance tests (small, dependency-free) ----

function logGamma(z: number): number {
  const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < 8; i++) x += g[i] / (z + i + 1);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Upper regularised incomplete gamma Q(a, x). */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const front = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) {
    let sum = 1 / a;
    let term = sum;
    for (let n = 1; n < 500; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-14) break;
    }
    return Math.max(0, 1 - sum * front);
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return Math.min(1, front * h);
}

/** p-value of a chi-square statistic with `df` degrees of freedom. */
export function chiSquareP(chi2: number, df: number): number {
  return gammaQ(df / 2, chi2 / 2);
}

/** Two-sided exact binomial test: chance of a result at least this unlikely if the true rate is p0. */
export function binomialP(k: number, n: number, p0: number): number {
  if (n === 0) return 1;
  if (p0 <= 0) return k === 0 ? 1 : 0;
  if (p0 >= 1) return k === n ? 1 : 0;
  const logC = (i: number) => logGamma(n + 1) - logGamma(i + 1) - logGamma(n - i + 1);
  const prob = (i: number) => Math.exp(logC(i) + i * Math.log(p0) + (n - i) * Math.log(1 - p0));
  const observed = prob(k);
  let p = 0;
  for (let i = 0; i <= n; i++) {
    const q = prob(i);
    if (q <= observed * (1 + 1e-7)) p += q;
  }
  return Math.min(1, p);
}

export type Verdict = "strong" | "likely" | "luck" | "few";

/** Plain words for a p-value. */
export function verdict(p: number | null): Verdict {
  if (p === null) return "few";
  return p < 0.01 ? "strong" : p < 0.05 ? "likely" : "luck";
}

export interface SeatTest {
  podSize: number;
  /** Games (everyone) or the player's games (one player) in this pod size. */
  games: number;
  /** Win rate a seat would have if seats made no difference: 1/N for everyone, the player's own rate for one player. */
  fair: number;
  seat1: { wins: number; played: number; rate: number; p: number | null };
  /** Are all seats even? Chi-square; null when expected counts are too small for the test to be trusted. */
  allSeats: { chi2: number; df: number; p: number | null };
}

/**
 * Does the seat matter? For everyone (`perPlayer` false): wins per seat against an
 * even 1/N share (chi-square goodness of fit) and seat 1 alone against 1/N (binomial).
 * For one player: wins vs losses by seat (chi-square test of independence) and seat 1
 * against the player's own win rate in that pod size.
 */
export function seatTest(t: SeatTable, perPlayer = false): SeatTest {
  const n = t.podSize;
  const totalPlayed = t.seats.reduce((a, s) => a + s.played, 0);
  const totalWins = t.seats.reduce((a, s) => a + s.wins, 0);
  const fair = perPlayer ? (totalPlayed ? totalWins / totalPlayed : 0) : 1 / n;
  const s1 = t.seats[0];
  const seat1 = {
    wins: s1?.wins ?? 0,
    played: s1?.played ?? 0,
    rate: s1?.winRate ?? 0,
    p: s1 && s1.played > 0 && (perPlayer ? s1.played >= 5 : true) ? binomialP(s1.wins, s1.played, fair) : null,
  };
  let chi2 = 0;
  let ok = true;
  if (perPlayer) {
    // 2 x N table: wins and losses per seat.
    const seats = t.seats.filter((s) => s.played > 0);
    for (const s of seats) {
      const eW = s.played * fair;
      const eL = s.played * (1 - fair);
      if (eW < 5 || eL < 5) ok = false;
      if (eW > 0) chi2 += (s.wins - eW) ** 2 / eW;
      if (eL > 0) chi2 += (s.played - s.wins - eL) ** 2 / eL;
    }
    const df = seats.length - 1;
    return { podSize: n, games: totalPlayed, fair, seat1, allSeats: { chi2, df, p: ok && df > 0 ? chiSquareP(chi2, df) : null } };
  }
  const expected = totalWins / n;
  if (expected < 5) ok = false;
  for (const s of t.seats) chi2 += expected > 0 ? (s.wins - expected) ** 2 / expected : 0;
  return { podSize: n, games: t.games, fair, seat1, allSeats: { chi2, df: n - 1, p: ok ? chiSquareP(chi2, n - 1) : null } };
}

/**
 * Likely range for a win rate (95% Wilson score interval). Behaves well at 0%,
 * 100% and small samples: 0 of 15 gives about 0–20%, not "exactly 0%".
 */
export function wilson(wins: number, games: number, z = 1.96): { lo: number; hi: number } {
  if (games === 0) return { lo: 0, hi: 1 };
  const p = wins / games;
  const z2 = z * z;
  const denom = 1 + z2 / games;
  const centre = (p + z2 / (2 * games)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / games + z2 / (4 * games * games))) / denom;
  return { lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
}

export interface MonthCount {
  /** "2026-03" */
  month: string;
  games: number;
  /** Games `playerId` played in. */
  mine: number;
}

/**
 * Counted games per month, oldest first, with no gaps (empty months are 0).
 * At most the last `maxMonths` months up to the newest game.
 */
export function gamesByMonth(games: GameWithSeats[], playerId: string, filter: StatsFilter = {}, maxMonths = 24): MonthCount[] {
  const counted = countedGames(games, filter);
  if (counted.length === 0) return [];
  const map = new Map<string, MonthCount>();
  for (const g of counted) {
    const m = g.date.slice(0, 7);
    const c = map.get(m) ?? { month: m, games: 0, mine: 0 };
    c.games++;
    if (g.seats.some((s) => s.player_id === playerId)) c.mine++;
    map.set(m, c);
  }
  const keys = [...map.keys()].sort();
  let [y, mo] = keys[0].split("-").map(Number);
  const [ly, lm] = keys[keys.length - 1].split("-").map(Number);
  const out: MonthCount[] = [];
  while (y < ly || (y === ly && mo <= lm)) {
    const m = `${y}-${String(mo).padStart(2, "0")}`;
    out.push(map.get(m) ?? { month: m, games: 0, mine: 0 });
    mo++;
    if (mo > 12) {
      mo = 1;
      y++;
    }
  }
  return out.slice(-maxMonths);
}

// ---- Trends ----

/** Counted games oldest first (by date, then game number within the day). */
function inOrder(games: GameWithSeats[], filter: StatsFilter) {
  return countedGames(games, filter).sort((a, b) => a.date.localeCompare(b.date) || a.day_game_no - b.day_game_no);
}

/** One point of a trend: the rate over the `window` results ending here. */
export interface TrendPoint {
  /** Date of the last game in the window. */
  date: string;
  rate: number;
}

/** Rolling rate over each full window of results (none if fewer than `window`). */
export function rollingRate(series: { date: string; won: boolean }[], window: number): TrendPoint[] {
  const out: TrendPoint[] = [];
  let wins = 0;
  series.forEach((s, i) => {
    if (s.won) wins++;
    if (i >= window && series[i - window].won) wins--;
    if (i >= window - 1) out.push({ date: s.date, rate: wins / window });
  });
  return out;
}

/** A player's results, oldest first. */
export function playerSeries(games: GameWithSeats[], playerId: string, filter: StatsFilter = {}) {
  return inOrder(games, filter).flatMap((g) => {
    const s = g.seats.find((x) => x.player_id === playerId);
    return s ? [{ date: g.date, won: s.is_winner }] : [];
  });
}

/** Seat 1's results in games of one pod size, oldest first. */
export function seat1Series(games: GameWithSeats[], podSize: number, filter: StatsFilter = {}) {
  return inOrder(games, filter).flatMap((g) => {
    if (g.seats.length !== podSize) return [];
    const s = g.seats.find((x) => x.seat === 1);
    return s ? [{ date: g.date, won: s.is_winner }] : [];
  });
}

/** Every pair among `ids` (row player vs column player), for a head-to-head grid. */
export function headToHeadGrid(games: GameWithSeats[], ids: string[], filter: StatsFilter = {}): HeadToHead[][] {
  return ids.map((a) => ids.map((b) => headToHead(games, a, b, filter)));
}

// ---- Deck groupings (for the Decks charts) ----

export interface GroupStat {
  key: string;
  /** Deck plays in this group, and how many were wins. */
  games: number;
  wins: number;
  decks: number;
}

function groupDecks(stats: DeckStat[], keysOf: (s: DeckStat) => string[]): GroupStat[] {
  const map = new Map<string, GroupStat>();
  for (const s of stats) {
    for (const key of keysOf(s)) {
      const g = map.get(key) ?? { key, games: 0, wins: 0, decks: 0 };
      g.games += s.games;
      g.wins += s.wins;
      g.decks++;
      map.set(key, g);
    }
  }
  return [...map.values()];
}

/**
 * Plays by colour: a deck counts once for each of its colours (W, U, B, R, G),
 * colourless decks as "C". Always WUBRG then C, leaving out colours never played.
 */
export function colorStats(stats: DeckStat[], colorsOf: (deckId: string) => string | undefined): GroupStat[] {
  const order = ["W", "U", "B", "R", "G", "C"];
  return groupDecks(stats, (s) => {
    const c = (colorsOf(s.deck_id) ?? "").toUpperCase();
    const hits = "WUBRG".split("").filter((x) => c.includes(x));
    return hits.length ? hits : c ? ["C"] : [];
  }).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

/** Plays by the deck's own bracket ("" = not set), lowest bracket first, unset last. */
export function bracketStats(stats: DeckStat[], bracketOf: (deckId: string) => string | undefined): GroupStat[] {
  return groupDecks(stats, (s) => [bracketOf(s.deck_id) ?? ""]).sort(
    (a, b) => (a.key === "") === (b.key === "") ? a.key.localeCompare(b.key, undefined, { numeric: true }) : a.key === "" ? 1 : -1,
  );
}
