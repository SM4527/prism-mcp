import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseInvestor, parseInvestors } from "../src/signalprism/schema.js";
import { callTool, connectToFakeSignalPrism, type FakeSignalPrism, stopFakeSignalPrism } from "./helpers.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary fixture JSON
type Json = any;
const m10 = (name: string): Json => JSON.parse(readFileSync(`fixtures/signalprism/m10/${name}.json`, "utf8"));

describe("investor captures", () => {
  it("parse", () => {
    expect(parseInvestors(m10("investors")).investors.map((i) => i.slug)).toContain("sample-activist");
    expect(parseInvestor(m10("investor-sample-activist")).f13?.holdings.length).toBeGreaterThan(0);
  });

  it("accept a later extra key inside an object but not at the top level", () => {
    const investors = m10("investors");
    investors.investors[0].futureKey = 1;
    expect(() => parseInvestors(investors)).not.toThrow();
    expect(() => parseInvestors({ ...m10("investors"), surprise: 1 })).toThrow();
    expect(() => parseInvestor({ ...m10("investor-sample-activist"), surprise: 1 })).toThrow();
  });
});

describe("investor tools", () => {
  let client: Client;
  let fake: FakeSignalPrism;
  beforeEach(async () => ({ client, fake } = await connectToFakeSignalPrism()));
  afterEach(async () => {
    await client.close();
    await stopFakeSignalPrism(fake);
  });

  it("signalprism_investor_activity lists followed investors with plain-word events", async () => {
    const { text, structured, isError } = await callTool(client, "signalprism_investor_activity", { days: 400 });
    expect(isError, text).toBe(false);
    expect(text).toMatch(/^as of /);
    expect(text).toContain("5 followed investors");
    expect(text).toContain("Carl Icahn (activist): last activity none");
    expect(text).toContain("activist stake filing (over 5%)");
    expect(text).toContain("passive stake filing (over 5%)");
    expect(text).toMatch(/bought [\d,]+ shares? of/);
    expect(structured).toHaveProperty("investors");
    expect(fake.requests.at(-1)?.url).toBe("/api/mcp/investors?days=400");
  });

  it.each([
    ["sample-activist", "Sample Activist LP (synthetic)"],
    ["SAMPLE ACTIVIST LP (SYNTHETIC)", "Sample Activist LP (synthetic)"],
    ["sample", "Sample Activist LP (synthetic)"],
    ["icahn", "Carl Icahn"],
    ["ackman", "Pershing Square (Bill Ackman)"],
  ])("signalprism_investor_profile resolves %s", async (name, display) => {
    const { text, isError, structured } = await callTool(client, "signalprism_investor_profile", { investor: name });
    expect(isError, text).toBe(false);
    expect(text).toContain(display);
    expect(structured.displayName).toBe(display);
  });

  it("signalprism_investor_profile shows stakes, trades, 13F holdings and excluded issuers in words", async () => {
    const { text } = await callTool(client, "signalprism_investor_profile", { investor: "sample-activist" });
    expect(text).toContain("activist stake filing (over 5%): 8.3% (up from 8%) in Delta Fern Logistics Inc");
    expect(text).toContain("quarterly holdings report of US-listed stocks, up to 45 days old");
    expect(text).toContain("BLUEFIELD ENERGY INC (BFLD), on your watch list: 150,000 shares");
    expect(text).toContain("Excluded in your settings (shown, never alerted): SIMPLEX HOLDINGS INC (SMPLX)");
    expect(text).toContain("[excluded in your settings]");
    expect(text).not.toMatch(/controlled company/);
  });

  it("signalprism_investor_profile words a legacy stake without an unknown issuer", async () => {
    const { text } = await callTool(client, "signalprism_investor_profile", { investor: "sample-activist" });
    expect(text).toContain("older-format activist stake filing, details not parsed, filed 2026-08-13");
    expect(text).not.toMatch(/unknown issuer|size not in the filing data/);
  });

  it("a legacy stake with a known issuer names it", async () => {
    const body = m10("investor-sample-activist");
    const legacy = body.stakes.find((s: Json) => s.isLegacy);
    legacy.formType = "SC 13G";
    legacy.issuer = { cik: null, ticker: "DFLI", name: "Delta Fern Logistics Inc", onWatchlist: false, heldVia: null };
    fake.bodies["m10/investor-sample-activist"] = JSON.stringify(body);
    const { text } = await callTool(client, "signalprism_investor_profile", { investor: "sample-activist" });
    expect(text).toContain("older-format passive stake filing in Delta Fern Logistics Inc (DFLI), details not parsed, filed 2026-08-13");
  });

  it("signalprism_investor_profile answers an unknown name with the followed investors, as an error", async () => {
    const { text, isError } = await callTool(client, "signalprism_investor_profile", { investor: "buffett" });
    expect(isError).toBe(true);
    expect(text).toContain('does not follow an investor called "buffett"');
    expect(text).toContain("Carl Icahn (icahn)");
  });

  it("signalprism_investor_profile sends a known ticker to signalprism_ticker", async () => {
    const { text, isError } = await callTool(client, "signalprism_investor_profile", { investor: "bfld" });
    expect(isError).toBe(true);
    expect(text).toBe("BFLD looks like a stock ticker. Use signalprism_ticker with ticker BFLD to see which big investors hold it.");
  });

  it("signalprism_investor_profile keeps the not-followed answer for an unknown ticker-shaped name", async () => {
    const { text } = await callTool(client, "signalprism_investor_profile", { investor: "ZZZZ" });
    expect(text).toContain('does not follow an investor called "ZZZZ"');
  });

  it("signalprism_investor_profile lists the candidates when a name is ambiguous", async () => {
    fake.bodies["m10/investors"] = JSON.stringify(m10("investors"));
    const { text, isError } = await callTool(client, "signalprism_investor_profile", { investor: "a" });
    expect(isError).toBe(true);
    expect(text).toContain("matches");
    expect(text).toContain("Ask again with one of these names");
  });

  it("never shows the user's holdings, only watch-list and held-via words", async () => {
    const answers = [
      await callTool(client, "signalprism_investor_activity", { days: 400 }),
      await callTool(client, "signalprism_investor_profile", { investor: "sample-activist" }),
      await callTool(client, "signalprism_ticker", { ticker: "BFLD" }),
    ];
    for (const { text } of answers) expect(text).not.toMatch(/your (position|holding|shares)|portfolio total/i);
  });

  it("can be switched off in the config", async () => {
    const off = await connectToFakeSignalPrism({ tools: { signalprism_investor_profile: false } });
    const names = (await off.client.listTools()).tools.map((t) => t.name);
    expect(names).toContain("signalprism_investor_activity");
    expect(names).not.toContain("signalprism_investor_profile");
    await off.client.close();
    await stopFakeSignalPrism(off.fake);
  });

  it("still honours the 0.9.x config key, and lists no old tool name", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const off = await connectToFakeSignalPrism({ tools: { signalprism_investor: false } });
    const names = (await off.client.listTools()).tools.map((t) => t.name);
    expect(names).not.toContain("signalprism_investor_profile");
    expect(names).toContain("signalprism_investor_activity");
    expect(names).not.toContain("signalprism_investor");
    expect(names).not.toContain("signalprism_investors");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("signalprism_investor is now signalprism_investor_profile"));
    warn.mockRestore();
    await off.client.close();
    await stopFakeSignalPrism(off.fake);
  });

  it("routes by investor name in the descriptions", async () => {
    const tools = Object.fromEntries((await client.listTools()).tools.map((t) => [t.name, t.description ?? ""]));
    expect(tools.signalprism_investor_profile).toContain('"what has Icahn filed lately?"');
    expect(tools.signalprism_investor_profile).toContain("use signalprism_investor_activity");
    expect(tools.signalprism_investor_activity).toContain('"which big investors are active?"');
    expect(tools.signalprism_investor_activity).toContain("use signalprism_investor_profile;");
    for (const name of ["signalprism_investor_profile", "signalprism_investor_activity"]) expect(tools[name]).toContain("not recommendations");
    expect(tools.signalprism_investor_profile).toContain('Only for a named investor or fund, never a stock ticker; for \"which big investors hold <TICKER>\" use signalprism_ticker.');
    for (const name of ["signalprism_ticker", "signalprism_recent", "prism_ticker_overview"]) expect(tools[name], name).toContain("which big investors hold it");
  });
});

describe("investor lines on ticker tools", () => {
  let client: Client;
  let fake: FakeSignalPrism;
  beforeEach(async () => ({ client, fake } = await connectToFakeSignalPrism()));
  afterEach(async () => {
    await client.close();
    await stopFakeSignalPrism(fake);
  });

  it("signalprism_ticker shows the Superinvestor-held line and Big investors for BFLD", async () => {
    const { text } = await callTool(client, "signalprism_ticker", { ticker: "BFLD" });
    expect(text).toContain("Superinvestor-held (Sample Activist LP (synthetic); quarterly holdings report of US-listed stocks, up to 45 days old, period 2026-09-12)");
    expect(text).toContain("Big investors (followed investors");
    expect(text).toContain("Sample Activist LP (synthetic): 13F as of 2026-09-12: 150,000 shares");
  });

  it("prism_ticker_overview shows the same lines and keeps investors in the structured data", async () => {
    const { text, structured } = await callTool(client, "prism_ticker_overview", { ticker: "BFLD" });
    expect(text).toContain("Superinvestor-held (Sample Activist LP (synthetic)");
    expect(text).toContain("Big investors (");
    expect((structured.insider as Json).investors).toHaveLength(1);
  });

  it("an excluded investor says excluded in your settings and shows its Form 4 buy", async () => {
    const { text } = await callTool(client, "signalprism_ticker", { ticker: "SMPLX" });
    expect(text).toContain("Sample Activist LP (synthetic): excluded in your settings (shown, never alerted)");
    expect(text).toContain("Form 4: bought 600,000 shares on 2026-12-02 [excluded in your settings]");
  });

  it("signalprism_recent shows the Superinvestor-held line", async () => {
    fake.bodies.signals = JSON.stringify(m10("signals"));
    const { text } = await callTool(client, "signalprism_recent", { days: 400 });
    expect(text).toContain("Superinvestor-held (Sample Activist LP (synthetic);");
  });

  it("a ticker without investors shows no Big investors block", async () => {
    const { text } = await callTool(client, "signalprism_ticker", { ticker: "GSBD" });
    expect(text).not.toContain("Big investors");
  });

  it("signalprism_status prints the investors line", async () => {
    fake.bodies.status = JSON.stringify(m10("status"));
    const { text } = await callTool(client, "signalprism_status");
    expect(text).toContain("Investors: 5 followed, no poll yet, 2 unresolved CUSIPs, 3 unresolved exclusions, 3 parse errors.");
  });

  it("signalprism_status without investors prints no investors line", async () => {
    const status = m10("status");
    delete status.investors;
    fake.bodies.status = JSON.stringify(status);
    expect((await callTool(client, "signalprism_status")).text).not.toContain("Investors:");
  });
});
