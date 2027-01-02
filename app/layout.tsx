import { YearSwitch } from "@/components/YearSwitch";
import { getYear, yearOptions } from "@/lib/year";
import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import Link from "next/link";
import { REVIEW_YEAR, reviewOpen } from "@/lib/review/data";
import { stopViewAsPlayerAction } from "@/app/actions";
import { getCurrentPlayer, getRealPlayer, viewingAsPlayer } from "@/lib/auth";
import { listFeedback, listJoinRequests, listGames } from "@/lib/data";
import { findDoubles } from "@/lib/doubles";
import { isAdmin } from "@/lib/permissions";
import { SignOutButton } from "@/components/AuthButtons";
import { Dropdown } from "@/components/Dropdown";
import { ThemePicker } from "@/components/ThemePicker";
import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import "./globals.css";

const barlow = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-barlow", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

const factionFont = localFont({ src: "./fonts/faction-symbols.woff2", variable: "--font-faction", display: "block", preload: false });

export const metadata: Metadata = { title: "Commander Tracker", description: "Our Commander games, decks and stats" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentPlayer();
  const admin = isAdmin(me);
  const previewing = !admin && (await viewingAsPlayer()) && isAdmin(await getRealPlayer());
  // Admin counts: read together (one Sheets request, usually from the cache).
  const [toReview, newFeedback, joining] = admin
    ? await Promise.all([
        listGames().then((g) => g.filter((x) => x.status === "pending").length + findDoubles(g).length),
        listFeedback().then((f) => f.filter((x) => x.status === "new").length),
        listJoinRequests().then((j) => j.length),
      ])
    : [0, 0, 0];
  const year = me ? await getYear() : "";
  const years = me ? yearOptions(await listGames({ status: "approved" }), year) : [];
  const theme = (await cookies()).get("theme")?.value;
  const themeAttr = theme === "light" || theme === "dark" ? theme : undefined;
  const adminBadge = toReview + newFeedback + joining;
  const review = reviewOpen();
  return (
    <html lang="en" data-theme={themeAttr} className={`${barlow.variable} ${inter.variable} ${factionFont.variable}`}>
      <body className={me ? "signed-in" : undefined}>
        <header className="topbar">
          <div className="wrap">
            <Link href="/" className="brand" aria-label="Commander Tracker, home">
              <Logo className="brand-mark" /><span className="brand-words"><span className="brand-first">Commander </span>Tracker</span>
            </Link>
            {me && (
              <>
                <nav className="nav" aria-label="Main">
                  <NavLink href="/games">Games</NavLink>
                  <NavLink href="/decks">Decks</NavLink>
                  <NavLink href="/players">Players</NavLink>
                  <NavLink href="/stats">Stats</NavLink>
                  {review && (
                    <NavLink href="/review" className="review-link">
                      <span className="hide-mid">{REVIEW_YEAR} in </span>Review
                    </NavLink>
                  )}
                </nav>
                <div className="bar-end">
                  <YearSwitch years={years} value={year} />
                  {admin && (
                    <Dropdown
                      align="right"
                      className="admin-menu"
                      label={
                        <>
                          Admin{adminBadge > 0 && <span className="badge count">{adminBadge}</span>}
                        </>
                      }
                    >
                      <NavLink href="/queue">
                        Queue{toReview > 0 && <span className="badge count">{toReview}</span>}
                      </NavLink>
                      <NavLink href="/admin#join-requests">
                        Players &amp; invites{joining > 0 && <span className="badge count">{joining}</span>}
                      </NavLink>
                      <NavLink href="/feedback">
                        Feedback{newFeedback > 0 && <span className="badge count">{newFeedback}</span>}
                      </NavLink>
                      <NavLink href="/guests">Guests</NavLink>
                      <NavLink href="/borrowed">Borrowed decks</NavLink>
                    </Dropdown>
                  )}
                  <Link href="/games/new" className="btn primary log-btn">
                    + Log game
                  </Link>
                  <Dropdown align="right" className="me-menu" label={<span className="me-name">{me.display_name}</span>}>
                    <NavLink href={`/players/${me.player_id}`}>Your profile</NavLink>
                    <NavLink href="/players" className="phone-only">
                      Players
                    </NavLink>
                    {review && (
                      <NavLink href="/review" className="phone-only review-menu-link">
                        {REVIEW_YEAR} in Review
                      </NavLink>
                    )}
                    {!admin && <NavLink href="/guests">Guests</NavLink>}
                    {!admin && <NavLink href="/feedback">Feedback &amp; ideas</NavLink>}
                    <div className="menu-sep">
                      <span className="small muted">Theme</span>
                      <ThemePicker initial={themeAttr ?? "system"} />
                    </div>
                    <div className="menu-sep">
                      <SignOutButton />
                    </div>
                  </Dropdown>
                </div>
              </>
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
        {me && (
          <nav className="tabbar" aria-label="Main">
            <NavLink href="/">Home</NavLink>
            <NavLink href="/games">Games</NavLink>
            <NavLink href="/games/new" className="tab-log">
              <span>+</span>Log
            </NavLink>
            <NavLink href="/decks">Decks</NavLink>
            <NavLink href="/stats">Stats</NavLink>
          </nav>
        )}
      </body>
    </html>
  );
}
