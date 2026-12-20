import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAllChanges, parseInvestor, parseInvestorChanges, parseInvestors, parseStatus, parseTicker } from "../src/signalprism/schema.js";

/** SignalPrism 0.7.x 13F-change fields: read from the real sample captures. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary fixture JSON
type Json = any;
const read = (dir: string, name: string): Json => JSON.parse(readFileSync(`fixtures/signalprism/${dir}/${name}.json`, "utf8"));
const current = (name: string) => read("0.7.1", name);

type Parser = (raw: unknown) => unknown;

const CURRENT: [string, Parser][] = [
  ["investor-sample-activist", parseInvestor],
  ["investors", parseInvestors],
  ["ticker-FRNW", parseTicker],
  ["ticker-SMPLX", parseTicker],
  ["status", parseStatus],
  ["investor-changes-sample-activist", parseInvestorChanges],
  ["investor-changes-sample-activist-all", parseInvestorChanges],
  ["investor-changes-sample-activist-filer-missing", parseInvestorChanges],
  ["changes", parseAllChanges],
  ["changes-all", parseAllChanges],
  ["changes-filer-missing", parseAllChanges],
];

const EARLIER: [string, string, Parser][] = [
  ["0.6.1", "investor-sample-activist", parseInvestor],
  ["0.6.1", "investors", parseInvestors],
  ["0.6.1", "ticker-FRNW", parseTicker],
  ["0.6.1", "status", parseStatus],
  ["m10", "investor-icahn", parseInvestor],
  ["m10", "investors", parseInvestors],
  ["m10", "ticker-BFLD", parseTicker],
  ["m10", "status", parseStatus],
];

describe("fixtures validate", () => {
  it.each(CURRENT)("0.7.1 %s", (name, parse) => expect(() => parse(current(name))).not.toThrow());
  it.each(EARLIER)("%s %s (no 13F-change fields)", (dir, name, parse) => expect(() => parse(read(dir, name))).not.toThrow());
});

describe("new fields are kept in parsed data", () => {
  it("investor", () => {
    const parsed = parseInvestor(current("investor-sample-activist"));
    expect(parsed.f13Period?.status).toBe("complete");
    expect(parsed.changes?.counts.new).toBeGreaterThan(0);
    expect(parsed.changes?.items[0].note).toBe("previous period incomplete (filer missing)");
  });

  it("investors, ticker and status", () => {
    expect(parseInvestors(current("investors")).investors.some((i) => i.latestChanges)).toBe(true);
    expect(parseTicker(current("ticker-SMPLX")).investors?.[0].change?.kind).toBe("new");
    expect(parseStatus(current("status")).investors?.f13?.wavePeriod).toBeTypeOf("string");
  });

  it("not_on_file is a plain status string", () => {
    expect(parseAllChanges(current("changes")).investors.some((i) => i.status === "not_on_file")).toBe(true);
  });
});

/** Each new field: null validates; a wrong type is a format mismatch. */
const FIELDS: [string, string, Parser, (raw: Json, value: unknown) => void, unknown][] = [
  ["investor f13Period", "investor-sample-activist", parseInvestor, (r, v) => (r.f13Period = v), "x"],
  ["investor changes", "investor-sample-activist", parseInvestor, (r, v) => (r.changes = v), []],
  ["investor optionRowsCount", "investor-sample-activist", parseInvestor, (r, v) => (r.optionRowsCount = v), "2"],
  ["stake filerCik", "investor-sample-activist", parseInvestor, (r, v) => (r.stakes[0].filerCik = v), 1],
  ["investors latestChanges", "investors", parseInvestors, (r, v) => (r.investors[0].latestChanges = v), 1],
  ["investors filerIssues", "investors", parseInvestors, (r, v) => (r.investors[0].filerIssues = v), {}],
  ["ticker change", "ticker-SMPLX", parseTicker, (r, v) => (r.investors[0].change = v), "x"],
  ["status f13", "status", parseStatus, (r, v) => (r.investors.f13 = v), 1],
];

describe("each new field", () => {
  it.each(FIELDS)("%s: null validates", (_label, file, parse, set) => {
    const raw = current(file);
    set(raw, null);
    expect(() => parse(raw)).not.toThrow();
  });

  it.each(FIELDS)("%s: wrong type fails as a format mismatch", (_label, file, parse, set, bad) => {
    const raw = current(file);
    set(raw, bad);
    expect(() => parse(raw)).toThrow("format mismatch");
  });

  it("nested wrong types fail, unknown keys and values pass", () => {
    const counts = current("investor-sample-activist");
    counts.changes.counts.new = "x";
    expect(() => parseInvestor(counts)).toThrow("format mismatch");
    const negative = current("investor-sample-activist");
    negative.changes.itemsTotal = -1;
    expect(() => parseInvestor(negative)).toThrow("format mismatch");
    const open = current("investor-sample-activist");
    open.changes.items[0].kind = "future_kind";
    open.f13Period.status = "future_status";
    open.f13Period.filers[0].state = "future_state";
    open.f13Period.extra = true;
    expect(() => parseInvestor(open)).not.toThrow();
  });

  it("note may be absent or null", () => {
    const raw = current("investor-sample-activist");
    delete raw.changes.items[0].note;
    raw.changes.items[1].note = null;
    expect(() => parseInvestor(raw)).not.toThrow();
  });

  it("the new endpoints are strict at the top level", () => {
    const raw = current("changes");
    raw.surprise = 1;
    expect(() => parseAllChanges(raw)).toThrow("format mismatch");
  });
});
