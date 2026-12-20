# Changelog

## 0.11.0

- New tool `signalprism_investor_changes`: quarter-over-quarter 13F changes per followed investor or across all of them (new, added, trimmed, exited; split and CUSIP-change notes; missing filers reported as such, never as exits). Investor profile and activity show the 13F period status, filer flags and latest change counts; ticker answers show each investor's change in that stock. Needs SignalPrism 0.7.0+ for the new tool; everything else still works with 0.6.x.
- Removed the old investor config-key shim: `signalprism_investors` and `signalprism_investor` under `apps.signalprism.tools` are now refused as unknown tools; use `signalprism_investor_activity` and `signalprism_investor_profile`.
- The 13F change fields are now part of the normal schemas (no longer lifted off), so `structuredContent` of the investor, investors and ticker tools carries them.

## 0.10.2

- Accepts SignalPrism 0.7.0's 13F quarter-over-quarter fields (investor `f13Period`, `changes`, `optionRowsCount`, stake `filerCik`; investors `latestChanges`, `filerIssues`; ticker `investors[].change`; status `investors.f13`). Nothing is shown yet; output is unchanged. Works with SignalPrism 0.6.x.

## 0.10.1

- `folioprism_stock_exposure` and `prism_ticker_overview` match share-class tickers written either way (BRK-B or BRK.B) instead of failing. Stake filings below 5% with no earlier filing on file read as exit filings, not new stakes. Form 4 activity dates say "filed".

## 0.10.0

- Renamed `signalprism_investors` to `signalprism_investor_activity` and `signalprism_investor` to `signalprism_investor_profile`; there are no aliases. A config that switches the old names off under `apps.signalprism.tools` still works in 0.10.x, with a warning on stderr; switch the new names instead. The old keys are dropped in 0.11.
- Investor answers state stake direction (up, down, unchanged or new stake), group stakes by issuer into open stakes, exits and filings without a size, phrase 13F weights as a share of the investor's portfolio, mark holdings with no ticker, say when a list is cut ("showing latest 3 of 14 Form 4 trades") and name what the last activity was.
- `signalprism_ticker` and `prism_ticker_overview` show big investors for tickers not on the watch list (SignalPrism 0.6.1 or newer). A ticker nobody follows now says `SignalPrism has no data for X: not on your watch list and no followed investor holds it.`
- Accepts SignalPrism 0.6.1's new fields (`tracked`, `open`, `security_class`); a signal whose security title names a class shows it, such as `(Class A)`. Still works with SignalPrism 0.6.0.
- Clearer descriptions for the status, data-quality, drift, clusters, fund-overlap, investor and ticker tools. `signalprism_clusters` `days` is now limited to 1 to 400.
- Server instructions are sent when a client connects.

## 0.9.1

- Releases now publish to npm (trusted publishing with provenance) and the MCP Registry from GitHub Actions. No server changes.

## 0.9.0

- New tools `signalprism_investors` (which followed big investors are active) and `signalprism_investor` (one investor by slug or name, case-insensitive, a unique part such as "icahn" works; an unknown or ambiguous name lists the choices).
- `signalprism_recent`, `signalprism_ticker` and `prism_ticker_overview` show a "Superinvestor-held" line per signal; `signalprism_ticker` and the overview add a short "Big investors" summary (stake, 13F as-of, recent Form 4 trades). Issuers you excluded say "excluded in your settings". `prism_ticker_overview` structured output gains `insider.investors`.
- `signalprism_status` text adds an investors line (followed, last poll, unresolved CUSIPs and exclusions, parse errors); its structured shape is unchanged.
- Filing types in plain words: 13D = activist stake filing (over 5%), 13G = passive stake filing (over 5%), 13F = quarterly holdings report of US-listed stocks, up to 45 days old. Past positions from public filings, not recommendations.
- `signalprism_investor` is for a named investor or fund only; given a ticker SignalPrism tracks (such as BFLD) it answers with a pointer to `signalprism_ticker`. The investor note on the ticker tools now says "which big investors hold it".
- Demo data refreshed with investors. Needs SignalPrism 0.6.0 for the investor data; older SignalPrism still works.

## 0.8.3

- Accepts SignalPrism 0.6.0 investor fields; no display changes.

## 0.8.2

- Input descriptions: every tool input now gives its format, default and an example.
- Single-ticker tools: prism_ticker_overview, folioprism_stock_exposure and signalprism_ticker each state one job up front.
- prism_status percent-mode notice now says no dollar values of your holdings are included (SignalPrism still shows public insider purchase amounts).
- No schema type or output-shape changes. npm page picks up the current README.

## 0.8.1

- Clearer tool descriptions: each FolioPrism tool says when to use it and which tool to use instead; no cross-app tool references. No schema or output changes.

## 0.8.0

- `signalprism_recent`, `signalprism_ticker` and `prism_ticker_overview` show SignalPrism's past price returns, one line per signal: `Price return after filing: 30d +6.1% vs SPY +1.9% (+4.2 pp) · 90d not yet (2026-11-12)`. Pending horizons say when they mature (or that they wait for the first close after the filing); unavailable ones give the reason in words. A signal with no returns shows no line.
- The three tool descriptions say these are past price returns versus SPY (split-adjusted, dividends excluded), not predictions, never scored, and not the same as holdings +X%.
- Demo data refreshed with returns.

## 0.7.4

- SignalPrism 0.5.0 sends `returns.baseDate` and `horizons[].targetDate` as `null` until the first close after the filing exists. These are now accepted; before, one such signal failed the whole `signalprism_recent` or `signalprism_ticker` response.

## 0.7.3

- Registry metadata: `mcpName` in package.json and a `server.json` for the official MCP Registry. No code changes.

## 0.7.2

- Tool schemas write free-form objects as `additionalProperties: true` instead of an empty schema. This clears the last MCP Inspector schema-portability warning on `prism_ticker_overview`, `signalprism_ticker` and `signalprism_recent`.

## 0.7.1

- Output and input schemas no longer use `"type": [X, "null"]`; nullable fields are `anyOf` of the type and `null`. This clears the 39 MCP Inspector schema warnings. The wording of tool results is unchanged.
- Demo mode: the status tools say SignalPrism's parse-error count comes from the captured sample instead of presenting it as a problem.
- Docs: Try it names `AAPL` and `ACMR` for `prism_ticker_overview`; Windows `npx` troubleshooting for a half-installed `_npx` cache.

## 0.7.0

- Demo mode: `--demo` answers every tool from bundled sample data (`demo/`, captured from the sample stacks) with no network and no other Prism app. Both apps on, detail percent; every answer starts with a DEMO DATA line, `prism_status` reports stack `demo`, and ages are measured from the capture time. `--demo` refuses to start with `--config` or `PRISM_MCP_CONFIG`.
- npm package `@smnpm1/prism-mcp`: `npx -y @smnpm1/prism-mcp --demo`. `prepare` no longer fails outside a git checkout.

## 0.6.1

- Tool descriptions of `signalprism_recent`, `signalprism_ticker`, `signalprism_clusters` and `prism_ticker_overview` say that scores are a sum of points with no fixed maximum and must never be described as out of 10.

## 0.6.0

Stocks you hold only through funds now get their real percent, even beyond the Top 50. Needs FolioPrism 1.5.0; on older FolioPrism (404 from `/api/exposure`) the tools keep the "outside the Top 50" answer and show no failure note.

- `folioprism_stock_exposure` and `prism_ticker_overview` call `GET /api/exposure` for a ticker that is not in the Top 50, e.g. "CAT is 0.31% of the portfolio (rank 52), via VTI 0.19%, FXAIX 0.12%". Top 50 stocks are answered as before, with no extra call.
- Not held with look-through coverage below 100: "Not found in your holdings (look-through coverage 99%)". A held fund keeps the Top 50 wording, since it is not a stock.
- Output adds optional `rank` and `coveragePct` (`rank` and `coverage_pct` in the overview). Beyond the Top 50 there are no dollar amounts at any detail level.
- A 5xx or a bad response from `/api/exposure` is an error (a "FolioPrism unavailable" note in the overview).
- Fixtures: sample-stack captures of `/api/exposure` (`exposure-sample.json`) and SignalPrism 0.4.0 `status.json`.

## 0.5.4

Accepts new optional fields ahead of FolioPrism 1.5.0 and SignalPrism 0.4.0 and 0.5.0, whose strict-schema additions would otherwise fail with a format mismatch. No behaviour change: nothing new is shown or called.

- SignalPrism: status accepts `folioprismExposure` and `returns` counts; each signal (and so the ticker response) accepts an optional, nullable `returns` object. Basis, benchmark and reason codes are plain strings.
- FolioPrism: a strict schema for `/api/exposure` (`parseExposure`), not called yet.
- Fixtures: `signals-with-returns` and `status-with-new-fields` (hand-edited), and a hand-written exposure response. Current fixtures without the new fields still validate.

## 0.5.3

Fixes the cluster tools against SignalPrism 0.3.3, which added `shares` to each cluster member and was rejected by the strict schema (`signalprism_clusters`, `signalprism_ticker` and the insider part of `prism_ticker_overview` failed with a format mismatch).

- Schema: cluster member `shares` is optional, so SignalPrism 0.3.0 to 0.3.2 still parse. The contract test now parses fresh 0.3.3 responses in `tests/fixtures/signalprism-v0.3.3/` as well as the 0.3.2 ones.
- Text: `signalprism_clusters` prints shares per member (`CEO Rivera Dana: 3,500 shares, $35,450`) with SignalPrism 0.3.3+, and dollars only with older versions. The ticker and overview paths use the member's own shares first and fall back to the matching signal.
- `prism_status` reports a SignalPrism response that does not match the schema as `format mismatch` (new `formatMismatch`), not as `not reachable`.
- Docs: README screenshots (LM Studio with Qwen3 4B, sample stacks only) in `docs/screenshots/`, a ticker overview section, and the example output updated to the 0.5.2 wording. README restructured: version requirements table (FolioPrism 1.4.0+, SignalPrism 0.3.0+, 0.3.2+ and 0.3.3+), config defaults and copy commands for macOS, Linux and PowerShell, duplicate lines removed.

## 0.5.2

Fixes `signalprism_recent` against SignalPrism 0.3.2, which added `include_round_trips` to the signals filters echo and was rejected by the strict schema. A small model then reported "no insider buys" instead of an error.

- Schema: `filters.include_round_trips` is optional. A contract test parses fresh 0.3.2 responses (signals, with plan buys, with round trips, clusters, tickers, status) in `tests/fixtures/signalprism-v0.3.2/`. Nothing else failed.
- Errors: a SignalPrism response that does not match the contract returns `isError: true` with `Could not read SignalPrism data (format mismatch; prism-mcp may need an update)`. The failing path goes to stderr only. In `prism_ticker_overview` the note now reads `Insider data failed: ...` and the portfolio still answers.
- Cluster members read `CEO Rivera Dana: 3,500 shares, $35,450`. SignalPrism sends shares only on signals, so they are matched by insider and date and appear in `signalprism_ticker` and the overview; `signalprism_clusters` shows dollars only.
- Scores show the full breakdown in order, negatives included: `score 10 (higher = stronger; CEO +3, +35% holdings +2, first buy in 12 months +2, cluster +3)`. Round trips still show only the penalty.
- `prism_status` reports SignalPrism's parse-error count (new `parseErrors`) when it is above zero.

## 0.5.1

Text fixes from testing with a 4B local model (no data or schema changes, except the new `not_tracked` source value).

- Round-trip signals read `ROUND TRIP, not a buy: bought 50,000 shares ($410,000) and sold 50,000 shares the same day`, with no holdings increase or new-position wording, and their score shows only the round-trip penalty (`score 0 (higher = stronger; round-trip penalty -3)`).
- Scores in `prism_ticker_overview` and `signalprism_ticker` carry their meaning and top factors, for example `score 8 (higher = stronger; top factors: cluster, +60% holdings, first buy in 12 months)`. No maximum is printed because SignalPrism defines none. `signalprism_recent` keeps the plain score.
- Valuation lines label every value: `P/E 14.0 (13.2 at filing); price 3.9% above its 200-day average; P/B 2.8` (`below` for a negative value, `at` when it rounds to zero), joined by semicolons.
- A ticker SignalPrism does not watch (HTTP 404) now says `SignalPrism does not track ZZZZ (not in holdings or watchlist)`, in `signalprism_ticker` and in the overview, where `sources.signalprism` is `not_tracked` and the portfolio section still answers.
- Singular and plural counts (`1 signal`, `1 cluster`, `1 day`) and thousands separators in share counts.

## 0.5.0

- New tool `prism_ticker_overview(ticker)`: one call for "what do I know about TICKER?". It calls FolioPrism and SignalPrism in parallel and returns `portfolio` (held directly, held through funds, percent of the portfolio), `insider` (latest 5 signals, clusters, counts), `valuation` (newest signal's valuation snapshot) and `sources`. Listed when at least one app is enabled. Small models no longer have to choose between `folioprism_stock_exposure` and `signalprism_ticker`.
- Degrades instead of failing: SignalPrism off gives the portfolio section and says insider data is off; one app unreachable gives the other app's section and a note; only when neither answers is the result an error, naming both.
- Detail level is unchanged: at `percent` the portfolio section has no dollar values and no total; `full` adds them. SignalPrism's public purchase values stay at `percent`.
- SignalPrism 0.3.2 round trips: signals can carry `round_trip` and `sold_same_day_shares`, and the ticker response `round_trip_count` (all optional, so older SignalPrism still parses). A round trip is listed but written as `ROUND TRIP, not a buy`, in this tool and in `signalprism_ticker`.
- SignalPrism text answers use singular and plural correctly (`1 signal`, `1 cluster`, `1 day`) and show share counts with thousands separators (`50,000 shares sold the same day`), through shared `plural` and `sharesText` helpers.
- `folioprism_stock_exposure` and `signalprism_ticker` descriptions now point single-ticker questions to the new tool.
- Fixtures from the SignalPrism sample stack: `ticker-HLCM` (round trip), `ticker-ACMR` (signals and a cluster), `ticker-AAPL` (held, no signals).

## 0.4.5

- Tool descriptions rewritten to route small models: `folioprism_prism_view` starts with "Whole-portfolio" and says it is not for a single ticker (use `signalprism_ticker` for one stock's valuation or insider signals, `folioprism_stock_exposure` for exposure); `signalprism_ticker` starts with "One ticker:" and names itself the tool for valuation of a named stock; `signalprism_recent` and `signalprism_clusters` say they cover all watched companies.
- Holding wording: text answers now say `you hold it: directly` or `you hold it: via funds` instead of `held via ...`, so it cannot be read as how the insider bought.
- Valuation line when nothing could be computed: `Valuation: not computed — <reasons>`, mapped from the stored reason codes (all of SignalPrism's codes, such as `backfill_no_price`, `no_sec_facts`, `foreign_filer_unsupported`, `timeout`); unknown codes give plain `Valuation: not computed`. A plan purchase with no enrichment says `Valuation: not computed (plan purchase)`. Lines with values are unchanged.
- Text says whose shares were bought: `insider buys of FMN's own shares` in signal lines, the ticker header and cluster lines.
- Roles read as words in text (`HOLDER_10PCT` is `10% owner`, `OTHER_OFFICER` is `officer`); structured data is unchanged.
- Tests: snapshot of every tool description, and a check that portfolio-level valuation tools carry the "Not for a single ticker" line.

## 0.4.4

- The valuation line says `P/E n/m (negative EPS)` when P/E is missing because trailing EPS is zero or negative (`eps_ttm` <= 0, or the reason `eps_not_meaningful`). P/B and the other parts still show. A P/E missing only because the signal is outside the price window adds nothing extra.
- `docs/signalprism-status.png` refreshed from the current sample stack, with image metadata stripped.
- README reorganized.

## 0.4.3

- Fix: `signalprism_recent` and `signalprism_ticker` failed against a real SignalPrism 0.3.0 because `enrichment.price_source` and `enrichment.equity_includes_nci` can be null (no price, or a fund). Every enrichment field except `status` now accepts null; open-ended strings stay plain strings.
- A signal whose enrichment still does not parse gets `enrichment: null` and stays in the answer; one warning on stderr names the failing path, never a value. Other fields still fail the call.
- The percentage in the text answer reads `holdings +16.0%` or `New position`, and the tool descriptions say it is the insider's holdings increase, not a stock return.
- Tests use synthetic fixtures (live price source, a fund without fundamentals, a failed enrichment, a multi-ticker company).
- `tmp-*.json` is git-ignored for local captures.

## 0.4.2

- SignalPrism 0.3.0 support: each signal from `signalprism_recent` and `signalprism_ticker` can carry an `enrichment` valuation snapshot (P/E now, P/E at the insider's price, percent vs the 200-day average, P/B), or null. Passed through unchanged with decimal strings kept as strings; before this, any 0.3.0 signal failed to parse.
- P/E now and the price fields are null for signals filed outside the price window; `null_reasons` says why. Shown, not scored; not investment advice.
- The text answer adds an indented valuation line per signal, for example `P/E 14.0 now · 13.2 at buy · +3.9% vs 200-DMA · P/B 2.8`, with only the parts that exist; omitted when enrichment is null or empty. Rounded to one place from the decimal strings.
- Enrichment is parsed loosely, so a field SignalPrism adds later does not break parsing. Older SignalPrism without enrichment still works.

## 0.4.1

- folioprism_data_quality reports equity look-through coverage (covered stock exposure ÷ stock exposure) from FolioPrism 1.4.0; omitted with older FolioPrism.

## 0.4.0

- `folioprism_drift`: your portfolio rules from FolioPrism 1.4.0 (`GET /api/drift`). Text lists breached rules with over-cap tickers first, then breached rules that are recovering, unknown rules with their reason, and a count of ok rules. A recovering rule is still breached. Percentages only; `coveragePct` is equity look-through coverage and is null when no stocks are held.
- Never cached. Calling it updates FolioPrism's stored drift status (derived state only; holdings and rules are not changed).
- On by default with FolioPrism; turn off with `"tools": { "folioprism_drift": false }`. With an older FolioPrism the tool says it needs 1.4.0 or newer.
- The server now reports its version from `package.json`.

## 0.3.0

- `signalprism_status`: SignalPrism health as structured data (reachable, stack, last poll, last successful poll, parse errors, companies watched, SEC backoff, latest problem) for watchdogs such as PrismBrief. Never cached; a down or slow SignalPrism gives `reachable: false`, not an error. Part of the signalprism group, and can be turned off on its own.
- `SignalPrismStatusOutput` is the stable output schema; times are ISO 8601 with an offset (converted from SignalPrism's Eastern times).
- Reads SignalPrism's optional `last_success_at`; until SignalPrism sends it, `lastSuccessfulPollAt` is null.

## 0.2.0

- SignalPrism as a second app: `signalprism_recent`, `signalprism_clusters`, `signalprism_ticker`. Off until enabled in the config.
- `watchedOnly` filter on `signalprism_recent`.
- Every SignalPrism answer starts with an `as of` line.
- `prism_status` reports SignalPrism (reachable, stack, last poll, pause).
- Privacy scan also guards SignalPrism's personal port.
- Tests read `as_of` values from the fixtures.

## 0.1.0

- FolioPrism tools over MCP (stdio): summary, top stocks, stock exposure, fund overlap, Prism view, data quality, plus `prism_status`.
- `percent` and `full` detail levels, set only in the config file.
- Loopback-only, GET-only client; call log without results.
- Setup guides for LM Studio and Claude Desktop; demo GIF.
