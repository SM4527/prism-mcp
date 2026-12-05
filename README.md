# Prism MCP

[![ci](https://img.shields.io/github/actions/workflow/status/SM4527/prism-mcp/ci.yml?branch=main&label=ci&logo=github)](https://github.com/SM4527/prism-mcp/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/SM4527/prism-mcp?color=yellow)](LICENSE)
[![release](https://img.shields.io/github/v/release/SM4527/prism-mcp?color=orange)](https://github.com/SM4527/prism-mcp/releases)
[![M8ven Score](https://m8ven.ai/badge/mcp/sm4527-prism-mcp-eqsac8?v=d4ab3c6b950a513f10dabb3f40c98701)](https://m8ven.ai/mcp/sm4527-prism-mcp-eqsac8?s=readme)

A read-only MCP server (stdio) that lets an AI assistant—or scheduled tools like [PrismBrief](https://github.com/SM4527/prismbrief)—query your own Prism apps: [FolioPrism](https://github.com/SM4527/folioprism) (portfolio analysis) and [SignalPrism](https://github.com/SM4527/signalprism) (insider purchases from SEC Form 4 filings). It runs on your machine (on the host, not in Docker) and only talks to loopback addresses. It never writes portfolio or SEC data; the only side effect is that `folioprism_drift` (a GET to FolioPrism's `/api/drift`) makes FolioPrism update its stored, derived drift status.

<img src="docs/screenshots/overview-acmr.png" alt="LM Studio answering: What do I know about ACMR? with one prism_ticker_overview call" width="640">

*One question, one tool call: holdings, insider buys, cluster and valuation for a ticker. Sample data.*

All screenshots in this README come from the sample stacks, with Qwen3 4B in LM Studio.

## Disclaimer

Prism MCP is a personal analysis tool, not investment advice. Data comes from your own FolioPrism and SignalPrism instances.

## How it works

```mermaid
flowchart LR
    FP["FolioPrism :8420"] --> MCP["prism-mcp (stdio)"]
    SP["SignalPrism :8500"] --> MCP
    MCP --> AI["AI Client (LM Studio / Claude)"]
    MCP --> PB["PrismBrief CLI"]
```

### Related apps

| App | Role |
|---|---|
| [FolioPrism](https://github.com/SM4527/folioprism) | Supplies holdings, look-through exposure and drift status |
| [SignalPrism](https://github.com/SM4527/signalprism) | Supplies scored SEC Form 4 insider purchases, clusters and valuation snapshots |
| [PrismBrief](https://github.com/SM4527/prismbrief) | Calls prism-mcp tools over stdio to build a scheduled weekly Markdown brief and a daily watchdog |

**Tech stack.** Node 24+, TypeScript 6, the v1 MCP TypeScript SDK (`@modelcontextprotocol/sdk`, stdio transport), zod, decimal.js and Vitest.

## Prerequisites

- Node 24+.
- FolioPrism running. Its sample stack listens on `127.0.0.1:8420`.
- SignalPrism is optional and off until you enable it. Its sample stack listens on `127.0.0.1:8500`.

| App | Version | Needed for |
|---|---|---|
| FolioPrism | 1.4.0+ | `folioprism_drift`; `folioprism_data_quality` also reports look-through coverage and omits it on older versions |
| SignalPrism | 0.3.0+ | The valuation snapshot (`enrichment`) on each signal |
| SignalPrism | 0.3.2+ | Round-trip fields: `round_trip`, `sold_same_day_shares`, `round_trip_count` |
| SignalPrism | 0.3.3+ | Cluster share counts: `shares` on each cluster member |
| FolioPrism | 1.5.0+ | `/api/exposure`: percent and rank for stocks beyond the Top 50 (needs prism-mcp 0.6.0+ to be used) |

Older versions still work without the fields they lack. SignalPrism 0.4.0+ and FolioPrism 1.5.0+ need prism-mcp 0.5.4+; an older prism-mcp reports "format mismatch".

## Run

```sh
npm install
npm run build
node dist/index.js
```

Try it by hand with `npx @modelcontextprotocol/inspector node dist/index.js`. For the command-line mode, put the server command after `--` so the Inspector does not take `--config` for itself: `npx @modelcontextprotocol/inspector --cli --method tools/call --tool-name prism_status -- node dist/index.js --config <path>`.

## Configure

Pass a JSON file shaped like [config.example.json](config.example.json) with `--config <path>` or the `PRISM_MCP_CONFIG` environment variable. If both are set, `--config` wins. Use an absolute path: clients do not control the working directory. The server reads no config file on its own; without either it uses the defaults below. A missing or invalid config file stops the server; it never falls back to defaults.

Keep your own config outside the repo. A suggested place is `~/.prism-mcp/`, next to the call logs. macOS and Linux:

```sh
mkdir -p ~/.prism-mcp && cp config.example.json ~/.prism-mcp/config.json
```

Windows PowerShell:

```powershell
New-Item -ItemType Directory -Force "$HOME\.prism-mcp" | Out-Null
Copy-Item config.example.json "$HOME\.prism-mcp\config.json"
```

Then edit the copy. The example turns `folioprism_top_stocks` and SignalPrism off.

```json
{
  "detail": "percent",
  "apps": {
    "folioprism": {
      "enabled": true,
      "baseUrl": "http://127.0.0.1:8420",
      "tools": { "folioprism_top_stocks": false }
    },
    "signalprism": {
      "enabled": false,
      "baseUrl": "http://127.0.0.1:8500",
      "tools": {}
    }
  },
  "logDir": "~/.prism-mcp/logs"
}
```

Every field is optional:

- `detail`: `percent` (default) or `full`. Only the config file sets it, never the model.
- `apps.folioprism`: on by default at `http://127.0.0.1:8420`. `apps.signalprism`: off by default at `http://127.0.0.1:8500`.
- Inside an app object, `enabled` defaults to `true` and `tools` to `{}`. `baseUrl` is optional for SignalPrism but required for FolioPrism once you give its object.
- `apps.<app>.tools`: every tool is on unless set to `false`. Turned-off tools are not listed at all. An unknown tool name stops the server.
- `logDir` (default `~/.prism-mcp/logs`): each call appends time, tool, arguments, result size, duration and ok to `calls.jsonl`. Results are never logged. It must be outside this folder.

## Setup: LM Studio (local, recommended for real data)

Tested on Windows on ARM (Snapdragon X, 16 GB RAM). The steps are the same on macOS, Linux and x64 Windows with the matching LM Studio and Node builds; the paths below are Windows examples.

1. Install [LM Studio](https://lmstudio.ai) and Node 24. On Windows on ARM use the ARM64 builds of both (Windows on Snapdragon is supported; see Qualcomm's [LM Studio tutorial for Windows on Snapdragon](https://www.qualcomm.com/developer/blog/2025/02/how-to-run-deepseek-windows-snapdragon-tutorial-lmstudio)); `node -p process.arch` should print `arm64`.
2. Download a 4B model with tool-use support, for example a Qwen3 4B build. Check for the tool-use badge. Small models can be unreliable at tool calls; Gemma 3 4B may struggle.
3. Run `npm run build` and create your config outside the repo (see Configure).
4. In the right sidebar open the Program tab (labeled Integration in newer versions), then Install, then Edit mcp.json (`%USERPROFILE%\.lmstudio\mcp.json`). Add one of:

   ```json
   {
     "mcpServers": {
       "prism": {
         "command": "node",
         "args": ["C:/Users/YOU/projects/prism-mcp/dist/index.js", "--config", "C:/Users/YOU/.prism-mcp/config.json"]
       }
     }
   }
   ```

   ```json
   {
     "mcpServers": {
       "prism": {
         "command": "node",
         "args": ["C:/Users/YOU/projects/prism-mcp/dist/index.js"],
         "env": { "PRISM_MCP_CONFIG": "C:/Users/YOU/.prism-mcp/config.json" }
       }
     }
   }
   ```

   Clients pass only the environment variables listed in their config, so `PRISM_MCP_CONFIG` must be set in `env`.

5. Load the model, enable the `prism` server, and ask it to call `prism_status`. Confirm the stack (sample or personal), the detail level and the enabled tools before asking real questions. LM Studio asks you to confirm each tool call.
6. Try a one-ticker question, such as "What do I know about AAPL?". The model should call `prism_ticker_overview` once, which combines FolioPrism exposure with SignalPrism insider signals when SignalPrism is enabled.

## Setup: Claude Desktop (cloud)

Tool results go to Anthropic. Keep `detail` at `percent` and do not use `full`.

1. Build the server and create your config as above.
2. Open `claude_desktop_config.json` and add the same `mcpServers` entry as above, either variant. The packaged Windows install keeps it at `%LOCALAPPDATA%\Claude-Data\<package-id>\claude_desktop_config.json`, not `%APPDATA%\Claude`. The reliable way to find it: menu (≡), Help, Troubleshooting, Enable Developer Mode, then Settings, Developer, Edit Config.
3. Quit Claude Desktop completely and restart it.
4. Ask Claude to call `prism_status` and confirm the stack and detail level before asking real questions.

Tested on Windows on ARM (Snapdragon X): Claude Desktop ran as native ARM64 and `prism_status` worked against the sample stack.

## Privacy

**Where results go.** Whatever a tool returns goes into the AI model's conversation. With a local model (LM Studio) nothing leaves your machine. With a cloud app such as Claude Desktop, results go to that provider.

Small local models can add details that aren't in the tool's answer. Expand the tool result in your chat app to see exactly what came back.

**Detail levels.**

| Level | Tools return | Use with |
|---|---|---|
| `percent` (default) | Percentages, tickers and names. No dollar amounts, no portfolio total | Any client |
| `full` | Adds dollar values (`valueUsd`, the yearly fee in `folioprism_prism_view`) and the portfolio total (`totalUsd` in `folioprism_summary`) | Local models only |

**Sample vs. personal stack.** The sample stack (FolioPrism `:8420`, SignalPrism `:8500`) is the built-in default and needs no config file. A personal stack is your own choice (for example FolioPrism `:8430`, SignalPrism `:8510`) and needs an external config file; set `detail: "full"` only there.

The server refuses any base URL that is not `127.0.0.1`, `localhost` or `[::1]`, and only sends GET requests.

`npm run privacy-scan` runs on pre-push (`.githooks/pre-push`) and blocks local config, env files and logs. `npm install` activates the hook through the `prepare` script; if you skipped it, run `git config core.hooksPath .githooks` once.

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
| `signalprism_status` | SignalPrism's health as data: reachable, last and last good poll, parse errors, SEC backoff, latest problem | — |

<img src="docs/screenshots/prism-status.png" alt="prism_status answering: Check the status of my Prism apps." width="640">

*`prism_status`: which apps are up, which stack, which tools.*

## Ticker overview

`prism_ticker_overview` answers "what do I know about TICKER?" in one call: your exposure (directly and through funds), insider signals, clusters and valuation. If one app is off or down it still returns the other half and says why. Round trips (bought and sold the same day) are listed but never called buys.

<img src="docs/screenshots/overview-aapl.png" alt="prism_ticker_overview for AAPL, a holding with no insider signals" width="640">

*A holding, shown as percent of the portfolio, with no insider signals.*

Since v0.6.0, stocks beyond the Top 50 show their real percentage and rank (FolioPrism 1.5.0+).

<img src="docs/screenshots/overview-cat.png" alt="prism_ticker_overview for CAT, a stock held beyond the Top 50 via funds" width="640">

<details>
<summary>More overview examples</summary>

<img src="docs/screenshots/overview-hlcm-round-trip.png" alt="prism_ticker_overview for HLCM, a round trip that is not a buy" width="640">

*A round trip is reported as not a buy.*

<img src="docs/screenshots/overview-unknown-ticker.png" alt="prism_ticker_overview for ZZZZ, a ticker SignalPrism does not track" width="640">

*A ticker SignalPrism does not track.*

</details>

<details>
<summary>More screenshots</summary>

![All prism-mcp tools in LM Studio](docs/tools-lmstudio.png)

*All prism-mcp tools in LM Studio with a local Qwen3 4B (sample stacks).*

![signalprism_status on the sample stack](docs/signalprism-status.png)

*signalprism_status on the sample stack, with a local Qwen3 4B in LM Studio*

![folioprism_drift in LM Studio](docs/drift-lmstudio.png)

*folioprism_drift in LM Studio with a local Qwen3 4B, against FolioPrism's sample stack.*

</details>

## FolioPrism

FolioPrism analyzes your portfolio, including look-through exposure across funds. It is on by default.

![FolioPrism Demo](docs/demo.gif)

*Sample portfolio, Qwen3 4B Instruct in LM Studio*

<details>
<summary>FolioPrism tool screenshots</summary>

<img src="docs/screenshots/folioprism-summary.png" alt="folioprism_summary in LM Studio" width="640">

*`folioprism_summary`: holdings and top-10 concentration.*

<img src="docs/screenshots/folioprism-top-stocks.png" alt="folioprism_top_stocks in LM Studio" width="640">

*`folioprism_top_stocks`: largest look-through exposures.*

<img src="docs/screenshots/folioprism-fund-overlap.png" alt="folioprism_fund_overlap in LM Studio" width="640">

*`folioprism_fund_overlap`: stocks two funds share.*

<img src="docs/screenshots/folioprism-drift.png" alt="folioprism_drift in LM Studio" width="640">

*`folioprism_drift`: a single-stock cap breached.*

</details>

- `folioprism_drift` lists breached rules first, then recovering, then unknown with the reason, and a count of ok rules. It is never cached, and calling it updates FolioPrism's stored drift status (derived state only).

## SignalPrism

SignalPrism tracks insider purchases from SEC Form 4 filings. It is off until you enable it in your config:

```json
{ "apps": { "signalprism": { "enabled": true } } }
```

![SignalPrism Demo](docs/signalprism-demo.gif)

*Sample insider buys & clusters, Qwen3 4B Instruct in LM Studio*

<img src="docs/screenshots/signalprism-recent.png" alt="signalprism_recent listing insider buys in the last 30 days" width="640">

*`signalprism_recent`: insider buys in the last 30 days.*

<img src="docs/screenshots/signalprism-clusters.png" alt="signalprism_clusters showing an insider buying cluster" width="640">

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

## Troubleshooting

- Ask the assistant to call `prism_status` first. It shows the stack, detail level, enabled tools and whether each app is reachable.
- Confirm FolioPrism (`127.0.0.1:8420` for the sample stack) and SignalPrism (`127.0.0.1:8500`) are running and listening on loopback.
- Apps in Docker Engine inside WSL2, server and client on Windows: Windows reaches the apps' `127.0.0.1` ports through WSL's localhost forwarding. If a port is unreachable from Windows after sleep or restart, set `networkingMode=mirrored` under `[wsl2]` in `%USERPROFILE%\.wslconfig` and run `wsl --shutdown`.
- Check `~/.prism-mcp/logs/calls.jsonl` (or your `logDir`) to see which tools were called, with what arguments, and whether they succeeded.
- Small local models occasionally pick the wrong tool. Naming the source helps: "show the SignalPrism valuation for FMN" rather than "show valuation for FMN", or "show my portfolio valuation" for the FolioPrism view.

## Development

```sh
npm test
npm run lint
npm run privacy-scan
```

Demo recording steps: `docs/demo-checklist.md`.

## Built with Claude Code

Plan, code and tests written in milestone sessions with Claude Code, each milestone reviewed before commit.

## License

MIT. See [LICENSE](LICENSE).
