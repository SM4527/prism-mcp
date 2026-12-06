# Architecture

[← Back to README](../README.md)

## Overview

A read-only MCP server (stdio) that lets an AI assistant—or scheduled tools like [PrismBrief](https://github.com/SM4527/prismbrief)—query your own Prism apps: [FolioPrism](https://github.com/SM4527/folioprism) (portfolio analysis) and [SignalPrism](https://github.com/SM4527/signalprism) (insider purchases from SEC Form 4 filings). It runs on your machine (on the host, not in Docker) and only talks to loopback addresses. It never writes portfolio or SEC data; the only side effect is that `folioprism_drift` (a GET to FolioPrism's `/api/drift`) makes FolioPrism update its stored, derived drift status.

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
