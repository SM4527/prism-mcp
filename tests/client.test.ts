import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ANALYSIS_TIMEOUT_MS, createFolioPrismClient } from "../src/folioprism/client.js";
import { HEALTH_TIMEOUT_MS } from "../src/tools/status.js";
import { exposureBrkB, exposureSample, type FakeFolioPrism, type FakeMode, startFakeFolioPrism, stopFakeFolioPrism } from "./helpers.js";

let fake: FakeFolioPrism | undefined;

afterEach(async () => {
  if (fake) await stopFakeFolioPrism(fake);
  fake = undefined;
});

async function clientFor(mode: FakeMode = "ok", clock = { t: 0 }) {
  fake = await startFakeFolioPrism(mode);
  return createFolioPrismClient(fake.baseUrl, { ttlMs: 1000, timeoutMs: 200, now: () => clock.t });
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts"))
    .map((file) => join(dir, file));
}

describe("FolioPrism client", () => {
  it("caches an analysis within the TTL and refetches after it", async () => {
    const clock = { t: 0 };
    const client = await clientFor("ok", clock);
    await client.analysis(false);
    await client.analysis(false);
    expect(fake?.requests).toHaveLength(1);
    clock.t = 1000;
    await client.analysis(false);
    expect(fake?.requests).toHaveLength(2);
  });

  it("shares an in-flight request between concurrent calls", async () => {
    const client = await clientFor();
    const [a, b] = await Promise.all([client.analysis(false), client.analysis(false)]);
    expect(a).toBe(b);
    expect(fake?.requests).toHaveLength(1);
  });

  it("waits 30 s for the analysis and 2 s for health", () => {
    expect(ANALYSIS_TIMEOUT_MS).toBe(30_000);
    expect(HEALTH_TIMEOUT_MS).toBe(2000);
  });

  it("caches per URL and sends only GETs", async () => {
    const client = await clientFor();
    await client.analysis(false);
    await client.analysis(true);
    expect(fake?.requests).toEqual([
      { method: "GET", url: "/api/analysis?mergeShareClasses=0" },
      { method: "GET", url: "/api/analysis?mergeShareClasses=1" },
    ]);
  });

  it("does not cache a failure", async () => {
    const client = await clientFor("http500");
    await expect(client.analysis(false)).rejects.toThrow("HTTP 500");
    fake!.mode = "ok";
    await expect(client.analysis(false)).resolves.toHaveProperty("summary");
  });

  it("reports a timeout and a malformed shape", async () => {
    await expect((await clientFor("slow")).analysis(false)).rejects.toThrow("didn't answer within 0.2 s");
    await stopFakeFolioPrism(fake!);
    await expect((await clientFor("malformed")).analysis(false)).rejects.toThrow(
      "FolioPrism returned data in an unexpected shape at summary.name",
    );
  });

  it("asks /api/exposure for one ticker with a GET and returns its result and the coverage", async () => {
    const client = await clientFor();
    fake!.exposureStatus = 200;
    fake!.exposureBody = exposureSample;
    const found = await client.exposure("cat");
    expect(fake?.requests).toEqual([{ method: "GET", url: "/api/exposure?ticker=cat&mergeShareClasses=0" }]);
    expect(found?.coveragePct).toBe("99.8109");
    expect(found?.result).toMatchObject({ ticker: "CAT", held: true, inTop50: false });
  });

  it("returns null on a 404 (FolioPrism older than 1.5.0) and throws on a 5xx or a bad shape", async () => {
    const client = await clientFor();
    await expect(client.exposure("CAT")).resolves.toBeNull();
    fake!.exposureStatus = 500;
    await expect(client.exposure("CAT")).rejects.toThrow("HTTP 500");
    fake!.exposureStatus = 200;
    fake!.exposureBody = '{"results":[]}';
    await expect(client.exposure("CAT")).rejects.toThrow("unexpected shape");
  });

  it.each(["BRK-B", "BRK.B", "brk-b", "brk/b"])("matches a share-class ticker requested as %s", async (asked) => {
    const client = await clientFor();
    fake!.exposureStatus = 200;
    fake!.exposureBody = exposureBrkB;
    expect((await client.exposure(asked))?.result).toMatchObject({ ticker: "BRK.B", rank: 214 });
  });

  it("matches a ticker FolioPrism lists in mergedWith", async () => {
    const client = await clientFor();
    fake!.exposureStatus = 200;
    fake!.exposureBody = exposureBrkB;
    expect((await client.exposure("BRK.A"))?.result.ticker).toBe("BRK.B");
  });

  it("is an error naming both tickers when the answer is for another ticker, even a lone one", async () => {
    const client = await clientFor();
    fake!.exposureStatus = 200;
    fake!.exposureBody = exposureBrkB;
    await expect(client.exposure("CAT")).rejects.toThrow("FolioPrism answered for BRK.B, not for the requested CAT");
  });

  it("has no write method anywhere under src/", () => {
    for (const file of sourceFiles("src")) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/\b(POST|PUT|PATCH|DELETE)\b/);
    }
  });
});
