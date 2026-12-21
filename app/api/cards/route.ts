import { NextResponse } from "next/server";
import { getRealPlayer } from "@/lib/auth";
import { cardInfo } from "@/lib/cardInfo";

/** POST { names: string[] } → { cards: { [name]: CardInfo } }. Signed-in players only. */
export async function POST(req: Request) {
  if (!(await getRealPlayer())) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { names?: unknown };
  const names = Array.isArray(body.names) ? body.names.filter((n): n is string => typeof n === "string" && n.length < 200).slice(0, 600) : [];
  try {
    return NextResponse.json({ cards: await cardInfo(names) }, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
