import { readFileSync } from "node:fs";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, describe, expect, it } from "vitest";
import type { CallEntry } from "../src/log.js";
import { SignalPrismStatusOutput } from "../src/signalprism/schema.js";
import { etToIso } from "../src/signalprism/time.js";
import { callTool, connectToFakeSignalPrism, type FakeSignalPrism, stopFakeSignalPrism } from "./helpers.js";

const NOW = Date.parse("2026-11-28T20:00:00-05:00");
const fixture = JSON.parse(readFileSync("fixtures/signalprism/status.json", "utf8"));
const poll = { started_at: "2026-11-28 19:45 ET", finished_at: "2026-11-28 19:46 ET", new_filings: 1, new_signals: 0, errors: 0 };

let client: Client;
let fake: FakeSignalPrism;
let logged: CallEntry[];

async function connect(status?: unknown, options: Parameters<typeof connectToFakeSignalPrism>[0] = {}) {
  logged = [];
  ({ client, fake } = await connectToFakeSignalPrism({ now: () => NOW, log: (e) => logged.push(e), ...options }));
  if (status !== undefined) fake.bodies.status = typeof status === "string" ? status : JSON.stringify({ ...fixture, ...(status as object) });
}

describe("etToIso", () => {
  it("adds the Eastern offset in force at that time", () => {
    expect(etToIso("2026-11-28 19:54 ET")).toBe("2026-11-28T19:54:00-05:00");
    expect(etToIso("2026-07-04 09:05 ET")).toBe("2026-07-04T09:05:00-04:00");
  });

  it("takes the first reading in the repeated fall-back hour", () => {
    expect(etToIso("2026-11-01 01:30 ET")).toBe("2026-11-01T01:30:00-04:00");
    expect(etToIso("2026-11-01 02:00 ET")).toBe("2026-11-01T02:00:00-05:00");
  });
});

describe("signalprism_status", () => {
  afterEach(async () => {
    await client.close();
    await stopFakeSignalPrism(fake);
  });

  it("reports the captured sample status with no poll yet", async () => {
    await connect({ last_poll: null, last_success_at: null });
    const { text, structured, isError } = await callTool(client, "signalprism_status");
    expect(isError).toBe(false);
    expect(structured).toEqual({
      reachable: true,
      stack: "sample",
      lastPollAt: null,
      lastSuccessfulPollAt: null,
      parseErrorsTotal: fixture.parse_errors,
      companiesWatched: fixture.companies_watched,
      backoffUntil: null,
      lastError: null,
      checkedAt: new Date(NOW).toISOString(),
    });
    expect(text).toBe(`SignalPrism (sample): no good poll recorded, ${fixture.parse_errors} parse errors, ${fixture.companies_watched} companies.`);
  });

  it("accepts the new status fields and shows nothing for them", async () => {
    await connect(JSON.stringify(JSON.parse(readFileSync("fixtures/signalprism/status-with-new-fields.json", "utf8"))));
    const { text, structured, isError } = await callTool(client, "signalprism_status");
    expect(isError).toBe(false);
    expect(structured.lastError).toBeNull();
    expect(text).not.toMatch(/exposure|returns/i);
  });

  it("answers healthy in one short line, and the output matches the exported schema", async () => {
    await connect({ companies_watched: 18, parse_errors: 0, last_poll: poll, last_success_at: poll.finished_at });
    const { text, structured } = await callTool(client, "signalprism_status");
    expect(text).toBe("SignalPrism (sample): last good poll 14 min ago, 0 parse errors, 18 companies.");
    expect(SignalPrismStatusOutput.parse(structured)).toMatchObject({
      lastPollAt: "2026-11-28T19:46:00-05:00",
      lastSuccessfulPollAt: "2026-11-28T19:46:00-05:00",
      lastError: null,
    });
  });

  it("is not cached: every call asks SignalPrism again", async () => {
    await connect();
    await callTool(client, "signalprism_status");
    await callTool(client, "signalprism_status");
    expect(fake.requests.map((r) => `${r.method} ${r.url}`)).toEqual(["GET /api/mcp/status", "GET /api/mcp/status"]);
  });

  it("says so when SignalPrism is down, without throwing", async () => {
    await connect();
    await stopFakeSignalPrism(fake);
    const { text, structured, isError } = await callTool(client, "signalprism_status");
    expect(isError).toBe(false);
    expect(SignalPrismStatusOutput.parse(structured)).toMatchObject({
      reachable: false,
      stack: null,
      lastPollAt: null,
      lastSuccessfulPollAt: null,
      parseErrorsTotal: null,
      companiesWatched: null,
      backoffUntil: null,
    });
    expect(structured.lastError).toMatch(/^SignalPrism isn't answering on 127\.0\.0\.1:\d+$/);
    expect(text).toBe(`${structured.lastError}.`);
  });

  it("treats a timeout like down", async () => {
    await connect(undefined, { signalprism: { statusTimeoutMs: 50 } });
    fake.delayMs = 500;
    const { structured, isError } = await callTool(client, "signalprism_status");
    expect(isError).toBe(false);
    expect(structured).toMatchObject({ reachable: false, stack: null });
    expect(structured.lastError).toMatch(/^SignalPrism isn't answering on /);
  });

  it("answers 'unexpected response' for malformed JSON and keeps the detail in the call log only", async () => {
    await connect("{not json");
    const { text, structured, isError } = await callTool(client, "signalprism_status");
    expect(isError).toBe(false);
    expect(structured).toMatchObject({ reachable: true, stack: null, lastError: "unexpected response" });
    expect(text).not.toContain("json");
    expect(logged.some((e) => e.note?.includes("invalid JSON"))).toBe(true);
  });

  it("answers 'unexpected response' when the shape is wrong, with no value in the log", async () => {
    await connect({ companies_watched: "many" });
    const { structured } = await callTool(client, "signalprism_status");
    expect(structured).toMatchObject({ reachable: true, lastError: "unexpected response" });
    expect(logged.find((e) => e.note)?.note).toContain("format mismatch");
    expect(logged.find((e) => e.note)?.note).not.toContain("many");
  });

  it("shows an SEC backoff", async () => {
    await connect({ last_poll: { ...poll, errors: 1 }, paused_until: "2026-11-28 20:30 ET" });
    const { text, structured } = await callTool(client, "signalprism_status");
    expect(structured.backoffUntil).toBe("2026-11-28T20:30:00-05:00");
    expect(structured.lastError).toBe("SEC backoff until 2026-11-28T20:30:00-05:00; last poll had 1 error");
    expect(text).toContain("Problem: SEC backoff until");
  });

  it("shows a last run with errors as newer than the last successful poll", async () => {
    const failed = { ...poll, started_at: "2026-11-28 19:50 ET", finished_at: "2026-11-28 19:55 ET", errors: 2 };
    await connect({ last_poll: failed, last_success_at: "2026-11-28 18:55 ET" });
    const { text, structured } = await callTool(client, "signalprism_status");
    expect(Date.parse(structured.lastPollAt as string)).toBeGreaterThan(Date.parse(structured.lastSuccessfulPollAt as string));
    expect(structured.lastError).toBe("last poll had 2 errors");
    expect(text).toMatch(/^SignalPrism \(sample\): last good poll 1 h ago/);
  });

  it("is not listed when turned off in the allowlist, and the others stay", async () => {
    await connect(undefined, { tools: { signalprism_status: false } });
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).not.toContain("signalprism_status");
    expect(names).toContain("signalprism_recent");
  });
});
