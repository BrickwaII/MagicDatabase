import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import { inYear, thisYear, yearOptions } from "@/lib/year";

describe("year switch", () => {
  const games = [{ date: "2026-12-31" }, { date: "2027-01-01" }, { date: "2025-06-01" }];
  it("keeps only the chosen year's games", () => {
    expect(inYear(games, "2026").map((g) => g.date)).toEqual(["2026-12-31"]);
    expect(inYear(games, "all")).toHaveLength(3);
  });
  it("offers every year with games plus this year, newest first", () => {
    expect(yearOptions([{ date: "2025-01-01" }], )).toContain(thisYear());
    expect(yearOptions(games).slice(0, 3)).toEqual(["2027", "2026", "2025"].filter((y) => y >= "2025").slice(0, 3));
  });
  it("rolls over on New Year's in California, not UTC", () => {
    expect(thisYear(new Date("2027-01-01T05:00:00Z"))).toBe("2026"); // 9pm Dec 31 in California
    expect(thisYear(new Date("2027-01-01T09:00:00Z"))).toBe("2027");
  });
});
