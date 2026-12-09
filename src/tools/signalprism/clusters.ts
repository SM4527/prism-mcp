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
        "Clusters across all watched companies: two or more insiders, at least one an officer, buying the same stock close together. Lists each member's purchase. " +
        SCORE_NOTICE +
        " " +
        SIGNAL_NOTICE,
      inputSchema: {
        days: z.number().int().positive().optional().describe("Look-back window in days, e.g. 30. Omit to use SignalPrism's default."),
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
