import { cookies } from "next/headers";

/** Which games count toward records and stats: one year ("2026") or "all". Saved in a cookie; defaults to this year. */
export const YEAR_COOKIE = "year";
export type YearChoice = string; // "2026" | "all"

/** This year on the group's clock (California). */
export function thisYear(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric" }).format(now);
}

export async function getYear(): Promise<YearChoice> {
  const v = (await cookies()).get(YEAR_COOKIE)?.value ?? "";
  return v === "all" || /^\d{4}$/.test(v) ? v : thisYear();
}

/** Only the games from the chosen year ("all" keeps every game). */
export function inYear<T extends { date: string }>(games: T[], year: YearChoice): T[] {
  return year === "all" ? games : games.filter((g) => g.date.startsWith(year));
}

/** Years to offer: this year, plus every year with games, newest first. */
export function yearOptions(games: { date: string }[], chosen?: YearChoice): string[] {
  const ys = new Set(games.map((g) => g.date.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)));
  ys.add(thisYear());
  if (chosen && chosen !== "all") ys.add(chosen);
  return [...ys].sort().reverse();
}
