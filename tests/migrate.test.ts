import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { migrate, parseDate, readOldDeckTable, readOldFilters, splitDeckCell } from "@/lib/migrate";

describe("deck cells", () => {
  it("splits emoji color identity from the nickname", () => {
    expect(splitDeckCell("🟥🟩⬜Tifa")).toEqual({ colors: "WRG", name: "Tifa" });
    expect(splitDeckCell("🟦⬛ Kilo")).toEqual({ colors: "UB", name: "Kilo" });
    expect(splitDeckCell("Rainbow Dash")).toEqual({ colors: "", name: "Rainbow Dash" });
  });
  it("parses dates", () => {
    expect(parseDate("1/3/2026")).toBe("2026-01-03");
    expect(parseDate("2026-01-03")).toBe("2026-01-03");
    expect(parseDate("46025")).toBe("2026-01-03");
    expect(parseDate("nope")).toBeNull();
  });
});

describe("migrate", () => {
  const decks = parseCsv(`Henry,Sam,Alex
🟥🟩⬜Tifa,⬜🟦Tidus,🟦🟩Kilo
⬜🟦Tidus,⬜🟩Emmara,
`);
  const games = parseCsv(`Date,Game #,Seat Order,Player,Deck,Winner,Bracket,Win Condition,Additional Rules,Notes
1/3/2026,1,1,Henry,🟥🟩⬜Tifa,TRUE,"2, 3",Combat,Planeschase,fun one
,,2,Sam,⬜🟦Tidus,FALSE,,,,
,,3,Alex,🟦🟩Kilo,FALSE,,,,
,,4,RANDOM,,FALSE,,,,
,2,1,Sam,⬜🟩Emmara,FALSE,3,Combo,,
,,2,Henry,⬜🟦Tidus,FALSE,,,,
,,3,Alex,🟦🟩Kilo,TRUE,,,,
1/4/2026,1,2,Alex,🟦🟩Kilo,FALSE,4,Combat,,
,,1,Sam,⬜🟦Tidus,TRUE,,,,
,,3,Henry,🟥🟩⬜Tifa,FALSE,,,,
`);
  const data = parseCsv(`Players,Win Conditions,Additional Rules
Henry,Combat,Planechase
Sam,Combo,
Alex,,
`);
  const res = migrate({ games, decks, data });

  it("builds players, decks keyed by owner, and lookups", () => {
    expect(res.players.map((p) => p.player_id)).toEqual(["henry", "sam", "alex"]);
    const tidus = res.decks.filter((d) => d.name === "Tidus");
    expect(tidus.map((d) => d.owner_player_id).sort()).toEqual(["henry", "sam"]);
    expect(res.rules).toEqual([{ id: "planechase", name: "Planechase" }]);
  });

  it("fills down merged cells and groups rows into games", () => {
    expect(res.games).toHaveLength(3);
    const [g1, g2, g3] = res.games;
    expect(g1).toMatchObject({ date: "2026-01-03", day_game_no: 1, brackets: ["2", "3"], additional_rules: ["planechase"], status: "approved", result: "won" });
    expect(g2).toMatchObject({ date: "2026-01-03", day_game_no: 2, win_conditions: ["combo"] });
    expect(g3).toMatchObject({ date: "2026-01-04", day_game_no: 1 });
  });

  it("orders seats, maps guests and winners, and resolves each player's own deck", () => {
    const s1 = res.seats.filter((s) => s.game_id === res.games[0].game_id);
    expect(s1).toHaveLength(4);
    expect(s1[3]).toMatchObject({ player_id: "RANDOM", deck_id: "" });
    expect(s1[0]).toMatchObject({ player_id: "henry", is_winner: true });
    expect(s1[1].deck_id).toBe(res.decks.find((d) => d.owner_player_id === "sam" && d.name === "Tidus")!.deck_id);
    const s3 = res.seats.filter((s) => s.game_id === res.games[2].game_id);
    expect(s3.map((s) => s.player_id)).toEqual(["sam", "alex", "henry"]);
    expect(s3[0].is_winner).toBe(true);
  });
});

describe("migrate: the real Magic Records layout", () => {
  // Decks tab: column A holds row labels; a "/" in a name is a partner pair.
  const decks = parseCsv(`Player:,Henry,Sam,Alex
Decks:,🟦🟥⬜Kratos/Atreus,⬜🟦Tidus,🟦🟩Kilo
,🟥🟩⬜Tifa,,
`);
  // Real headers, helper columns on the right, turn order = row order, a guest
  // winner written as RANDOM_SeatN, and placeholder future rows with no players.
  const header =
    "Date,#,Players (In Turn Order),Decks,Winner,Bracket(s),Win Condition(s),Additional Rules(s),Notes,Player #,Winner #,DateFilled,Game#Filled,PlayersFilled,WinnerFilled,BracketFilled,RulesFilled,PlayerCountFilled,SeatNumber";
  const games = parseCsv(`${header}
1/3/2026,1,Henry,🟥🟩⬜Tifa,Henry,3,Combat Damage,Last Player Treasure,,1,1,x,x,x,x,x,x,x,x
,,Sam,⬜🟦Tidus,,,,,,2,0,x,x,x,x,x,x,x,x
,,Alex,🟦🟩Kilo,,,,,,3,0,x,x,x,x,x,x,x,x
1/3/2026,2,Alex,🟦🟩Kilo,RANDOM_Seat2,,Combo,,,1,0,x,x,x,x,x,x,x,x
,,RANDOM,,,,,,,2,1,x,x,x,x,x,x,x,x
,,Henry,🟦🟥⬜Kratos/Atreus,,,,,,3,0,x,x,x,x,x,x,x,x
1/4/2026,1,Sam,⬜🟦Tidus,Sam,4,Combat Damage,,,1,1,x,x,x,x,x,x,x,x
,,Henry,🟥🟩⬜Tifa,,,,,,2,0,x,x,x,x,x,x,x,x
,,Alex,🟦🟩Kilo,,,,,,3,0,x,x,x,x,x,x,x,x
1/5/2026,1,Sam,⬜🟦Tidus,Alex,,Combo,,,1,0,x,x,x,x,x,x,x,x
,,Alex,🟦🟩Kilo,,,,,,2,1,x,x,x,x,x,x,x,x
1/6/2026,1,,,,,,,,,,,,,,,,,
1/6/2026,2,,,,,,,,,,,,,,,,,
`);
  const data = parseCsv(`,,,
,Players,Win Conditions,Additional Rules
,Henry,Combat Damage,Planeschase
,Sam,Combo,Last Player Treasure
`);
  const res = migrate({ games, decks, data });
  const seatsOf = (i: number) => res.seats.filter((s) => s.game_id === res.games[i].game_id);

  it("ignores the Player:/Decks: label column", () => {
    expect(res.players.map((p) => p.player_id)).toEqual(["henry", "sam", "alex"]);
    expect(res.decks.filter((d) => d.owner_player_id === "henry").map((d) => d.name).sort()).toEqual(["Kratos/Atreus", "Tifa"]);
  });

  it("reads the real header row and skips placeholder rows silently", () => {
    expect(res.games).toHaveLength(3);
    expect(res.games.map((g) => [g.date, g.day_game_no])).toEqual([
      ["2026-01-03", 1],
      ["2026-01-03", 2],
      ["2026-01-04", 1],
    ]);
    expect(seatsOf(0).map((s) => s.player_id)).toEqual(["henry", "sam", "alex"]);
    expect(res.games[0]).toMatchObject({ brackets: ["3"], win_conditions: ["combat-damage"], additional_rules: ["last-player-treasure"] });
    expect(res.games[1].additional_rules).toEqual([]);
    expect(res.warnings.some((w) => /no player/.test(w))).toBe(false);
  });

  it("gives a RANDOM_SeatN win to the guest in that seat", () => {
    expect(seatsOf(1).map((s) => [s.player_id, s.is_winner])).toEqual([
      ["alex", false],
      ["RANDOM", true],
      ["henry", false],
    ]);
  });

  it("splits A/B deck names into commander + partner rows", () => {
    const kratos = res.decks.find((d) => d.name === "Kratos/Atreus")!;
    expect(res.deckCommanders.filter((c) => c.deck_id === kratos.deck_id).map((c) => [c.slot, c.role, c.typed_name])).toEqual([
      [1, "commander", "Kratos"],
      [2, "partner", "Atreus"],
    ]);
  });

  it("drops games with fewer than 3 players, with a warning", () => {
    expect(res.games.some((g) => g.date === "2026-01-05")).toBe(false);
    expect(res.seats.some((s) => s.game_id.startsWith("m_2026-01-05"))).toBe(false);
    expect(res.warnings.filter((w) => /only 2 players; not imported/.test(w))).toHaveLength(1);
  });

  it("keeps only typed brackets by default, and carries them forward with carryBrackets", () => {
    expect(res.games.map((g) => g.brackets)).toEqual([["3"], [], ["4"]]);
    const carried = migrate({ games, decks, data }, { carryBrackets: true });
    expect(carried.games.map((g) => g.brackets)).toEqual([["3"], ["3"], ["4"]]);
    // Rules are never carried forward.
    expect(carried.games.map((g) => g.additional_rules)).toEqual([["last-player-treasure"], [], []]);
  });
});

describe("old Player Statistics tab", () => {
  const grid = parseCsv(`,,,,,,,,,,
,Filters,,,,,Selected Player,Henry,,,
,Number of Players,"3, 4, 5",,,,,,,,
,Brackets Included,"2, 3, 4",,,,,,,,
,Ignore Additional Rules,"Planeschase, Emperor",,,,,,,,
,Ignore Players,RANDOM,,,,,,,,
,,,,,,,,,,
,,,,,,,,,,
,Player,Games,Wins,Win Rate,,Deck,Games,Wins,Win Rate,Last Played
,Henry,219,102,46.58%,,🟥🟩⬜Tifa,40,20,50.00%,12/1/2026
,Curtis,219,49,22.37%,,⬜🟦Tidus,12,3,25.00%,11/30/2026
`);
  it("reads the filter cells", () => {
    expect(readOldFilters(grid)).toEqual({
      podSizes: [3, 4, 5],
      brackets: ["2", "3", "4"],
      ignoredRules: ["Planechase", "Emperor"],
      ignoredPlayers: ["RANDOM"],
      selectedPlayer: "Henry",
    });
  });
  it("reads the deck table", () => {
    expect(readOldDeckTable(grid)).toEqual([
      { deck: "🟥🟩⬜Tifa", games: 40, wins: 20, lastPlayed: "2026-12-01" },
      { deck: "⬜🟦Tidus", games: 12, wins: 3, lastPlayed: "2026-11-30" },
    ]);
  });
});

describe("same deck name, different colors", () => {
  const decks = parseCsv(`Player:,Henry,Sam
Decks:,🟥Iron Man,🟥Iron Man
,🟦🟥Iron Man,
,🟦Iron Man,
`);
  const games = parseCsv(`Date,#,Players (In Turn Order),Decks,Winner
1/3/2026,1,Henry,🟦🟥Iron Man,Henry
,,Sam,🟥Iron Man,
,,Henry,🟦Iron Man,
`);
  const res = migrate({ games, decks });
  it("keeps them as separate decks told apart by colour", () => {
    const henry = res.decks.filter((d) => d.owner_player_id === "henry");
    expect(henry.map((d) => [d.deck_id, d.name, d.colors])).toEqual([
      ["d_henry_iron-man", "Iron Man", "R"],
      ["d_henry_iron-man-ur", "Iron Man", "UR"],
      ["d_henry_iron-man-u", "Iron Man", "U"],
    ]);
    expect(res.decks.find((d) => d.owner_player_id === "sam")!.name).toBe("Iron Man");
    expect(res.seats.map((s) => s.deck_id)).toEqual(["d_henry_iron-man-ur", "d_sam_iron-man", "d_henry_iron-man-u"]);
    expect(res.deckCommanders.filter((c) => c.deck_id.startsWith("d_henry")).map((c) => c.typed_name)).toEqual(["Iron Man", "Iron Man", "Iron Man"]);
  });
});

describe("guest decks", () => {
  it("keeps the deck a guest played", () => {
    const decks = parseCsv(`Player:,Henry,Sam\nDecks:,🟥Tifa,🟦Tidus\n`);
    const games = parseCsv(`Date,#,Players (In Turn Order),Decks,Winner\n1/3/2026,1,Henry,🟥Tifa,RANDOM_Seat3\n,,Sam,🟦Tidus,\n,,RANDOM,Mr House,\n`);
    const res = migrate({ games, decks });
    expect(res.seats.map((s) => [s.player_id, s.deck_id === "", s.guest_deck, s.is_winner])).toEqual([
      ["henry", false, "", false],
      ["sam", false, "", false],
      ["RANDOM", true, "Mr House", true],
    ]);
  });
});

describe("guest deck grouping", () => {
  it("groups by deck name and spots decks that share days but never a table", async () => {
    const { groupGuestDecks } = await import("@/lib/guests");
    const seat = (player_id: string, guest_deck = "", is_winner = false) => ({ player_id, guest_deck, is_winner, deck_id: "", seat: 1, game_id: "" });
    const game = (id: string, date: string, seats: ReturnType<typeof seat>[]) => ({
      game_id: id, day_game_no: 1, date, status: "approved" as const, result: "won" as const, brackets: [], win_conditions: [], additional_rules: [],
      notes: "", submitted_by: "", approved_by: "", rev: 1, reject_reason: "", seats: seats.map((s, i) => ({ ...s, game_id: id, seat: i + 1 })),
    });
    const groups = groupGuestDecks([
      game("a", "2026-01-01", [seat("curtis"), seat("RANDOM", "Kamiz", true)]),
      game("b", "2026-01-01", [seat("curtis"), seat("RANDOM", "Caesar")]),
      game("c", "2026-01-08", [seat("curtis"), seat("RANDOM", "kamiz")]),
      game("d", "2026-01-08", [seat("curtis"), seat("RANDOM", "Caesar"), seat("RANDOM", "Feather")]),
      game("e", "2026-01-15", [seat("curtis"), seat("RANDOM", "Feather"), seat("RANDOM", "Kamiz")]),
    ]);
    const kamiz = groups.find((g) => g.key === "kamiz")!;
    expect(kamiz).toMatchObject({ name: "Kamiz", wins: 1, first: "2026-01-01", last: "2026-01-15" });
    expect(kamiz.games).toHaveLength(3);
    expect(kamiz.companions).toEqual([{ player_id: "curtis", games: 3 }]);
    expect(kamiz.sameDays.map((o) => o.name)).toEqual(["Caesar"]); // Feather sat with Kamiz, so not the same person
  });
});

describe("deck name typos", () => {
  it("reads a near-miss spelling in the same colours as the player's deck", () => {
    const decks = parseCsv(`Player:,Henry,Sam\nDecks:,⬛🟩🟦Nine-Fingers Keane,🟦Tidus\n,🟥Tifa,\n`);
    const games = parseCsv(`Date,#,Players (In Turn Order),Decks,Winner\n1/3/2026,1,Henry,⬛🟩🟦Nine-Fingers Keae,Henry\n,,Sam,🟦Tidus,\n,,RANDOM,,\n1/4/2026,1,Henry,🟥Tifo,Henry\n,,Sam,🟦Tidus,\n,,RANDOM,,\n`);
    const res = migrate({ games, decks, deckDetails: parseCsv(`Player,Deck,Bracket,Notes\nHenry,⬛🟩🟦Nine-Fingers Keae,3,\n`) });
    expect(res.decks.filter((d) => d.owner_player_id === "henry").map((d) => d.name).sort()).toEqual(["Nine-Fingers Keane", "Tifa", "Tifo"]);
    expect(res.decks.find((d) => d.name === "Nine-Fingers Keane")!.bracket).toBe("3");
    expect(res.seats[0].deck_id).toBe(res.decks.find((d) => d.name === "Nine-Fingers Keane")!.deck_id);
    // Short names need an exact match: "Tifo" stays its own deck.
    expect(res.warnings.some((w) => /Keae.*typo/.test(w))).toBe(true);
  });
});

describe("guests named with their deck", () => {
  it("reads the person from 'Deck - Name' but not from hyphenated deck names", async () => {
    const { splitGuestName } = await import("@/lib/guests");
    expect(splitGuestName("🟥Kefka - David")).toEqual({ deck: "Kefka", person: "David" });
    expect(splitGuestName("Susan // 12th Doctor - Richard")).toEqual({ deck: "Susan // 12th Doctor", person: "Richard" });
    expect(splitGuestName("Amazing Spider-Man")).toEqual({ deck: "Amazing Spider-Man", person: "" });
    expect(splitGuestName("Green Goblin (Pickle Rick, lol)")).toEqual({ deck: "Green Goblin (Pickle Rick, lol)", person: "" });
  });

  it("groups by person and adds same-deck unnamed seats only when one person played that deck", async () => {
    const { groupGuestPeople } = await import("@/lib/guests");
    const seat = (player_id: string, guest_deck = "") => ({ player_id, guest_deck, is_winner: false, deck_id: "", seat: 1, game_id: "" });
    const game = (id: string, date: string, seats: ReturnType<typeof seat>[]) =>
      ({ game_id: id, day_game_no: 1, date, status: "approved", seats: seats.map((s, i) => ({ ...s, game_id: id, seat: i + 1 })) }) as never;
    const people = groupGuestPeople([
      game("a", "2026-01-01", [seat("curtis"), seat("RANDOM", "Kefka - David")]),
      game("b", "2026-01-08", [seat("curtis"), seat("RANDOM", "Kefka")]),
      game("c", "2026-01-15", [seat("curtis"), seat("RANDOM", "Tidus - Jim"), seat("RANDOM", "Tidus - Chris")]),
      game("d", "2026-01-22", [seat("curtis"), seat("RANDOM", "Tidus")]),
    ]);
    const david = people.find((p) => p.key === "david")!;
    expect(david.seats.map((s) => [s.game.game_id, s.named])).toEqual([
      ["a", true],
      ["b", false],
    ]);
    // Tidus was played by Jim and Chris, so the unnamed Tidus seat isn't guessed for either.
    expect(people.find((p) => p.key === "jim")!.seats).toHaveLength(1);
    expect(people.find((p) => p.key === "chris")!.seats).toHaveLength(1);
  });
});
