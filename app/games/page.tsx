import { Fold } from "@/components/Fold";
import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { GamesByDate } from "@/components/GameTiles";
import { requirePlayer } from "@/lib/auth";
import { listGames, listPlayers } from "@/lib/data";
import { loadNames } from "@/lib/names";
import type { GameStatus } from "@/lib/schema";

type SP = { period?: string; from?: string; to?: string; date?: string; player?: string; status?: string };

const MAX_SHOWN = 600;

export default async function Games({ searchParams }: { searchParams: Promise<SP> }) {
  await requirePlayer();
  const sp = await searchParams;
  const status = (["pending", "approved", "rejected"] as const).includes(sp.status as GameStatus)
    ? (sp.status as GameStatus)
    : undefined;
  // Period: all time, a year ("2026"), the last 30 days, or a custom from/to range.
  const period = sp.date ? "custom" : (sp.period ?? "all");
  const [all, players, names] = await Promise.all([
    listGames({ playerId: sp.player || undefined, status }),
    listPlayers(),
    loadNames(),
  ]);
  const years = [...new Set(all.map((g) => g.date.slice(0, 4)))].sort().reverse();
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const from = sp.date || sp.from || "";
  const to = sp.date || sp.to || "";
  const games = all.filter((g) =>
    period === "all"
      ? true
      : period === "30d"
        ? g.date >= since30
        : period === "custom"
          ? (!from || g.date >= from) && (!to || g.date <= to)
          : g.date.startsWith(period),
  );
  const shown = games.slice(0, MAX_SHOWN);
  const filtered = period !== "all" || sp.player || status;

  return (
    <div className="stack">
      <div className="spread">
        <h1>Games</h1>
        <Link className="btn primary hide-phone" href="/games/new">
          + Log a game
        </Link>
      </div>
      <Fold id="games" label={<>Filters{filtered && <span className="badge count">on</span>}</>}>
      <AutoForm className="card filters">
        <label>
          <span className="lbl">When</span>
          <select name="period" defaultValue={period}>
            <option value="all">All time</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            <option value="30d">Last 30 days</option>
            <option value="custom">Pick dates…</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              <span className="lbl">From</span>
              <input type="date" name="from" defaultValue={from} />
            </label>
            <label>
              <span className="lbl">To</span>
              <input type="date" name="to" defaultValue={to} />
            </label>
          </>
        )}
        <label>
          <span className="lbl">Player</span>
          <select name="player" defaultValue={sp.player ?? ""}>
            <option value="">Anyone</option>
            {players.map((p) => (
              <option key={p.player_id} value={p.player_id}>
                {p.display_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="lbl">Status</span>
          <select name="status" defaultValue={sp.status ?? ""}>
            <option value="">Any</option>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
        {filtered && (
          <Link href="/games" className="small clear">
            Clear filters
          </Link>
        )}
      </AutoForm>
      </Fold>
      <p className="muted small">
        {games.length} game{games.length === 1 ? "" : "s"}
        {games.length > shown.length && `, showing the latest ${shown.length}`}
      </p>
      <GamesByDate games={shown} names={names} showStatus />
    </div>
  );
}
