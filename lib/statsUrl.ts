/** Links used on the Stats page. Pure functions so they can be tested. */

export type SearchParams = Record<string, string | string[] | undefined>;

const list = (v: string | string[] | undefined) => (v === undefined ? [] : [v].flat());

/**
 * A /stats link that keeps the current query and applies `changes`
 * (a key set to null is removed).
 */
export function statsHref(sp: SearchParams, changes: Record<string, string | string[] | null>): string {
  const p = new URLSearchParams();
  for (const [k, val] of Object.entries(sp)) if (!(k in changes)) list(val).forEach((x) => p.append(k, x));
  for (const [k, v] of Object.entries(changes)) if (v !== null) [v].flat().forEach((x) => p.append(k, x));
  const qs = p.toString();
  return qs ? `/stats?${qs}` : "/stats";
}

/** Where a player's name in a stats table goes: their profile, as everywhere else on the site. */
export function playerHref(playerId: string): string {
  return `/players/${encodeURIComponent(playerId)}`;
}

/** A tab's link: just the tab, so no filter follows you from one tab to another. */
export function tabHref(view: string): string {
  return view === "players" ? "/stats" : `/stats?view=${encodeURIComponent(view)}`;
}

/**
 * Compare's people, in the order they were added. You are never in the list
 * (you are always the first column); unknown ids and repeats are dropped.
 */
export function compareWith(raw: string | string[] | undefined, me: string, valid: (id: string) => boolean): string[] {
  const out: string[] = [];
  for (const id of raw === undefined ? [] : [raw].flat()) if (id && id !== me && valid(id) && !out.includes(id)) out.push(id);
  return out;
}

/** Add someone to Compare (at the end), or take them out if they're already there. */
export function toggleCompare(current: string[], id: string): string[] {
  return current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
}

/**
 * Turn order's "whose games": "" for everyone, otherwise a player id ("me" means
 * you). The last non-empty value wins, so a form's player picker can override a
 * hidden "me".
 */
export function whoParam(raw: string | string[] | undefined, me: string, valid: (id: string) => boolean): string {
  const vals = (raw === undefined ? [] : [raw].flat()).filter(Boolean);
  const last = vals[vals.length - 1] ?? "";
  if (last === "me") return me;
  return valid(last) ? last : "";
}

/**
 * Decks' scope: a player id (yours by default) or "all". The last non-empty
 * value wins, so the form's player picker can override a hidden "all".
 */
export function deckScope(raw: string | string[] | undefined, me: string, valid: (id: string) => boolean): string {
  const vals = (raw === undefined ? [] : [raw].flat()).filter(Boolean);
  const last = vals[vals.length - 1] ?? "me";
  if (last === "all") return "all";
  if (last === "me") return me;
  return valid(last) ? last : me;
}

/** Minimum games for a row to rank, from `min` (falls back to the tab's default). */
export function minGames(raw: string | string[] | undefined, fallback: number): number {
  const v = raw === undefined ? NaN : Number([raw].flat().pop());
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}
