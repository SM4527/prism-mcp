# Prism MCP

[![npm](https://img.shields.io/npm/v/@smnpm1/prism-mcp)](https://www.npmjs.com/package/@smnpm1/prism-mcp)
[![npm downloads](https://img.shields.io/npm/dt/@smnpm1/prism-mcp?label=npm%20downloads)](https://www.npmjs.com/package/@smnpm1/prism-mcp)
[![MCP Registry](https://img.shields.io/badge/MCP_Registry-io.github.SM4527%2Fprism--mcp-blue)](https://registry.modelcontextprotocol.io/?q=io.github.SM4527%2Fprism-mcp)
[![SM4527/prism-mcp MCP server](https://glama.ai/mcp/servers/SM4527/prism-mcp/badges/score.svg)](https://glama.ai/mcp/servers/SM4527/prism-mcp)
[![ci](https://github.com/SM4527/prism-mcp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/SM4527/prism-mcp/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/SM4527/prism-mcp?color=yellow)](LICENSE)

**Ask an AI assistant about your own portfolio and insider buys. With a local model, nothing leaves your machine.**

Prism MCP is a read-only MCP server that connects LM Studio, Claude Desktop or any MCP client to your self-hosted [FolioPrism](https://github.com/SM4527/folioprism) (portfolio look-through) and [SignalPrism](https://github.com/SM4527/signalprism) (SEC Form 4 insider buys). It runs on your machine, talks only to loopback addresses, and returns percentages, not dollar amounts, by default.

![LM Studio answering: What do I know about ACMR? with one prism_ticker_overview call](docs/screenshots/overview-acmr.png)

*One question, one tool call: holdings, insider buys, cluster and valuation for a ticker. Sample data.*

All screenshots in this README come from the sample stacks, with Qwen3 4B in LM Studio. Screenshots use sample data; percentages and dates change over time.

## Try it with sample data

Needs Node 24+. Nothing to clone, and no other Prism app is needed: `--demo` answers from bundled sample data.

**1. Add it to your AI app.** In LM Studio, open `mcp.json` ([where to find it](docs/SETUP.md#setup-lm-studio-local-recommended-for-real-data)) and add this. Claude Desktop and other apps that use an `mcpServers` config take the same entry:

```json
{
  "mcpServers": {
    "prism": {
      "command": "npx",
      "args": ["-y", "@smnpm1/prism-mcp", "--demo"]
    }
  }
}
```

Using Cursor? One click:

[![Try the prism-mcp demo in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en-US/install-mcp?name=prism-mcp&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBzbW5wbTEvcHJpc20tbWNwIiwiLS1kZW1vIl19)

**2. Ask it something:**

- "What do I know about AAPL?" (how much Apple the sample portfolio holds, directly and through funds)
- "What do I know about ACMR?" (a made-up company with a cluster of insider buys)
- "Which stocks do VTI and QQQ both hold?"

Every answer starts with a DEMO DATA line.

<details>
<summary>No AI app? Call the tools by hand in MCP Inspector</summary>

```sh
npx @modelcontextprotocol/inspector npx -y @smnpm1/prism-mcp --demo
```

Call `prism_status`, then `prism_ticker_overview` with `AAPL` and with `ACMR`.

</details>

Useful? A ⭐ helps other people find it. Something broken or confusing? [Tell me](https://github.com/SM4527/prism-mcp/issues/new/choose).

## Use it with your own portfolio

1. Start [FolioPrism](https://github.com/SM4527/folioprism) and enter your holdings. Add [SignalPrism](https://github.com/SM4527/signalprism) if you want insider buys.
2. Create a config file and swap `--demo` for `--config <path>`: [docs/SETUP.md](docs/SETUP.md). AI agents can follow [llms-install.md](llms-install.md).

## What you can ask

| Ask | Tool the model calls |
|---|---|
| "What do I know about ACMR?" | `prism_ticker_overview`: your exposure, insider buys, clusters and valuation in one call |
| "How much of my portfolio is in Apple, counting my funds?" | `folioprism_stock_exposure` |
| "Which stocks do VTI and QQQ both hold?" | `folioprism_fund_overlap` |
| "Am I inside my own allocation limits?" | `folioprism_drift` |
| "Any insider buys in the last 30 days?" | `signalprism_recent` |
| "Are several insiders buying the same stock?" | `signalprism_clusters` |
| "Which big investors are active?" | `signalprism_investor_activity` |
| "What has Icahn filed lately?" | `signalprism_investor_profile` |
| "What did Pershing buy or sell last quarter?" | `signalprism_investor_changes` (needs SignalPrism 0.7.0+) |

16 tools in all. The 14 FolioPrism and SignalPrism tools can each be switched off in the config (SignalPrism is off until you enable it there). Full list, parameters and example answers: [docs/TOOLS.md](docs/TOOLS.md).

Read-only by design: there are no tools that change anything. Editing the watch list, alert rules or drift limits stays in FolioPrism and SignalPrism themselves.

<details>
<summary>More screenshots</summary>

![FolioPrism Demo](docs/demo.gif)

![signalprism_clusters showing an insider buying cluster](docs/screenshots/signalprism-clusters.png)

![prism_ticker_overview for CAT, a stock held beyond the Top 50 via funds](docs/screenshots/overview-cat.png)

</details>

## Privacy

- **Local model, local data:** with LM Studio, tool results never leave your machine. With a cloud client such as Claude Desktop, they go to that provider.
- **Percent by default:** no dollar amounts or portfolio total unless you set `detail: "full"` in the config file. The model can't change it.
- **Read-only and loopback-only:** it sends GET requests to `127.0.0.1`, `localhost` or `[::1]` only, and refuses any other address.
- **No results in logs:** the call log records tool, arguments, size and duration, never results. Full details: [docs/PRIVACY.md](docs/PRIVACY.md).

## How it works

```mermaid
flowchart LR
    FP["FolioPrism :8420"] --> MCP["prism-mcp (stdio)"]
    SP["SignalPrism :8500"] --> MCP
    MCP --> AI["AI Client (LM Studio / Claude)"]
    MCP --> PB["PrismBrief CLI"]
```

**Tech stack:** Node 24+, TypeScript 6, the official MCP TypeScript SDK (stdio), zod, decimal.js, Vitest. Tested on Windows on ARM (Snapdragon X) with a local Qwen3 4B. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## The Prism suite

| App | What it adds |
|---|---|
| [FolioPrism](https://github.com/SM4527/folioprism) | See your real stock exposure across all your funds. Needed for your own data, not for the demo. |
| [SignalPrism](https://github.com/SM4527/signalprism) | Insider buys from SEC Form 4 filings, with phone alerts. Optional. |
| [PrismBrief](https://github.com/SM4527/prismbrief) | A scheduled weekly Markdown brief built from these same tools. |

## Docs

- [Setup and configuration](docs/SETUP.md): version requirements, config file, LM Studio, Claude Desktop, troubleshooting
- [Tools](docs/TOOLS.md): every tool, the ticker overview, FolioPrism and SignalPrism details, an example answer
- [Privacy](docs/PRIVACY.md): detail levels, sample vs personal stacks
- [Architecture](docs/ARCHITECTURE.md) · [Development](docs/DEVELOPMENT.md) · [Changelog](CHANGELOG.md)

## Disclaimer

Prism MCP is a personal analysis tool, not investment advice. Data comes from your own FolioPrism and SignalPrism instances.

## Built with Claude Code

Plan, code and tests written in milestone sessions with Claude Code, each milestone reviewed before commit.

## Feedback

Tried `--demo` or connected your own FolioPrism/SignalPrism? [Open an issue](https://github.com/SM4527/prism-mcp/issues/new/choose) to report a bug, tell us which local model and client worked for you (for example Qwen3 4B in LM Studio), or ask for a feature. Please leave out your own holdings and amounts; `--demo` output is fine to paste.

## License

MIT. See [LICENSE](LICENSE).
