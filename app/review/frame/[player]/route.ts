import { getCurrentPlayer } from "@/lib/auth";
import { listDeckCommanders, listDecks, listGames, listPlayers } from "@/lib/data";
import { REVIEW_YEAR, reviewData, reviewHtml } from "@/lib/review/data";

/** The review page itself, shown in a frame on /review so its own styles stay separate. */
export async function GET(_req: Request, { params }: { params: Promise<{ player: string }> }) {
  if (!(await getCurrentPlayer())) return new Response("Sign in first", { status: 401 });
  const { player } = await params;
  const [games, decks, players, cmds] = await Promise.all([
    listGames({ status: "approved" }),
    listDecks({ includeInactive: true }),
    listPlayers({ includeInactive: true }),
    listDeckCommanders(),
  ]);
  const data = reviewData(player, REVIEW_YEAR, games, decks, players, cmds);
  if (!data) return new Response("No such player", { status: 404 });
  return new Response(reviewHtml(data), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Frame-Options": "SAMEORIGIN" },
  });
}
