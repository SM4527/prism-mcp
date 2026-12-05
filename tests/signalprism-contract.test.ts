import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseClusters, parseSignals, parseStatus, parseTicker } from "../src/signalprism/schema.js";

const load = (version: string, name: string) => JSON.parse(readFileSync(`tests/fixtures/signalprism-${version}/${name}.json`, "utf8"));

/** Responses captured from SignalPrism sample stacks; each must parse. */
describe.each(["v0.3.2", "v0.3.3"])("SignalPrism %s contract", (version) => {
  it.each(["signals", "signals-with-plan", "signals-round-trips"])("parses %s", (name) => {
    expect(parseSignals(load(version, name)).signals.length).toBeGreaterThan(0);
  });

  it("echoes include_round_trips in the signals filters", () => {
    expect(parseSignals(load(version, "signals-round-trips")).filters.include_round_trips).toBe(true);
    expect(parseSignals(load(version, "signals")).filters.include_round_trips).toBe(false);
  });

  it("parses clusters", () => {
    expect(parseClusters(load(version, "clusters")).clusters.length).toBeGreaterThan(0);
  });

  it("parses status", () => {
    expect(parseStatus(load(version, "status")).stack).toBe("sample");
  });

  it.each(["ACMR", "HLCM", "AAPL", "GSBD"])("parses ticker %s", (symbol) => {
    expect(parseTicker(load(version, `ticker-${symbol}`)).ticker).toBe(symbol);
  });

  it(`${version === "v0.3.3" ? "carries" : "lacks"} shares on cluster members`, () => {
    const members = parseClusters(load(version, "clusters")).clusters.flatMap((c) => c.members);
    expect(members.every((m) => (m.shares !== undefined) === (version === "v0.3.3"))).toBe(true);
  });
});
