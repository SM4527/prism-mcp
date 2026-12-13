import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readLookup } from "../src/tools/folioprism/exposure-lookup.js";
import { TOP_50_NOTE } from "../src/tools/folioprism/shared.js";
import { callTool, connectToFake, exposureBrkB, exposureSample, type FakeFolioPrism, stopFakeFolioPrism } from "./helpers.js";

let client: Client;
let fake: FakeFolioPrism;

beforeAll(async () => ({ client, fake } = await connectToFake()));
afterAll(async () => {
  await client.close();
  await stopFakeFolioPrism(fake);
});

describe("folioprism_stock_exposure", () => {
  it("matches a ticker without regard to case and splits it by fund", async () => {
    const { structured, text } = await callTool(client, "folioprism_stock_exposure", { ticker: "aapl" });
    expect(structured).toMatchObject({ found: true, ticker: "AAPL", name: "Apple Inc." });
    const via = structured.viaFunds as { ticker: string; name: string }[];
    expect(via.map((f) => f.ticker)).toContain("VTI");
    expect(via).toContainEqual(expect.objectContaining({ ticker: "AAPL", name: "Direct Holding" }));
    expect(text).toMatch(/^AAPL \(Apple Inc\.\) is \d+\.\d{2}% of the portfolio/);
    expect(text).toMatch(/AAPL \(held directly\) \d+\.\d{2}%/);
    expect(text).toContain("This total is complete and includes every fund.");
    expect(text).not.toContain(TOP_50_NOTE);
  });

  it("reports a ticker outside the Top 50 on FolioPrism older than 1.5.0", async () => {
    const result = await callTool(client, "folioprism_stock_exposure", { ticker: "ZZZZ" });
    expect(result).toMatchObject({ isError: false, structured: { found: false, ticker: "ZZZZ" } });
    expect(result.text).toBe(`ZZZZ is outside the Top 50 stock intersection. ${TOP_50_NOTE}`);
  });
});

describe("folioprism_stock_exposure beyond the Top 50 (FolioPrism 1.5.0)", () => {
  beforeEach(() => {
    fake.exposureStatus = 200;
    fake.exposureBody = exposureSample;
    fake.requests.length = 0;
  });
  afterEach(() => {
    fake.exposureStatus = 404;
  });
  const exposureRequests = () => fake.requests.filter((r) => r.url.startsWith("/api/exposure"));

  it("gives the real percent, rank and funds for the sample capture's CAT", async () => {
    const { text, structured, isError } = await callTool(client, "folioprism_stock_exposure", { ticker: "cat" });
    expect(isError).toBe(false);
    expect(text).toContain("CAT is 0.31% of the portfolio (rank 52), via VTI 0.19%, FXAIX 0.12%.");
    expect(text).not.toContain("$");
    expect(structured).toMatchObject({
      found: true,
      ticker: "CAT",
      portfolioPct: 0.3057,
      rank: 52,
      coveragePct: 99.8109,
      viaFunds: [{ ticker: "VTI", portfolioPct: 0.1894 }, { ticker: "FXAIX", portfolioPct: 0.1163 }],
    });
    expect(exposureRequests()).toEqual([{ method: "GET", url: "/api/exposure?ticker=cat&mergeShareClasses=0" }]);
  });

  it("says a ticker is not found, with the coverage, when coverage is below 100", async () => {
    const { text, structured } = await callTool(client, "folioprism_stock_exposure", { ticker: "ZZZZ" });
    expect(text).toBe("ZZZZ: Not found in your holdings (look-through coverage 99%).");
    expect(structured).toEqual({ found: false, ticker: "ZZZZ", coveragePct: 99.8109 });
  });

  it("says not held when coverage is complete", async () => {
    fake.exposureBody = JSON.stringify({ ...JSON.parse(exposureSample), coveragePct: "100.0000" });
    const { text } = await callTool(client, "folioprism_stock_exposure", { ticker: "ZZZZ" });
    expect(text).toBe("ZZZZ: Not held.");
  });

  it("leaves a Top 50 stock to the analysis without calling /api/exposure", async () => {
    await callTool(client, "folioprism_stock_exposure", { ticker: "AAPL" });
    expect(exposureRequests()).toHaveLength(0);
  });

  it("keeps the Top 50 wording for a held fund, which is not a stock", async () => {
    const notHeld = { ticker: "VTI", held: false, totalPct: "0.0000", directPct: "0.0000", viaFunds: [], inTop50: false, rank: null, mergedWith: [] };
    fake.exposureBody = JSON.stringify({ ...JSON.parse(exposureSample), results: [notHeld] });
    const { text } = await callTool(client, "folioprism_stock_exposure", { ticker: "VTI" });
    expect(text).toBe(`VTI is outside the Top 50 stock intersection. ${TOP_50_NOTE}`);
  });

  it("matches BRK-B to the Top 50 row BRK.B without calling /api/exposure", async () => {
    const { isError, structured } = await callTool(client, "folioprism_stock_exposure", { ticker: "brk-b" });
    expect(isError).toBe(false);
    expect(structured).toMatchObject({ found: true, ticker: "BRK.B" });
    expect(exposureRequests()).toHaveLength(0);
  });

  it("is an error naming both tickers when FolioPrism answers for another ticker", async () => {
    fake.exposureBody = exposureBrkB;
    const { isError, text } = await callTool(client, "folioprism_stock_exposure", { ticker: "CAT" });
    expect(isError).toBe(true);
    expect(text).toContain("FolioPrism answered for BRK.B, not for the requested CAT");
  });

  it("shows the ticker as asked and FolioPrism's form when they differ", () => {
    const [result] = JSON.parse(exposureBrkB).results;
    const lookup = readLookup({ result, coveragePct: "99.5" }, "brk-b");
    expect(lookup.label).toBe("BRK-B (listed as BRK.B)");
    expect(lookup.text).toBe("0.08% of the portfolio (rank 214), via VTI 0.08%");
    expect(readLookup({ result, coveragePct: "99.5" }, "BRK.B").label).toBe("BRK.B");
  });

  it("is an error on a 5xx and on a bad response", async () => {
    fake.exposureStatus = 500;
    const failed = await callTool(client, "folioprism_stock_exposure", { ticker: "CAT" });
    expect(failed).toMatchObject({ isError: true });
    expect(failed.text).toContain("HTTP 500");
    fake.exposureStatus = 200;
    fake.exposureBody = '{"results":[]}';
    expect((await callTool(client, "folioprism_stock_exposure", { ticker: "CAT" })).isError).toBe(true);
  });
});
