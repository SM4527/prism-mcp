import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { NotFoundError } from "../../http.js";
import { AllChangesResponse, type InvestorChangesResponse, PeriodNotOnFile } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { changeLine, countsWords, investorStatusWords, periodStatusWords, PROVISIONAL_PREFIX } from "./change-text.js";
import { error, findInvestor, isKnownTicker, notFound } from "./investor-profile.js";
import { listLines, plural, SIGNAL_NOTICE } from "./shared.js";

const KINDS = ["new", "added", "trimmed", "exited", "unchanged", "not_reported"] as const;
const NEEDS_VERSION = "signalprism_investor_changes needs SignalPrism 0.7.0 or later; this SignalPrism has no 13F changes endpoint.";
const PAST_NOTICE = "13F reports are past long positions in U.S.-listed stocks, up to 45 days old, not recommendations.";

const OutputShape = { ...AllChangesResponse.shape, availablePeriods: z.array(z.string()).optional() };
type Output = z.infer<z.ZodObject<typeof OutputShape>>;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d\d-\d\d$/)
  .refine((d) => new Date(d).toISOString().startsWith(d), "not a real date");

/** One investor's answer in the same shape as the all-investors answer, with the period details added. */
function fromOne(r: InvestorChangesResponse): Output {
  const c = r.changes;
  const entry = {
    slug: r.investor.slug,
    displayName: r.investor.displayName,
    status: r.f13Period?.status ?? "no_diff",
    counts: c?.counts ?? null,
    itemsMatching: c?.itemsMatching ?? 0,
    items: c?.items ?? [],
    f13Period: r.f13Period,
    final: c?.final,
    itemsTotal: c?.itemsTotal,
  };
  return { period: r.f13Period?.period ?? null, previousPeriod: r.f13Period?.previousPeriod ?? null, investors: [entry], availablePeriods: r.availablePeriods };
}

function oneText(r: InvestorChangesResponse): string[] {
  const { displayName: name } = r.investor;
  const p = r.f13Period;
  if (!p) return [`${name}: no 13F on file.`];
  const c = r.changes;
  const provisional = c?.final === false ? PROVISIONAL_PREFIX : "";
  const head = `${provisional}${name}: 13F changes ${p.previousPeriod ?? "(none)"} to ${p.period}, ${periodStatusWords(p)}.`;
  if (!c) return [head, `No changes to show for ${p.period}. Periods on file: ${r.availablePeriods.join(", ")}.`];
  const shown = `Showing ${c.items.length} of ${plural(c.itemsMatching, "matching change")}, largest value first. This period in total: ${countsWords(c.counts)}.`;
  const lines = c.items.map((i) => `  ${changeLine(i, name, c.previousPeriod, c.period, { showExcluded: true, final: c.final })}`);
  return [head, shown, ...listLines(lines, "changes")];
}

const PREVIOUS_INCOMPLETE = "previous period incomplete (filer missing)";

/** An explicit `final` wins; a row without one is provisional when any of its items carries the previous-incomplete note. */
const isFinal = (i: AllChangesResponse["investors"][number]) => i.final ?? !i.items.some((item) => item.note === PREVIOUS_INCOMPLETE);

function allText(r: AllChangesResponse): string[] {
  if (r.period === null) return ["No quarter has a complete 13F yet for any followed investor."];
  const head = `13F changes of followed investors, ${r.previousPeriod ?? "(none)"} to ${r.period}. Largest value first; new, added, trimmed and exited positions unless kinds says otherwise.`;
  const noData = r.investors.filter((i) => i.status === "not_on_file");
  const blocks = r.investors.filter((i) => i.status !== "not_on_file").flatMap((i) => {
    const final = isFinal(i);
    const counts = i.counts ? `${countsWords(i.counts)}; ` : "";
    const first = `${final ? "" : PROVISIONAL_PREFIX}${i.displayName}: ${counts}${investorStatusWords(i.status, r.period, i)}`;
    const empty = i.counts && i.items.length === 0 && countsWords(i.counts) !== "no changes" ? [`  no lines for the kinds asked (${countsWords(i.counts)} exist)`] : [];
    const more = i.itemsMatching > i.items.length ? [`  showing ${i.items.length} of ${i.itemsMatching}`] : [];
    return [first, ...i.items.map((item) => `  ${changeLine(item, i.displayName, r.previousPeriod, r.period!, { showExcluded: false, final })}`), ...empty, ...more];
  });
  const closing = noData.length > 0 ? [`No 13F on file for ${r.period}: ${noData.map((i) => i.displayName.replace(/ \(.*\)$/, "")).join(", ")}.`] : [];
  return [head, ...listLines(blocks, "lines"), ...closing];
}

/** The answer for a 404: a period SignalPrism lacks, an unknown investor, or a SignalPrism without the endpoint. */
function notFoundResult(e: NotFoundError, investor?: string) {
  const period = PeriodNotOnFile.safeParse(e.body);
  if (period.success) return error(`SignalPrism has no 13F on file for that period. Available periods: ${period.data.availablePeriods.join(", ") || "none"}.`);
  if (investor && typeof e.body === "object" && e.body !== null) return error(`SignalPrism does not follow an investor called "${investor}".`);
  return error(NEEDS_VERSION);
}

/** Register `signalprism_investor_changes`. */
export function registerInvestorChanges(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "signalprism",
    "signalprism_investor_changes",
    {
      title: "SignalPrism 13F changes of followed investors",
      description:
        "Quarter-over-quarter 13F changes for followed big investors: new, added, trimmed and exited positions between two quarterly 13F reports, summed across each investor's filers, amendments merged. Use for \"what did Pershing buy or sell last quarter?\" or, with investor omitted, \"what did the big investors buy last quarter?\". For what an investor holds now (with 5%+ stakes and Form 4 trades) use signalprism_investor_profile; for which investors are active use signalprism_investor_activity; for one ticker across investors use signalprism_ticker. Needs SignalPrism 0.7.0 or later. With investor omitted: every followed investor, new, added, trimmed and exited positions, 5 each unless kinds or limit say otherwise. Each line gives the change in words with the share change and %, the weight in the investor's 13F portfolio before and after, and any split or CUSIP-change note. A partly filed quarter or a missing filer is reported as such, never as exits. " +
        PAST_NOTICE +
        " " +
        SIGNAL_NOTICE,
      inputSchema: {
        investor: z.string().min(1).optional().describe('Slug, display name or a unique part such as "icahn". Omit for all followed investors (new, added, trimmed and exited positions).'),
        period: isoDate.optional().describe("Quarter end, YYYY-MM-DD, such as 2026-09-30. Default: the latest complete quarter."),
        kinds: z.array(z.enum(KINDS)).min(1).optional().describe("Which changes: any of new, added, trimmed, exited, unchanged, not_reported."),
        limit: z.number().int().min(1).max(50).optional().describe("Most changes per investor, 1 to 50. Default 10 for one investor, 5 each when investor is omitted."),
      },
      outputSchema: OutputShape,
    },
    async ({ investor, period, kinds, limit }) => {
      // Without an investor the default is all four kinds sent explicitly, so "what did they buy?" sees adds; SignalPrism's own default is new and exited.
      const query = { period, kinds: kinds ?? (investor ? undefined : (["new", "added", "trimmed", "exited"] as const).slice()), limit };
      try {
        if (!investor) {
          const r = await ctx.signalprism.allChanges(query);
          return toolResult([...allText(r), PAST_NOTICE].join("\n"), r);
        }
        const followed = (await ctx.signalprism.investors(1)).investors;
        const { match, candidates } = findInvestor(followed, investor);
        if (!match && candidates.length === 0 && (await isKnownTicker(ctx, investor.trim()))) {
          const symbol = investor.trim().toUpperCase();
          return error(`${symbol} looks like a stock ticker. Use signalprism_ticker with ticker ${symbol} to see which big investors hold it.`);
        }
        if (!match) return notFound(investor, followed, candidates);
        const r = await ctx.signalprism.investorChanges(match.slug, query);
        return toolResult([...oneText(r), PAST_NOTICE].join("\n"), fromOne(r));
      } catch (e) {
        if (e instanceof NotFoundError) return notFoundResult(e, investor);
        throw e;
      }
    },
  );
}
