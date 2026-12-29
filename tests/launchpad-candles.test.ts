import { describe, expect, it } from "bun:test";
import { BigNumber } from "ethers";
import {
  buildCandlesWithVolume,
  estimatePreTradePrice,
  pickDefaultTimeframe,
} from "../src/lib/launchpad/activity";
import type { CurveTrade } from "../src/lib/launchpad/chain";

function makeTrade(
  overrides: Partial<CurveTrade> &
    Pick<CurveTrade, "side" | "ethWei" | "tokenAmount" | "priceWei" | "timestamp" | "blockNumber">,
): CurveTrade {
  return {
    txHash: `0x${overrides.blockNumber.toString(16).padStart(64, "0")}`,
    logIndex: 0,
    account: "0x938b31bcc5fced235ebcbf776d443ae5080c56fa",
    ...overrides,
  };
}

describe("launchpad candlestick math", () => {
  it("recovers exact pre-trade spot prices for small and large buys and sells", () => {
    const smallBuy = makeTrade({
      side: "buy",
      ethWei: BigNumber.from("100000000000000000"), // 0.1 zkLTC
      tokenAmount: BigNumber.from("3518593826311435377607670"),
      priceWei: BigNumber.from("28143266284"),
      blockNumber: 79224066,
      timestamp: 1796750457,
    });
    const bigBuy = makeTrade({
      side: "buy",
      ethWei: BigNumber.from("80000000000000000000"), // 80 zkLTC
      tokenAmount: BigNumber.from("656470645914349971341199991"),
      priceWei: BigNumber.from("397882507871"),
      blockNumber: 81284781,
      timestamp: 1797267010,
    });
    const bigSell = makeTrade({
      side: "sell",
      ethWei: BigNumber.from("45726450015345794379"),
      tokenAmount: BigNumber.from("197141245200085553779148417"),
      priceWei: BigNumber.from("138800435750"),
      blockNumber: 81288161,
      timestamp: 1797267857,
    });

    const preSmallBuy = estimatePreTradePrice(smallBuy, 130, 18);
    expect(preSmallBuy).not.toBeNull();
    expect(Math.abs(preSmallBuy! - 27958993476e-18) / 27958993476e-18).toBeLessThan(1e-5);

    const preBigBuy = estimatePreTradePrice(bigBuy, 130, 18);
    expect(preBigBuy).not.toBeNull();
    expect(Math.abs(preBigBuy! - 36360413200e-18) / 36360413200e-18).toBeLessThan(1e-5);

    const preBigSell = estimatePreTradePrice(bigSell, 130, 18);
    expect(preBigSell).not.toBeNull();
    expect(Math.abs(preBigSell! - 397882507871e-18) / 397882507871e-18).toBeLessThan(1e-5);
  });

  it("renders proportional candle bodies and volume bars for small vs large buys and sells", () => {
    const trades: CurveTrade[] = [
      makeTrade({
        side: "buy",
        ethWei: BigNumber.from("100000000000000000"), // 0.1 zkLTC (tiny buy)
        tokenAmount: BigNumber.from("3518593826311435377607670"),
        priceWei: BigNumber.from("28143266284"),
        blockNumber: 79224066,
        timestamp: 1796750400,
      }),
      makeTrade({
        side: "buy",
        ethWei: BigNumber.from("80000000000000000000"), // 80 zkLTC (huge buy)
        tokenAmount: BigNumber.from("656470645914349971341199991"),
        priceWei: BigNumber.from("397882507871"),
        blockNumber: 81284781,
        timestamp: 1796754000,
      }),
      makeTrade({
        side: "sell",
        ethWei: BigNumber.from("45726450015345794379"), // huge sell
        tokenAmount: BigNumber.from("197141245200085553779148417"),
        priceWei: BigNumber.from("138800435750"),
        blockNumber: 81288161,
        timestamp: 1796757600,
      }),
      makeTrade({
        side: "sell",
        ethWei: BigNumber.from("14517597595435892"), // tiny sell
        tokenAmount: BigNumber.from("100000000000000000000000"),
        priceWei: BigNumber.from("138700000000"),
        blockNumber: 81289592,
        timestamp: 1796761200,
      }),
    ];

    const { candles, volumes } = buildCandlesWithVolume(trades, 3_600, 1, {
      feeBps: 130,
      tokenDecimals: 18,
      volumeScale: 1,
    });

    expect(candles).toHaveLength(4);
    expect(volumes).toHaveLength(4);

    // Strictly ascending timestamps
    for (let i = 1; i < candles.length; i += 1) {
      expect(candles[i].time).toBeGreaterThan(candles[i - 1].time);
      expect(candles[i].open).toBeCloseTo(candles[i - 1].close, 16);
    }

    // First candle is NOT flat — it opens at the true pre-trade price
    expect(candles[0].close).toBeGreaterThan(candles[0].open);

    // Huge buy body & volume dwarfs small buy body & volume
    const smallBuyBody = Math.abs(candles[0].close - candles[0].open);
    const bigBuyBody = Math.abs(candles[1].close - candles[1].open);
    expect(bigBuyBody).toBeGreaterThan(smallBuyBody * 100);
    expect(volumes[1].value).toBeGreaterThan(volumes[0].value * 500);

    // Huge sell body & volume dwarfs tiny sell body & volume
    const bigSellBody = Math.abs(candles[2].open - candles[2].close);
    const smallSellBody = Math.abs(candles[3].open - candles[3].close);
    expect(bigSellBody).toBeGreaterThan(smallSellBody * 100);
    expect(volumes[2].value).toBeGreaterThan(volumes[3].value * 500);

    // Volume bar colors match candle direction
    expect(volumes[0].color).toContain("52, 211, 153");
    expect(volumes[1].color).toContain("52, 211, 153");
    expect(volumes[2].color).toContain("244, 63, 94");
    expect(volumes[3].color).toContain("244, 63, 94");
  });

  it("picks sensible default timeframes from trade span", () => {
    const base = 1_700_000_000;
    const t0 = makeTrade({
      side: "buy",
      ethWei: BigNumber.from("100000000000000000"),
      tokenAmount: BigNumber.from("1000"),
      priceWei: BigNumber.from("100"),
      blockNumber: 1,
      timestamp: base,
    });
    const tMultiDay = { ...t0, blockNumber: 2, timestamp: base + 10 * 86_400 };
    const tHour = { ...t0, blockNumber: 2, timestamp: base + 3_600 };

    expect(pickDefaultTimeframe([t0, tMultiDay]).label).toBe("4h");
    expect(pickDefaultTimeframe([t0, tHour]).label).toBe("5m");
  });
});
