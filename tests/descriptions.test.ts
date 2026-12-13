import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { connectClient } from "./helpers.js";

const NOT_SINGLE_TICKER = "Not for single tickers";

let client: Client;
let descriptions: Record<string, string>;

beforeAll(async () => {
  client = await connectClient({
    apps: { folioprism: { baseUrl: "http://127.0.0.1:8420" }, signalprism: { baseUrl: "http://127.0.0.1:8421" } },
  });
  const { tools } = await client.listTools();
  descriptions = Object.fromEntries(tools.map((t) => [t.name, t.description ?? ""]).sort());
});
afterAll(() => client.close());

describe("tool descriptions", () => {
  it("match the snapshot, so edits are deliberate", () => {
    expect(descriptions).toMatchSnapshot();
  });

  it("say Not for a single ticker on every portfolio-level tool that mentions valuation", () => {
    const portfolioLevel = Object.entries(descriptions).filter(
      ([name, text]) => name.startsWith("folioprism_") && name !== "folioprism_stock_exposure" && /valuation|P\/E|P\/B/.test(text),
    );
    expect(portfolioLevel.map(([name]) => name)).toContain("folioprism_prism_view");
    for (const [name, text] of portfolioLevel) expect(text, name).toContain(NOT_SINGLE_TICKER);
  });

  it("front-load the routing words", () => {
    expect(descriptions.folioprism_prism_view).toMatch(/^Compares the whole portfolio/);
    expect(descriptions.signalprism_ticker).toMatch(/^Only insider and big-investor history for one ticker/);
    expect(descriptions.signalprism_recent).toMatch(/^Recent signals across all watched companies, with no ticker filter; for one named ticker use signalprism_ticker\./);
    expect(descriptions.signalprism_ticker).toContain("Use this instead of prism_ticker_overview when the user asks for every buy, plan buys, or the full history of one ticker.");
    expect(descriptions.folioprism_stock_exposure).toMatch(/^Only how much of one stock you own/);
    expect(descriptions.prism_ticker_overview).toMatch(/^Default for any single-ticker question/);
  });

  it("give the health tools one job each and name the other two", () => {
    const { prism_status: status, folioprism_data_quality: quality, signalprism_status: polling } = descriptions;
    expect(status).toMatch(/^Setup check/);
    expect(quality).toMatch(/^Data freshness and coverage of FolioPrism only/);
    expect(polling).toMatch(/^Polling health of SignalPrism only/);
    for (const text of [status]) for (const sibling of ["folioprism_data_quality", "signalprism_status"]) expect(text).toContain(sibling);
    for (const sibling of ["prism_status", "signalprism_status"]) expect(quality).toContain(sibling);
    for (const sibling of ["prism_status", "folioprism_data_quality"]) expect(polling).toContain(sibling);
  });

  it("name a tool of the other app only after \"if enabled\"", () => {
    for (const [name, text] of Object.entries(descriptions)) {
      const other = name.startsWith("folioprism_") ? "signalprism_" : name.startsWith("signalprism_") ? "folioprism_" : null;
      if (other && text.includes(other)) expect(text, name).toContain("if enabled");
    }
  });

  it("say what each rewritten tool is for", () => {
    for (const name of ["folioprism_data_quality", "folioprism_drift", "folioprism_fund_overlap", "signalprism_clusters", "signalprism_investor_activity", "signalprism_investor_profile", "signalprism_status", "signalprism_ticker", "prism_status"]) {
      expect(descriptions[name], name).toMatch(/Use for|Use this instead/);
    }
  });

  it("keep the clusters look-back apart from the cluster span", () => {
    expect(descriptions.signalprism_clusters).toContain("within 30 days of each other");
    expect(descriptions.signalprism_clusters).toContain("1 to 400, default 30");
  });

  it("describe every input", async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      const properties = (tool.inputSchema.properties ?? {}) as Record<string, { description?: string }>;
      for (const [input, schema] of Object.entries(properties)) expect(schema.description, `${tool.name}.${input}`).toBeTruthy();
    }
  });
});
