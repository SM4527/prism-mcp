import { describe, expect, it } from "vitest";
import { callTool, connectToFake, driftWith, stopFakeFolioPrism } from "./helpers.js";

async function drift(body?: string, status = 200) {
  const { client, fake } = await connectToFake();
  if (body) fake.driftBody = body;
  fake.driftStatus = status;
  const result = await callTool(client, "folioprism_drift");
  const requests = fake.requests.filter((r) => r.url === "/api/drift");
  await client.close();
  await stopFakeFolioPrism(fake);
  return { ...result, requests };
}

describe("folioprism_drift", () => {
  it("reports the sample's seeded breach with its over-cap ticker", async () => {
    const { text, structured, requests } = await drift();
    expect(requests).toEqual([{ method: "GET", url: "/api/drift" }]);
    expect(text).toContain("Equity look-through coverage: 89.35% of stock exposure.");
    expect(text).toContain("Breached:\n- Single-stock cap: 11.19% vs cap 10.00%. Over cap: AAPL 11.19%");
    expect(text).toMatch(/5 of 6 rules are ok\.$/);
    const rules = structured.rules as { label: string; status: string; actual: number }[];
    expect(rules.find((r) => r.status === "breached")).toMatchObject({ label: "Single-stock cap", actual: 11.1937 });
  });

  it("shows the band for asset-class rules", async () => {
    const body = driftWith((d) => {
      Object.assign(d.rules[0], { status: "breached", actual: "93.1000", recovering: false });
    });
    const { text } = await drift(body);
    expect(text).toContain("- US stocks: 93.10%, band 82.00–92.00%");
  });

  it("lists a recovering rule apart from breached rules and never counts it as ok", async () => {
    const body = driftWith((d) => {
      Object.assign(d.rules[5], { recovering: true, actual: "10.2000" });
      d.rules[5].subjects = [{ ticker: "AAPL", pct: "10.2000", overCap: true }];
    });
    const { text, structured } = await drift(body);
    expect(text).not.toContain("Breached:");
    expect(text).toContain("Breached, recovering:\n- Single-stock cap: 10.20% vs cap 10.00%, recovering. Above recovery line: AAPL 10.20%");
    expect(text).toMatch(/5 of 6 rules are ok\.$/);
    expect(structured.rules).toContainEqual(expect.objectContaining({ status: "breached", recovering: true }));
  });

  it("puts breached before recovering, then unknown with its reason, then the ok count", async () => {
    const body = driftWith((d) => {
      Object.assign(d.rules[0], { status: "breached", recovering: true });
      Object.assign(d.rules[2], { status: "unknown", reason: "low_coverage", actual: "0.0000" });
    });
    const { text } = await drift(body);
    const order = ["Breached:", "Breached, recovering:", "Unknown:\n- Technology: low_coverage", "3 of 6 rules are ok."];
    const at = order.map((part) => text.indexOf(part));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("describes null coverage as no equity look-through coverage", async () => {
    const { text, structured } = await drift(driftWith((d) => (d.coveragePct = null)));
    expect(structured.coveragePct).toBeNull();
    expect(text).toContain("Equity look-through coverage: not applicable (no stocks held).");
  });

  it("says FolioPrism 1.4.0 is needed when /api/drift is 404", async () => {
    const { text, isError } = await drift("{}", 404);
    expect(isError).toBe(true);
    expect(text).toContain("folioprism_drift needs FolioPrism 1.4.0 or newer");
  });

  it("rejects an unexpected response shape", async () => {
    const { text, isError } = await drift(driftWith((d) => (d.rules[0].type = "other")));
    expect(isError).toBe(true);
    expect(text).toContain("unexpected shape at rules.0.type");
  });

  it("is never cached", async () => {
    const { client, fake } = await connectToFake();
    await callTool(client, "folioprism_drift");
    await callTool(client, "folioprism_drift");
    expect(fake.requests.filter((r) => r.url === "/api/drift")).toHaveLength(2);
    await client.close();
    await stopFakeFolioPrism(fake);
  });
});
