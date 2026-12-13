import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { callTool, connectToFakeSignalPrism, stopFakeSignalPrism } from "./helpers.js";
import { parseClusters, parseInvestor, parseInvestors, parseSignals, parseStatus, parseTicker } from "../src/signalprism/schema.js";

/** Captures from SignalPrism 0.6.1's sample stack: tracked, open and security_class added. */
const read = (name: string) => JSON.parse(readFileSync(`fixtures/signalprism/0.6.1/${name}.json`, "utf8"));

describe("SignalPrism 0.6.1 captures", () => {
  it.each(["signals", "signals-with-plan", "signals-with-round-trips", "signals-all-sources"])("parse %s", (name) => {
    expect(parseSignals(read(name)).signals.length).toBeGreaterThan(0);
  });

  it.each(["ticker-IRBR", "ticker-GSBD", "ticker-SMPLX"])("parse tracked %s", (name) => {
    const r = parseTicker(read(name));
    expect(r.tracked).toBe(true);
    expect(r.signals.length).toBeGreaterThan(0);
  });

  it("parses an untracked ticker held by a followed investor", () => {
    const r = parseTicker(read("ticker-FRNW"));
    expect(r).toMatchObject({ tracked: false, held_via: null, signals: [], clusters: [] });
    expect(r.investors?.[0].f13).not.toBeNull();
  });

  it("parses status, clusters and investors", () => {
    expect(parseStatus(read("status")).investors).toBeDefined();
    expect(parseClusters(read("clusters")).clusters.length).toBeGreaterThan(0);
    expect(parseInvestors(read("investors")).investors.length).toBeGreaterThan(0);
  });

  it("keeps open on stakes, true and false, and a null ticker", () => {
    const { stakes } = parseInvestor(read("investor-sample-activist"));
    expect(new Set(stakes.map((s) => s.open))).toEqual(new Set([true, false]));
    expect(stakes.some((s) => s.issuer.ticker === null)).toBe(true);
  });

  it("keeps security_class, set and null", () => {
    const classes = parseSignals(read("signals")).signals.map((s) => s.security_class);
    expect(classes).toContain("Class A");
    expect(classes).toContain(null);
  });

  it("still rejects an unknown top-level key", () => {
    expect(() => parseTicker({ ...read("ticker-FRNW"), surprise: 1 })).toThrow();
  });
});

describe("security_class on signals", () => {
  /** Adds security_class: null to every signal of a 0.6.0-era body. */
  const withNullClass = (name: string) => {
    const raw = JSON.parse(readFileSync(`fixtures/signalprism/${name}.json`, "utf8"));
    for (const signal of raw.signals) signal.security_class = null;
    return JSON.stringify(raw);
  };

  /** One tool call against a fake whose bodies may be overridden. */
  async function call(tool: string, args: Record<string, unknown>, bodies: Record<string, string>) {
    const { client, fake } = await connectToFakeSignalPrism();
    Object.assign(fake.bodies, bodies);
    const result = await callTool(client, tool, args);
    await client.close();
    await stopFakeSignalPrism(fake);
    return result;
  }

  it.each([
    ["signalprism_recent", {}, "signals"],
    ["signalprism_recent with plan buys", { includePlan: true }, "signals-with-plan"],
  ])("leaves %s unchanged when it is null", async (_label, args, body) => {
    const before = await call("signalprism_recent", args, {});
    const after = await call("signalprism_recent", args, { [body]: withNullClass(body) });
    expect(after.text).toBe(before.text);
    expect(after.text).not.toContain("(Class");
  });

  it("keeps signalprism_clusters free of it: clusters carry no security_class", async () => {
    const raw = JSON.parse(readFileSync("fixtures/signalprism/0.6.1/clusters.json", "utf8"));
    expect(() => parseClusters({ ...raw, clusters: raw.clusters.map((c: object) => ({ ...c, security_class: null })) })).toThrow();
    const { text } = await call("signalprism_clusters", {}, { clusters: JSON.stringify(raw) });
    expect(text).not.toContain("(Class");
  });

  it("leaves a ticker answer with signals and a cluster unchanged when it is null", async () => {
    const before = await call("signalprism_ticker", { ticker: "ACMR" }, {});
    const after = await call("signalprism_ticker", { ticker: "ACMR" }, { "ticker-ACMR": withNullClass("ticker-ACMR") });
    expect(before.text).toContain("cluster");
    expect(after.text).toBe(before.text);
  });

  it("shows the class after the ticker's own shares when it is set", async () => {
    const { text } = await call("signalprism_recent", {}, { signals: readFileSync("fixtures/signalprism/0.6.1/signals.json", "utf8") });
    expect(text).toMatch(/own shares \(Class A\);/);
  });
});
