import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseClusters, parseSignals, parseStatus, parseTicker } from "../src/signalprism/schema.js";

/** Captures from SignalPrism 0.6.0's sample stack: investor fields added, nothing else changed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary fixture JSON
type Json = any;
const read = (dir: string, name: string): Json => JSON.parse(readFileSync(`fixtures/signalprism/${dir}${name}.json`, "utf8"));
const m10 = (name: string) => read("m10/", name);
const old = (name: string) => read("", name);

const SIGNAL_FILES = ["signals", "signals-with-plan", "signals-with-round-trips", "signals-all-sources"];
const TICKER_FILES = ["ticker-IRBR", "ticker-GSBD", "ticker-SMPLX", "ticker-BFLD"];

describe("SignalPrism 0.6.0 captures", () => {
  it.each(SIGNAL_FILES)("parse %s", (name) => {
    expect(parseSignals(m10(name)).signals.length).toBeGreaterThan(0);
  });

  it.each(TICKER_FILES)("parse %s", (name) => {
    expect(parseTicker(m10(name)).signals.length).toBeGreaterThan(0);
  });

  it("parse status and clusters", () => {
    expect(parseStatus(m10("status")).investors?.unresolvedExclusions).toBe(3);
    expect(parseClusters(m10("clusters")).clusters.length).toBeGreaterThan(0);
  });

  it("keep the investor fields", () => {
    const [first] = parseSignals(m10("signals-all-sources")).signals;
    expect(first).toMatchObject({ source: "investor", investor_id: 5, superinvestor: null });
    expect(parseSignals(m10("signals")).filters.source).toBe("watchlist");
    const [investor] = parseTicker(m10("ticker-SMPLX")).investors ?? [];
    expect(investor).toMatchObject({ slug: "sample-activist", excluded: true, stake: null });
  });

  it("accept a null investors and no investors, and a later extra key", () => {
    const ticker = m10("ticker-SMPLX");
    ticker.investors[0].futureKey = 1;
    ticker.investors[0].trades[0].futureKey = 1;
    ticker.signals[0].superinvestor = { investors: ["A"], basis: "13D", futureKey: 1 };
    expect(parseTicker(ticker).investors).toHaveLength(1);
    ticker.investors = null;
    expect(parseTicker(ticker).investors).toBeNull();
    delete ticker.investors;
    expect(parseTicker(ticker).investors).toBeUndefined();
  });

  it("still reject an unknown top-level key", () => {
    expect(() => parseStatus({ ...m10("status"), surprise: 1 })).toThrow();
    expect(() => parseTicker({ ...m10("ticker-IRBR"), surprise: 1 })).toThrow();
  });

  it("accept a source value added later", () => {
    const raw = m10("signals");
    raw.signals[0].source = "futuresource";
    raw.filters.source = "futuresource";
    expect(parseSignals(raw).signals[0].source).toBe("futuresource");
  });
});

describe("existing fixtures", () => {
  it.each([
    ["status", parseStatus],
    ["status-with-new-fields", parseStatus],
    ["status-sample", parseStatus],
    ["signals", parseSignals],
    ["signals-with-plan", parseSignals],
    ["signals-with-returns", parseSignals],
    ["signals-sample", parseSignals],
    ["clusters", parseClusters],
    ["ticker-GSBD", parseTicker],
    ["ticker-GSBD-sample", parseTicker],
    ["ticker-IRBR-sample", parseTicker],
    ["ticker-HLCM", parseTicker],
    ["ticker-ACMR", parseTicker],
    ["ticker-AAPL", parseTicker],
  ] as const)("still parse %s", (name, parse) => {
    expect(() => parse(old(name))).not.toThrow();
  });
});
