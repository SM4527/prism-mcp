import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseInvestor, parseInvestors, parseStatus, parseTicker } from "../src/signalprism/schema.js";
import { callTool, connectToBoth } from "./helpers.js";

/** SignalPrism 0.7.0 13F-change fields: accepted, validated, never shown. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary fixture JSON
type Json = any;
const read = (dir: string, name: string): Json => JSON.parse(readFileSync(`fixtures/signalprism/${dir}/${name}.json`, "utf8"));
const draft = (name: string) => read("0.7.0-draft", name);
const old = (name: string) => read("0.6.1", name);

const DRAFT_PARSERS: [string, (raw: unknown) => unknown][] = [
  ["investor-complete", parseInvestor],
  ["investor-waiting", parseInvestor],
  ["investor-filer-missing", parseInvestor],
  ["investor-no-previous", parseInvestor],
  ["unknown-values", parseInvestor],
  ["investors", parseInvestors],
  ["ticker", parseTicker],
  ["ticker-untracked", parseTicker],
  ["status", parseStatus],
];

const OLD_PARSERS: [string, (raw: unknown) => unknown][] = [
  ["investor-sample-activist", parseInvestor],
  ["investor-joint-holder-handmade", parseInvestor],
  ["investors", parseInvestors],
  ["ticker-FRNW", parseTicker],
  ["ticker-SMPLX", parseTicker],
  ["status", parseStatus],
];

const M10_PARSERS: [string, (raw: unknown) => unknown][] = [
  ["investor-sample-activist", parseInvestor],
  ["investor-icahn", parseInvestor],
  ["investor-pershing-square", parseInvestor],
  ["investors", parseInvestors],
  ["ticker-SMPLX", parseTicker],
  ["ticker-BFLD", parseTicker],
  ["status", parseStatus],
];

describe("fixtures validate", () => {
  it.each(DRAFT_PARSERS)("0.7.0-draft %s", (name, parse) => expect(() => parse(draft(name))).not.toThrow());
  it.each(OLD_PARSERS)("0.6.1 %s", (name, parse) => expect(() => parse(old(name))).not.toThrow());
  it.each(M10_PARSERS)("0.6.0 (m10) %s", (name, parse) => expect(() => parse(read("m10", name))).not.toThrow());
});

describe("accepted fields are removed from parsed data", () => {
  it("investor", () => {
    const parsed = parseInvestor(draft("investor-complete")) as Json;
    expect(parsed).not.toHaveProperty("f13Period");
    expect(parsed).not.toHaveProperty("changes");
    expect(parsed).not.toHaveProperty("optionRowsCount");
    expect(parsed.stakes.every((s: Json) => !("filerCik" in s))).toBe(true);
  });

  it("investors, ticker and status", () => {
    const investors = parseInvestors(draft("investors")) as Json;
    expect(JSON.stringify(investors)).not.toMatch(/latestChanges|filerIssues/);
    expect(JSON.stringify(parseTicker(draft("ticker")))).not.toContain('"change"');
    expect(parseStatus(draft("status")).investors).not.toHaveProperty("f13");
  });

  it("unknown kind, status, state and extra keys validate", () => {
    expect(() => parseInvestor(draft("unknown-values"))).not.toThrow();
  });
});

/** Each new field: absent, null and set validate; a wrong type is a format mismatch. */
const FIELDS: [string, string, (raw: Json, value: unknown) => void, Json][] = [
  ["investor f13Period", "investor-complete", (r, v) => (r.f13Period = v), { f13Period: "x" }],
  ["investor changes", "investor-complete", (r, v) => (r.changes = v), { changes: [] }],
  ["investor optionRowsCount", "investor-complete", (r, v) => (r.optionRowsCount = v), { optionRowsCount: "2" }],
  ["stake filerCik", "investor-complete", (r, v) => (r.stakes[0].filerCik = v), { stakes: 1 }],
  ["investors latestChanges", "investors", (r, v) => (r.investors[0].latestChanges = v), { latestChanges: 1 }],
  ["investors filerIssues", "investors", (r, v) => (r.investors[0].filerIssues = v), { filerIssues: {} }],
  ["ticker change", "ticker", (r, v) => (r.investors[0].change = v), { change: "x" }],
  ["status f13", "status", (r, v) => (r.investors.f13 = v), { f13: 1 }],
];
const parserOf = (name: string) => DRAFT_PARSERS.find(([n]) => n === name)![1];

describe("each new field", () => {
  it.each(FIELDS)("%s: absent and null validate", (_label, file, set) => {
    const parse = parserOf(file);
    const raw = draft(file);
    set(raw, null);
    expect(() => parse(raw)).not.toThrow();
  });

  it.each(FIELDS)("%s: wrong type fails as a format mismatch", (_label, file, set, bad) => {
    const parse = parserOf(file);
    const raw = draft(file);
    set(raw, Object.values(bad)[0]);
    expect(() => parse(raw)).toThrow("format mismatch");
  });

  it("nested wrong types fail", () => {
    const counts = draft("investor-complete");
    counts.changes.counts.new = "x";
    expect(() => parseInvestor(counts)).toThrow("format mismatch");
    const negative = draft("investor-complete");
    negative.changes.itemsTotal = -1;
    expect(() => parseInvestor(negative)).toThrow("format mismatch");
    const filers = draft("investor-waiting");
    filers.f13Period.filers = {};
    expect(() => parseInvestor(filers)).toThrow("format mismatch");
  });

  it("deadline may be null", () => {
    const raw = draft("investor-complete");
    raw.f13Period.deadline = null;
    expect(() => parseInvestor(raw)).not.toThrow();
  });
});

describe("tool output is identical with the new fields", () => {
  const oldTicker = old("ticker-SMPLX");
  const newTicker = structuredClone(oldTicker);
  newTicker.investors[0].change = draft("ticker").investors[0].change;

  const CALLS: [string, Record<string, unknown>][] = [
    ["signalprism_investor_profile", { investor: "sample-activist" }],
    ["signalprism_investor_activity", { days: 400 }],
    ["signalprism_ticker", { ticker: "SMPLX" }],
    ["prism_ticker_overview", { ticker: "SMPLX" }],
    ["signalprism_status", {}],
    ["prism_status", {}],
  ];

  async function run(bodies: Record<string, unknown>) {
    const { client, folio, signal } = await connectToBoth({ now: () => Date.parse("2026-12-12T17:00:00Z") });
    for (const [name, body] of Object.entries(bodies)) signal.bodies[name] = JSON.stringify(body);
    const results = [];
    for (const [tool, args] of CALLS) results.push(await callTool(client, tool, args));
    await client.close();
    await Promise.all([folio, signal].map((fake) => new Promise((resolve) => fake.server.close(resolve))));
    return results;
  }

  it("text and structured content match a response without them", async () => {
    const before = await run({
      "m10/investor-sample-activist": old("investor-sample-activist"),
      "m10/investors": old("investors"),
      "ticker-SMPLX": oldTicker,
      status: old("status"),
    });
    const after = await run({
      "m10/investor-sample-activist": draft("investor-complete"),
      "m10/investors": draft("investors"),
      "ticker-SMPLX": newTicker,
      status: draft("status"),
    });
    expect(before.every((r) => !r.isError)).toBe(true);
    const samePorts = (results: unknown) => JSON.stringify(results).replace(/127\.0\.0\.1:\d+/g, "127.0.0.1:PORT");
    expect(samePorts(after)).toBe(samePorts(before));
  });
});
