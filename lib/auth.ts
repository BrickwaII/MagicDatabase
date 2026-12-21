import { getServerSession, type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppError, claimInvite, getPlayerByEmail, requestJoin } from "./data";
import { isAdmin } from "./permissions";
import type { Player } from "./schema";

/** Set by the invite page just before Google sign-in, so sign-in knows which player to become. */
export const INVITE_COOKIE = "invite_token";
/** Set by the shared invite page: { token, player_id | new_name }, who they say they are. */
export const JOIN_COOKIE = "join_choice";

/**
 * The player for this email: the one it's already on, or, coming from an invite
 * link, the invited player (the email is attached and the link used up).
 */
async function playerForSignIn(email: string, googleName = ""): Promise<{ ok: true } | { ok: false; error: string }> {
  if (await getPlayerByEmail(email)) return { ok: true };
  const jar = await cookies();
  const join = jar.get(JOIN_COOKIE)?.value;
  if (join) {
    // Shared link: not in yet. Their request waits for an admin.
    jar.delete(JOIN_COOKIE);
    try {
      const c = JSON.parse(join) as { token: string; player_id?: string; new_name?: string };
      await requestJoin(c.token, email, googleName, c);
      return { ok: false, error: "JoinPending" };
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: `Invite:${e.message}` };
      if (e instanceof SyntaxError) return { ok: false, error: "NotInvited" };
      throw e;
    }
  }
  const token = jar.get(INVITE_COOKIE)?.value;
  if (!token) return { ok: false, error: "NotInvited" };
  try {
    await claimInvite(token, email);
    jar.delete(INVITE_COOKIE);
    return { ok: true };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: `Invite:${e.message}` };
    throw e;
  }
}

export const devLoginEnabled = () => process.env.DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";

const providers: NextAuthOptions["providers"] = [];
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET }),
  );
}
if (devLoginEnabled()) {
  providers.push(
    CredentialsProvider({
      id: "dev",
      name: "Dev login",
      credentials: { email: { label: "Players email", type: "email" } },
      async authorize(creds) {
        if (!creds?.email) return null;
        const r = await playerForSignIn(creds.email, "Dev user");
        if (!r.ok && r.error === "JoinPending") throw new Error("JoinPending");
        if (!r.ok) return null;
        const p = await getPlayerByEmail(creds.email);
        return p ? { id: p.player_id, email: p.email, name: p.display_name } : null;
      },
    }),
  );
}

export const authOptions: NextAuthOptions = {
  providers,
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    // The invite list is the Players tab: only active players with a matching email get in.
    async signIn({ user }) {
      if (!user.email) return false;
      const r = await playerForSignIn(user.email, user.name ?? "");
      if (r.ok) return true;
      return r.error === "NotInvited" || r.error === "JoinPending" ? `/login?error=${r.error}` : `/login?error=Invite&why=${encodeURIComponent(r.error.slice(7))}`;
    },
  },
};

/** Cookie an admin sets to see (and be limited to) what a regular player gets. */
export const VIEW_AS_PLAYER_COOKIE = "view_as_player";

/** The signed-in player as they really are, ignoring "view as player". */
export async function getRealPlayer(): Promise<Player | null> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  return email ? getPlayerByEmail(email) : null;
}

/** True while an admin is viewing the site as a regular player. */
export async function viewingAsPlayer(): Promise<boolean> {
  return (await cookies()).get(VIEW_AS_PLAYER_COOKIE)?.value === "1";
}

/**
 * The signed-in player, looked up fresh so role changes apply immediately.
 * An admin viewing as a player gets role "player" here, so every page, action
 * and permission check treats them exactly like one.
 */
export async function getCurrentPlayer(): Promise<Player | null> {
  const p = await getRealPlayer();
  if (p && isAdmin(p) && (await viewingAsPlayer())) return { ...p, role: "player" };
  return p;
}

export async function requirePlayer(): Promise<Player> {
  const p = await getCurrentPlayer();
  if (!p) redirect("/login");
  return p;
}

export async function requireAdmin(): Promise<Player> {
  const p = await requirePlayer();
  if (!isAdmin(p)) redirect("/");
  return p;
}
