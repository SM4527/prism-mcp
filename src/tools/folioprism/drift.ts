import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import type { Drift } from "../../folioprism/drift-schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { DATA_NOTICE, PctOutput, pct, pctText } from "./shared.js";

const Subject = z.object({ ticker: z.string(), pct: PctOutput, overCap: z.boolean() });

const Rule = z.object({
  id: z.number(),
  type: z.enum(["asset_class", "sector", "top10", "single_stock"]),
  label: z.string(),
  status: z.enum(["ok", "breached", "unknown"]),
  reason: z.enum(["stale_prices", "low_coverage", "no_data"]).nullable(),
  base: z.enum(["portfolio", "equity"]),
  target: PctOutput,
  actual: PctOutput,
  lower: PctOutput.nullable(),
  upper: PctOutput,
  recoveryMargin: PctOutput,
  marginClamped: z.boolean(),
  recovering: z.boolean(),
  subjects: z.array(Subject),
});

const Output = {
  asOf: z.string(),
  priceTime: z.string().nullable(),
  coveragePct: PctOutput.nullable(),
  bandMode: z.enum(["absolute", "relative"]),
  rules: z.array(Rule),
};

type Output = z.infer<z.ZodObject<typeof Output>>;

const num = (value: string | null) => (value === null ? null : pct(value));

function toOutput(drift: Drift): Output {
  return {
    ...drift,
    coveragePct: num(drift.coveragePct),
    rules: drift.rules.map((rule) => ({
      ...rule,
      target: pct(rule.target),
      actual: pct(rule.actual),
      lower: num(rule.lower),
      upper: pct(rule.upper),
      recoveryMargin: pct(rule.recoveryMargin),
      subjects: rule.subjects.map((s) => ({ ...s, pct: pct(s.pct) })),
    })),
  };
}

type Rule = Output["rules"][number];

/** "87.30%, band 82.00-92.00%" for a two-sided rule, "11.19% vs cap 10.00%" for a cap. */
function valueText(rule: Rule): string {
  if (rule.lower === null) return `${pctText(rule.actual)} vs cap ${pctText(rule.upper)}`;
  return `${pctText(rule.actual)}, band ${rule.lower.toFixed(2)}–${pctText(rule.upper)}`;
}

function tickers(rule: Rule, overCapOnly: boolean): string {
  const shown = rule.subjects.filter((s) => s.overCap || !overCapOnly);
  return shown.map((s) => `${s.ticker} ${pctText(s.pct)}`).join(", ");
}

function breachedText(rule: Rule): string {
  const over = tickers(rule, true);
  return `${rule.label}: ${valueText(rule)}${over ? `. Over cap: ${over}` : ""}`;
}

function recoveringText(rule: Rule): string {
  const near = tickers(rule, false);
  return `${rule.label}: ${valueText(rule)}, recovering${near ? `. Above recovery line: ${near}` : ""}`;
}

function section(title: string, lines: string[]): string[] {
  return lines.length > 0 ? [`${title}:`, ...lines.map((line) => `- ${line}`)] : [];
}

function coverageText(coveragePct: number | null): string {
  return coveragePct === null
    ? "Equity look-through coverage: not applicable (no stocks held)."
    : `Equity look-through coverage: ${pctText(coveragePct)} of stock exposure.`;
}

/** Breached first, then breached but recovering, then unknown, then the count of ok rules. */
function describe({ rules, coveragePct }: Output): string {
  const breached = rules.filter((r) => r.status === "breached");
  const unknown = rules.filter((r) => r.status === "unknown");
  const ok = rules.filter((r) => r.status === "ok");
  return [
    coverageText(coveragePct),
    ...section("Breached", breached.filter((r) => !r.recovering).map(breachedText)),
    ...section("Breached, recovering", breached.filter((r) => r.recovering).map(recoveringText)),
    ...section("Unknown", unknown.map((r) => `${r.label}: ${r.reason ?? "no reason given"}`)),
    `${ok.length} of ${rules.length} ${rules.length === 1 ? "rule is" : "rules are"} ok.`,
  ].join("\n");
}

/** Register `folioprism_drift`. */
export function registerDrift(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "folioprism",
    "folioprism_drift",
    {
      title: "FolioPrism drift",
      description:
        "Checks the portfolio against your own targets and limits set in FolioPrism (asset-class bands, sector caps, the top-10 cap and the single-stock cap): each rule is ok, breached or unknown, with a reason such as stale prices or low look-through coverage; a breached rule may be recovering but is still breached. Use for \"am I within my allocation limits?\". Limits are read here and changed only in FolioPrism. For the benchmark comparison use folioprism_prism_view; for concentration in one stock use folioprism_stock_exposure. coveragePct is equity look-through coverage and is null when no stocks are held. Percentages only. Calling this updates FolioPrism's stored drift status (derived state only; holdings and rules are not changed). " +
        DATA_NOTICE,
      inputSchema: {},
      outputSchema: Output,
    },
    async () => {
      const output = toOutput(await ctx.folioprism.drift());
      return toolResult(describe(output), output);
    },
  );
}
