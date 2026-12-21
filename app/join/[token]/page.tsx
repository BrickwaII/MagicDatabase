import { redirect } from "next/navigation";
import { rememberJoinAction } from "@/app/actions";
import { JoinForm } from "@/components/JoinForm";
import { devLoginEnabled, getRealPlayer } from "@/lib/auth";
import { groupInviteOk, listPlayers, unclaimedPlayers } from "@/lib/data";
import { GUEST_PLAYER_ID } from "@/lib/schema";

export const metadata = { title: "Join · Commander Tracker" };

/** Public: the shared invite link. Pick your name, sign in, and an admin OKs you. */
export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (await getRealPlayer()) redirect("/");
  const ok = await groupInviteOk(token);
  const players = ok ? await unclaimedPlayers() : [];
  // People who've already joined: picking one of these just signs in.
  const joined = ok
    ? (await listPlayers()).filter((p) => p.email && p.player_id !== GUEST_PLAYER_ID).sort((a, b) => a.display_name.localeCompare(b.display_name))
    : [];
  const google = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  return (
    <div className="card stack" style={{ maxWidth: 440, margin: "40px auto" }}>
      <h1>Join the Commander Tracker</h1>
      {!ok ? (
        <>
          <div className="error">This invite link has expired or been replaced. Ask for a new one.</div>
          <p className="small">
            <a href="/login">Go to sign in</a>
          </p>
        </>
      ) : (
        <>
          <p>
            Pick your name so your past games and decks come with you, then sign in with Google. Henry will OK it, and then you&apos;re
            in.
          </p>
          <JoinForm
            players={players.map((p) => ({ player_id: p.player_id, display_name: p.display_name }))}
            joined={joined.map((p) => ({ player_id: p.player_id, display_name: p.display_name }))}
            remember={rememberJoinAction.bind(null, token)}
            google={google}
            dev={devLoginEnabled()}
          />
          <p className="small muted">
            Already signed in before? <a href="/login">Just sign in</a>. · <a href="/privacy">Privacy</a>
          </p>
        </>
      )}
    </div>
  );
}
