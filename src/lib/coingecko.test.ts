import { describe, expect, it } from "vitest";
import { parseOhlcvList, stripNetworkPrefix } from "./coingecko";

describe("coingecko helpers", () => {
  it("strips network prefix from CoinGecko relationship IDs", () => {
    expect(stripNetworkPrefix("solana_So11111111111111111111111111111111111111112")).toBe(
      "So11111111111111111111111111111111111111112"
    );
    expect(stripNetworkPrefix("rawAddress")).toBe("rawAddress");
  });

  it("sorts ohlcv_list chronologically ascending", () => {
    const sorted = parseOhlcvList([
      [200, 2, 3, 1, 2.5, 500],
      [100, 1, 2, 0.5, 1.5, 300],
    ]);
    expect(sorted[0].timestamp).toBe(100);
    expect(sorted[1].timestamp).toBe(200);
  });
});
