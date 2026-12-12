import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { APP_TOOLS } from "../src/apps.js";
import { plural, scoreText, sharesText } from "../src/tools/signalprism/shared.js";
import { readFileSync } from "node:fs";
import {
  callTool,
  connectToFakeSignalPrism,
  type FakeSignalPrism,
  startFakeSignalPrism,
  stopFakeSignalPrism,
} from "./helpers.js";

/** The first line every SignalPrism answer should start with, read from the fixture. */
function asOfLine(name: string): string {
  return `as of ${JSON.parse(readFileSync(`fixtures/signalprism/${name}.json`, "utf8")).as_of}`;
}

let client: Client;
let fake: FakeSignalPrism;
beforeEach(async () => ({ client, fake } = await connectToFakeSignalPrism()));
afterEach(async () => {
  await client.close();
  await stopFakeSignalPrism(fake);
});

describe("signalprism_recent", () => {
  it("starts with the as-of time and lists signals", async () => {
    const { text, structured, isError } = await callTool(client, "signalprism_recent");
    expect(isError).toBe(false);
    expect(text.split("\n")[0]).toBe(asOfLine("signals"));
    expect(text).toContain("IRBR");
    expect(structured).toHaveProperty("signals");
  });

  it("sends no parameter the model left out", async () => {
    await callTool(client, "signalprism_recent");
    expect(fake.requests.map((r) => r.url)).toEqual(["/api/mcp/signals"]);
  });

  it("maps every input to SignalPrism's parameter name", async () => {
    const args = { days: 30, minScore: 4, role: "CEO", heldOnly: true, watchedOnly: false, includePlan: true };
    const { isError, text } = await callTool(client, "signalprism_recent", args);
    expect(isError, text).toBe(false);
    expect(fake.requests[0].url).toBe("/api/mcp/signals?days=30&minScore=4&role=CEO&heldOnly=true&watchedOnly=false&includePlan=true");
  });

  it("includes plan buys only when asked", async () => {
    const without = await callTool(client, "signalprism_recent");
    const withPlan = await callTool(client, "signalprism_recent", { includePlan: true });
    expect((without.structured.filters as { include_plan: boolean }).include_plan).toBe(false);
    expect((withPlan.structured.filters as { include_plan: boolean }).include_plan).toBe(true);
    expect(withPlan.structured.count as number).toBeGreaterThan(without.structured.count as number);
  });

  it("watched only: sends true when asked and shows no removed-company note", async () => {
    const { text, structured } = await callTool(client, "signalprism_recent", { watchedOnly: true });
    expect(fake.requests[0].url).toBe("/api/mcp/signals?watchedOnly=true");
    expect((structured.filters as { watched_only: boolean }).watched_only).toBe(true);
    expect(text).not.toContain("removed companies");
  });

  it("watched only off: sends false and says removed companies are included", async () => {
    const fixture = JSON.parse(readFileSync("fixtures/signalprism/signals.json", "utf8"));
    fake.bodies.signals = JSON.stringify({ ...fixture, filters: { ...fixture.filters, watched_only: false } });
    const { text, structured } = await callTool(client, "signalprism_recent", { watchedOnly: false });
    expect(fake.requests[0].url).toBe("/api/mcp/signals?watchedOnly=false");
    expect((structured.filters as { watched_only: boolean }).watched_only).toBe(false);
    expect(text).toContain("including removed companies");
  });

  it("rejects a role outside the enum", async () => {
    const { isError } = await callTool(client, "signalprism_recent", { role: "JANITOR" });
    expect(isError).toBe(true);
    expect(fake.requests).toHaveLength(0);
  });

  it("notes when the row cap was reached", async () => {
    const fixture = JSON.parse(readFileSync("fixtures/signalprism/signals.json", "utf8"));
    fake.bodies.signals = JSON.stringify({ ...fixture, truncated: true });
    expect((await callTool(client, "signalprism_recent")).text).toContain("200-row cap");
  });
});

describe("signalprism_clusters", () => {
  it("lists clusters with their members", async () => {
    const { text, structured } = await callTool(client, "signalprism_clusters", { days: 400 });
    expect(text.split("\n")[0]).toBe(asOfLine("clusters"));
    expect(text).toContain("ACMR");
    expect(text).toContain("3 insiders");
    expect(structured).toHaveProperty("clusters");
    expect(fake.requests[0].url).toBe("/api/mcp/clusters?days=400");
  });
});

describe("signalprism_ticker", () => {
  it("returns one ticker, any case", async () => {
    const { text, structured } = await callTool(client, "signalprism_ticker", { ticker: "gsbd" });
    expect(text.split("\n")[0]).toBe(asOfLine("ticker-GSBD"));
    expect(text).toContain("GSBD (Goldman Sachs BDC, Inc.), insider buys of GSBD's own shares, not held.");
    expect(structured).toMatchObject({ ticker: "GSBD", plan_count: 0 });
    expect(fake.requests[0].url).toBe("/api/mcp/ticker/GSBD");
  });

  it("prints the score with its meaning and the full breakdown, and no maximum", async () => {
    const { text } = await callTool(client, "signalprism_ticker", { ticker: "ACMR" });
    expect(text).toContain("score 10 (higher = stronger; CEO +3, +35% holdings +2, first buy in 12 months +2, cluster +3)");
    expect(text).not.toMatch(/out of|max|top factors/);
  });

  it("keeps negative parts and the order, and a score with no parts has no list", () => {
    const signal = JSON.parse(readFileSync("fixtures/signalprism/ticker-HLCM.json", "utf8")).signals[0];
    const parts = [{ label: "CEO", points: 3 }, { label: "filed late", points: -1 }];
    expect(scoreText({ ...signal, round_trip: false, score: 2, score_parts: parts })).toBe("score 2 (higher = stronger; CEO +3, filed late -1)");
    expect(scoreText({ ...signal, round_trip: false, score: 0, score_parts: [] })).toBe("score 0 (higher = stronger)");
  });

  it("lists cluster members with role, shares and dollars, shares from the matching signal", async () => {
    const { text } = await callTool(client, "signalprism_ticker", { ticker: "ACMR" });
    expect(text).toContain("CEO Rivera Dana: 3,500 shares, $35,450; CFO Okafor Sam: 1,000 shares, $20,000; director Mensah Priya: 3,000 shares, $31,200");
  });

  it("lists cluster members with dollars only when there are no signals to take shares from", async () => {
    const { text } = await callTool(client, "signalprism_clusters", { days: 400 });
    expect(text).toContain("CEO Rivera Dana: $35,450; CFO Okafor Sam: $20,000; director Okafor Sam: $31,200");
  });

  it("shows only the round-trip penalty for a round trip, not size or increase factors", () => {
    const signal = JSON.parse(readFileSync("fixtures/signalprism/ticker-HLCM.json", "utf8")).signals[0];
    expect(signal.score_parts.map((p: { label: string }) => p.label)).toEqual(["$410K", "+25% holdings", "round trip"]);
    expect(scoreText(signal)).toBe("score 0 (higher = stronger; round-trip penalty -3)");
  });

  it("prints a round-trip line without a holdings change or new position", async () => {
    const { text } = await callTool(client, "signalprism_ticker", { ticker: "HLCM" });
    const line = text.split("\n").find((l) => l.includes("ROUND TRIP")) ?? "";
    expect(line).toContain("ROUND TRIP, not a buy: bought 50,000 shares ($410,000) and sold 50,000 shares the same day");
    expect(line).toContain("score 0 (higher = stronger; round-trip penalty -3)");
    expect(line).not.toMatch(/holdings|New position|\+25|insider buys|top factors/);
  });

  it("leaves signalprism_recent with the plain score", async () => {
    const { text } = await callTool(client, "signalprism_recent");
    expect(text).toMatch(/score \d+[ \[\n]/);
    expect(text).not.toContain("higher = stronger");
  });

  it("answers an unknown ticker in plain words", async () => {
    const { isError, text } = await callTool(client, "signalprism_ticker", { ticker: "ZZZZ" });
    expect(isError).toBe(true);
    expect(text).toBe("SignalPrism has no data for ZZZZ: not on your watch list and no followed investor holds it.");
  });
});

describe("count and share text", () => {
  it("pluralizes counts", () => {
    expect([0, 1, 2].map((n) => plural(n, "cluster"))).toEqual(["0 clusters", "1 cluster", "2 clusters"]);
  });

  it("formats share counts with thousands separators", () => {
    expect(sharesText("1")).toBe("1 share");
    expect(sharesText("50000")).toBe("50,000 shares");
    expect(sharesText("1234567.5")).toBe("1,234,567.5 shares");
  });

  it("says 1 cluster and 1 day in the cluster and ticker headings", async () => {
    const clusters = JSON.parse(readFileSync("fixtures/signalprism/clusters.json", "utf8"));
    fake.bodies.clusters = JSON.stringify({ ...clusters, filters: { days: 1 }, clusters: clusters.clusters.slice(0, 1) });
    expect((await callTool(client, "signalprism_clusters", { days: 1 })).text).toContain("1 cluster ended in the last 1 day.");
  });
});

describe("SignalPrism privacy", () => {
  it("keeps public purchase values at detail percent", async () => {
    const { text, structured } = await callTool(client, "signalprism_recent");
    expect(JSON.stringify(structured)).toContain('"value_usd"');
    expect(text).toContain("$");
  });

  it("never returns the user's own dollar holdings, only held_via", async () => {
    const results = [
      await callTool(client, "signalprism_recent", { includePlan: true }),
      await callTool(client, "signalprism_clusters", { days: 400 }),
      await callTool(client, "signalprism_ticker", { ticker: "GSBD" }),
    ];
    const publicDollarKeys = ["value_usd", "avg_price", "total_value_usd"];
    const keys = new Set<string>();
    const heldVia = new Set<unknown>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (v === null || typeof v !== "object") return;
      for (const [k, child] of Object.entries(v)) {
        keys.add(k);
        if (k === "held_via") heldVia.add(child);
        walk(child);
      }
    };
    for (const r of results) walk(r.structured);
    for (const key of keys) {
      if (/usd|cents|value|amount|weight|pct/i.test(key)) {
        expect([...publicDollarKeys, "pct_increase"], key).toContain(key);
      }
    }
    for (const value of heldVia) expect([null, "direct", "funds"]).toContain(value);
  });

  it("offers no tool input that sets the detail level", async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) expect(Object.keys(tool.inputSchema.properties ?? {}), tool.name).not.toContain("detail");
  });
});

describe("SignalPrism format mismatch", () => {
  const MESSAGE = "Could not read SignalPrism data (format mismatch; prism-mcp may need an update)";

  it.each([
    ["signalprism_recent", {}, "signals"],
    ["signalprism_clusters", { days: 400 }, "clusters"],
    ["signalprism_ticker", { ticker: "GSBD" }, "ticker-GSBD"],
  ])("%s returns isError with a plain message", async (tool, args, body) => {
    fake.bodies[body] = '{"unexpected":true}';
    const { isError, text } = await callTool(client, tool, args);
    expect(isError).toBe(true);
    expect(text).toBe(MESSAGE);
  });
});

describe("SignalPrism allowlist", () => {
  it("hides a tool set to false and the whole app when disabled", async () => {
    await client.close();
    await stopFakeSignalPrism(fake);
    ({ client, fake } = await connectToFakeSignalPrism({ tools: { signalprism_clusters: false } }));
    const names = (await client.listTools()).tools.map((t) => t.name).filter((n) => n.startsWith("signalprism_"));
    expect(names).toEqual(APP_TOOLS.signalprism.filter((n) => n !== "signalprism_clusters"));
  });

  it("says so when SignalPrism is down", async () => {
    await stopFakeSignalPrism(fake);
    const { isError, text } = await callTool(client, "signalprism_clusters");
    expect(isError).toBe(true);
    expect(text).toContain("SignalPrism isn't running");
    fake = await startFakeSignalPrism();
  });
});

describe("SignalPrism 0.3.0 enrichment", () => {
  it("passes enrichment through unchanged, null included", async () => {
    const body = JSON.parse(readFileSync("tests/fixtures/signalprism-v0.3.0/signals.json", "utf8"));
    body.signals[0].enrichment = null;
    fake.bodies.signals = JSON.stringify(body);
    const { structured, isError } = await callTool(client, "signalprism_recent");
    expect(isError).toBeFalsy();
    expect((structured as { signals: unknown[] }).signals).toEqual(body.signals);
  });

  it("mentions the valuation snapshot in both signal tool descriptions", async () => {
    const { tools } = await client.listTools();
    for (const name of ["signalprism_recent", "signalprism_ticker"]) {
      const description = tools.find((t) => t.name === name)?.description ?? "";
      expect(description).toContain("holdings +X%");
      expect(description).toContain("not a stock price return");
      expect(description).toContain("P/E now");
      expect(description).toContain("filed within the price window");
      expect(description).toContain("Shown, not scored; not investment advice");
    }
  });
});
