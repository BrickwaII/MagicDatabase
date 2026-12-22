import { cookies } from "next/headers";
import { HomeScope } from "@/components/HomeScope";
import { getYear, inYear } from "@/lib/year";
import Link from "next/link";
import { markDrawAction } from "@/app/actions";
import { GamesByDate } from "@/components/GameTiles";
import { formatDate, playerName } from "@/components/GameCard";
import { GUEST_PLAYER_ID } from "@/lib/schema";
import { requirePlayer } from "@/lib/auth";
import { listGames } from "@/lib/data";
import { loadNames } from "@/lib/names";
import { isAdmin } from "@/lib/permissions";
import { playerStats, summary } from "@/lib/stats";

export default async function Home() {
  const me = await requirePlayer();
  const [allGames, names, year] = await Promise.all([listGames(), loadNames(), getYear()]);
  // Records count the chosen year; game night and unfinished games are about now, whatever the year.
  const games = allGames;
  const counted = inYear(allGames, year);
  const mine = playerStats(counted, { ignoredPlayers: [] }).find((s) => s.player_id === me.player_id);
  const sum = summary(counted);
  const myOpen = games.filter(
    (g) => g.status !== "approved" && (g.submitted_by === me.player_id || g.seats.some((s) => s.player_id === me.player_id)),
  );
  // Every approved game from the last two weeks (or the latest day's, if none).
  const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const scope = (await cookies()).get("home_games")?.value === "mine" ? "mine" : "all";
  const approved = counted.filter((g) => g.status === "approved" && (scope === "all" || g.seats.some((s) => s.player_id === me.player_id)));
  let recent = approved.filter((g) => g.date >= since);
  if (recent.length === 0 && approved.length) recent = approved.filter((g) => g.date === approved[0].date);

  // Game night: games logged today or yesterday (any status), so the evening carries past midnight UTC.
  const latest = [...games].sort((a, b) => b.date.localeCompare(a.date))[0]?.date ?? "";
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const tonight = latest >= yesterday ? games.filter((g) => g.date === latest && g.status !== "rejected") : [];
  const tally = new Map<string, { games: number; wins: number }>();
  for (const g of tonight)
    for (const s of g.seats) {
      if (s.player_id === GUEST_PLAYER_ID) continue;
      const t = tally.get(s.player_id) ?? { games: 0, wins: 0 };
      t.games++;
      if (s.is_winner) t.wins++;
      tally.set(s.player_id, t);
    }
  // Games logged before they ended, that you're in: finish them here.
  const unfinished = games
    .filter((g) => g.result === "unfinished" && g.status !== "rejected" && (g.submitted_by === me.player_id || g.seats.some((s) => s.player_id === me.player_id)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.day_game_no - a.day_game_no)
    .slice(0, 8);
  const board = [...tally].sort((a, b) => b[1].wins - a[1].wins || a[1].games - b[1].games);
  const topWins = Math.max(1, ...board.map(([, t]) => t.wins));
  const nextNo = Math.max(0, ...tonight.map((g) => g.day_game_no)) + 1;

  return (
    <div className="stack home">
      <div className="home-head">
        <h1>Hi, {me.display_name}</h1>
        <div className="scoreline">
          <div>
            <b>{mine ? `${mine.wins}–${mine.games - mine.wins}` : "0–0"}</b>
            <span>record</span>
          </div>
          <div>
            <b>{mine ? `${Math.round(mine.winRate * 100)}%` : "—"}</b>
            <span>win rate</span>
          </div>
          <div title={`You played in ${sum.counted ? Math.round(((mine?.games ?? 0) / sum.counted) * 100) : 0}% of all ${sum.counted} counted games`}>
            <b>{mine?.games ?? 0}</b>
            <span>games</span>
          </div>
          {isAdmin(me) && sum.pending > 0 && (
            <Link href="/queue" className="alert">
              <b>{sum.pending}</b>
              <span>to approve</span>
            </Link>
          )}
        </div>
      </div>

      {tonight.length > 0 && (
        <section className="card tonight">
          <div className="spread">
            <h2 style={{ margin: 0 }}>
              {latest === new Date().toISOString().slice(0, 10) || latest === yesterday ? "Tonight" : formatDate(latest)}{" "}
              <span className="day-count">
                {formatDate(latest)} · {tonight.length} game{tonight.length === 1 ? "" : "s"}
              </span>
            </h2>
            <Link href="/games/new" className="btn primary">
              + Log game {nextNo}
            </Link>
          </div>
          <div className="bars">
            {board.map(([id, t]) => (
              <div key={id} className="bar-row">
                <span className="bar-label">{playerName(names, id)}</span>
                <span className="bar-track">
                  <i style={{ width: `${(t.wins / topWins) * 100}%` }} />
                </span>
                <span className="bar-num">
                  {t.wins}–{t.games - t.wins}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {unfinished.length > 0 && (
        <section className="card unfinished">
          <h2 style={{ marginTop: 0 }}>Still to finish</h2>
          <p className="small muted" style={{ marginTop: 0 }}>
            Logged without a winner yet. Open one to add the winner, or mark it a draw.
          </p>
          <div className="row">
            {unfinished.map((g) => (
              <form key={g.game_id} action={markDrawAction} className="finish-item">
                <input type="hidden" name="game_id" value={g.game_id} />
                <Link href={`/games/${g.game_id}?edit=1`}>
                  {formatDate(g.date)} · Game {g.day_game_no}
                </Link>
                <button type="submit" className="small">
                  Mark as draw
                </button>
              </form>
            ))}
          </div>
        </section>
      )}

      {myOpen.length > 0 && (
        <>
          <h2>Waiting for approval</h2>
          <GamesByDate games={myOpen} names={names} showStatus />
        </>
      )}

      <div className="spread">
        <h2 style={{ margin: 0 }}>Last two weeks</h2>
        <HomeScope value={scope} />
      </div>
      {recent.length === 0 ? (
        <p className="muted">{scope === "mine" ? "You haven't played any games yet." : "No approved games yet."}</p>
      ) : (
        <GamesByDate games={recent} names={names} />
      )}
      <p>
        <Link href="/games">All games →</Link>
      </p>
    </div>
  );
}
