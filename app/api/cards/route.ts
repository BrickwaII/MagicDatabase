import { NextResponse } from "next/server";
import { getRealPlayer } from "@/lib/auth";
import { cardInfo } from "@/lib/cardInfo";

/** POST { names: string[], prints?: { [name]: printing } } → { cards: { [name]: CardInfo } }. Signed-in players only. */
export async function POST(req: Request) {
  if (!(await getRealPlayer())) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { names?: unknown; prints?: unknown };
  const names = Array.isArray(body.names) ? body.names.filter((n): n is string => typeof n === "string" && n.length < 200).slice(0, 600) : [];
  try {
    const prints =
      body.prints && typeof body.prints === "object"
        ? Object.fromEntries(Object.entries(body.prints as Record<string, unknown>).filter(([k, v]) => typeof v === "string" && k.length < 200 && v.length < 60)) as Record<string, string>
        : {};
    return NextResponse.json({ cards: await cardInfo(names, prints) }, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
