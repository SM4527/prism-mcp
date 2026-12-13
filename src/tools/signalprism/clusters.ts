import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { ClustersResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { asOfLine, clusterText, listLines, plural, SCORE_NOTICE, SIGNAL_NOTICE } from "./shared.js";

/** Register `signalprism_clusters`. */
export function registerClusters(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "signalprism",
    "signalprism_clusters",
    {
      title: "SignalPrism insider buying clusters",
      description:
        "Cluster buys across all watched companies: two or more insiders, at least one an officer, buying the same stock within 30 days of each other, with each member's purchase. Use for \"are several insiders buying the same stock?\". For one ticker's clusters and full history use signalprism_ticker; for individual buys use signalprism_recent. The days input is the look-back (clusters since today minus days; 1 to 400, default 30) and is separate from the 30-day span that defines a cluster. " +
        SCORE_NOTICE +
        " " +
        SIGNAL_NOTICE,
      inputSchema: {
        days: z.number().int().min(1).max(400).optional().describe("Look-back in days: clusters since today minus days. Integer 1 to 400, e.g. 90. Omit for the default of 30."),
      },
      outputSchema: ClustersResponse.shape,
    },
    async ({ days }) => {
      const response = await ctx.signalprism.clusters(days);
      const head = `${plural(response.clusters.length, "cluster")} ended in the last ${plural(response.filters.days, "day")}.`;
      const rows = listLines(response.clusters.map((c) => clusterText(c)), "clusters");
      return toolResult([asOfLine(response.as_of), head, ...rows].join("\n"), response);
    },
  );
}
