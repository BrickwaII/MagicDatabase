import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { REVIEW_YEAR, reviewOpen } from "@/lib/review/data";
import { stopViewAsPlayerAction } from "@/app/actions";
import { getCurrentPlayer, getRealPlayer, viewingAsPlayer } from "@/lib/auth";
import { listFeedback, listJoinRequests, listGames } from "@/lib/data";
import { isAdmin } from "@/lib/permissions";
import { SignOutButton } from "@/components/AuthButtons";
import { MobileMenu } from "@/components/MobileMenu";
import "./globals.css";

export const metadata: Metadata = { title: "Commander Tracker", description: "Our Commander games, decks and stats" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentPlayer();
  const admin = isAdmin(me);
  const previewing = !admin && (await viewingAsPlayer()) && isAdmin(await getRealPlayer());
  const pending = admin ? (await listGames({ status: "pending" })).length : 0;
  const newFeedback = admin ? (await listFeedback()).filter((f) => f.status === "new").length : 0;
  const joining = admin ? (await listJoinRequests()).length : 0;
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="wrap">
            <Link href="/" className="brand">
              ⚔ Commander Tracker
            </Link>
            {me && (
              <Link href="/games/new" className="btn primary log-quick">
                + Log
              </Link>
            )}
            {me && (
              <MobileMenu badge={pending + newFeedback + joining}>
                <nav className="nav">
                  <Link href="/games/new">Log game</Link>
                  <Link href="/games">Games</Link>
                  <Link href="/decks">Decks</Link>
                  <Link href="/players">Players</Link>
                  <Link href="/stats">Stats</Link>
                  {reviewOpen() && (
                    <Link href="/review" className="review-link">
                      {REVIEW_YEAR} in Review
                    </Link>
                  )}
                  {admin && (
                    <Link href="/queue">
                      Queue{pending > 0 && <span className="badge count">{pending}</span>}
                    </Link>
                  )}
                  <Link href="/guests">Guests</Link>
                  <Link href="/feedback">
                    Feedback{newFeedback > 0 && <span className="badge count">{newFeedback}</span>}
                  </Link>
                  {admin && (
                    <Link href="/admin#join-requests" title={joining ? `${joining} waiting to join` : undefined}>
                      Admin{joining > 0 && <span className="badge count">{joining}</span>}
                    </Link>
                  )}
                </nav>
                <div className="who">
                  <Link href={`/players/${me.player_id}`}>{me.display_name}</Link>
                  <SignOutButton />
                </div>
              </MobileMenu>
            )}
          </div>
        </header>
        {previewing && (
          <form action={stopViewAsPlayerAction} className="view-as-bar">
            <span>
              👁 You&apos;re viewing the site as a regular player. Admin pages are blocked, just as they are for everyone else.
            </span>
            <button type="submit" className="primary">
              Back to admin view
            </button>
          </form>
        )}
        <main className="wrap">{children}</main>
        <footer className="wrap site-footer small muted">
          <Link href="/privacy">Privacy</Link>
        </footer>
      </body>
    </html>
  );
}
