import { describe, expect, it } from "bun:test";
import {
  NFT_POINTS_PER_DAY,
  buildNftPointsDailySeries,
  nftPointsPerDay,
} from "../src/lib/nftPoints";

describe("buildNftPointsDailySeries", () => {
  it("accrues pointsPerDay from the registration UTC day through today", () => {
    const series = buildNftPointsDailySeries({
      holderSince: "2026-12-25T15:30:00.000Z",
      today: "2026-12-27",
      pointsPerDay: 4,
    });

    expect(series).toEqual([
      { date: "2026-12-25", dailyPoints: 4, cumulativePoints: 4 },
      { date: "2026-12-26", dailyPoints: 4, cumulativePoints: 8 },
      { date: "2026-12-27", dailyPoints: 4, cumulativePoints: 12 },
    ]);
  });

  it("uses the UTC calendar day of a timestamp with an offset", () => {
    const series = buildNftPointsDailySeries({
      holderSince: "2026-12-24T23:30:00-05:00",
      today: "2026-12-26",
      pointsPerDay: 2,
    });

    expect(series.map((point) => point.date)).toEqual(["2026-12-25", "2026-12-26"]);
    expect(series[1].cumulativePoints).toBe(4);
  });

  it("windows trailing days while keeping the lifetime cumulative total", () => {
    const series = buildNftPointsDailySeries({
      holderSince: "2026-12-20T00:00:00Z",
      today: "2026-12-27",
      pointsPerDay: 2,
      days: 3,
    });

    expect(series.map((point) => point.date)).toEqual(["2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(series[0].cumulativePoints).toBe(12);
    expect(series[2].cumulativePoints).toBe(16);
  });

  it("returns the full history when the window is wider than the holder record", () => {
    const series = buildNftPointsDailySeries({
      holderSince: "2026-12-26T00:00:00Z",
      today: "2026-12-27",
      pointsPerDay: 6,
      days: 30,
    });

    expect(series).toHaveLength(2);
    expect(series[1].cumulativePoints).toBe(12);
  });

  it("clamps a registration timestamp after today to a single day", () => {
    const series = buildNftPointsDailySeries({
      holderSince: "2027-01-05T00:00:00Z",
      today: "2026-12-27",
      pointsPerDay: 2,
    });

    expect(series).toEqual([{ date: "2026-12-27", dailyPoints: 2, cumulativePoints: 2 }]);
  });

  it("treats missing or non-positive accrual as zero points", () => {
    const series = buildNftPointsDailySeries({
      holderSince: "2026-12-27T00:00:00Z",
      today: "2026-12-27",
      pointsPerDay: Number.NaN,
    });

    expect(series).toEqual([{ date: "2026-12-27", dailyPoints: 0, cumulativePoints: 0 }]);
  });

  it("returns an empty series for invalid days", () => {
    expect(
      buildNftPointsDailySeries({
        holderSince: "not-a-date",
        today: "2026-12-27",
        pointsPerDay: 2,
      }),
    ).toEqual([]);
    expect(
      buildNftPointsDailySeries({
        holderSince: "2026-12-25T00:00:00Z",
        today: "27-12-2026",
        pointsPerDay: 2,
      }),
    ).toEqual([]);
  });
});

describe("nftPointsPerDay", () => {
  it("awards 2 points per passport per UTC day", () => {
    expect(NFT_POINTS_PER_DAY).toBe(2);
    expect(nftPointsPerDay(1)).toBe(2);
    expect(nftPointsPerDay(5)).toBe(10);
    expect(nftPointsPerDay(0)).toBe(0);
    expect(nftPointsPerDay(-3)).toBe(0);
  });
});
