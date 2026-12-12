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
  /** signalprism_recent answered from the 0.6.0-era body, optionally with security_class null added to each signal. */
  async function recent(addNull: boolean) {
    const { client, fake } = await connectToFakeSignalPrism();
    if (addNull) {
      for (const name of ["signals"]) {
        const raw = JSON.parse(readFileSync(`fixtures/signalprism/${name}.json`, "utf8"));
        for (const signal of raw.signals) signal.security_class = null;
        fake.bodies[name] = JSON.stringify(raw);
      }
    }
    const result = await callTool(client, "signalprism_recent");
    await client.close();
    await stopFakeSignalPrism(fake);
    return result;
  }

  it("leaves signalprism_recent text unchanged when it is null", async () => {
    const before = await recent(false);
    const after = await recent(true);
    expect(after.text).toBe(before.text);
    expect(after.text).not.toContain("(Class");
  });

  it("shows the class after the ticker's own shares when it is set", async () => {
    const { client, fake } = await connectToFakeSignalPrism();
    const raw = JSON.parse(readFileSync("fixtures/signalprism/0.6.1/signals.json", "utf8"));
    fake.bodies.signals = JSON.stringify(raw);
    const { text } = await callTool(client, "signalprism_recent");
    await client.close();
    await stopFakeSignalPrism(fake);
    expect(text).toMatch(/own shares \(Class A\);/);
  });
});
