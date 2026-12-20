import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { InvestorsResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { activityCountsWords, PROVISIONAL_PREFIX } from "./change-text.js";
import { stakeText, tradeText } from "./investor-text.js";
import { asOfLine, FILING_WORDS, listLines, plural, SIGNAL_NOTICE } from "./shared.js";

type Investor = InvestorsResponse["investors"][number];

const EVENTS_SHOWN = 3;

/** "13D/A" from "SCHEDULE 13D/A"; the form type as it is when it has no 13D or 13G. */
function stakeForm(formType: string): string {
  return formType.match(/13[DG](\/A)?/)?.[0] ?? formType;
}

/**
 * What the last-activity date was: the filings of that date, such as "13F filed", "13D/A filed" or "Form 4 sell filed".
 * Empty when no filing in the window matches (the date may be older than the window).
 */
function activityKind(i: Investor): string {
  const date = i.lastActivity;
  const kinds = [
    ...(i.latest13f?.filedAt === date ? ["13F filed"] : []),
    ...i.recent.stakes.filter((s) => s.filedAt === date).map((s) => `${stakeForm(s.formType)} filed`),
    ...i.recent.trades.filter((t) => t.filedAt === date).map((t) => `Form 4 ${t.side} filed`),
  ];
  return kinds.length > 0 ? ` (${[...new Set(kinds)].join(", ")})` : "";
}

/** "showing latest 3 of 14 Form 4 trades" when the list is cut, else an empty list. */
function cutNote(shown: number, all: number, noun: string): string[] {
  return all > shown ? [`  showing latest ${shown} of ${plural(all, noun)}`] : [];
}

function investorLines(i: Investor, days: number): string[] {
  const f13 = i.latest13f ? `latest 13F period ${i.latest13f.period} (filed ${i.latest13f.filedAt})` : "no 13F on file";
  const { stakes, trades } = i.recent;
  const last = i.lastActivity ? `last activity ${i.lastActivity}${activityKind(i)}` : "last activity none";
  const head = `${i.displayName}${i.style ? ` (${i.style})` : ""}: ${last}; ${plural(i.openStakes, "open stake")}; ${f13}; in the last ${plural(days, "day")}: ${plural(stakes.length, "stake filing")}, ${plural(trades.length, "Form 4 trade")}.`;
  const latest = i.latestChanges;
  const changes = latest
    ? [`  ${latest.final ? "" : PROVISIONAL_PREFIX}13F changes ${latest.previousPeriod ?? "no earlier 13F"} → ${latest.period}: ${activityCountsWords(latest.counts)} (list: signalprism_investor_changes).`]
    : [];
  const issues = (i.filerIssues ?? []).map((f) => `  13F filer issue: ${f.label ?? f.filerCik}, ${f.kind}${f.detail ? ` (${f.detail})` : ""}`);
  return [
    head,
    ...stakes.slice(0, EVENTS_SHOWN).map((s) => `  ${stakeText(s)}`),
    ...cutNote(EVENTS_SHOWN, stakes.length, "stake filing"),
    ...trades.slice(0, EVENTS_SHOWN).map((t) => `  ${tradeText(t)}`),
    ...cutNote(EVENTS_SHOWN, trades.length, "Form 4 trade"),
    ...changes,
    ...issues,
  ];
}

/** Register `signalprism_investor_activity`. */
export function registerInvestorActivity(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "signalprism",
    "signalprism_investor_activity",
    {
      title: "SignalPrism followed investors",
      description:
        "Which followed big investors are active: for each, the last activity and what it was, open stakes, the latest 13F period, and its recent stake filings and Form 4 trades (latest 3 of each; the structured result has all). Use for \"which big investors are active?\". For one named investor use signalprism_investor_profile; for which investors hold one ticker use signalprism_ticker. " +
        FILING_WORDS +
        " " +
        SIGNAL_NOTICE,
      inputSchema: {
        days: z.number().int().min(1).max(400).optional().describe("Look-back window in days for recent events, 1 to 400, e.g. 30. Default 30."),
      },
      outputSchema: InvestorsResponse.shape,
    },
    async ({ days }) => {
      const r = await ctx.signalprism.investors(days);
      const head = `${plural(r.investors.length, "followed investor")}, filings from the last ${plural(r.days, "day")}.`;
      const rows = listLines(r.investors.flatMap((i) => investorLines(i, r.days)), "lines");
      return toolResult([asOfLine(r.asOf), head, ...rows].join("\n"), r);
    },
  );
}
