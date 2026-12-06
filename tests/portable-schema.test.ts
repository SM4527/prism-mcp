import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { createServer } from "../src/server.js";
import { portableSchema } from "../src/tools/portable-schema.js";
import { tempLogDir } from "./helpers.js";

/** Paths of every `type` keyword that is an array. */
function typeArrays(node: unknown, path = ""): string[] {
  if (Array.isArray(node)) return node.flatMap((item, i) => typeArrays(item, `${path}[${i}]`));
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    key === "type" && Array.isArray(value) ? [`${path}.type`] : typeArrays(value, `${path}.${key}`),
  );
}

/** Paths of every `additionalProperties` that is an empty object. */
function emptyAdditional(node: unknown, path = ""): string[] {
  if (Array.isArray(node)) return node.flatMap((item, i) => emptyAdditional(item, `${path}[${i}]`));
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    key === "additionalProperties" && typeof value === "object" && value !== null && Object.keys(value).length === 0
      ? [`${path}.additionalProperties`]
      : emptyAdditional(value, `${path}.${key}`),
  );
}

describe("portable schemas", () => {
  it("rewrites an empty additionalProperties schema to true", () => {
    expect(portableSchema({ type: "object", additionalProperties: {} })).toEqual({ type: "object", additionalProperties: true });
  });

  it("combines both rewrites on one node", () => {
    expect(portableSchema({ type: ["object", "null"], additionalProperties: {} })).toEqual({
      anyOf: [{ type: "object", additionalProperties: true }, { type: "null" }],
    });
  });

  it("rewrites a nullable type array and keeps other keywords on the typed branch", () => {
    const schema = { type: "object", properties: { a: { type: ["string", "null"], maxLength: 5 } } };
    expect(portableSchema(schema)).toEqual({
      type: "object",
      properties: { a: { anyOf: [{ type: "string", maxLength: 5 }, { type: "null" }] } },
    });
  });

  it("leaves no type array in any tool's input or output schema", async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const config = { ...loadConfig({}, ["--demo"]), logDir: tempLogDir() };
    await createServer(config).connect(serverTransport);
    const client = new Client({ name: "test-client", version: "0.0.0" });
    await client.connect(clientTransport);
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(5);
    for (const tool of tools) {
      expect(typeArrays(tool.inputSchema), `${tool.name} input`).toEqual([]);
      expect(typeArrays(tool.outputSchema), `${tool.name} output`).toEqual([]);
      expect(emptyAdditional(tool.inputSchema), `${tool.name} input`).toEqual([]);
      expect(emptyAdditional(tool.outputSchema), `${tool.name} output`).toEqual([]);
    }
  });
});
