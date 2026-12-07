import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSignals, parseStatus, parseTicker, type SignalItem } from "../src/signalprism/schema.js";
import { returnsLine, signalText } from "../src/tools/signalprism/shared.js";

const fixture = (name: string): unknown => JSON.parse(readFileSync(`fixtures/signalprism/${name}.json`, "utf8"));
const withReturns = parseSignals(fixture("signals-with-returns")).signals;

function horizon(overrides: Record<string, unknown>) {
  return { days: 30, status: "ok", reason: null, targetDate: "2026-09-13", priceDate: "2026-09-11", returnPct: "1", benchmarkReturnPct: "1", excessPp: "0", ...overrides };
}

function signalWith(horizons: unknown[]): SignalItem {
  const raw = structuredClone(fixture("signals-with-returns")) as { signals: { returns: { horizons: unknown[] } }[] };
  raw.signals[0].returns.horizons = horizons;
  return parseSignals(raw).signals[0];
}

describe("returnsLine", () => {
  it("shows an ok horizon and a pending one with its date", () => {
    expect(returnsLine(withReturns[0])).toBe("Price return after filing: 30d +6.1% vs SPY +1.9% (+4.2 pp) · 90d not yet (2026-11-12)");
  });

  it("says what a pending horizon with no dates is waiting for (IRBR live capture)", () => {
    const line = returnsLine(parseTicker(fixture("ticker-IRBR-sample")).signals[0]);
    expect(line).toBe(
      "Price return after filing: 30d not yet (waiting for the first close after the filing) · 90d not yet (waiting for the first close after the filing)",
    );
  });

  it("gives an unavailable horizon its reason in words (GSBD live capture, not_found)", () => {
    const line = returnsLine(parseTicker(fixture("ticker-GSBD-sample")).signals[0]);
    expect(line).toBe(
      "Price return after filing: 30d not available (the price provider has no data for this ticker) · 90d not available (the price provider has no data for this ticker)",
    );
  });

  it("shows no line for null returns or no returns", () => {
    expect(returnsLine(withReturns[1])).toBeNull();
    expect(returnsLine(withReturns[2])).toBeNull();
    expect(signalText(withReturns[1])).not.toContain("Price return");
  });

  it.each([
    ["no_price_ticker", "no price ticker"],
    ["not_found", "the price provider has no data for this ticker"],
    ["out_of_range", "filed more than 395 days ago, outside the price cache"],
    ["no_bars_after", "the stock stopped trading before this horizon"],
    ["missing_bar", "no price on a needed date (a trading halt, or listed after the filing)"],
    ["some_future_reason", null],
    [null, null],
  ])("unavailable reason %s", (reason, words) => {
    const signal = signalWith([horizon({ status: "unavailable", reason, returnPct: null, benchmarkReturnPct: null, excessPp: null })]);
    expect(returnsLine(signal)).toBe(`Price return after filing: 30d not available${words ? ` (${words})` : ""}`);
  });

  it("signs one decimal and never prints -0.0 or +0.0", () => {
    const signal = signalWith([
      horizon({ returnPct: "-0.04", benchmarkReturnPct: "-2.349", excessPp: "2.31" }),
      horizon({ days: 90, returnPct: "0.0449", benchmarkReturnPct: "-0.04", excessPp: "-0.0001" }),
    ]);
    expect(returnsLine(signal)).toBe("Price return after filing: 30d 0.0% vs SPY -2.3% (+2.3 pp) · 90d 0.0% vs SPY 0.0% (0.0 pp)");
  });

  it("lists horizons by days, 30 before 90, whatever the input order", () => {
    const signal = signalWith([horizon({ days: 90 }), horizon({ days: 30 })]);
    expect(returnsLine(signal)?.match(/\d+d/g)).toEqual(["30d", "90d"]);
  });

  it("follows the valuation line, indented", () => {
    const lines = signalText(withReturns[0]).split("\n");
    expect(lines.at(-1)).toMatch(/^ {2}Price return after filing: 30d /);
  });
});

describe("live sample captures", () => {
  it("parse, and every kind of returns shows the right line", () => {
    const { signals } = parseSignals(fixture("signals-sample"));
    const lines = signals.map((s) => returnsLine(s));
    expect(signals.filter((s) => s.returns === null)).not.toHaveLength(0);
    expect(lines.filter((l) => l?.includes("30d +") || l?.includes("30d -"))).not.toHaveLength(0);
    expect(lines.filter((l) => l?.includes("not yet"))).not.toHaveLength(0);
    expect(lines.filter((l) => l?.includes("not available (the price provider"))).not.toHaveLength(0);
    expect(lines.join("\n")).not.toMatch(/-0\.0|\+0\.0|NaN|undefined/);
  });

  it("status-sample carries the returns counts", () => {
    expect(parseStatus(fixture("status-sample")).returns).toBeDefined();
  });
});
