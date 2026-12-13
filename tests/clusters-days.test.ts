import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { callTool, connectToFakeSignalPrism, type FakeSignalPrism, stopFakeSignalPrism } from "./helpers.js";

let client: Client;
let fake: FakeSignalPrism;
beforeEach(async () => ({ client, fake } = await connectToFakeSignalPrism()));
afterEach(async () => {
  await client.close();
  await stopFakeSignalPrism(fake);
});

describe("signalprism_clusters days", () => {
  it.each([
    [401, "Too big: expected number to be <=400 at days"],
    [0, "Too small: expected number to be >=1 at days"],
    [1.5, "expected int, received number at days"],
  ])("rejects %s with a message that names the limit, before asking SignalPrism", async (days, message) => {
    const { isError, text } = await callTool(client, "signalprism_clusters", { days });
    expect(isError).toBe(true);
    expect(text).toContain("signalprism_clusters");
    expect(text).toContain(message);
    expect(fake.requests).toHaveLength(0);
  });

  it.each([1, 400])("accepts %s", async (days) => {
    const { isError } = await callTool(client, "signalprism_clusters", { days });
    expect(isError).toBe(false);
    expect(fake.requests.at(-1)?.url).toBe(`/api/mcp/clusters?days=${days}`);
  });
});
