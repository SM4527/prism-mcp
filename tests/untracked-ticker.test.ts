import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { callTool, connectToBoth, type FakeFolioPrism, type FakeSignalPrism, stopFakeFolioPrism, stopFakeSignalPrism } from "./helpers.js";

/** SignalPrism 0.6.1 answers 200 with tracked: false for a ticker only a followed investor holds. */
const FRNW = readFileSync("fixtures/signalprism/0.6.1/ticker-FRNW.json", "utf8");
const NO_DATA = "SignalPrism has no data for ZZZZ: not on your watch list and no followed investor holds it.";

let client: Client;
let folio: FakeFolioPrism;
let signal: FakeSignalPrism;
beforeEach(async () => {
  ({ client, folio, signal } = await connectToBoth());
  signal.bodies["ticker-FRNW"] = FRNW;
});
afterEach(async () => {
  await client.close();
  await stopFakeFolioPrism(folio);
  await stopFakeSignalPrism(signal);
});

describe("signalprism_ticker for a ticker not on the watch list", () => {
  it("says so, then lists the big investors", async () => {
    const { text, isError, structured } = await callTool(client, "signalprism_ticker", { ticker: "frnw" });
    expect(isError).toBe(false);
    const lines = text.split("\n");
    expect(lines[1]).toBe("FRNW (Fernwood Dynamics Inc): Not on your SignalPrism watch list, so no insider signals.");
    expect(lines[2]).toMatch(/^Big investors \(/);
    expect(text).toContain("Sample Activist LP (synthetic): 13F as of 2026-09-30: 60,000 shares");
    expect(text).not.toMatch(/0 signals|not in holdings/);
    expect(structured).toMatchObject({ tracked: false, signals: [], clusters: [] });
  });

  it("words a plain 404 as no data, not as a holdings problem", async () => {
    const { text, isError } = await callTool(client, "signalprism_ticker", { ticker: "ZZZZ" });
    expect(isError).toBe(true);
    expect(text).toBe(NO_DATA);
  });

  it("leaves a tracked answer as it was", async () => {
    const { text } = await callTool(client, "signalprism_ticker", { ticker: "ACMR" });
    expect(text).toMatch(/insider buys of ACMR's own shares, .*\. 3 signals since/);
    expect(text).not.toContain("watch list");
  });
});

describe("prism_ticker_overview for a ticker not on the watch list", () => {
  it("shows FolioPrism's part and the big investors, with insiders marked as none", async () => {
    const { text, isError, structured } = await callTool(client, "prism_ticker_overview", { ticker: "FRNW" });
    expect(isError).toBe(false);
    expect(text).toContain("FRNW (Fernwood Dynamics Inc)");
    expect(text).toContain("not on your SignalPrism watch list, so no insider signals");
    expect(text).toContain("Big investors (");
    expect(text).toContain("Sample Activist LP (synthetic)");
    expect(structured).toMatchObject({ valuation: null, sources: { folioprism: "answered", signalprism: "answered" } });
    expect(structured.insider).toMatchObject({ tracked: false, signal_count: 0 });
    expect(structured.portfolio).not.toBeNull();
  });

  it("words a plain 404 as no data", async () => {
    const { text } = await callTool(client, "prism_ticker_overview", { ticker: "ZZZZ" });
    expect(text).toContain(NO_DATA);
  });
});
