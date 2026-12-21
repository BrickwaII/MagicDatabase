import { notFound } from "next/navigation";
import { AutoForm } from "@/components/AutoForm";
import { ReviewFrame } from "@/components/ReviewFrame";
import { requirePlayer } from "@/lib/auth";
import { listGames, listPlayers } from "@/lib/data";
import { REVIEW_YEAR, reviewOpen } from "@/lib/review/data";
import { isAdmin } from "@/lib/permissions";
import { GUEST_PLAYER_ID } from "@/lib/schema";

export const metadata = {
  title: `${REVIEW_YEAR} in Review · Commander Tracker`,
};

export default async function Review({
  searchParams,
}: {
  searchParams: Promise<{ player?: string }>;
}) {
  const me = await requirePlayer();
  if (!reviewOpen()) notFound();
  const sp = await searchParams;
  const [players, games] = await Promise.all([
    listPlayers(),
    listGames({ status: "approved" }),
  ]);
  // Everyone who played this year, most games first.
  const count = new Map<string, number>();
  for (const g of games)
    if (g.date.startsWith(REVIEW_YEAR) && g.result === "won")
      for (const id of new Set(g.seats.map((s) => s.player_id)))
        count.set(id, (count.get(id) ?? 0) + 1);
  const choices = players
    .filter((p) => p.player_id !== GUEST_PLAYER_ID && count.get(p.player_id))
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
  // Everyone sees their own year; only admins can pick someone else's.
  const admin = isAdmin(me);
  const mine = choices.find((p) => p.player_id === me.player_id);
  const who = admin
    ? (choices.find((p) => p.player_id === sp.player) ?? mine ?? choices[0])
    : mine;
  return (
    <div className="stack review-page">
      <div className="spread">
        <h1 style={{ margin: 0 }}>{REVIEW_YEAR} in Review</h1>
        {admin && (
          <AutoForm className="row small">
            <label className="row" style={{ gap: 6 }}>
              <span className="muted">Whose year:</span>
              <select name="player" defaultValue={who?.player_id}>
                {choices.map((p) => (
                  <option key={p.player_id} value={p.player_id}>
                    {p.player_id === me.player_id
                      ? `${p.display_name} (you)`
                      : p.display_name}
                  </option>
                ))}
              </select>
            </label>
          </AutoForm>
        )}
      </div>
      {who ? (
        <ReviewFrame
          key={who.player_id}
          src={`/review/frame/${who.player_id}`}
          title={`${who.display_name}'s ${REVIEW_YEAR} in review`}
        />
      ) : (
        <p className="muted">
          You haven&apos;t played any games this year yet.
        </p>
      )}
    </div>
  );
}
