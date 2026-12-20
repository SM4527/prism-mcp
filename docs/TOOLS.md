# Tools

[← Back to README](../README.md)

## Tools

| Tool | Answers | Parameters |
|---|---|---|
| `prism_status` | Which apps are configured and reachable, sample or personal stack, enabled tools, detail level | — |
| `prism_ticker_overview` | Use first for one ticker: your exposure (directly and through funds), insider signals, clusters and valuation in one call | `ticker` |
| `folioprism_summary` | Holdings with weights, top-10 look-through concentration, stale or unpriced tickers | `mergeShareClasses` |
| `folioprism_prism_view` | Whole-portfolio vs benchmark (not for a single ticker): allocation, style box, sectors, regions, valuation, fees, bonds | `section` (all sections when omitted) |
| `folioprism_top_stocks` | Largest look-through stock exposures and which funds contribute | `limit` (1-50) |
| `folioprism_stock_exposure` | How much of the portfolio is in one stock, in total and through each fund; beyond the Top 50 with FolioPrism 1.5.0+ | `ticker` |
| `folioprism_fund_overlap` | Stocks two held funds both own, with each fund's weight | `fundA`, `fundB`, `limit` |
| `folioprism_data_quality` | Freshness and completeness of FolioPrism's data | — |
| `folioprism_drift` | Whether your portfolio is inside your own targets and limits (needs FolioPrism 1.4.0) | — |
| `signalprism_recent` | Recent signals across all watched companies: scored insider purchases from SEC Form 4 filings | `days`, `minScore`, `role`, `heldOnly`, `watchedOnly`, `includePlan` |
| `signalprism_clusters` | Across all watched companies: several insiders buying the same stock close together | `days` |
| `signalprism_ticker` | One ticker: insider purchases over 12 months, clusters and valuation for a named stock | `ticker` |
| `signalprism_investor_activity` | Which followed big investors are active: last activity, open stakes, latest 13F, recent filings | `days` |
| `signalprism_investor_profile` | One named investor (slug, display name or a unique part such as `icahn`): stakes, Form 4 trades, top 13F holdings, excluded issuers | `investor` |
| `signalprism_investor_changes` | Quarter-over-quarter 13F changes (new, added, trimmed, exited) of one investor, or of all followed investors when `investor` is omitted; needs SignalPrism 0.7.0+ | `investor`, `period`, `kinds`, `limit` |
| `signalprism_status` | SignalPrism's health as data: reachable, last and last good poll, parse errors, SEC backoff, latest problem | — |

<img src="screenshots/prism-status.png" alt="prism_status answering: Check the status of my Prism apps." width="640">

*`prism_status`: which apps are up, which stack, which tools.*

## Ticker overview

`prism_ticker_overview` answers "what do I know about TICKER?" in one call: your exposure (directly and through funds), insider signals, clusters and valuation. If one app is off or down it still returns the other half and says why. Round trips (bought and sold the same day) are listed but never called buys.

<img src="screenshots/overview-aapl.png" alt="prism_ticker_overview for AAPL, a holding with no insider signals" width="640">

*A holding, shown as percent of the portfolio, with no insider signals.*

Since v0.6.0, stocks beyond the Top 50 show their real percentage and rank (FolioPrism 1.5.0+).

<img src="screenshots/overview-cat.png" alt="prism_ticker_overview for CAT, a stock held beyond the Top 50 via funds" width="640">

<details>
<summary>More overview examples</summary>

<img src="screenshots/overview-hlcm-round-trip.png" alt="prism_ticker_overview for HLCM, a round trip that is not a buy" width="640">

*A round trip is reported as not a buy.*

<img src="screenshots/overview-unknown-ticker.png" alt="prism_ticker_overview for ZZZZ, a ticker SignalPrism does not track" width="640">

*A ticker SignalPrism does not track.*

</details>

<details>
<summary>More screenshots</summary>

![All prism-mcp tools in LM Studio](tools-lmstudio.png)

*All prism-mcp tools in LM Studio with a local Qwen3 4B (sample stacks).*

![signalprism_status on the sample stack](signalprism-status.png)

*signalprism_status on the sample stack, with a local Qwen3 4B in LM Studio*

![folioprism_drift in LM Studio](drift-lmstudio.png)

*folioprism_drift in LM Studio with a local Qwen3 4B, against FolioPrism's sample stack.*

</details>

## FolioPrism

FolioPrism analyzes your portfolio, including look-through exposure across funds. It is on by default.

![FolioPrism Demo](demo.gif)

*Sample portfolio, Qwen3 4B Instruct in LM Studio*

<details>
<summary>FolioPrism tool screenshots</summary>

<img src="screenshots/folioprism-summary.png" alt="folioprism_summary in LM Studio" width="640">

*`folioprism_summary`: holdings and top-10 concentration.*

<img src="screenshots/folioprism-top-stocks.png" alt="folioprism_top_stocks in LM Studio" width="640">

*`folioprism_top_stocks`: largest look-through exposures.*

<img src="screenshots/folioprism-fund-overlap.png" alt="folioprism_fund_overlap in LM Studio" width="640">

*`folioprism_fund_overlap`: stocks two funds share.*

<img src="screenshots/folioprism-drift.png" alt="folioprism_drift in LM Studio" width="640">

*`folioprism_drift`: a single-stock cap breached.*

</details>

- `folioprism_drift` lists breached rules first, then recovering, then unknown with the reason, and a count of ok rules. It is never cached, and calling it updates FolioPrism's stored drift status (derived state only).

## SignalPrism

SignalPrism tracks insider purchases from SEC Form 4 filings. It is off until you enable it in your config:

```json
{ "apps": { "signalprism": { "enabled": true } } }
```

![SignalPrism Demo](signalprism-demo.gif)

*Sample insider buys & clusters, Qwen3 4B Instruct in LM Studio*

<img src="screenshots/signalprism-recent.png" alt="signalprism_recent listing insider buys in the last 30 days" width="640">

*`signalprism_recent`: insider buys in the last 30 days.*

<img src="screenshots/signalprism-clusters.png" alt="signalprism_clusters showing an insider buying cluster" width="640">

*`signalprism_clusters`: several insiders buying the same stock.*

- Each answer starts with `as of <time>`. Plan buys (10b5-1, ESPP, DRIP, 401(k)) are left out unless `includePlan` is true.
- `signalprism_status` is never cached and returns ISO 8601 times; if SignalPrism is down it answers `reachable: false` instead of failing.
- With SignalPrism 0.3.0 or newer, `signalprism_recent` and `signalprism_ticker` include each signal's valuation snapshot (P/E now, P/E at the insider's price, % vs 200-day average, P/B), passed through unchanged and summarized in one text line. P/E now appears only for signals inside SignalPrism's price window, and the line says `P/E n/m (negative EPS)` when trailing EPS is zero or negative. Shown, not scored; not investment advice.
- When no valuation can be computed, the text answer says why (for example no SEC financial data for a fund, filed outside SignalPrism's price window, a plan purchase, or negative EPS) instead of leaving it blank. Holdings read `you hold it: directly` or `you hold it: via funds`.
- With SignalPrism 0.3.2 or newer, a signal that bought and sold the same shares the same day is flagged and reads `ROUND TRIP, not a buy: bought 50,000 shares ($410,000) and sold 50,000 shares the same day`. `prism_ticker_overview` counts round trips apart from buys.
- Purchase values (`value_usd`) are public SEC data, so they are returned at `percent` detail too. The tools never return your own holdings amounts, only `held_via` (`direct`, `funds` or `null`).

## Example

Question: *Any insider buys in my holdings in the last 30 days?*

The model calls `signalprism_recent` with `days: 30` (and `heldOnly: true` on a stack that has holdings). Example response (abridged, sample data):

```text
as of 2026-12-04 17:35 ET
IRBR (IRONBRIDGE INDUSTRIAL CORP): insider buys of IRBR's own shares; Nakamura Ren, CEO, bought $12,000, holdings +16.0%, on 2026-12-02, filed 2026-12-03, score 6
  P/E 12.0 (12.0 at filing); price 2.2% below its 200-day average; P/B 2.3
IRBK (IRONBARK TIMBER CORP): insider buys of IRBK's own shares; Vance Marguerite Holdings LLC, 10% owner, bought $140,000, holdings +10.0%, on 2026-11-25, filed 2026-11-26, score 4
  Valuation: not computed — no price available; SEC financial data unavailable
ACMR (ACME ROBOTICS CORP): insider buys of ACMR's own shares; Mensah Priya, director, bought $31,200, holdings +60.0%, on 2026-11-23, filed 2026-11-24, score 8 [cluster]
  P/E 14.0 (13.2 at filing); price 3.9% above its 200-day average; P/B 2.8
...
```

The SignalPrism sample stack has no linked holdings (`held_via` is `null`), so `heldOnly: true` returns nothing there; the rows above are unfiltered.

## Example: one investor

Question: *What does Joint Holder Partners hold, and what has it filed?*

The model calls `signalprism_investor_profile` with `investor: "joint holder"`. Stake filings are grouped by issuer, with the direction of each change in words. 13F weights are shares of the investor's own portfolio (synthetic data, abridged):

```text
Open stakes (5% or more):
  activist stake filing (over 5%): 6.28% (down from 8.06%) in Joint Test Corp (JNTX), filed 2026-12-10
    earlier filings: 8.06% (down from 9.45%), filed 2026-11-20; 9.45% (down from 12.55%), filed 2026-10-14; 12.55% (new stake), filed 2026-09-02
  activist stake filing (over 5%): 40% (unchanged) in Quill Harbor Foods Inc (no ticker), filed 2026-12-03
Exited (now below 5%):
  activist stake filing: 4.1% (down from 8%), now below 5% in Cedar Test Corp (no ticker), filed 2026-11-05
Latest 13F (...): period 2026-09-30, filed 2026-11-14, 87 holdings. Showing the top 3 of 87 by value. 13F weights are shares of the investor's portfolio, not ownership of the company.
  UNLISTED WIDGETS LTD (no ticker): 50,000 shares, $1,900,000, 18.8% of Joint Holder Partners (synthetic)'s 13F portfolio
```

`signalprism_investor_activity` says when it shows only the latest 3 of a longer list, and names what the last activity was, such as `last activity 2026-12-11 (Form 4 buy)`.

## Example: 13F changes

Question: *What did Sample Activist change last quarter?*

The model calls `signalprism_investor_changes` with `investor: "sample activist"`. Changes come largest first, in words, with the weight in the investor's own 13F portfolio (synthetic data, abridged). A missing filer or an incomplete previous quarter is said once in the header and is never an exit:

```text
Provisional (previous quarter incomplete): Sample Activist LP (synthetic): 13F changes 2026-06-30 to 2026-09-30, complete.
Showing 8 of 8 matching changes, largest value first. This period in total: 6 new, 1 added, 1 exited.
  BLUEFIELD ENERGY INC (BFLD): added 80K shares (+114.3%) between 2026-06-30 and 2026-09-30, now 44.4% of Sample Activist LP (synthetic)'s 13F portfolio (was 57.9%)
  ACME ROBOTICS CORP (ACMR): exited between 2026-06-30 and 2026-09-30 (was 42.1% of Sample Activist LP (synthetic)'s 13F portfolio)
```

Without `investor` the tool answers for all followed investors (new, added, trimmed and exited positions, 5 each by default; investors with no 13F for the quarter are named in one closing line). `period` is a quarter end such as `2026-09-30`; `kinds` can add `added`, `trimmed`, `unchanged` and `not_reported`.

## Example: a ticker not on your watch list

Question: *Which big investors hold FRNW?*

SignalPrism 0.6.1 or newer answers for a ticker that is not on your watch list when a followed investor holds it. The model calls `signalprism_ticker` (or `prism_ticker_overview`, which shows your own exposure beside it). Example response (abridged, sample data):

```text
FRNW (Fernwood Dynamics Inc): Not on your SignalPrism watch list, so no insider signals.
Big investors (followed investors with a stake, a 13F holding or Form 4 trades here; ...):
  Sample Activist LP (synthetic): 13F as of 2026-09-30: 60,000 shares
```

A ticker nobody follows still answers `SignalPrism has no data for ZZZZ: not on your watch list and no followed investor holds it.` Older SignalPrism versions answer that for every unwatched ticker.
