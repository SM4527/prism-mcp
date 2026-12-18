import * as z from "zod";
import { FormatMismatchError } from "../http.js";

/**
 * 13F quarter-over-quarter fields added in SignalPrism 0.7.0 (contract: .notes/contract/13f-changes.md, 11.1).
 * Accepted, not shown yet: the parsers validate them here and remove them, so tool output is unchanged.
 * Numbers are decimal strings, counts are non-negative integers, dates are plain strings. Values that may
 * grow (`kind`, `status`, `state`) are plain strings, and every object accepts unknown keys.
 */

const count = z.int().nonnegative();
const text = z.string().nullable();

/** `state`: filed, waiting, missing, reported_elsewhere, retired, ignored. */
const F13Filer = z.looseObject({ cik: z.string(), label: text, state: z.string(), accession: text });

/** `status`: complete, waiting, filer_missing, no_previous. */
const F13Period = z.looseObject({
  period: z.string(),
  previousPeriod: text,
  status: z.string(),
  deadline: text,
  filers: z.array(F13Filer),
});

const Counts = z.looseObject({ new: count, added: count, trimmed: count, exited: count, unchanged: count, notReported: count });

/** `kind`: new, added, trimmed, exited, unchanged, not_reported. */
const ChangeItem = z.looseObject({
  ticker: text,
  name: z.string(),
  cusip: z.string(),
  previousCusip: text,
  kind: z.string(),
  sharesPrev: text,
  sharesNow: text,
  sharesChange: text,
  sharesChangePct: text,
  valueUsdPrev: text,
  valueUsdNow: text,
  pctOfPortfolioPrev: text,
  pctOfPortfolioNow: text,
  splitRatio: text,
  amended: z.boolean(),
  excluded: z.boolean(),
});

const Changes = z.looseObject({
  period: z.string(),
  previousPeriod: text,
  final: z.boolean(),
  counts: Counts,
  items: z.array(ChangeItem),
  itemsTotal: count,
  summarySentAt: text,
  correctedAt: text,
});

const LatestChanges = z.looseObject({ period: z.string(), previousPeriod: text, final: z.boolean(), counts: Counts });
const FilerIssue = z.looseObject({ filerCik: z.string(), label: text, period: z.string(), kind: z.string(), detail: text });
const IssuerChange = z.looseObject({ period: z.string(), previousPeriod: text, kind: z.string(), sharesChange: text, sharesChangePct: text, splitRatio: text });
const F13Wave = z.looseObject({ wavePeriod: z.string(), deadline: text, complete: count, waiting: count, filersMissing: count });

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);

function mismatch(path: string): never {
  console.error(`SignalPrism: unexpected shape at ${path}`);
  throw new FormatMismatchError("Could not read SignalPrism data (format mismatch; prism-mcp may need an update)");
}

/** Validate the named keys of an object when present and return a copy without them. */
function lift(value: unknown, schemas: Record<string, z.ZodType>, where: string): unknown {
  if (!isObject(value)) return value;
  const rest = { ...value };
  for (const [key, schema] of Object.entries(schemas)) {
    if (!(key in rest)) continue;
    if (!schema.safeParse(rest[key]).success) mismatch(where + key);
    delete rest[key];
  }
  return rest;
}

/** Apply `fn` to each item of the array at `key`, or to the object at `key`. */
function at(value: unknown, key: string, fn: (item: unknown) => unknown): unknown {
  if (!isObject(value) || !(key in value)) return value;
  const child = value[key];
  return { ...value, [key]: Array.isArray(child) ? child.map(fn) : fn(child) };
}

const liftStake = (stake: unknown) => lift(stake, { filerCik: text }, "stakes.");

export function liftInvestor(raw: unknown): unknown {
  const top = lift(raw, { f13Period: F13Period.nullable(), changes: Changes.nullable(), optionRowsCount: count.nullable() }, "");
  return at(top, "stakes", liftStake);
}

export function liftInvestors(raw: unknown): unknown {
  return at(raw, "investors", (investor) => {
    const lifted = lift(investor, { latestChanges: LatestChanges.nullable(), filerIssues: z.array(FilerIssue).nullable() }, "investors.");
    return at(lifted, "recent", (recent) => at(recent, "stakes", liftStake));
  });
}

export function liftTicker(raw: unknown): unknown {
  return at(raw, "investors", (investor) => lift(investor, { change: IssuerChange.nullable() }, "investors."));
}

export function liftStatus(raw: unknown): unknown {
  return at(raw, "investors", (investors) => lift(investors, { f13: F13Wave.nullable() }, "investors."));
}
