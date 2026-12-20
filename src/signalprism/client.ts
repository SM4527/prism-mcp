import { getJson } from "../http.js";
import {
  type AllChangesResponse,
  type ClustersResponse,
  type InvestorChangesResponse,
  type InvestorResponse,
  type InvestorsResponse,
  parseAllChanges,
  parseClusters,
  parseInvestor,
  parseInvestorChanges,
  parseInvestors,
  parseSignals,
  parseStatus,
  parseTicker,
  type SignalsResponse,
  type StatusResponse,
  type TickerResponse,
} from "./schema.js";

const APP = "SignalPrism";
export const SIGNALPRISM_TIMEOUT_MS = 30_000;

export interface SignalsQuery {
  days?: number;
  minScore?: number;
  role?: string;
  heldOnly?: boolean;
  watchedOnly?: boolean;
  includePlan?: boolean;
}

/** Inputs of the 13F changes endpoints; unset ones use SignalPrism's defaults. */
export interface ChangesQuery {
  period?: string;
  kinds?: string[];
  limit?: number;
}

export interface ClientOptions {
  ttlMs?: number;
  timeoutMs?: number;
  now?: () => number;
  /** Timeout of `status({ fresh: true })`, shorter than the others so a health check answers fast. */
  statusTimeoutMs?: number;
}

export interface SignalPrismClient {
  /** The status, cached; with `fresh` always a new request. */
  status(options?: { fresh?: boolean }): Promise<StatusResponse>;
  signals(query: SignalsQuery): Promise<SignalsResponse>;
  clusters(days?: number): Promise<ClustersResponse>;
  ticker(symbol: string): Promise<TickerResponse>;
  investors(days?: number): Promise<InvestorsResponse>;
  investor(slug: string): Promise<InvestorResponse>;
  /** Needs SignalPrism 0.7.0; a 404 is a `NotFoundError` whose `body` tells why. */
  investorChanges(slug: string, query: ChangesQuery): Promise<InvestorChangesResponse>;
  allChanges(query: ChangesQuery): Promise<AllChangesResponse>;
}

const changesParams = ({ kinds, ...rest }: ChangesQuery) => ({ ...rest, kinds: kinds?.join(",") });

/** The path with a query string of only the params that are set, named as SignalPrism names them. */
export function withQuery(path: string, params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query.size > 0 ? `${path}?${query}` : path;
}

/** A GET-only SignalPrism client that caches each URL for `ttlMs`. */
export function createSignalPrismClient(
  baseUrl: string,
  { ttlMs = 30_000, timeoutMs = SIGNALPRISM_TIMEOUT_MS, now = Date.now, statusTimeoutMs = 5000 }: ClientOptions = {},
): SignalPrismClient {
  const cache = new Map<string, { at: number; value: Promise<unknown> }>();

  function get<T>(path: string, parse: (raw: unknown) => T, notFound?: string): Promise<T> {
    const hit = cache.get(path);
    if (hit && now() - hit.at < ttlMs) return hit.value as Promise<T>;
    const value = getJson(baseUrl, path, { app: APP, timeoutMs, notFound }).then(parse);
    value.catch(() => cache.delete(path));
    cache.set(path, { at: now(), value });
    return value;
  }

  return {
    status: ({ fresh = false } = {}) =>
      fresh
        ? getJson(baseUrl, "/api/mcp/status", { app: APP, timeoutMs: statusTimeoutMs }).then(parseStatus)
        : get("/api/mcp/status", parseStatus),
    signals: (query) => get(withQuery("/api/mcp/signals", { ...query }), parseSignals),
    clusters: (days) => get(withQuery("/api/mcp/clusters", { days }), parseClusters),
    ticker: (symbol) =>
      get(`/api/mcp/ticker/${encodeURIComponent(symbol)}`, parseTicker, `SignalPrism has no data for ${symbol}: not on your watch list and no followed investor holds it.`),
    investors: (days) => get(withQuery("/api/mcp/investors", { days }), parseInvestors),
    investor: (slug) => get(`/api/mcp/investor/${encodeURIComponent(slug)}`, parseInvestor, `SignalPrism does not follow an investor called ${slug}`),
    investorChanges: (slug, query) =>
      get(withQuery(`/api/mcp/investor/${encodeURIComponent(slug)}/changes`, changesParams(query)), parseInvestorChanges, `SignalPrism has no 13F changes for ${slug}`),
    allChanges: (query) => get(withQuery("/api/mcp/changes", changesParams(query)), parseAllChanges, "SignalPrism has no /api/mcp/changes"),
  };
}
