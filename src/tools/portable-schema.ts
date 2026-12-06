import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

type Json = unknown;
type ListHandler = (request: unknown, extra: unknown) => Promise<{ tools: Record<string, Json>[] }>;

const isEmptyObject = (value: Json): boolean =>
  typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length === 0;

/**
 * Rewrite one node: `"type": [X, "null"]` becomes `anyOf`, keeping its other keywords on the X branch,
 * and `additionalProperties: {}` becomes `true`.
 */
function rewriteNode(node: Record<string, Json>): Record<string, Json> {
  const fixed = isEmptyObject(node.additionalProperties) ? { ...node, additionalProperties: true } : node;
  const { type, ...rest } = fixed;
  if (!Array.isArray(type) || type.length !== 2 || !type.includes("null")) return fixed;
  const other = type.find((t) => t !== "null");
  return { anyOf: [{ type: other, ...rest }, { type: "null" }] };
}

/** Make a JSON Schema portable: nullable type arrays as `anyOf` and explicit `additionalProperties`, which more clients and validators accept. */
export function portableSchema(schema: Json): Json {
  if (Array.isArray(schema)) return schema.map(portableSchema);
  if (typeof schema !== "object" || schema === null) return schema;
  const children = Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, portableSchema(value)]));
  return rewriteNode(children);
}

const patched = new WeakSet<McpServer>();

/**
 * Make the schemas in `tools/list` portable. The SDK builds them on each list request, so wrap its handler once.
 * Call after the first tool is registered, which is when the SDK installs that handler.
 *
 * This reads the SDK's private `_requestHandlers` map. Written against @modelcontextprotocol/sdk 1.32.2;
 * if a later SDK moves it, the server keeps serving with the SDK's own schemas and warns on stderr
 * (stdout carries the protocol).
 */
export function makeSchemasPortable(server: McpServer): void {
  if (patched.has(server)) return;
  patched.add(server);
  const handlers = (server.server as unknown as { _requestHandlers?: Map<string, ListHandler> })._requestHandlers;
  const original = handlers instanceof Map ? handlers.get("tools/list") : undefined;
  if (!handlers || !original) {
    process.stderr.write(
      "prism-mcp: warning: could not hook the SDK's tools/list handler; tool schemas keep nullable type arrays and some clients may warn. Report this with your SDK version.\n",
    );
    return;
  }
  handlers.set("tools/list", async (request, extra) => {
    const result = await original(request, extra);
    const tools = result.tools.map((tool) => ({
      ...tool,
      inputSchema: portableSchema(tool.inputSchema),
      outputSchema: portableSchema(tool.outputSchema),
    }));
    return { ...result, tools };
  });
}
