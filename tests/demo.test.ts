import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { DEMO_LABEL, demoJson } from "../src/demo.js";
import { NotFoundError, PrismAppError } from "../src/http.js";
import { createServer } from "../src/server.js";
import { callTool, tempLogDir } from "./helpers.js";

const OPTIONS = { app: "Test", timeoutMs: 1000 };

beforeEach(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("network used in demo mode");
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function demoClient(): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const config = { ...loadConfig({}, ["--demo"]), logDir: tempLogDir() };
  await createServer(config).connect(serverTransport);
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await client.connect(clientTransport);
  return client;
}

const CALLS: [string, Record<string, unknown>][] = [
  ["prism_status", {}],
  ["prism_ticker_overview", { ticker: "ACMR" }],
  ["folioprism_summary", {}],
  ["folioprism_prism_view", {}],
  ["folioprism_top_stocks", {}],
  ["folioprism_stock_exposure", { ticker: "CAT" }],
  ["folioprism_fund_overlap", { fundA: "VTI", fundB: "FXAIX" }],
  ["folioprism_data_quality", {}],
  ["folioprism_drift", {}],
  ["signalprism_recent", {}],
  ["signalprism_clusters", {}],
  ["signalprism_ticker", { ticker: "ACMR" }],
  ["signalprism_investor_activity", {}],
  ["signalprism_investor_profile", { investor: "Sample Activist" }],
  ["signalprism_investor_changes", { investor: "Sample Activist" }],
  ["signalprism_investor_changes", {}],
  ["signalprism_status", {}],
];

describe("demo mode", () => {
  it("answers every tool without the network and labels each answer once", async () => {
    const client = await demoClient();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...new Set(CALLS.map(([name]) => name))].sort());
    for (const [name, args] of CALLS) {
      const result = await callTool(client, name, args);
      expect(result.isError, `${name}: ${result.text}`).toBe(false);
      expect(result.text.startsWith(`${DEMO_LABEL}\n`), name).toBe(true);
      expect(result.text.split(DEMO_LABEL)).toHaveLength(2);
    }
  });

  it("shows no URLs in prism_status", async () => {
    const status = await callTool(await demoClient(), "prism_status");
    expect(status.text).toContain("(bundled demo data)");
    expect(status.text).not.toContain("127.0.0.1");
    expect(JSON.stringify(status.structured)).not.toContain("127.0.0.1");
  });

  it("gives the same answers when the system clock moves forward 90 days", async () => {
    const answers = async () => {
      const client = await demoClient();
      return Promise.all(CALLS.map(([name, args]) => callTool(client, name, args)));
    };
    const before = await answers();
    vi.useFakeTimers({ now: Date.now() + 90 * 86_400_000, toFake: ["Date"] });
    const after = await answers();
    vi.useRealTimers();
    expect(after).toEqual(before);
    expect(JSON.stringify(before)).toContain("ago");
  });

  it("reports the demo stack on prism_status only", async () => {
    const client = await demoClient();
    const status = await callTool(client, "prism_status");
    expect(status.structured.demo).toBe(true);
    expect(status.structured.detail).toBe("percent");
    expect((status.structured.apps as { stack: string; enabled: boolean }[]).map((a) => [a.stack, a.enabled])).toEqual([
      ["demo", true],
      ["demo", true],
    ]);
    expect((await callTool(client, "signalprism_status")).structured.stack).toBe("demo");
    expect((await callTool(client, "signalprism_recent")).structured.demo).toBeUndefined();
  });

  it("shows a full ok/ok returns line for an aged signal and not-yet lines for recent ones", async () => {
    const { text } = await callTool(await demoClient(), "signalprism_ticker", { ticker: "ACMR" });
    const lines = text.split("\n").filter((l) => l.includes("Price return after filing:"));
    expect(lines).toHaveLength(4);
    expect(lines.filter((l) => /30d [+-]\d+\.\d% vs SPY [+-]?\d+\.\d% \([+-]?\d+\.\d pp\) · 90d [+-]\d+\.\d% vs SPY/.test(l))).toHaveLength(1);
    expect(lines.filter((l) => /30d not yet \(\d{4}-\d\d-\d\d\) · 90d not yet \(\d{4}-\d\d-\d\d\)/.test(l))).toHaveLength(3);
  });

  it("shows returns lines in the overview and the recent list", async () => {
    const client = await demoClient();
    expect((await callTool(client, "prism_ticker_overview", { ticker: "ACMR" })).text).toContain("Price return after filing: 30d not yet (");
    expect((await callTool(client, "signalprism_recent", { days: 400 })).text).toMatch(/Price return after filing: 30d [+-]\d/);
  });

  it("shows the investor lines and answers both investor tools from the capture", async () => {
    const client = await demoClient();
    expect((await callTool(client, "prism_ticker_overview", { ticker: "BFLD" })).text).toContain("Superinvestor-held (");
    expect((await callTool(client, "signalprism_investor_activity", { days: 400 })).text).toContain("followed investors");
    expect((await callTool(client, "signalprism_investor_profile", { investor: "ICAHN" })).isError).toBe(false);
    expect((await callTool(client, "signalprism_investor_profile", { investor: "nobody" })).isError).toBe(true);
    expect((await callTool(client, "signalprism_status")).text).toContain("Investors: ");
  });

  it("answers a ticker only a followed investor holds, in both ticker tools", async () => {
    const client = await demoClient();
    const ticker = await callTool(client, "signalprism_ticker", { ticker: "FRNW" });
    expect(ticker.isError).toBe(false);
    expect(ticker.text).toContain("Not on your SignalPrism watch list, so no insider signals.");
    expect(ticker.text).toContain("Big investors (");
    const overview = await callTool(client, "prism_ticker_overview", { ticker: "FRNW" });
    expect(overview.isError).toBe(false);
    expect(overview.text).toContain("Sample Activist LP (synthetic)");
    expect(overview.structured).toMatchObject({ sources: { folioprism: "answered", signalprism: "answered" } });
  });

  it("refuses --demo with --config or PRISM_MCP_CONFIG", () => {
    expect(() => loadConfig({}, ["--demo", "--config", "config.example.json"])).toThrow(/--demo can't be combined/);
    expect(() => loadConfig({ PRISM_MCP_CONFIG: "config.example.json" }, ["--demo"])).toThrow(/--demo can't be combined/);
  });

  it("filters the signals superset by days, minScore, role, plan and round trips", async () => {
    const count = async (query: string) => ((await demoJson("", `/api/mcp/signals${query}`, OPTIONS)) as { count: number }).count;
    // Dec 19 2026 capture. MRDX-A (SignalPrism 0.6.1's synthetic Class A buy, older than the last demo capture) added one signal
    // to the default, days=400, plan and round-trip counts; all other signals only shifted later with the capture date.
    expect(await count("")).toBe(8);
    expect(await count("?days=7")).toBe(1);
    expect(await count("?days=400")).toBe(19);
    expect(await count("?days=400&includePlan=true")).toBe(21);
    expect(await count("?days=400&includeRoundTrips=true")).toBe(20);
    expect(await count("?days=400&minScore=8")).toBe(4);
    expect(await count("?days=400&role=CFO")).toBe(2);
    expect(await count("?heldOnly=true")).toBe(1);
  });

  it("measures days from the capture date, not today", async () => {
    vi.useFakeTimers({ now: new Date("2031-01-01") });
    const doc = (await demoJson("", "/api/mcp/signals", OPTIONS)) as { count: number };
    vi.useRealTimers();
    expect(doc.count).toBe(8);
  });

  it("answers an untracked ticker the way SignalPrism does and an unheld one the way FolioPrism does", async () => {
    await expect(demoJson("", "/api/mcp/ticker/ZZZZ", { ...OPTIONS, notFound: "not tracked" })).rejects.toThrow(NotFoundError);
    await expect(demoJson("", "/api/mcp/ticker/ZZZZ", OPTIONS)).rejects.toThrow("Test returned HTTP 404");
    const doc = (await demoJson("", "/api/exposure?ticker=QQQQ&mergeShareClasses=0", OPTIONS)) as { results: { ticker: string; held: boolean }[] };
    expect(doc.results[0]).toMatchObject({ ticker: "QQQQ", held: false });
  });

  it("throws for a path it does not map", async () => {
    await expect(demoJson("", "/api/portfolio", OPTIONS)).rejects.toThrow(new PrismAppError("not in demo data: /api/portfolio"));
  });
});
