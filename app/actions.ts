"use server";

import type { GameWithSeats, Player } from "@/lib/schema";
import { archidektId, cleanDeckUrl, fetchArchidekt, isMoxfield, type ArchidektCommander } from "@/lib/decklist";
import { refreshPages } from "@/lib/refresh";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getRealPlayer, INVITE_COOKIE, JOIN_COOKIE, requireAdmin, requirePlayer, VIEW_AS_PLAYER_COOKIE } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import {
  AppError,
  addPlayerQuick,
  approveGame,
  assignGuestSeats,
  assignGuestSeatList,
  setPlayerAvatar,
  deleteDeck,
  addDeckNote,
  deleteDeckChange,
  syncDeckList,
  linkDeckCommanders,
  type CommanderLink,
  createDeck,
  createDecks,
  setCommanderArt,
  type BulkDeckItem,
  createGame,
  DoubleEntryError,
  keepBothGames,
  deleteGame,
  rejectGame,
  updateDeck,
  updateGame,
  getGame,
  upsertLookup,
  upsertPlayer,
  type DeckInput,
  type GameInput,
  addFeedback,
  updateFeedback,
  deleteFeedback,
  createInvite,
  cancelInvites,
  inviteInfo,
  moveBorrowedGames,
  addComment,
  deleteComment,
  editComment,
  setCommentHidden,
  setDeckListUrl,
  setDeckArtPosition,
  mergeCardArt,
  swapPartners,
  createGroupInvite,
  decideJoinRequest,
  groupInviteOk,
} from "@/lib/data";

export type ActionResult = { ok: true; id: string } | { ok: false; error: string };

async function attempt(fn: () => Promise<string>): Promise<ActionResult> {
  try {
    return { ok: true, id: await fn() };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong saving that. Try again in a moment." };
  }
}

/** A new game that looks already logged comes back with `double`, unless the player has said it's a different one. */
export async function saveGame(payload: {
  id?: string;
  rev?: number;
  input: GameInput;
  evenIfDouble?: boolean;
}): Promise<ActionResult | { ok: false; error: string; double: { game_id: string; day_game_no: number; submitted_by: string } }> {
  const actor = await requirePlayer();
  let double: GameWithSeats | undefined;
  const res = await attempt(async () => {
    if (payload.id) return (await updateGame(payload.id, payload.input, payload.rev ?? 0, actor)).game_id;
    try {
      return (await createGame(payload.input, actor, { evenIfDouble: payload.evenIfDouble })).game_id;
    } catch (e) {
      if (e instanceof DoubleEntryError) double = e.like;
      throw e;
    }
  });
  if (!res.ok && double) return { ...res, double: { game_id: double.game_id, day_game_no: double.day_game_no, submitted_by: double.submitted_by } };
  if (res.ok) refreshPages();
  return res;
}

export async function approveGameAction(formData: FormData) {
  const actor = await requireAdmin();
  await approveGame(String(formData.get("id")), actor);
  refreshPages();
}

export async function rejectGameAction(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id"));
  const reason = String(formData.get("reason") ?? "");
  try {
    await rejectGame(id, actor, reason);
  } catch (e) {
    if (e instanceof AppError) redirect(`/queue?error=${encodeURIComponent(e.message)}#${id}`);
    throw e;
  }
  refreshPages();
}

export async function deleteGameAction(formData: FormData) {
  const actor = await requireAdmin();
  await deleteGame(String(formData.get("id")), actor);
  refreshPages();
  redirect(formData.get("back") === "queue" ? "/queue" : "/games");
}

/** Queue, possible double entries: both games were really played. */
export async function keepBothGamesAction(formData: FormData) {
  const actor = await requireAdmin();
  try {
    await keepBothGames(String(formData.get("id")), String(formData.get("other")), actor);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/queue?error=${encodeURIComponent(e.message)}`);
  }
  refreshPages();
}

export async function saveDeck(payload: { id?: string; active?: boolean; input: DeckInput }): Promise<ActionResult> {
  const actor = await requirePlayer();
  const res = await attempt(async () =>
    payload.id
      ? (await updateDeck(payload.id, { ...payload.input, active: payload.active }, actor)).deck_id
      : (await createDeck(payload.input, actor)).deck_id,
  );
  // A new deck with an Archidekt link: save its list now (best effort).
  if (res.ok && !payload.id && archidektId(payload.input.list_url ?? "")) await syncDeckList(res.id, {}, actor).catch(() => {});
  if (res.ok) refreshPages();
  return res;
}

export type BulkResult = { ok: true; id: string } | { ok: false; error: string };

/** "Add several decks": add them all in one go. Problems come back per deck; the others are still added. */
export async function addDecksAction(ownerId: string, items: BulkDeckItem[]): Promise<{ ok: true; results: BulkResult[] } | { ok: false; error: string }> {
  const actor = await requirePlayer();
  try {
    const results = await createDecks(ownerId, items, actor);
    refreshPages();
    return { ok: true, results: results.map((r) => (r.ok ? { ok: true, id: r.deck.deck_id } : r)) };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong saving those. Check the Decks page before trying again." };
  }
}

/** After adding several decks: save the art picked for their commanders. */
export async function setCommanderArtAction(picks: { deck_id: string; slot: number; scryfall_id: string; image: string }[]): Promise<ActionResult> {
  const actor = await requirePlayer();
  const res = await attempt(async () => {
    await setCommanderArt(picks, actor);
    return "";
  });
  if (res.ok) refreshPages();
  return res;
}

export type DeckLinkPreview =
  | { ok: true; source: "archidekt"; url: string; name: string; bracket: string; commanders: ArchidektCommander[] }
  | { ok: true; source: "moxfield"; url: string }
  | { ok: false; error: string };

/** New deck form: read a pasted Archidekt link (Moxfield doesn't allow it; its link is just kept). */
export async function previewDeckLinkAction(raw: string): Promise<DeckLinkPreview> {
  await requirePlayer();
  const url = cleanDeckUrl(raw);
  if (isMoxfield(url)) return { ok: true, source: "moxfield", url };
  const id = archidektId(url);
  if (!id) return { ok: false, error: "That isn't a Moxfield or Archidekt deck link" };
  try {
    const a = await fetchArchidekt(id);
    return { ok: true, source: "archidekt", url, name: a.name, bracket: a.bracket, commanders: a.commanders };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Deck editor: delete a deck that was never played. */
export async function deleteDeckAction(id: string): Promise<ActionResult> {
  const actor = await requirePlayer();
  const res = await attempt(async () => {
    await deleteDeck(id, actor);
    return id;
  });
  if (res.ok) refreshPages();
  return res;
}

/** Add a newcomer from the game form; returns the new player's id. */
export async function addPlayerAction(name: string): Promise<ActionResult> {
  const actor = await requirePlayer();
  const res = await attempt(async () => (await addPlayerQuick(name, actor)).player_id);
  if (res.ok) refreshPages();
  return res;
}

/** Deck page: history actions. Each returns to the deck page with a message. */
async function deckHistoryStep(formData: FormData, run: (deckId: string) => Promise<string>) {
  const deckId = String(formData.get("deck_id") ?? "");
  let msg: string;
  try {
    msg = await run(deckId);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/decks/${deckId}?error=${encodeURIComponent(e.message)}#history`);
  }
  refreshPages();
  redirect(`/decks/${deckId}?done=${encodeURIComponent(msg)}#history`);
}

export async function addDeckNoteAction(formData: FormData) {
  const actor = await requirePlayer();
  await deckHistoryStep(formData, async (id) => {
    await addDeckNote(id, { date: String(formData.get("date") ?? ""), summary: String(formData.get("summary") ?? "") }, actor);
    return "Added to the history.";
  });
}

export async function syncDeckListAction(formData: FormData) {
  const actor = await requirePlayer();
  const pasted = formData.get("list");
  await deckHistoryStep(formData, async (id) => (await syncDeckList(id, { pasted: pasted === null ? undefined : String(pasted) }, actor)).summary);
}

/** Deck page: make the second partner the first. */
export async function swapPartnersAction(formData: FormData) {
  const actor = await requirePlayer();
  const deckId = String(formData.get("deck_id") ?? "");
  try {
    await swapPartners(deckId, actor);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/decks/${deckId}?error=${encodeURIComponent(e.message)}`);
  }
  refreshPages();
  redirect(`/decks/${deckId}`);
}

/** Deck page: add (or change) the deck's Moxfield/Archidekt link. */
export async function setDeckListUrlAction(formData: FormData) {
  const actor = await requirePlayer();
  const deckId = String(formData.get("deck_id") ?? "");
  try {
    await setDeckListUrl(deckId, String(formData.get("url") ?? ""), actor);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/decks/${deckId}?error=${encodeURIComponent(e.message)}#decklist`);
  }
  refreshPages();
  redirect(`/decks/${deckId}?done=${encodeURIComponent("Deck link saved.")}#decklist`);
}

export async function deleteDeckChangeAction(formData: FormData) {
  const actor = await requirePlayer();
  await deckHistoryStep(formData, async () => {
    await deleteDeckChange(String(formData.get("change_id") ?? ""), actor);
    return "Removed from the history.";
  });
}

/** Queue: link many decks' commanders at once. Returns which decks failed and why. */
export async function bulkLinkAction(items: { deck_id: string; links: CommanderLink[] }[]) {
  const actor = await requireAdmin();
  const failed: { deck_id: string; error: string }[] = [];
  for (const it of items) {
    try {
      await linkDeckCommanders(it.deck_id, it.links, actor);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      failed.push({ deck_id: it.deck_id, error: e.message });
    }
  }
  refreshPages();
  return { linked: items.length - failed.length, failed };
}

/** Guests page, "named" groups: move the ticked seats ("game_id:seat") onto a player. */
export async function assignGuestPersonAction(formData: FormData) {
  const actor = await requirePlayer();
  const who = String(formData.get("person") ?? "");
  const choice = String(formData.get("player_id") ?? "");
  let message: string;
  try {
    const seats = formData
      .getAll("seat")
      .map(String)
      .map((v) => {
        const i = v.lastIndexOf(":");
        return { game_id: v.slice(0, i), seat: Number(v.slice(i + 1)) };
      })
      .filter((x) => x.game_id && x.seat > 0);
    const res = await assignGuestSeatList(
      {
        seats,
        playerId: choice && choice !== "__new__" ? choice : undefined,
        newPlayerName: choice === "__new__" ? String(formData.get("new_name") ?? "") : undefined,
      },
      actor,
    );
    message = `Moved ${res.moved} game${res.moved === 1 ? "" : "s"} for ${who}.${res.skipped.length ? ` Skipped: ${res.skipped.join("; ")}.` : ""}`;
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/guests?error=${encodeURIComponent(e.message)}`);
  }
  refreshPages();
  redirect(`/guests?done=${encodeURIComponent(message)}`);
}

/** Profile page: save the picked profile picture. */
export async function setAvatarAction(playerId: string, image: string, crop = ""): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requirePlayer();
  try {
    await setPlayerAvatar(playerId, image, actor, crop);
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
  refreshPages();
  return { ok: true };
}

/** Guest decks page: move a guest deck's seats onto a player. */
export async function assignGuestAction(formData: FormData) {
  const actor = await requirePlayer();
  const guestDeck = String(formData.get("guest_deck") ?? "");
  const choice = String(formData.get("player_id") ?? "");
  let message: string;
  try {
    const res = await assignGuestSeats(
      {
        guestDeck,
        gameIds: formData.getAll("game_id").map(String),
        playerId: choice && choice !== "__new__" ? choice : undefined,
        newPlayerName: choice === "__new__" ? String(formData.get("new_name") ?? "") : undefined,
      },
      actor,
    );
    message = `Moved ${res.moved} game${res.moved === 1 ? "" : "s"} of “${guestDeck}”.${res.skipped.length ? ` Skipped: ${res.skipped.join("; ")}.` : ""}`;
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/guests?error=${encodeURIComponent(e.message)}`);
  }
  refreshPages();
  redirect(`/guests?done=${encodeURIComponent(message)}`);
}

function back(path: string, error?: string): never {
  redirect(error ? `${path}?error=${encodeURIComponent(error)}` : path);
}

export async function savePlayerAction(formData: FormData) {
  const actor = await requireAdmin();
  let error: string | undefined;
  try {
    await upsertPlayer(
      {
        player_id: String(formData.get("player_id") ?? "") || undefined,
        display_name: String(formData.get("display_name") ?? ""),
        email: String(formData.get("email") ?? ""),
        role: formData.get("role") === "admin" ? "admin" : "player",
        active: formData.get("active") === "on",
      },
      actor,
    );
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    error = e.message;
  }
  refreshPages();
  back("/admin", error);
}

export async function saveLookupAction(formData: FormData) {
  const actor = await requireAdmin();
  const tab = formData.get("tab") === "Rules" ? "Rules" : "WinConditions";
  let error: string | undefined;
  try {
    await upsertLookup(
      tab,
      { id: String(formData.get("id") ?? "") || undefined, name: String(formData.get("name") ?? "") },
      actor,
    );
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    error = e.message;
  }
  refreshPages();
  back("/admin", error);
}

/** Feedback page: run one step, then come back with a message or an error. */
async function feedbackStep(fn: () => Promise<string>, anchor = "") {
  let message: string;
  try {
    message = await fn();
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/feedback?error=${encodeURIComponent(e.message)}${anchor}`);
  }
  refreshPages();
  redirect(`/feedback?done=${encodeURIComponent(message)}${anchor}`);
}

export async function addFeedbackAction(formData: FormData) {
  const actor = await requirePlayer();
  const kind = String(formData.get("kind") ?? "");
  await feedbackStep(async () => {
    await addFeedback(
      { kind, title: String(formData.get("title") ?? ""), details: String(formData.get("details") ?? ""), page: String(formData.get("page") ?? "") },
      actor,
    );
    return kind === "feature" ? "Thanks! Your idea is on the list." : "Thanks! Your bug report is on the list.";
  });
}

export async function updateFeedbackAction(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  await feedbackStep(async () => {
    await updateFeedback(id, { status: String(formData.get("status") ?? ""), reply: String(formData.get("reply") ?? "") }, actor);
    return "Saved.";
  }, `#${id}`);
}

export async function deleteFeedbackAction(formData: FormData) {
  const actor = await requirePlayer();
  await feedbackStep(async () => {
    await deleteFeedback(String(formData.get("id") ?? ""), actor);
    return "Deleted.";
  });
}

/** Admin: see the site as a regular player sees it (menus, pages, permissions). */
export async function viewAsPlayerAction() {
  const real = await getRealPlayer();
  if (!real || !isAdmin(real)) redirect("/");
  (await cookies()).set(VIEW_AS_PLAYER_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  refreshPages();
  redirect("/");
}

/** Back to the admin view. Checks the real role, so it only works for real admins. */
export async function stopViewAsPlayerAction() {
  (await cookies()).delete(VIEW_AS_PLAYER_COOKIE);
  refreshPages();
  redirect("/admin");
}

/** Admin page: make (or remake) a player's invite link. */
export async function createInviteAction(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("player_id") ?? "");
  try {
    await createInvite(id, actor);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e.message)}#p-${id}`);
  }
  refreshPages();
  redirect(`/admin?invited=${encodeURIComponent(id)}#p-${id}`);
}

export async function cancelInviteAction(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("player_id") ?? "");
  await cancelInvites(id, actor);
  refreshPages();
  redirect(`/admin#p-${id}`);
}

/** Invite page, just before Google sign-in: remember which link this is (for 30 minutes). */
export async function rememberInviteAction(token: string) {
  if ("error" in (await inviteInfo(token))) return;
  (await cookies()).set(INVITE_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 60 });
}

/** Borrowed decks page: move the ticked games onto the owner's deck. */
export async function moveBorrowedAction(formData: FormData) {
  const actor = await requireAdmin();
  const fromDeckId = String(formData.get("from") ?? "");
  let message: string;
  try {
    const res = await moveBorrowedGames(
      {
        fromDeckId,
        ownerId: String(formData.get("owner") ?? ""),
        intoDeckId: String(formData.get("into") ?? "") || undefined,
        gameIds: formData.getAll("game_id").map(String),
      },
      actor,
    );
    message = `Moved ${res.moved} game${res.moved === 1 ? "" : "s"} onto ${String(formData.get("owner_name") ?? "")}'s ${res.into.name}.${res.deletedFrom ? " The empty copy was deleted." : ""}`;
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/borrowed?error=${encodeURIComponent(e.message)}`);
  }
  refreshPages();
  redirect(`/borrowed?done=${encodeURIComponent(message)}`);
}

/** Shared invite page, just before Google sign-in: remember who they say they are. */
export async function rememberJoinAction(token: string, choice: { player_id?: string; new_name?: string }) {
  if (!(await groupInviteOk(token))) return;
  const value = JSON.stringify({ token, player_id: String(choice.player_id ?? "").slice(0, 80), new_name: String(choice.new_name ?? "").slice(0, 40) });
  (await cookies()).set(JOIN_COOKIE, value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 60 });
}

/** Admin: make (or replace) the shared invite link. */
export async function createGroupInviteAction() {
  const actor = await requireAdmin();
  await createGroupInvite(actor);
  refreshPages();
  redirect("/admin?invited=*#group-invite");
}

/** Admin: stop the shared link working. */
export async function cancelGroupInviteAction() {
  const actor = await requireAdmin();
  await cancelInvites("*", actor);
  refreshPages();
  redirect("/admin#group-invite");
}

/** Admin: approve or turn down someone who asked to join through the shared link. */
export async function decideJoinAction(formData: FormData) {
  const actor = await requireAdmin();
  const approve = formData.get("decision") === "approve";
  try {
    await decideJoinRequest(String(formData.get("request_id") ?? ""), approve, actor, String(formData.get("player_id") ?? "") || undefined);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e.message)}#join-requests`);
  }
  refreshPages();
  redirect("/admin#join-requests");
}

/** Where a comment form returns to: the game or deck page it's on. */
function commentPage(formData: FormData): { type: "game" | "deck"; id: string; path: string } {
  const type = formData.get("target_type") === "deck" ? "deck" : "game";
  const id = String(formData.get("target_id") ?? "");
  return { type, id, path: `/${type === "deck" ? "decks" : "games"}/${encodeURIComponent(id)}` };
}

async function commentStep(formData: FormData, run: (actor: Player) => Promise<{ comment_id: string } | void>, anchor?: string) {
  const actor = await requirePlayer();
  const page = commentPage(formData);
  let id = "";
  try {
    id = (await run(actor))?.comment_id ?? "";
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(`${page.path}?cerror=${encodeURIComponent(e.message)}#comments`);
  }
  refreshPages();
  redirect(`${page.path}#${anchor ?? (id || "comments")}`);
}

/** Post a comment on a game or deck, or reply to one (parent_id). */
export async function addCommentAction(formData: FormData) {
  const { type, id } = commentPage(formData);
  await commentStep(formData, (actor) =>
    addComment({ type, targetId: id, parentId: String(formData.get("parent_id") ?? "") || undefined, body: String(formData.get("body") ?? "") }, actor),
  );
}

export async function editCommentAction(formData: FormData) {
  await commentStep(formData, (actor) => editComment(String(formData.get("comment_id") ?? ""), String(formData.get("body") ?? ""), actor));
}

export async function deleteCommentAction(formData: FormData) {
  await commentStep(formData, async (actor) => void (await deleteComment(String(formData.get("comment_id") ?? ""), actor)), "comments");
}

/** Deck owner or admin: hide a comment, or show it again. */
export async function hideCommentAction(formData: FormData) {
  await commentStep(formData, (actor) => setCommentHidden(String(formData.get("comment_id") ?? ""), formData.get("hide") === "1", actor));
}

/** The site theme for this device: System, Light or Dark. */
export async function setThemeAction(theme: string) {
  const jar = await cookies();
  if (theme === "light" || theme === "dark") jar.set("theme", theme, { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax" });
  else jar.delete("theme");
}

/** "Still to finish" on home: an unfinished game was a draw after all. */
export async function markDrawAction(formData: FormData) {
  const actor = await requirePlayer();
  const id = String(formData.get("game_id") ?? "");
  const g = await getGame(id);
  if (!g || g.result !== "unfinished") return;
  await updateGame(
    id,
    {
      date: g.date,
      result: "draw",
      brackets: g.brackets as GameInput["brackets"],
      win_conditions: [],
      additional_rules: g.additional_rules,
      notes: g.notes,
      seats: g.seats.map((s) => ({ player_id: s.player_id, deck_id: s.deck_id, is_winner: false, guest_deck: s.guest_deck ?? "" })),
    },
    g.rev,
    actor,
  );
  refreshPages();
}

/** Deck page: save where the commander art sits in wide crops. */
export async function setDeckArtPositionAction(deckId: string, y: number): Promise<ActionResult> {
  const actor = await requirePlayer();
  const res = await attempt(async () => {
    await setDeckArtPosition(deckId, y, actor);
    return deckId;
  });
  if (res.ok) refreshPages();
  return res;
}

/** Edit deck: the art one card shows in the decklist (a Scryfall card id; "" for the default). */
export async function setCardArtAction(deckId: string, card: string, print: string): Promise<ActionResult> {
  const actor = await requirePlayer();
  const res = await attempt(async () => {
    await mergeCardArt(deckId, { [card]: print }, actor);
    return deckId;
  });
  if (res.ok) refreshPages();
  return res;
}

/** The year switch: which games count toward records and stats. */
export async function setYearAction(year: string) {
  const jar = await cookies();
  // All time is the default, so it isn't saved.
  if (year === "all") jar.delete("year");
  else if (/^\d{4}$/.test(year)) jar.set("year", year, { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax" });
}

/** Home: show everyone's recent games, or just yours. */
export async function setHomeScopeAction(scope: string) {
  const jar = await cookies();
  // "Just mine" is the default, so only "Everyone" is saved.
  if (scope === "all") jar.set("home_games", "all", { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax" });
  else jar.delete("home_games");
}
