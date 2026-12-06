import { readFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type Config, PACKAGE_ROOT } from "./config.js";
import { demoJson, demoNow } from "./demo.js";
import { createFolioPrismClient } from "./folioprism/client.js";
import { networkJson, setJsonSource } from "./http.js";
import { type CallLog, createCallLog } from "./log.js";
import { type ClientOptions, createSignalPrismClient } from "./signalprism/client.js";
import { registerFolioPrismTools } from "./tools/folioprism/index.js";
import { registerTickerOverview } from "./tools/overview/ticker-overview.js";
import { registerSignalPrismTools } from "./tools/signalprism/index.js";
import type { ToolContext } from "./tools/register.js";
import { registerStatus } from "./tools/status.js";

const PACKAGE_VERSION: string = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version;

export interface ServerOptions {
  now?: () => number;
  log?: CallLog;
  signalprism?: ClientOptions;
}

/** Build the Prism MCP server with every tool the config leaves on. */
export function createServer(config: Config, options: ServerOptions = {}): McpServer {
  setJsonSource(config.demo ? demoJson : networkJson);
  const ctx: ToolContext = {
    config,
    folioprism: createFolioPrismClient(config.apps.folioprism.baseUrl),
    signalprism: createSignalPrismClient(config.apps.signalprism.baseUrl, options.signalprism),
    now: options.now ?? (config.demo ? demoNow : Date.now),
    log: options.log ?? createCallLog(config.logDir),
  };
  const server = new McpServer({ name: "prism-mcp", version: PACKAGE_VERSION });
  registerStatus(server, ctx);
  registerFolioPrismTools(server, ctx);
  registerSignalPrismTools(server, ctx);
  registerTickerOverview(server, ctx);
  return server;
}
