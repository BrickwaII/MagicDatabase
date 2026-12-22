import { GUEST_PLAYER_ID, type GameWithSeats } from "./schema";

/**
 * Player and deck ratings on the Elo scale, fitted to every counted game at once.
 *
 * Model (multiplayer conditional logit): in each game the chance that seat k wins is
 * softmax(eta) over the table, with eta_k = player + deck + seat effect for (pod size, seat),
 * seat 1 being the reference. Ridge penalties shrink everything towards average
 * (players 1, decks 4, seats 0.5), so a few games can't produce an extreme rating.
 * Fitted by Newton's method; ranges come from the inverse penalised Hessian.
 *
 * Decks are almost always played by their owner, so a deck's own effect reads as
 * "vs its pilot's usual"; player and deck can't be told apart beyond that.
 * Guests are one pooled player, and each guest deck name is one deck.
 */

/** Rating points per logit: 400 / ln 10, as in Elo. */
export const ELO_SCALE = 400 / Math.LN10;
const PEN = { player: 1, deck: 4, seat: 0.5 };
const Z = 1.96;

export interface PlayerRating {
  player_id: string;
  games: number;
  wins: number;
  rating: number;
  lo: number;
  hi: number;
}

export interface DeckRating {
  /** deck_id, or "guest:<name>" for a guest deck, or "unknown:<player>" for a seat without a deck. */
  key: string;
  /** Who played it most. */
  pilot: string;
  games: number;
  wins: number;
  /** Rating points above (+) or below (−) the pilot's usual, with its likely range. */
  vsPilot: number;
  vsLo: number;
  vsHi: number;
  /** Pilot and deck together, on the 1500 scale. */
  combined: number;
}

export interface SeatEffect {
  podSize: number;
  seat: number;
  /** Rating points compared with seat 1. */
  points: number;
}

export interface Ratings {
  games: number;
  players: PlayerRating[];
  decks: DeckRating[];
  seats: SeatEffect[];
}

/** Guest deck key: lower case, leading symbols stripped. */
const guestKey = (t: string) => t.replace(/^[^\p{L}\p{N}_]+/u, "").trim().toLowerCase();

/** The games the model can use: approved, won by exactly one seat, seats numbered 1..n. */
export function ratableGames(games: GameWithSeats[]) {
  return games
    .filter((g) => {
      if (g.status !== "approved" || g.result !== "won") return false;
      const seats = [...g.seats].sort((a, b) => a.seat - b.seat);
      return seats.every((s, i) => s.seat === i + 1) && seats.filter((s) => s.is_winner).length === 1;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.day_game_no - b.day_game_no);
}

/** In-place Cholesky (lower triangle) of a symmetric positive definite n×n matrix. */
export function cholesky(A: Float64Array, n: number) {
  for (let j = 0; j < n; j++) {
    const rj = j * n;
    let d = A[rj + j];
    for (let k = 0; k < j; k++) d -= A[rj + k] * A[rj + k];
    if (d <= 0) throw new Error("matrix is not positive definite");
    d = Math.sqrt(d);
    A[rj + j] = d;
    for (let i = j + 1; i < n; i++) {
      const ri = i * n;
      let s = A[ri + j];
      for (let k = 0; k < j; k++) s -= A[ri + k] * A[rj + k];
      A[ri + j] = s / d;
    }
  }
}

/** Solve (L Lᵀ) x = b given the Cholesky factor L. */
export function cholSolve(L: Float64Array, n: number, b: Float64Array) {
  const y = Float64Array.from(b);
  for (let i = 0; i < n; i++) {
    let s = y[i];
    for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k];
    y[i] = s / L[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= L[k * n + i] * y[k];
    y[i] = s / L[i * n + i];
  }
  return y;
}

/** L⁻¹ (lower triangular), so that cov(i, j) = Σₖ L⁻¹[k,i]·L⁻¹[k,j]. */
function lowerInverse(L: Float64Array, n: number) {
  const M = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    M[j * n + j] = 1 / L[j * n + j];
    for (let i = j + 1; i < n; i++) {
      let s = 0;
      for (let k = j; k < i; k++) s -= L[i * n + k] * M[k * n + j];
      M[i * n + j] = s / L[i * n + i];
    }
  }
  return M;
}

export function fitRatings(input: GameWithSeats[]): Ratings {
  const games = ratableGames(input);
  const pIndex = new Map<string, number>();
  const dIndex = new Map<string, number>();
  const sIndex = new Map<string, number>();
  const rows = games.map((g) => {
    const seats = [...g.seats].sort((a, b) => a.seat - b.seat);
    return {
      n: seats.length,
      win: seats.findIndex((s) => s.is_winner),
      seats: seats.map((s, k) => {
        const deck =
          s.player_id === GUEST_PLAYER_ID ? `guest:${guestKey(s.guest_deck) || "?"}` : s.deck_id || `unknown:${s.player_id}`;
        if (!pIndex.has(s.player_id)) pIndex.set(s.player_id, pIndex.size);
        if (!dIndex.has(deck)) dIndex.set(deck, dIndex.size);
        const seatKey = `${seats.length}:${k}`;
        if (k > 0 && !sIndex.has(seatKey)) sIndex.set(seatKey, sIndex.size);
        return { player: s.player_id, deck, seatKey: k > 0 ? seatKey : null };
      }),
    };
  });
  const nP = pIndex.size;
  const nD = dIndex.size;
  const npar = nP + nD + sIndex.size;
  if (games.length === 0) return { games: 0, players: [], decks: [], seats: [] };
  // Parameter indices for each seat of each game.
  const feats = rows.map((r) =>
    r.seats.map((s) => {
      const f = [pIndex.get(s.player)!, nP + dIndex.get(s.deck)!];
      if (s.seatKey) f.push(nP + nD + sIndex.get(s.seatKey)!);
      return f;
    }),
  );
  const pen = new Float64Array(npar);
  for (let i = 0; i < npar; i++) pen[i] = i < nP ? PEN.player : i < nP + nD ? PEN.deck : PEN.seat;

  const x = new Float64Array(npar);
  let H = new Float64Array(npar * npar);
  for (let it = 0; it < 60; it++) {
    const grad = new Float64Array(npar);
    H = new Float64Array(npar * npar);
    for (let i = 0; i < npar; i++) {
      grad[i] = -pen[i] * x[i];
      H[i * npar + i] = pen[i];
    }
    feats.forEach((fs, gi) => {
      const eta = fs.map((f) => f.reduce((a, i) => a + x[i], 0));
      const top = Math.max(...eta);
      const e = eta.map((v) => Math.exp(v - top));
      const sum = e.reduce((a, b) => a + b, 0);
      const p = e.map((v) => v / sum);
      const xb = new Map<number, number>();
      fs.forEach((f, k) => {
        for (const a of f) {
          xb.set(a, (xb.get(a) ?? 0) + p[k]);
          for (const b of f) H[a * npar + b] += p[k];
        }
      });
      for (const a of fs[rows[gi].win]) grad[a] += 1;
      for (const [a, va] of xb) {
        grad[a] -= va;
        for (const [b, vb] of xb) H[a * npar + b] -= va * vb;
      }
    });
    const L = Float64Array.from(H);
    cholesky(L, npar);
    const step = cholSolve(L, npar, grad);
    let big = 0;
    for (let i = 0; i < npar; i++) {
      x[i] += step[i];
      big = Math.max(big, Math.abs(step[i]));
    }
    if (big < 1e-8) break;
  }
  // Covariance pieces from the penalised Hessian at the fit.
  cholesky(H, npar);
  const Li = lowerInverse(H, npar);
  const cov = (i: number, j: number) => {
    let s = 0;
    for (let k = Math.max(i, j); k < npar; k++) s += Li[k * npar + i] * Li[k * npar + j];
    return s;
  };

  // Counts.
  const pGames = new Map<string, number>();
  const pWins = new Map<string, number>();
  const dGames = new Map<string, number>();
  const dWins = new Map<string, number>();
  const dPilots = new Map<string, Map<string, number>>();
  const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const r of rows) {
    r.seats.forEach((s, k) => {
      inc(pGames, s.player);
      inc(dGames, s.deck);
      if (k === r.win) {
        inc(pWins, s.player);
        inc(dWins, s.deck);
      }
      const pm = dPilots.get(s.deck) ?? new Map<string, number>();
      inc(pm, s.player);
      dPilots.set(s.deck, pm);
    });
  }
  // Centre: the games-weighted average of non-guest players is 1500.
  let num = 0;
  let den = 0;
  for (const [id, i] of pIndex) {
    if (id === GUEST_PLAYER_ID) continue;
    num += x[i] * pGames.get(id)!;
    den += pGames.get(id)!;
  }
  const c0 = den ? num / den : 0;

  const players: PlayerRating[] = [...pIndex].map(([id, i]) => {
    const rating = 1500 + ELO_SCALE * (x[i] - c0);
    const half = Z * ELO_SCALE * Math.sqrt(cov(i, i));
    return { player_id: id, games: pGames.get(id)!, wins: pWins.get(id) ?? 0, rating, lo: rating - half, hi: rating + half };
  });
  players.sort((a, b) => b.rating - a.rating);

  const decks: DeckRating[] = [...dIndex].map(([key, j0]) => {
    const j = nP + j0;
    const pilot = [...dPilots.get(key)!].sort((a, b) => b[1] - a[1])[0][0];
    const i = pIndex.get(pilot)!;
    const vs = ELO_SCALE * x[j];
    const half = Z * ELO_SCALE * Math.sqrt(cov(j, j));
    return {
      key,
      pilot,
      games: dGames.get(key)!,
      wins: dWins.get(key) ?? 0,
      vsPilot: vs,
      vsLo: vs - half,
      vsHi: vs + half,
      combined: 1500 + ELO_SCALE * (x[i] - c0 + x[j]),
    };
  });
  decks.sort((a, b) => b.vsPilot - a.vsPilot);

  const seats: SeatEffect[] = [...sIndex].map(([k, i]) => {
    const [n, s] = k.split(":").map(Number);
    return { podSize: n, seat: s + 1, points: ELO_SCALE * x[nP + nD + i] };
  });
  seats.sort((a, b) => a.podSize - b.podSize || a.seat - b.seat);

  return { games: games.length, players, decks, seats };
}

/** Memo: the fit takes a moment, and the same games are rated on every page view. */
const cache = new Map<string, Ratings>();
export function ratingsFor(games: GameWithSeats[]): Ratings {
  const key = games
    .map((g) => `${g.game_id}.${g.rev}.${g.status}.${g.result}`)
    .sort()
    .join(",");
  const hit = cache.get(key);
  if (hit) return hit;
  const r = fitRatings(games);
  if (cache.size > 8) cache.clear();
  cache.set(key, r);
  return r;
}

/** Chance a player rated `rating` wins a table of `others` average (1500) players. */
export function winChance(rating: number, others: number) {
  const e = Math.exp((rating - 1500) / ELO_SCALE);
  return e / (e + others);
}

/** One point of a running Elo line: the rating after the game at `index` (0-based, in game order). */
export interface FormPoint {
  index: number;
  date: string;
  rating: number;
}

export interface RunningElo {
  /** How many games were played in all (the x axis). */
  games: number;
  /** First and last game dates. */
  from: string;
  to: string;
  lines: Map<string, FormPoint[]>;
}

/**
 * A running Elo for a form chart: everyone starts at 1500; after each game every player
 * moves by K × (won − expected share), the expected share being the softmax of the
 * table's ratings. Guests share one rating. Unlike the fitted rating, it forgets.
 */
export function runningElo(input: GameWithSeats[], K = 32): RunningElo {
  const games = ratableGames(input);
  const R = new Map<string, number>();
  const lines = new Map<string, FormPoint[]>();
  games.forEach((g, index) => {
    const ids = g.seats.map((s) => s.player_id);
    const r = ids.map((id) => R.get(id) ?? 1500);
    const top = Math.max(...r);
    const e = r.map((v) => Math.exp((v - top) / ELO_SCALE));
    const sum = e.reduce((a, b) => a + b, 0);
    g.seats.forEach((s, k) => R.set(s.player_id, r[k] + K * ((s.is_winner ? 1 : 0) - e[k] / sum)));
    for (const id of new Set(ids)) {
      const line = lines.get(id) ?? [];
      line.push({ index, date: g.date, rating: R.get(id)! });
      lines.set(id, line);
    }
  });
  return { games: games.length, from: games[0]?.date ?? "", to: games[games.length - 1]?.date ?? "", lines };
}
