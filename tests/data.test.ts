import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addPlayerQuick,
  approveGame,
  assignGuestSeats,
  assignGuestSeatList,
  createDeck,
  createDecks,
  setCommanderArt,
  createInvite,
  claimInvite,
  inviteInfo,
  addComment,
  deleteComment,
  editComment,
  listComments,
  setCommentHidden,
  createGroupInvite,
  decideJoinRequest,
  listJoinRequests,
  requestJoin,
  unclaimedPlayers,
  openInvites,
  addFeedback,
  updateFeedback,
  deleteFeedback,
  listFeedback,
  deleteDeck,
  createGame,
  getDeck,
  getGame,
  getPlayer,
  invalidate,
  addDeckNote,
  linkDeckCommanders,
  listDeckChanges,
  listDecks,
  syncDeckList,
  updateDeck,
  listDeckCommanders,
  setPlayerAvatar,
  listGames,
  rejectGame,
  StaleError,
  updateGame,
  upsertPlayer,
  type GameInput,
} from "@/lib/data";
import { serialize, type Player } from "@/lib/schema";
import { setStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";

const henry: Player = { player_id: "henry", display_name: "Henry", email: "h@x.com", role: "admin", active: true, avatar: "", avatar_crop: "" };
const sam: Player = { player_id: "sam", display_name: "Sam", email: "s@x.com", role: "player", active: true, avatar: "", avatar_crop: "" };
const alex: Player = { player_id: "alex", display_name: "Alex", email: "a@x.com", role: "player", active: true, avatar: "", avatar_crop: "" };
const kim: Player = { player_id: "kim", display_name: "Kim", email: "k@x.com", role: "player", active: true, avatar: "", avatar_crop: "" };

let store: LocalStore;

beforeEach(async () => {
  store = new LocalStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ct-")), "db.json"));
  setStore(store);
  invalidate();
  await store.ensureTabs();
  await store.replaceAll("Players", [henry, sam, alex, kim].map(serialize.player));
  await store.replaceAll("WinConditions", [{ id: "combat", name: "Combat" }]);
  for (const [owner, name] of [["henry", "Tifa"], ["sam", "Tidus"], ["alex", "Kilo"], ["kim", "Tidus"]]) {
    const actor = [henry, sam, alex, kim].find((p) => p.player_id === owner)!;
    await createDeck({ owner_player_id: owner, name, colors: "wu", commanders: [{ role: "commander", typed_name: name }] }, actor);
  }
});

async function deckOf(owner: string) {
  const rows = await store.getRows("Decks");
  return rows.find((r) => r.data.owner_player_id === owner)!.data.deck_id;
}

async function input(over: Partial<GameInput> = {}): Promise<GameInput> {
  return {
    date: "2026-03-01",
    result: "won",
    brackets: ["3"],
    win_conditions: ["combat"],
    seats: [
      { player_id: "sam", deck_id: await deckOf("sam"), is_winner: true },
      { player_id: "alex", deck_id: await deckOf("alex") },
      { player_id: "RANDOM", deck_id: "ignored" },
    ],
    ...over,
  };
}

describe("games", () => {
  it("counts every signed-in player's game straight away", async () => {
    const g1 = await createGame(await input(), sam, { evenIfDouble: true });
    expect(g1).toMatchObject({ status: "approved", approved_by: "" });
    expect(g1.seats[2]).toMatchObject({ player_id: "RANDOM", deck_id: "" });
    const g2 = await createGame(await input(), henry, { evenIfDouble: true });
    expect(g2).toMatchObject({ status: "approved", approved_by: "henry" });
  });

  it("numbers games per day", async () => {
    const a = await createGame(await input(), henry, { evenIfDouble: true });
    const b = await createGame(await input(), henry, { evenIfDouble: true });
    const c = await createGame(await input({ date: "2026-03-02" }), henry, { evenIfDouble: true });
    expect([a.day_game_no, b.day_game_no, c.day_game_no]).toEqual([1, 2, 1]);
  });

  it("validates winners, seats and duplicate players", async () => {
    const base = await input();
    await expect(createGame({ ...base, seats: base.seats.slice(0, 2) }, sam)).rejects.toThrow(/at least 3/);
    await expect(createGame({ ...base, seats: base.seats.map((s) => ({ ...s, is_winner: false })) }, sam)).rejects.toThrow(/winner/);
    await expect(createGame({ ...base, seats: [base.seats[0], base.seats[0], base.seats[1]] }, sam)).rejects.toThrow(/once/);
    await expect(createGame({ ...base, seats: base.seats.map((s) => ({ ...s, is_winner: true })) }, sam)).rejects.toThrow(/Only one player/);
    const draw = await createGame({ ...base, result: "draw" }, henry);
    expect(draw.seats.every((s) => !s.is_winner)).toBe(true);
    expect(draw.win_conditions).toEqual([]);
  });

  it("lets seated players edit, keeps approved games approved, and rejects stale saves", async () => {
    const g = await createGame(await input(), henry);
    await expect(updateGame(g.game_id, await input(), g.rev, kim)).rejects.toThrow(/games you played in/);
    const edited = await updateGame(g.game_id, await input({ notes: "fixed" }), g.rev, alex);
    expect(edited).toMatchObject({ status: "approved", notes: "fixed", rev: 2 });
    await expect(updateGame(g.game_id, await input(), g.rev, alex)).rejects.toBeInstanceOf(StaleError);
    expect((await getGame(g.game_id))!.seats).toHaveLength(3);
  });

  it("approves and rejects (admin only, reason required)", async () => {
    const g = await createGame(await input(), sam);
    await expect(approveGame(g.game_id, sam)).rejects.toThrow(/admins/);
    await expect(rejectGame(g.game_id, henry, " ")).rejects.toThrow(/reason/);
    await rejectGame(g.game_id, henry, "wrong date");
    expect((await getGame(g.game_id))!).toMatchObject({ status: "rejected", reject_reason: "wrong date" });
    await approveGame(g.game_id, henry);
    expect((await listGames({ status: "approved" })).map((x) => x.game_id)).toContain(g.game_id);
    const audit = (await store.getRows("AuditLog")).map((r) => r.data.action);
    expect(audit).toEqual(expect.arrayContaining(["create", "reject", "approve"]));
  });
});

describe("decks and players", () => {
  it("allows the same deck name for different owners, or the same owner in other colours", async () => {
    await expect(createDeck({ owner_player_id: "sam", name: "tidus", colors: "UW" }, sam)).rejects.toThrow(/already has/);
    const red = await createDeck({ owner_player_id: "sam", name: "Tidus", colors: "R" }, sam);
    expect(red).toMatchObject({ name: "Tidus", colors: "R" });
    await expect(createDeck({ owner_player_id: "alex", name: "Other" }, sam)).rejects.toThrow(/own decks/);
    const d = await createDeck(
      { owner_player_id: "sam", name: "Thras", colors: "", commanders: [{ role: "commander", scryfall_oracle_id: "abc", card_name: "Thrasios" }] },
      sam,
    );
    expect(d).toMatchObject({ commander_status: "resolved", colors: "C" });
  });

  it("lets any player add a newcomer, then add a deck for them", async () => {
    const adam = await addPlayerQuick("  Adam  ", sam);
    expect(adam).toMatchObject({ player_id: "adam", display_name: "Adam", email: "", role: "player", active: true, avatar: "", avatar_crop: "" });
    await expect(addPlayerQuick("adam", alex)).rejects.toThrow(/already a player/);
    await expect(addPlayerQuick("Random", alex)).rejects.toThrow(/Guest/);
    // Adam has no login, so Sam may add his deck; Alex has one, so Sam may not add Alex's.
    await expect(createDeck({ owner_player_id: "adam", name: "Atraxa", colors: "WUBG" }, sam)).resolves.toMatchObject({ owner_player_id: "adam" });
    await expect(createDeck({ owner_player_id: "alex", name: "Nope" }, sam)).rejects.toThrow(/own decks/);
  });

  it("assigns a guest deck's seats to a player, skipping games they already sat in", async () => {
    const base = await input();
    const guestSeat = { player_id: "RANDOM", deck_id: "", is_winner: false, guest_deck: "🟥Mr House" };
    const g1 = await createGame({ ...base, seats: [...base.seats.slice(0, 2), guestSeat] }, henry);
    const g2 = await createGame({ ...base, seats: [...base.seats.slice(0, 2), { ...guestSeat, guest_deck: "mr house" }] }, henry);
    // Kim wasn't in the game, so can't change it; Pat is created but nothing moves.
    const nope = await assignGuestSeats({ guestDeck: "Mr House", gameIds: [g1.game_id], newPlayerName: "Pat" }, kim);
    expect(nope.moved).toBe(0);
    expect(nope.skipped[0]).toMatch(/only players in that game/);
    const res = await assignGuestSeats({ guestDeck: "Mr House", gameIds: [g1.game_id, g2.game_id], playerId: "pat" }, henry);
    expect(res.moved).toBe(2);
    const after = (await getGame(g2.game_id))!;
    const seat = after.seats[2];
    expect(seat).toMatchObject({ player_id: "pat", deck_id: res.deckId, guest_deck: "" });
    expect(after.rev).toBe(g2.rev + 1);
    // A later game reuses Pat's deck; a game Pat already sits in is skipped.
    const g3 = await createGame({ ...base, seats: [...base.seats.slice(0, 2), guestSeat] }, henry);
    const g4 = await createGame({ ...base, seats: [...base.seats.slice(0, 2), guestSeat, { ...guestSeat }] }, henry);
    await assignGuestSeats({ guestDeck: "Mr House", gameIds: [g4.game_id], playerId: "pat" }, henry);
    const again = await assignGuestSeats({ guestDeck: "Mr House", gameIds: [g3.game_id, g4.game_id], playerId: "pat" }, henry);
    expect(again).toMatchObject({ moved: 1, deckId: res.deckId });
    expect(again.skipped).toHaveLength(1);
  });

  it("names a deck after its commanders when no nickname is given", async () => {
    const d = await createDeck(
      { owner_player_id: "sam", name: " ", colors: "UR", commanders: [{ role: "commander", typed_name: "Pir" }, { role: "partner", typed_name: "Toothy" }, { role: "companion", typed_name: "Jegantha" }] },
      sam,
    );
    expect(d.name).toBe("Pir + Toothy");
    await expect(createDeck({ owner_player_id: "sam", name: "", colors: "U" }, sam)).rejects.toThrow(/nickname or a commander/);
  });

  it("bulk-links typed commanders and takes the colours from them", async () => {
    const d = await createDeck({ owner_player_id: "sam", name: "Mean Team", colors: "R", commanders: [{ role: "commander", typed_name: "Ikra" }, { role: "partner", typed_name: "Krark" }] }, sam);
    const img = "https://cards.scryfall.io/normal/front/a/b/ab.jpg";
    await linkDeckCommanders(
      d.deck_id,
      [
        { slot: 1, scryfall_oracle_id: "o1", card_name: "Ikra Shidiqi, the Usurper", scryfall_id: "p1", image: img, identity: "BG" },
        { slot: 2, scryfall_oracle_id: "o2", card_name: "Krark, the Thumbless", scryfall_id: "p2", image: img, identity: "R" },
      ],
      henry,
    );
    invalidate();
    const after = (await getDeck(d.deck_id))!;
    expect(after).toMatchObject({ name: "Mean Team", commander_status: "resolved" });
    expect(after.colors.split("").sort().join("")).toBe("BGR");
    expect((await listDeckCommanders(d.deck_id)).map((c) => [c.card_name, c.typed_name, c.image])).toEqual([
      ["Ikra Shidiqi, the Usurper", "Ikra", img],
      ["Krark, the Thumbless", "Krark", img],
    ]);
    await expect(
      linkDeckCommanders(d.deck_id, [{ slot: 1, scryfall_oracle_id: "o1", card_name: "x", scryfall_id: "", image: "https://evil.example/x.jpg", identity: "" }], henry),
    ).rejects.toThrow(/Scryfall/);
  });

  it("keeps a deck's history: added, bracket/commander changes, notes, pasted lists", async () => {
    const d = await createDeck({ owner_player_id: "sam", name: "Tifa", colors: "RGW", brand_new: true, commanders: [{ role: "commander", typed_name: "Tifa" }] }, sam);
    const base = { owner_player_id: "sam", name: "Tifa", colors: "RGW", notes: "" };
    // Linking the typed name to its card is not a commander change.
    await updateDeck(d.deck_id, { ...base, bracket: "3", commanders: [{ role: "commander", typed_name: "Tifa", scryfall_oracle_id: "o1", card_name: "Tifa Lockhart" }] }, sam);
    await updateDeck(d.deck_id, { ...base, bracket: "4", commanders: [{ role: "commander", typed_name: "Kalamax", scryfall_oracle_id: "o2", card_name: "Kalamax, the Stormsire" }] }, sam);
    await addDeckNote(d.deck_id, { date: "2026-01-05", summary: "Added more ramp" }, sam);
    await expect(addDeckNote(d.deck_id, { date: "2026-01-05", summary: "x" }, alex)).rejects.toThrow(/your own/);
    const first = await syncDeckList(d.deck_id, { pasted: "1 Sol Ring\n1 Arcane Signet" }, sam);
    expect(first.summary).toMatch(/saved \(2 cards\)/);
    const second = await syncDeckList(d.deck_id, { pasted: "1 Sol Ring\n1 Cultivate" }, sam);
    expect(second.summary).toMatch(/added Cultivate; removed Arcane Signet/);
    expect((await syncDeckList(d.deck_id, { pasted: "1 Sol Ring\n1 Cultivate" }, sam)).summary).toMatch(/No changes/);
    invalidate();
    const log = await listDeckChanges(d.deck_id);
    expect(log.map((c) => [c.kind, c.summary])).toEqual([
      ["note", "Added more ramp"],
      ["created", "Brand new deck, added to the tracker"],
      ["bracket", "Bracket not set → 3"],
      ["bracket", "Bracket 3 → 4"],
      ["commander", "Commander Tifa Lockhart → Kalamax, the Stormsire"],
      ["list", "Decklist first saved (2 cards)"],
      ["list", "+1 −1: added Cultivate; removed Arcane Signet"],
    ]);
  });

  it("lets players pick only their own profile picture", async () => {
    const img = "https://cards.scryfall.io/normal/front/a/b/ab.jpg";
    await setPlayerAvatar("sam", img, sam);
    invalidate();
    expect((await getPlayer("sam"))!.avatar).toBe(img);
    await expect(setPlayerAvatar("alex", img, sam)).rejects.toThrow(/your own/);
    await expect(setPlayerAvatar("sam", "https://evil.example/x.jpg", sam)).rejects.toThrow(/Scryfall/);
    await setPlayerAvatar("alex", img, henry);
  });

  it("only admins manage players, and can't demote themselves", async () => {
    await expect(upsertPlayer({ display_name: "New", email: "", role: "player", active: true }, sam)).rejects.toThrow();
    // Two people called Sam: the second needs a distinguishing name; ids stay unique either way.
    await expect(upsertPlayer({ display_name: "sam", email: "sam2@x.com", role: "player", active: true }, henry)).rejects.toThrow(/last initial/);
    const p = await upsertPlayer({ display_name: "Sam B.", email: "sam2@x.com", role: "player", active: true }, henry);
    expect(p.player_id).toBe("sam-b");
    await expect(upsertPlayer({ player_id: "alex", display_name: "Sam", email: "a@x.com", role: "player", active: true }, henry)).rejects.toThrow(/already a player called Sam/);
    await expect(addPlayerQuick("Sam", sam)).rejects.toThrow(/last initial/);
    await expect(upsertPlayer({ ...henry, role: "player" }, henry)).rejects.toThrow(/own admin/);
  });

  it("lets a player in the game assign a named guest's seats, one deck per deck name", async () => {
    const base = await input();
    const g1 = await createGame({ ...base, seats: [...base.seats.slice(0, 2), { player_id: "RANDOM", deck_id: "", guest_deck: "Kefka - David" }] }, henry);
    const g2 = await createGame({ ...base, seats: [...base.seats.slice(0, 2), { player_id: "RANDOM", deck_id: "", guest_deck: "Yue - David" }] }, henry);
    // Sam sat in both games, so Sam (not an admin) can do this.
    const res = await assignGuestSeatList({ seats: [{ game_id: g1.game_id, seat: 3 }, { game_id: g2.game_id, seat: 3 }], newPlayerName: "David" }, sam);
    expect(res.moved).toBe(2);
    expect(res.deckIds).toHaveLength(2);
    invalidate();
    const decks = await listDecks({ owner: "david" });
    expect(decks.map((d) => d.name).sort()).toEqual(["Kefka", "Yue"]);
    expect((await getGame(g1.game_id))!.seats[2]).toMatchObject({ player_id: "david", guest_deck: "" });
  });

  it("deletes only decks that were never played, and only your own (or as admin)", async () => {
    const d = await createDeck({ owner_player_id: "sam", name: "Test", colors: "R" }, sam);
    await expect(deleteDeck(d.deck_id, alex)).rejects.toThrow(/your own/);
    await deleteDeck(d.deck_id, sam);
    invalidate();
    expect(await getDeck(d.deck_id)).toBeNull();
    expect(await listDeckChanges(d.deck_id)).toEqual([]);
    await createGame(await input(), henry);
    await expect(deleteDeck(await deckOf("alex"), henry)).rejects.toThrow(/played in 1 game.*retire/);
  });

  it("takes feedback from anyone; only admins set status; senders delete only while new", async () => {
    const f = await addFeedback({ kind: "bug", title: "  Stats broken ", details: "x" }, sam);
    expect(f).toMatchObject({ kind: "bug", title: "Stats broken", status: "new", submitted_by: "sam" });
    await expect(addFeedback({ kind: "bug", title: " ", details: "" }, sam)).rejects.toThrow(/title/);
    await expect(updateFeedback(f.feedback_id, { status: "done", reply: "" }, sam)).rejects.toThrow(/admins/);
    await updateFeedback(f.feedback_id, { status: "planned", reply: "On it" }, henry);
    expect((await listFeedback())[0]).toMatchObject({ status: "planned", reply: "On it" });
    await expect(deleteFeedback(f.feedback_id, sam)).rejects.toThrow(/before an admin/);
    await deleteFeedback(f.feedback_id, henry);
    expect(await listFeedback()).toEqual([]);
  });

  it("invite links: admin-only, one use, attach the Google email, refuse an email in use", async () => {
    await expect(createInvite("sam", alex)).rejects.toThrow(/admins/);
    const first = await createInvite("sam", henry);
    const inv = await createInvite("sam", henry); // remaking replaces the first link
    expect("error" in (await inviteInfo(first.token))).toBe(true);
    expect(await openInvites()).toHaveLength(1);
    const alexEmail = (await getPlayer("alex"))!.email;
    if (alexEmail) await expect(claimInvite(inv.token, alexEmail)).rejects.toThrow(/already/);
    const p = await claimInvite(inv.token, "Sam.New@Gmail.com");
    expect(p).toMatchObject({ player_id: "sam", email: "sam.new@gmail.com" });
    invalidate();
    expect((await getPlayer("sam"))!.email).toBe("sam.new@gmail.com");
    await expect(claimInvite(inv.token, "someone@else.com")).rejects.toThrow(/already been used/);
  });

  it("shared invite link: pick a name, wait for an admin, then become that player", async () => {
    await expect(createGroupInvite(sam)).rejects.toThrow(/admins/);
    const link = await createGroupInvite(henry);
    // kim hasn't signed in yet (no email), so kim can be picked; sam can't.
    await upsertPlayer({ player_id: "kim", display_name: "Kim", email: "", role: "player", active: true }, henry);
    expect((await unclaimedPlayers()).map((p) => p.player_id)).toEqual(["kim"]);
    await expect(requestJoin(link.token, "x@gmail.com", "X", { player_id: "sam" })).rejects.toThrow(/already signed in/);
    await expect(requestJoin("nope", "x@gmail.com", "X", { player_id: "kim" })).rejects.toThrow(/expired/);
    const req = await requestJoin(link.token, "Kim@Gmail.com", "Kim K", { player_id: "kim" });
    await requestJoin(link.token, "new@gmail.com", "Newbie", { new_name: "Robin" });
    expect(await listJoinRequests()).toHaveLength(2);
    await expect(decideJoinRequest(req.request_id, true, sam)).rejects.toThrow(/admins/);
    expect(await decideJoinRequest(req.request_id, true, henry)).toMatchObject({ player_id: "kim", email: "kim@gmail.com" });
    const robin = (await listJoinRequests())[0];
    expect(await decideJoinRequest(robin.request_id, true, henry)).toMatchObject({ display_name: "Robin", email: "new@gmail.com" });
    expect(await listJoinRequests()).toEqual([]);
    // A new shared link replaces the old one.
    await createGroupInvite(henry);
    await expect(requestJoin(link.token, "y@gmail.com", "Y", { new_name: "Y" })).rejects.toThrow(/expired/);
  });

  it("comments on games and decks: replies, edit own, delete keeps the thread, owner can hide", async () => {
    const g = await createGame(await input(), sam);
    const at = { type: "game" as const, targetId: g.game_id };
    await expect(addComment({ ...at, body: "   " }, sam)).rejects.toThrow(/Write something/);
    await expect(addComment({ type: "game", targetId: "nope", body: "hi" }, sam)).rejects.toThrow(/not found/);
    const post = await addComment({ ...at, body: "Great game" }, sam);
    const reply = await addComment({ ...at, parentId: post.comment_id, body: "Agreed" }, alex);
    await expect(addComment({ ...at, parentId: "c_missing", body: "x" }, alex)).rejects.toThrow(/gone/);
    await expect(editComment(post.comment_id, "Hacked", alex)).rejects.toThrow(/your own/);
    await editComment(post.comment_id, "Great game!", sam);
    await expect(deleteComment(post.comment_id, alex)).rejects.toThrow(/your own/);
    await deleteComment(post.comment_id, sam); // has a reply: kept as [deleted]
    let list = await listComments("game", g.game_id);
    expect(list.map((c) => [c.comment_id === post.comment_id, c.deleted, c.body])).toEqual([[true, true, ""], [false, false, "Agreed"]]);
    await deleteComment(reply.comment_id, henry); // admin; no replies: removed
    expect((await listComments("game", g.game_id)).map((c) => c.comment_id)).toEqual([post.comment_id]);
    // Decks: the owner (sam) and admins can hide; others can't. Game comments: admins only.
    const deck = await deckOf("sam");
    const dc = await addComment({ type: "deck", targetId: deck, body: "Needs more ramp" }, alex);
    await expect(setCommentHidden(dc.comment_id, true, alex)).rejects.toThrow(/owner or an admin/);
    expect((await setCommentHidden(dc.comment_id, true, sam)).hidden_by).toBe("sam");
    expect((await setCommentHidden(dc.comment_id, false, henry)).hidden_by).toBe("");
    const gc = await addComment({ ...at, body: "x" }, alex);
    await expect(setCommentHidden(gc.comment_id, true, sam)).rejects.toThrow(/owner or an admin/);
    list = await listComments("deck", deck);
    expect(list).toHaveLength(1);
  });

  it("keeps a player's picture when an admin edits them", async () => {
    const img = "https://cards.scryfall.io/normal/front/a/b/ab.jpg";
    await setPlayerAvatar("sam", img, sam, "30,40,1.50");
    await upsertPlayer({ player_id: "sam", display_name: "Sammy", email: "s@x.com", role: "player", active: true }, henry);
    invalidate();
    expect(await getPlayer("sam")).toMatchObject({ display_name: "Sammy", avatar: img, avatar_crop: "30,40,1.50" });
  });
});

describe("adding several decks", () => {
  const cmd = (name: string) => [{ role: "commander" as const, scryfall_oracle_id: `o-${name}`, card_name: name, typed_name: name }];
  const noList = async () => {
    throw new Error("down");
  };
  it("adds them together, naming them after their commanders, and reports the ones it can't", async () => {
    const res = await createDecks(
      "sam",
      [
        { name: "", colors: "R", commanders: cmd("Krenko, Mob Boss") },
        { name: "Tidus", colors: "WU", commanders: cmd("Tidus") },
        { name: "", colors: "R", commanders: cmd("Krenko, Mob Boss") },
        { name: "Goblins", colors: "R", commanders: cmd("Krenko, Mob Boss") },
      ],
      sam,
      noList,
    );
    expect(res.map((r) => r.ok)).toEqual([true, false, false, true]);
    const names = (await listDecks({ owner: "sam" })).map((d) => d.name);
    expect(names).toEqual(["Goblins", "Krenko, Mob Boss", "Tidus"]);
    const first = res[0].ok ? res[0].deck : null;
    expect(first?.commander_status).toBe("resolved");
    expect((await listDeckChanges(first!.deck_id)).map((c) => c.kind)).toEqual(["created"]);
  });
  it("saves Archidekt lists, art and bracket, and still adds the deck when Archidekt is down", async () => {
    const item = { name: "", colors: "G", list_url: "https://archidekt.com/decks/123/x", commanders: cmd("Tifa Lockhart") };
    const print = "0000579f-7b35-4ed3-b44c-db2a538066fe";
    const [a] = await createDecks("sam", [item], sam, async () => ({ name: "x", commanders: [], cards: new Map([["Sol Ring", 1], ["Forest", 30]]), maybe: new Map(), prints: { "Sol Ring": print }, bracket: "4", updatedAt: "2026-12-01" }));
    const deck = a.ok ? (await getDeck(a.deck.deck_id))! : null;
    expect(deck).toMatchObject({ bracket: "4", card_art: { "Sol Ring": print } });
    expect((await listDeckChanges(deck!.deck_id)).map((c) => c.kind).sort()).toEqual(["created", "list"]);
    const [b] = await createDecks("alex", [item], alex, noList);
    expect(b.ok).toBe(true);
  });
  it("only lets you add your own, and set art on your own", async () => {
    await expect(createDecks("alex", [{ name: "X", colors: "R" }], sam, noList)).rejects.toThrow("your own");
    const [r] = await createDecks("sam", [{ name: "", colors: "R", commanders: cmd("Krenko, Mob Boss") }], sam, noList);
    const pick = { deck_id: r.ok ? r.deck.deck_id : "", slot: 1, scryfall_id: "new", image: "https://cards.scryfall.io/new.jpg" };
    await expect(setCommanderArt([pick], alex)).rejects.toThrow("your own");
    await expect(setCommanderArt([{ ...pick, image: "https://evil.example/x.jpg" }], sam)).rejects.toThrow("Scryfall");
    await setCommanderArt([pick], sam);
    expect((await listDeckCommanders(pick.deck_id))[0]).toMatchObject({ scryfall_id: "new", image: pick.image, card_name: "Krenko, Mob Boss" });
  });
});
