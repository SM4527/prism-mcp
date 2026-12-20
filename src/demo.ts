import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "./config.js";
import { normalizeTicker } from "./folioprism/ticker.js";
import { etToIso } from "./signalprism/time.js";
import { type GetOptions, type JsonSource, NotFoundError, PrismAppError } from "./http.js";

export const DEMO_LABEL = "DEMO DATA: sample portfolio and made-up insider filings.";

const DEMO_DIR = join(PACKAGE_ROOT, "demo");
const DEFAULT_DAYS = 30;
const DAY_MS = 86_400_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- demo files are untyped captures that the clients validate
type Doc = any;

function read(file: string): Doc {
  return JSON.parse(readFileSync(join(DEMO_DIR, file), "utf8"));
}

/** The first day to include: `days` before the capture's own date, so the demo never ages out. */
function cutoff(asOf: string, days: number): string {
  return new Date(Date.parse(asOf.slice(0, 10)) - days * DAY_MS).toISOString().slice(0, 10);
}

/** The demo's clock: the moment of the capture, so ages and freshness never change as the demo gets older. */
export function demoNow(): number {
  return Date.parse(etToIso(read("signalprism/status.json").as_of));
}

const num = (value: string | null): number | undefined => (value === null ? undefined : Number(value));

function exposure(params: URLSearchParams): Doc {
  const ticker = normalizeTicker(params.get("ticker") ?? "");
  const file = `folioprism/exposure/${ticker}.json`;
  if (/^[A-Z0-9.-]+$/.test(ticker) && existsSync(join(DEMO_DIR, file))) return read(file);
  const notHeld = read("folioprism/exposure-not-held.json");
  notHeld.results[0].ticker = ticker;
  return notHeld;
}

function signals(params: URLSearchParams): Doc {
  const doc = read("signalprism/signals.json");
  const days = num(params.get("days")) ?? DEFAULT_DAYS;
  const minScore = num(params.get("minScore")) ?? 0;
  const role = params.get("role");
  const heldOnly = params.get("heldOnly") === "true";
  const includePlan = params.get("includePlan") === "true";
  const includeRoundTrips = params.get("includeRoundTrips") === "true";
  const first = cutoff(doc.as_of, days);
  const rows = doc.signals.filter(
    (s: Doc) =>
      s.filed_at >= first &&
      s.score >= minScore &&
      (role === null || s.role === role) &&
      (!heldOnly || s.held_via !== null) &&
      (includePlan || !s.badges.some((b: string) => b.startsWith("plan:"))) &&
      (includeRoundTrips || !s.round_trip),
  );
  const filters = {
    days,
    min_score: minScore,
    role,
    held_only: heldOnly,
    watched_only: params.get("watchedOnly") !== "false",
    include_plan: includePlan,
    include_round_trips: includeRoundTrips,
  };
  return { ...doc, filters, count: rows.length, truncated: false, signals: rows };
}

function clusters(params: URLSearchParams): Doc {
  const doc = read("signalprism/clusters.json");
  const days = num(params.get("days")) ?? DEFAULT_DAYS;
  const first = cutoff(doc.as_of, days);
  return { ...doc, filters: { days }, clusters: doc.clusters.filter((c: Doc) => c.window_end >= first) };
}

function ticker(symbol: string, path: string, options: GetOptions): Doc {
  const file = `signalprism/ticker/${symbol}.json`;
  if (/^[A-Z0-9.-]+$/.test(symbol) && existsSync(join(DEMO_DIR, file))) return read(file);
  if (options.notFound) throw new NotFoundError(options.notFound);
  throw new PrismAppError(`${options.app} returned HTTP ${read("signalprism/not-tracked.json").status} for ${path}`);
}

/** The followed investors with `recent` limited to `days` before the capture date, like `signals`. */
function investors(params: URLSearchParams): Doc {
  const doc = read("signalprism/investors.json");
  const days = num(params.get("days")) ?? DEFAULT_DAYS;
  const first = cutoff(doc.asOf, days);
  const recent = ({ stakes, trades }: Doc) => ({
    stakes: stakes.filter((s: Doc) => s.filedAt >= first),
    trades: trades.filter((t: Doc) => t.filedAt >= first),
  });
  return { ...doc, days, investors: doc.investors.map((i: Doc) => ({ ...i, recent: recent(i.recent) })) };
}

function investor(slug: string, options: GetOptions): Doc {
  const file = `signalprism/investor/${slug}.json`;
  if (/^[a-z0-9-]+$/.test(slug) && existsSync(join(DEMO_DIR, file))) return read(file);
  throw new NotFoundError(options.notFound ?? `not in demo data: ${slug}`);
}

/**
 * A changes answer built from the captured full one: the captured period only, `kinds` and `limit` applied to its items
 * like SignalPrism does. Defaults: new, added, trimmed, exited; limit 10 for one investor and 5 for all. (SignalPrism's own default for all is new and exited; the tool sends all four kinds.)
 */
function changes(slug: string | undefined, params: URLSearchParams, options: GetOptions): Doc {
  const file = (name: string) => `signalprism/changes/${name}.json`;
  if (!/^[a-z0-9-]+$/.test(slug ?? "all") || !existsSync(join(DEMO_DIR, file(slug ?? "all")))) throw new NotFoundError(options.notFound ?? `not in demo data: ${slug}`, { error: "not_found" });
  const newest = read(file(slug ?? "all"));
  const earlier = slug && existsSync(join(DEMO_DIR, file(`${slug}-previous`))) ? read(file(`${slug}-previous`)) : undefined;
  const period = params.get("period");
  const captured = (d: Doc) => (slug ? d.f13Period?.period : d.period);
  const doc = [newest, earlier].find((d) => d && (!period || captured(d) === period));
  if (!doc) throw new NotFoundError("period not on file", { error: "period_not_on_file", availablePeriods: newest.availablePeriods ?? [captured(newest)] });
  const kinds = new Set((params.get("kinds") ?? "new,added,trimmed,exited").split(","));
  const limit = Number(params.get("limit") ?? (slug ? 10 : 5));
  const pick = (items: Doc[]) => {
    const matching = items.filter((i) => kinds.has(i.kind));
    return { matching: matching.length, items: matching.slice(0, limit) };
  };
  if (!slug) {
    return { ...doc, investors: doc.investors.map((i: Doc) => ({ ...i, itemsMatching: pick(i.items).matching, items: pick(i.items).items })) };
  }
  if (!doc.changes) return doc;
  const { matching, items } = pick(doc.changes.items);
  return { ...doc, changes: { ...doc.changes, itemsMatching: matching, items } };
}

/** Answers from the bundled `demo/` captures instead of the network. Any path it doesn't map is an error. */
export const demoJson: JsonSource = async (_baseUrl, path, options) => {
  const { pathname, searchParams } = new URL(path, "http://demo");
  if (pathname === "/api/health") return { ok: true };
  if (pathname === "/api/analysis") return read(`folioprism/analysis${searchParams.get("mergeShareClasses") === "1" ? "-merged" : ""}.json`);
  if (pathname === "/api/drift") return read("folioprism/drift.json");
  if (pathname === "/api/exposure") return exposure(searchParams);
  if (pathname === "/api/mcp/status") return { ...read("signalprism/status.json"), stack: "demo" };
  if (pathname === "/api/mcp/signals") return signals(searchParams);
  if (pathname === "/api/mcp/clusters") return clusters(searchParams);
  if (pathname === "/api/mcp/investors") return investors(searchParams);
  if (pathname === "/api/mcp/changes") return changes(undefined, searchParams, options);
  const changesSlug = pathname.match(/^\/api\/mcp\/investor\/([^/]+)\/changes$/)?.[1];
  if (changesSlug) return changes(decodeURIComponent(changesSlug).toLowerCase(), searchParams, options);
  const slug = pathname.match(/^\/api\/mcp\/investor\/(.+)$/)?.[1];
  if (slug) return investor(decodeURIComponent(slug).toLowerCase(), options);
  const symbol = pathname.match(/^\/api\/mcp\/ticker\/(.+)$/)?.[1];
  if (symbol) return ticker(decodeURIComponent(symbol).toUpperCase(), path, options);
  throw new PrismAppError(`not in demo data: ${path}`);
};
