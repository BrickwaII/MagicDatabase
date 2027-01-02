import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { AppError, createDeck, createGame, deleteGame, DoubleEntryError, getGame, invalidate, keepBothGames, listGames, numberGames, StaleError, updateGame, type GameInput } from "@/lib/data";
import { findDoubles } from "@/lib/doubles";
import { serialize, type Game, type Player, type TabName } from "@/lib/schema";
import { getStore, setStore } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";

const player = (id: string, role: Player["role"] = "player"): Player => ({ player_id: id, display_name: id, email: `${id}@x.com`, role, active: true, avatar: "", avatar_crop: "" });
const people = [player("henry", "admin"), player("sam"), player("alex"), player("kim"), player("lee")];
const [henry, sam] = people;
const deck: Record<string, string> = {};

/** Every call takes a moment, like the Google Sheet, so saves overlap. */
class SlowStore extends LocalStore {
  private wait = () => new Promise((r) => setTimeout(r, 1 + Math.random() * 8));
  async getRows(tab: TabName) { await this.wait(); const r = await super.getRows(tab); await this.wait(); return r; }
  async appendRows(tab: TabName, rows: Record<string, string>[]) { await this.wait(); return super.appendRows(tab, rows); }
  async writeRows(c: Parameters<LocalStore["writeRows"]>[0]) { await this.wait(); return super.writeRows(c); }
}

const game = (ids: string[], winner: string, notes = ""): GameInput => ({ date: "2027-01-02", result: "won", notes, seats: ids.map((id) => ({ player_id: id, deck_id: deck[id], is_winner: id === winner })) });
const table = (g: { seats: { player_id: string }[] } | null) => g?.seats.map((s) => s.player_id).join(" ");

beforeEach(async () => {
  const store = new SlowStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ct-")), "db.json"));
  setStore(store);
  invalidate();
  await store.ensureTabs();
  await store.replaceAll("Players", people.map(serialize.player));
  for (const p of people) deck[p.player_id] = (await createDeck({ owner_player_id: p.player_id, name: `${p.player_id}'s`, colors: "R" }, p)).deck_id;
});

describe("people saving at the same time", () => {
  it("keeps every game's seats right while others are edited and deleted", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 8; i++) ids.push((await createGame(game(["henry", "sam", "alex", "kim"], "sam"), henry, { evenIfDouble: true })).game_id);
    await Promise.all([
      updateGame(ids[0], game(["sam", "henry", "alex"], "henry"), 1, henry),
      deleteGame(ids[1], henry),
      updateGame(ids[2], game(["kim", "lee", "alex", "sam", "henry"], "lee"), 1, henry),
      updateGame(ids[4], game(["lee", "sam", "henry"], "lee"), 1, sam),
      deleteGame(ids[5], henry),
      updateGame(ids[7], game(["alex", "sam", "kim"], "kim"), 1, sam),
    ]);
    invalidate();
    const after = await Promise.all(ids.map((id) => getGame(id)));
    expect(after.map(table)).toEqual(["sam henry alex", undefined, "kim lee alex sam henry", "henry sam alex kim", "lee sam henry", undefined, "henry sam alex kim", "alex sam kim"]);
    expect(after.filter(Boolean).every((g) => g!.seats.filter((s) => s.is_winner).length === 1)).toBe(true);
  });

  it("turns away the second of two edits to one game", async () => {
    const { game_id } = await createGame(game(["henry", "sam", "alex"], "sam"), henry);
    const res = await Promise.allSettled([
      updateGame(game_id, game(["henry", "sam", "alex"], "henry"), 1, henry),
      updateGame(game_id, game(["henry", "sam", "alex"], "alex"), 1, sam),
    ]);
    expect(res[0].status).toBe("fulfilled");
    expect(res[1]).toMatchObject({ status: "rejected", reason: expect.any(StaleError) });
    expect((await getGame(game_id))!.seats.find((s) => s.is_winner)!.player_id).toBe("henry");
  });

  it("tells someone whose save was replaced by another server's", async () => {
    const { game_id } = await createGame(game(["henry", "sam", "alex"], "sam"), henry);
    // Another server, which doesn't share this one's queue: its write lands right after ours.
    const store = getStore();
    const write = store.writeRows;
    store.writeRows = async (changes) => {
      await write(changes);
      const seat = (await store.getRows("GameSeats")).find((r) => r.data.game_id === game_id)!;
      await write([{ tab: "GameSeats", index: seat.index, row: { ...seat.data, player_id: "lee" } }]);
    };
    await expect(updateGame(game_id, game(["henry", "sam", "alex"], "henry"), 1, henry)).rejects.toThrow(/same moment/);
    await expect(updateGame(game_id, game(["henry", "sam", "alex"], "henry"), 1, henry)).rejects.toThrow(AppError);
  });

  it("catches two people logging the same game at once, and remembers when both were real", async () => {
    const input = game(["henry", "sam", "alex"], "sam");
    const res = await Promise.allSettled([createGame(input, henry), createGame(input, sam)]);
    expect(res[1]).toMatchObject({ status: "rejected", reason: expect.any(DoubleEntryError) });
    await createGame(input, sam, { evenIfDouble: true });
    const [d] = findDoubles(await listGames());
    expect(d).toMatchObject({ differentPeople: true });
    await expect(keepBothGames(d.game.game_id, d.like.game_id, sam)).rejects.toThrow("admins");
    await keepBothGames(d.game.game_id, d.like.game_id, henry);
    expect(findDoubles(await listGames())).toEqual([]);
    // A later edit keeps the admin's answer.
    await updateGame(d.game.game_id, { ...input, notes: "close one" }, 1, sam);
    expect(findDoubles(await listGames())).toEqual([]);
  });

  it("gives games logged together different numbers", async () => {
    await Promise.all([1, 2, 3].map(() => createGame(game(["henry", "sam", "alex"], "sam"), henry, { evenIfDouble: true })));
    expect((await listGames()).map((g) => g.day_game_no)).toEqual([3, 2, 1]);
    const g = (id: string, day_game_no: number, date = "2027-01-02") => ({ game_id: id, day_game_no, date }) as Game;
    expect(numberGames([g("a", 1), g("b", 2), g("c", 2), g("d", 3), g("e", 2, "2027-01-03")]).map((x) => x.day_game_no)).toEqual([1, 2, 3, 4, 2]);
  });
});
