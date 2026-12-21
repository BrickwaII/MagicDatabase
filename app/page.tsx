import Link from "next/link";
import { GamesByDate } from "@/components/GameTiles";
import { requirePlayer } from "@/lib/auth";
import { listDecks, listGames } from "@/lib/data";
import { loadNames } from "@/lib/names";
import { isAdmin } from "@/lib/permissions";
import { playerStats, summary } from "@/lib/stats";

export default async function Home() {
  const me = await requirePlayer();
  const [games, names, unresolved] = await Promise.all([
    listGames(),
    loadNames(),
    isAdmin(me) ? listDecks().then((d) => d.filter((x) => x.commander_status === "unresolved").length) : 0,
  ]);
  const mine = playerStats(games, { ignoredPlayers: [] }).find((s) => s.player_id === me.player_id);
  const sum = summary(games);
  const myOpen = games.filter(
    (g) => g.status !== "approved" && (g.submitted_by === me.player_id || g.seats.some((s) => s.player_id === me.player_id)),
  );
  // Every approved game from the last two weeks (or the latest day's, if none).
  const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const approved = games.filter((g) => g.status === "approved");
  let recent = approved.filter((g) => g.date >= since);
  if (recent.length === 0 && approved.length) recent = approved.filter((g) => g.date === approved[0].date);

  return (
    <div className="stack">
      <div className="spread">
        <h1>Hi, {me.display_name}</h1>
        <Link className="btn primary hide-phone" href="/games/new">
          + Log a game
        </Link>
      </div>
      <div className="grid home-stats">
        <div className="card">
          <div className="muted small">Your record</div>
          <div className="stat-big">
            {mine ? `${mine.wins}–${mine.games - mine.wins}` : "0–0"}
          </div>
          <div className="small muted">{mine ? `${Math.round(mine.winRate * 100)}% win rate` : "No games yet"}</div>
        </div>
        <div className="card">
          <div className="muted small">Your games</div>
          <div className="stat-big">
            {mine?.games ?? 0} <span className="muted of" style={{ fontSize: "1rem", fontWeight: 400 }}>of {sum.counted} counted</span>
          </div>
          <div className="small muted detail">
            You played in {sum.counted ? Math.round(((mine?.games ?? 0) / sum.counted) * 100) : 0}% of all counted games
            {sum.draws + sum.unfinished > 0 && <> · {sum.draws} draws and {sum.unfinished} unfinished aren&apos;t counted</>}
          </div>
        </div>
        {isAdmin(me) && (
          <div className="card">
            <div className="muted small">Waiting on you</div>
            <div className="stat-big">{sum.pending}</div>
            <div className="small">
              <Link href="/queue">Approval queue</Link>
              {unresolved > 0 && <> · {unresolved} decks to link</>}
            </div>
          </div>
        )}
      </div>

      {myOpen.length > 0 && (
        <>
          <h2>Your games awaiting approval</h2>
          <GamesByDate games={myOpen} names={names} showStatus />
        </>
      )}

      <h2>Last two weeks</h2>
      {recent.length === 0 ? (
        <p className="muted">No approved games yet.</p>
      ) : (
        <GamesByDate games={recent} names={names} />
      )}
      <p>
        <Link href="/games">All games →</Link>
      </p>
    </div>
  );
}
