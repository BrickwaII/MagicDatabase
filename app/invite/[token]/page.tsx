import { redirect } from "next/navigation";
import { rememberInviteAction } from "@/app/actions";
import { DevSignIn, GoogleSignIn } from "@/components/AuthButtons";
import { devLoginEnabled, getRealPlayer } from "@/lib/auth";
import { inviteInfo } from "@/lib/data";

export const metadata = { title: "You're invited · Commander Tracker" };

/** Public: the page an invite link opens. */
export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await inviteInfo(token);
  const me = await getRealPlayer();
  if (me && "player" in info && me.player_id === info.player.player_id) redirect("/");
  const google = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const remember = rememberInviteAction.bind(null, token);
  return (
    <div className="card stack" style={{ maxWidth: 440, margin: "40px auto" }}>
      {"error" in info ? (
        <>
          <h1>Invite link</h1>
          <div className="error">{info.error}</div>
          <p className="small">
            <a href="/login">Go to sign in</a>
          </p>
        </>
      ) : me ? (
        <>
          <h1>Hi, {info.player.display_name}?</h1>
          <p>
            You&apos;re signed in as <strong>{me.display_name}</strong> already. This link is for{" "}
            <strong>{info.player.display_name}</strong>: sign out first if you want to use it on this device.
          </p>
        </>
      ) : (
        <>
          <h1>Hi, {info.player.display_name}!</h1>
          <p>
            You&apos;ve been invited to the group&apos;s Commander Tracker. Sign in with your Google account and you&apos;ll join as{" "}
            <strong>{info.player.display_name}</strong>, with your games and decks already there.
          </p>
          {google ? (
            <GoogleSignIn before={remember} label={`Sign in with Google as ${info.player.display_name}`} />
          ) : (
            <p className="notice small">Google sign-in isn&apos;t configured yet.</p>
          )}
          {devLoginEnabled() && (
            <div className="stack">
              <p className="small muted">Development login (disabled in production):</p>
              <DevSignIn before={remember} />
            </div>
          )}
          <p className="small muted">
            The link works once, for the next 14 days. Not {info.player.display_name}? Close this page. ·{" "}
            <a href="/privacy">Privacy</a>
          </p>
        </>
      )}
    </div>
  );
}
