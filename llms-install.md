# Installing prism-mcp (instructions for AI agents)

prism-mcp is a read-only, local (stdio) MCP server. It answers questions about the user's own FolioPrism portfolio and SignalPrism insider buys. It needs no API keys.

## Step 1: install in demo mode (always start here)

Demo mode uses bundled sample data, makes no network requests, and works with no other app running. Add this entry to the MCP settings file:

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

Requires Node.js 24 or later (`node --version`). Nothing to clone or build.

Check it: call `prism_status`. It should show both apps as `reachable (bundled demo data)` and list the FolioPrism and SignalPrism tools (16 in all, including `signalprism_investor_activity`, `signalprism_investor_profile` and `signalprism_investor_changes` for followed big investors). Every demo answer starts with `DEMO DATA:`. Try: "What has Icahn filed lately?" or "What do I know about BFLD?".

## Step 2 (only if the user runs FolioPrism or SignalPrism)

Ask the user before doing this. If they run their own FolioPrism and/or SignalPrism, replace `--demo` with a config file:

1. Copy `config.example.json` from the repo to a folder **outside** any git repo, for example `~/.prism-mcp/config.json`.
2. Set each app's `baseUrl` to where the user runs it (ask the user; do not guess a port). Only `127.0.0.1`, `localhost` or `[::1]` are accepted; the server refuses to start with any other host.
3. Change the args to `["-y", "@smnpm1/prism-mcp", "--config", "<absolute path to config.json>"]`. `--demo` and `--config` cannot be used together.

Leave `detail` at `percent` (the default: no dollar values of the user's holdings and no portfolio total). Do not set it to `full` unless the user asks and the client is a local model.

## Notes

- Read-only: the server only sends GET requests to loopback addresses.
- With a cloud AI client, tool results go to that provider; with a local model (e.g. LM Studio) nothing leaves the machine.
- More detail: README.md and docs/SETUP.md in https://github.com/SM4527/prism-mcp
