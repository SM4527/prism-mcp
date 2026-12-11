import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseClusters, parseSignals, parseStatus, parseTicker } from "../src/signalprism/schema.js";
import { scoreText } from "../src/tools/signalprism/shared.js";
import { callTool, connectToFakeSignalPrism, type FakeSignalPrism, stopFakeSignalPrism } from "./helpers.js";

/** Captures from SignalPrism 0.6.0's sample stack: investor fields added, nothing else changed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary fixture JSON
type Json = any;
const read = (dir: string, name: string): Json => JSON.parse(readFileSync(`fixtures/signalprism/${dir}${name}.json`, "utf8"));
const m10 = (name: string) => read("m10/", name);
const old = (name: string) => read("", name);

const SIGNAL_FILES = ["signals", "signals-with-plan", "signals-with-round-trips", "signals-all-sources"];
const TICKER_FILES = ["ticker-IRBR", "ticker-GSBD", "ticker-SMPLX"];

function stripSignal(signal: Json): void {
  delete signal.source;
  delete signal.investor_id;
  delete signal.superinvestor;
}

/** A copy of a capture without any 0.6.0 investor field. */
function stripped(body: Json): Json {
  const copy = structuredClone(body);
  delete copy.investors;
  if (copy.filters) delete copy.filters.source;
  copy.signals?.forEach(stripSignal);
  return copy;
}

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

describe("tool output with 0.6.0 fields", () => {
  let client: Client;
  let fake: FakeSignalPrism;
  beforeEach(async () => ({ client, fake } = await connectToFakeSignalPrism()));
  afterEach(async () => {
    await client.close();
    await stopFakeSignalPrism(fake);
  });

  const text = async (tool: string, args: Record<string, unknown> = {}) => {
    const result = await callTool(client, tool, args);
    expect(result.isError, result.text).toBe(false);
    return result.text;
  };

  it.each(SIGNAL_FILES)("signalprism_recent prints %s as it prints the same capture without the new fields", async (name) => {
    fake.bodies.signals = JSON.stringify(m10(name));
    const withFields = await text("signalprism_recent");
    fake.bodies.signals = JSON.stringify(stripped(m10(name)));
    expect(withFields).toBe(await text("signalprism_recent"));
  });

  it.each(TICKER_FILES)("signalprism_ticker prints %s as it prints the same capture without the new fields", async (name) => {
    const ticker = name.slice("ticker-".length);
    fake.bodies[name] = JSON.stringify(m10(name));
    const withFields = await text("signalprism_ticker", { ticker });
    fake.bodies[name] = JSON.stringify(stripped(m10(name)));
    expect(withFields).toBe(await text("signalprism_ticker", { ticker }));
  });

  it.each(["status", "clusters"])("%s tool prints the capture as it prints it without the new fields", async (name) => {
    const tool = `signalprism_${name}`;
    fake.bodies[name] = JSON.stringify(m10(name));
    const withFields = await text(tool, name === "clusters" ? { days: 400 } : {});
    fake.bodies[name] = JSON.stringify(stripped(m10(name)));
    expect(withFields).toBe(await text(tool, name === "clusters" ? { days: 400 } : {}));
  });

  it("prism_ticker_overview prints SMPLX as it prints it without the new fields", async () => {
    fake.bodies["ticker-SMPLX"] = JSON.stringify(m10("ticker-SMPLX"));
    const withFields = await text("prism_ticker_overview", { ticker: "SMPLX" });
    fake.bodies["ticker-SMPLX"] = JSON.stringify(stripped(m10("ticker-SMPLX")));
    expect(withFields).toBe(await text("prism_ticker_overview", { ticker: "SMPLX" }));
  });

  it("prints the rows the 0.6.0 capture shares with the earlier capture the same way", async () => {
    const before = await text("signalprism_recent");
    fake.bodies.signals = JSON.stringify(m10("signals"));
    const after = await text("signalprism_recent");
    const rows = (t: string) => t.split("\n").filter((line) => line.includes(" score "));
    const shared = rows(before).filter((row) => rows(after).includes(row));
    expect(shared.length).toBeGreaterThan(0);
  });
});

describe("superinvestor score part", () => {
  it("formats like any other part", () => {
    const signal = m10("signals").signals[0];
    const label = "Superinvestor-held (Sample Activist LP (synthetic), 13F 2026-09-12)";
    const parts = [{ label: "CEO", points: 3 }, { label, points: 1 }];
    expect(scoreText({ ...signal, round_trip: false, score: 4, score_parts: parts })).toBe(`score 4 (higher = stronger; CEO +3, ${label} +1)`);
  });
});
