import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { callTool, connectToFakeSignalPrism, type FakeSignalPrism, stopFakeSignalPrism } from "./helpers.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary fixture JSON
type Json = any;
const read = (name: string): Json => JSON.parse(readFileSync(`fixtures/signalprism/0.7.1/${name}.json`, "utf8"));
const body = (json: unknown) => JSON.stringify(json);
const TOOL = "signalprism_investor_changes";
const CHANGES_URLS = (fake: FakeSignalPrism) => fake.requests.map((r) => r.url).filter((u) => u.includes("changes"));

let client: Client;
let fake: FakeSignalPrism;
beforeEach(async () => ({ client, fake } = await connectToFakeSignalPrism()));
afterEach(async () => {
  await client.close();
  await stopFakeSignalPrism(fake);
});

describe("signalprism_investor_changes, one investor", () => {
  it("says each change in words, with weights, provisional and the 13F dates", async () => {
    const { text, isError, structured } = await callTool(client, TOOL, { investor: "Sample Activist" });
    expect(isError, text).toBe(false);
    expect(text).toContain("Sample Activist LP (synthetic): 13F changes 2026-06-30 to 2026-09-30, complete.");
    expect(text.startsWith("Provisional (previous quarter incomplete): Sample Activist LP (synthetic): 13F changes 2026-06-30 to 2026-09-30, complete.")).toBe(true);
    expect(text.match(/rovisional/g)).toHaveLength(1);
    expect(text).toContain("BLUEFIELD ENERGY INC (BFLD): added 80K shares (+114.3%) between 2026-06-30 and 2026-09-30, now 44.4% of Sample Activist LP (synthetic)'s 13F portfolio (was 57.9%)");
    expect(text).toContain("DELTA FERN LOGISTICS INC (no ticker): new position, 80K shares in the 2026-09-30 13F, now 17.8% of");
    expect(text).toContain("ACME ROBOTICS CORP (ACMR): exited between 2026-06-30 and 2026-09-30");
    expect(text).not.toContain("previous period incomplete");
    expect(text.match(/rovisional/g)).toHaveLength(1);
    expect(text).toContain("Showing 8 of 8 matching changes, largest value first");
    expect(text).toContain("past long positions");
    expect(structured).toMatchObject({ period: "2026-09-30", investors: [{ slug: "sample-activist", itemsMatching: 8, final: false }] });
  });

  it("sends only the inputs that are set, so SignalPrism's defaults apply", async () => {
    await callTool(client, TOOL, { investor: "sample-activist" });
    await callTool(client, TOOL, { investor: "sample-activist", period: "2026-09-30", kinds: ["new", "exited"], limit: 3 });
    expect(CHANGES_URLS(fake)).toEqual([
      "/api/mcp/investor/sample-activist/changes",
      "/api/mcp/investor/sample-activist/changes?period=2026-09-30&limit=3&kinds=new%2Cexited",
    ]);
  });

  it("marks an excluded issuer", async () => {
    const raw = read("investor-changes-sample-activist");
    raw.changes.items[1].excluded = true;
    fake.bodies["0.7.1/investor-changes-sample-activist"] = body(raw);
    const { text } = await callTool(client, TOOL, { investor: "sample-activist" });
    expect(text).toContain("[excluded issuer (no alerts or badge for this investor)]");
  });

  /** Captured by scripts/capture-demo.mjs: sample-splits for the quarter before the newest, where split detection is on. */
  describe("splits and CUSIP changes (capture of the quarter before the newest)", () => {
    const line = async (name: string) => {
      const capture = JSON.parse(readFileSync("demo/signalprism/changes/sample-splits-previous.json", "utf8"));
      fake.bodies["m10/investors"] = body(read("investors"));
      fake.bodies["0.7.1/investor-changes-sample-splits"] = body(capture);
      const { text } = await callTool(client, TOOL, { investor: "sample-splits", kinds: ["new", "added", "trimmed", "exited", "unchanged"] });
      const found = text.split("\n").find((l) => l.includes(name));
      expect(found, `${name} in\n${text}`).toBeDefined();
      return found!;
    };

    it("a forward split reads split-adjusted 10-for-1, unchanged, never a +900% jump", async () => {
      const text = await line("SPLITTER ONE");
      expect(text).toContain("split-adjusted 10-for-1, unchanged");
      expect(text).not.toContain("900");
    });

    it("a reverse split reads split-adjusted 1-for-20, with the CUSIP change in words", async () => {
      const text = await line("REVERSE ROCK");
      expect(text).toContain("split-adjusted 1-for-20");
      expect(text).toContain("CUSIP changed, same company");
      expect(text).not.toContain("[CUSIP changed]");
    });

    it("a price-only move shows SignalPrism's note and no split", async () => {
      const text = await line("PRICEMOVE CAPITAL");
      expect(text).toContain("[share count ×0.30; price suggests 1-for-5 split; check]");
      expect(text).not.toContain("split-adjusted");
    });

    it("a CUSIP change alone reads CUSIP changed, same company, without a split", async () => {
      const text = await line("NAMEPAIR HOLDINGS");
      expect(text).toContain("CUSIP changed, same company");
      expect(text).not.toContain("split-adjusted");
    });
  });

  it("reports a missing filer as not exits", async () => {
    fake.bodies["0.7.1/investor-changes-sample-activist"] = body(read("investor-changes-sample-activist-filer-missing"));
    const { text } = await callTool(client, TOOL, { investor: "sample-activist" });
    expect(text).toContain("13F missing from Sample Activist Capital Inc (old filer, 13F moved): positions not reported yet, not exits");
  });

  it("says when there is no earlier 13F or no diff", async () => {
    const raw = read("investor-changes-sample-activist");
    raw.changes = null;
    raw.f13Period = { ...raw.f13Period, status: "no_previous", previousPeriod: null };
    fake.bodies["0.7.1/investor-changes-sample-activist"] = body(raw);
    const { text, isError } = await callTool(client, TOOL, { investor: "sample-activist" });
    expect(isError).toBe(false);
    expect(text).toContain("no earlier 13F on file");
    expect(text).not.toMatch(/all new/i);
  });
});

describe("signalprism_investor_changes, all investors", () => {
  it("lists each investor with its status and changes", async () => {
    const { text, isError, structured } = await callTool(client, TOOL, {});
    expect(isError, text).toBe(false);
    expect(text).toContain("13F changes of followed investors, 2026-06-30 to 2026-09-30");
    expect(text).toContain("No 13F on file for 2026-09-30: Abrams Capital, Carl Icahn, Pershing Square, TCI Fund Management.");
    expect(text).not.toContain("Carl Icahn: no 13F");
    expect(text.split("\n").at(-2)).toMatch(/^No 13F on file/);
    expect(text).toContain("Sample Activist LP (synthetic): 5 new, 1 added, 1 exited; complete");
    expect(text).toContain("showing 5 of 6");
    expect(text).not.toContain("[excluded");
    expect((structured.investors as unknown[]).length).toBe(6);
    expect(CHANGES_URLS(fake)).toEqual(["/api/mcp/changes?kinds=new%2Cadded%2Ctrimmed%2Cexited"]);
  });

  it("uses final and the filers of a row when it carries them, else the plain status", async () => {
    const raw = read("changes");
    const row = (slug: string) => raw.investors.find((i: Json) => i.slug === slug);
    Object.assign(row("sample-activist"), { final: false });
    Object.assign(row("icahn"), { status: "filer_missing", filers: [{ cik: "1", label: "Icahn Old Filer", state: "missing", accession: null }, { cik: "2", label: "Icahn Main", state: "filed", accession: "x" }] });
    Object.assign(row("tci"), { status: "waiting" });
    fake.bodies["0.7.1/changes"] = body(raw);
    const { text } = await callTool(client, TOOL, {});
    expect(text).toContain("Provisional (previous quarter incomplete): Sample Activist LP (synthetic): 5 new, 1 added, 1 exited; complete");
    expect(text).not.toContain("previous period incomplete");
    expect(text).toContain("Carl Icahn: 13F missing from Icahn Old Filer: positions not reported yet, not exits");
    expect(text).toContain("TCI Fund Management (Chris Hohn): 13F not filed yet for 2026-09-30");
    expect(text).toContain("No 13F on file for 2026-09-30: Abrams Capital, Pershing Square.");
  });

  it("treats a row without final as provisional when an item carries the previous-incomplete note, and drops that note", async () => {
    const { text } = await callTool(client, TOOL, {});
    expect(text).toContain("Provisional (previous quarter incomplete): Sample Activist LP (synthetic): 5 new, 1 added, 1 exited; complete");
    expect(text).not.toContain("previous period incomplete");
    expect(text.match(/rovisional/g)).toHaveLength(1);
    expect(text).toContain("Sample Splits Fund (synthetic): 1 added, 1 trimmed; complete\n");
  });

  it("keeps the previous-period note per line when the row says final, and without final or filers the wording is plain", async () => {
    const raw = read("changes");
    Object.assign(raw.investors.find((i: Json) => i.slug === "sample-activist"), { final: true });
    raw.investors.find((i: Json) => i.slug === "icahn").status = "filer_missing";
    fake.bodies["0.7.1/changes"] = body(raw);
    const { text } = await callTool(client, TOOL, {});
    expect(text).toContain("[previous period incomplete (filer missing)]");
    expect(text).not.toContain("rovisional");
    expect(text).toContain("Carl Icahn: 13F missing from a filer: positions not reported yet, not exits");
  });

  it("says so when a row has counts but no lines for the kinds asked, never a bare count line", async () => {
    const raw = read("changes");
    const row = raw.investors.find((i: Json) => i.slug === "sample-splits");
    Object.assign(row, { items: [], itemsMatching: 0 });
    fake.bodies["0.7.1/changes"] = body(raw);
    const { text } = await callTool(client, TOOL, { kinds: ["new"] });
    expect(text).toContain("Sample Splits Fund (synthetic): 1 added, 1 trimmed; complete\n  no lines for the kinds asked (1 added, 1 trimmed exist)");
  });

  it("says when no quarter is complete", async () => {
    const raw = read("changes");
    Object.assign(raw, { period: null, previousPeriod: null, investors: [] });
    fake.bodies["0.7.1/changes"] = body(raw);
    const { text, isError } = await callTool(client, TOOL, {});
    expect(isError, text).toBe(false);
    expect(text).toContain("No quarter has a complete 13F yet");
  });
});

describe("signalprism_investor_changes, errors", () => {
  it("rejects a malformed period and an unknown kind before calling SignalPrism", async () => {
    for (const args of [{ period: "2026-9-30" }, { period: "2026-13-45" }, { kinds: ["bought"] }, { limit: 51 }]) {
      const result = await client.callTool({ name: TOOL, arguments: args });
      expect(result.isError, JSON.stringify(args)).toBe(true);
    }
    expect(CHANGES_URLS(fake)).toEqual([]);
  });

  it("lists the available periods when the period is not on file", async () => {
    for (const args of [{ investor: "sample-activist", period: "2020-03-31" }, { period: "2020-03-31" }]) {
      const { text, isError } = await callTool(client, TOOL, args);
      expect(isError).toBe(true);
      expect(text).toContain("Available periods: 2026-09-30, 2026-06-30");
    }
  });

  it("names the followed investors for an unknown investor, and does not call the endpoint", async () => {
    const { text, isError } = await callTool(client, TOOL, { investor: "nobody" });
    expect(isError).toBe(true);
    expect(text).toContain('does not follow an investor called "nobody"');
    expect(text).toContain("Sample Activist");
    expect(CHANGES_URLS(fake)).toEqual([]);
  });

  it("says the investor was not found when the endpoint answers a JSON 404", async () => {
    fake.changesNotFound = "investor";
    const { text, isError } = await callTool(client, TOOL, { investor: "sample-activist" });
    expect(isError).toBe(true);
    expect(text).toContain('does not follow an investor called "sample-activist"');
  });

  it("says it needs SignalPrism 0.7.0 when the route is missing", async () => {
    fake.changesNotFound = "route";
    for (const args of [{ investor: "sample-activist" }, {}]) {
      const { text, isError } = await callTool(client, TOOL, args);
      expect(isError).toBe(true);
      expect(text).toContain("needs SignalPrism 0.7.0 or later");
    }
  });
});

describe("siblings show one line of 13F changes", () => {
  it("signalprism_investor_profile: period status and a pointer, no changes list", async () => {
    fake.bodies["m10/investor-sample-activist"] = body(read("investor-sample-activist"));
    const { text } = await callTool(client, "signalprism_investor_profile", { investor: "sample-activist" });
    expect(text).toContain("13F changes status for 2026-09-30: complete. For the changes use signalprism_investor_changes.");
    expect(text).not.toContain("added 80K");
  });

  it("signalprism_investor_activity: latest counts and open filer flags", async () => {
    fake.bodies["m10/investors"] = body(read("investors"));
    const { text } = await callTool(client, "signalprism_investor_activity", { days: 400 });
    expect(text).toContain("Provisional (previous quarter incomplete): 13F changes 2026-06-30 → 2026-09-30: 6 new positions, 1 added to, 1 exited (list: signalprism_investor_changes).");
    expect(text.indexOf("13F changes 2026-06-30")).toBeGreaterThan(text.indexOf("Sample Activist LP (synthetic) ("));
    expect(text).toContain("13F filer issue: Sample Activist Capital Inc (old filer, 13F moved), 13f_missing (13F missing from");
    expect(text).toContain("  13F changes 2026-06-30 → 2026-09-30: 1 added to, 1 trimmed (list: signalprism_investor_changes).");
  });

  it("signalprism_ticker (and so prism_ticker_overview): the change in that stock", async () => {
    fake.bodies["ticker-SMPLX"] = body(read("ticker-SMPLX"));
    const ticker = await callTool(client, "signalprism_ticker", { ticker: "SMPLX" });
    expect(ticker.text).toContain("13F change: new position, 40K shares in the 2026-09-30 13F");
  });

  it("the old answers are unchanged without the new fields", async () => {
    const profile = await callTool(client, "signalprism_investor_profile", { investor: "sample-activist" });
    expect(profile.text).not.toContain("13F changes status");
    const activity = await callTool(client, "signalprism_investor_activity", { days: 400 });
    expect(activity.text).not.toContain("13F Q");
  });
});
