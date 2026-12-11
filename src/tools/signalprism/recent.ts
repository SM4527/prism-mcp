import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { ROLES, SignalsResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { asOfLine, HOLDINGS_NOTICE, INVESTOR_LINE_NOTICE, listLines, plural, RETURNS_NOTICE, SCORE_NOTICE, SIGNAL_NOTICE, signalText, VALUATION_NOTICE } from "./shared.js";

/** Register `signalprism_recent`. */
export function registerRecent(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "signalprism",
    "signalprism_recent",
    {
      title: "SignalPrism recent insider purchases",
      description:
        "Recent signals across all watched companies, with no ticker filter; for one named ticker use signalprism_ticker. Open-market insider purchases from SEC Form 4 filings, scored, newest first. Plan buys (10b5-1, ESPP, DRIP, 401(k)) are left out unless includePlan is true. held_via says whether you hold the stock now (directly or via funds), not how the insider bought; never amounts. " +
        HOLDINGS_NOTICE +
        " " +
        VALUATION_NOTICE +
        " " +
        RETURNS_NOTICE +
        " " +
        INVESTOR_LINE_NOTICE +
        " " +
        SCORE_NOTICE +
        " " +
        SIGNAL_NOTICE,
      inputSchema: {
        days: z.number().int().positive().optional().describe("Look-back window in days, e.g. 30. Omit to use SignalPrism's default."),
        minScore: z.number().int().min(0).optional().describe("Lowest score to include, e.g. 5. Scores are points with no fixed maximum."),
        role: z.enum(ROLES).optional().describe('Only this insider role, e.g. "CEO".'),
        heldOnly: z.boolean().optional().describe("true = only stocks you hold now (directly or via funds). Default false."),
        watchedOnly: z
          .boolean()
          .optional()
          .describe(
            "Default true: only companies currently on the watch list. False also includes companies removed from it.",
          ),
        includePlan: z.boolean().optional().describe("Include plan buys. Leave false unless the user asks. Plan buys are 10b5-1, ESPP, DRIP, 401(k). Default false. For one named ticker, use signalprism_ticker (it always includes plan buys)."),
      },
      outputSchema: SignalsResponse.shape,
    },
    async (query) => {
      const response = await ctx.signalprism.signals(query);
      const { filters, count, truncated } = response;
      const head = `${plural(count, "signal")} filed in the last ${plural(filters.days, "day")}, minimum score ${filters.min_score}${filters.watched_only ? "" : ", including removed companies"}${filters.include_plan ? ", plan buys included" : ""}.`;
      const cap = truncated ? ["Result hit the 200-row cap; older or lower rows may be missing."] : [];
      const rows = listLines(response.signals.map((s) => signalText(s)), "signals");
      return toolResult([asOfLine(response.as_of), head, ...cap, ...rows].join("\n"), response);
    },
  );
}
