import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseExposure } from "../src/folioprism/exposure-schema.js";

const fixture = () => JSON.parse(readFileSync("tests/fixtures/folioprism-exposure/exposure.json", "utf8"));

describe("parseExposure", () => {
  it("parses the fixture: top 50, beyond the top 50, and not held", () => {
    const { results } = parseExposure(fixture());
    expect(results.map((r) => r.rank)).toEqual([1, 214, null]);
    expect(results[1]).toMatchObject({ held: true, inTop50: false, viaFunds: [{ fund: "VTI", pct: "0.0800" }] });
  });

  it("accepts a null coverage and price time", () => {
    const raw = { ...fixture(), coveragePct: null, priceTime: null, results: [] };
    expect(parseExposure(raw).coveragePct).toBeNull();
  });

  it("rejects an extra key at the top and in a result", () => {
    expect(() => parseExposure({ ...fixture(), extra: 1 })).toThrow("unexpected shape at (root)");
    const raw = fixture();
    raw.results[0].extra = 1;
    expect(() => parseExposure(raw)).toThrow("unexpected shape at results.0");
  });

  it("names the path of a wrong type", () => {
    const raw = fixture();
    raw.results[1].rank = "214";
    expect(() => parseExposure(raw)).toThrow("unexpected shape at results.1.rank");
  });
});
