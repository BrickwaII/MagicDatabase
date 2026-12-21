import { getServerSession, type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPlayerByEmail } from "./data";
import { isAdmin } from "./permissions";
import type { Player } from "./schema";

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
        const p = creds?.email ? await getPlayerByEmail(creds.email) : null;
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
      return (await getPlayerByEmail(user.email)) ? true : "/login?error=NotInvited";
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
