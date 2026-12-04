import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseClusters, parseSignals, parseStatus, parseTicker } from "../src/signalprism/schema.js";

const DIR = "tests/fixtures/signalprism-v0.3.2";
const load = (name: string) => JSON.parse(readFileSync(`${DIR}/${name}.json`, "utf8"));

/** Responses captured from a SignalPrism v0.3.2 sample stack; each must parse. */
describe("SignalPrism v0.3.2 contract", () => {
  it.each(["signals", "signals-with-plan", "signals-round-trips"])("parses %s", (name) => {
    expect(parseSignals(load(name)).signals.length).toBeGreaterThan(0);
  });

  it("echoes include_round_trips in the signals filters", () => {
    expect(parseSignals(load("signals-round-trips")).filters.include_round_trips).toBe(true);
    expect(parseSignals(load("signals")).filters.include_round_trips).toBe(false);
  });

  it("parses clusters", () => {
    expect(parseClusters(load("clusters")).clusters.length).toBeGreaterThan(0);
  });

  it("parses status", () => {
    expect(parseStatus(load("status")).stack).toBe("sample");
  });

  it.each(["ACMR", "HLCM", "AAPL", "GSBD"])("parses ticker %s", (symbol) => {
    expect(parseTicker(load(`ticker-${symbol}`)).ticker).toBe(symbol);
  });
});
