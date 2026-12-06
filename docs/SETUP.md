# Setup and configuration

[← Back to README](../README.md)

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

From npm, nothing to install: `npx -y @smnpm1/prism-mcp --demo` (bundled sample data; try `prism_ticker_overview` with `AAPL` for look-through exposure across funds and with `ACMR` for insider buys, cluster and valuation) or `npx -y @smnpm1/prism-mcp --config <abs path>`.

From source:

```sh
npm install
npm run build
node dist/index.js
```

Try it by hand with `npx @modelcontextprotocol/inspector node dist/index.js`. For the command-line mode, put the server command after `--` so the Inspector does not take `--config` for itself: `npx @modelcontextprotocol/inspector --cli --method tools/call --tool-name prism_status -- node dist/index.js --config <path>`.

## Configure

Pass a JSON file shaped like [config.example.json](../config.example.json) with `--config <path>` or the `PRISM_MCP_CONFIG` environment variable. If both are set, `--config` wins. Use an absolute path: clients do not control the working directory. The server reads no config file on its own; without either it uses the defaults below. A missing or invalid config file stops the server; it never falls back to defaults.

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
3. Create your config outside the repo (see Configure). For a source build also run `npm run build`.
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

## Troubleshooting

- Ask the assistant to call `prism_status` first. It shows the stack, detail level, enabled tools and whether each app is reachable.
- Confirm FolioPrism (`127.0.0.1:8420` for the sample stack) and SignalPrism (`127.0.0.1:8500`) are running and listening on loopback.
- Apps in Docker Engine inside WSL2, server and client on Windows: Windows reaches the apps' `127.0.0.1` ports through WSL's localhost forwarding. If a port is unreachable from Windows after sleep or restart, set `networkingMode=mirrored` under `[wsl2]` in `%USERPROFILE%\.wslconfig` and run `wsl --shutdown`.
- Windows, `npx` says `'prism-mcp' is not recognized`: delete `%LOCALAPPDATA%\npm-cache\_npx` and run again. It is a leftover half-installed copy from an interrupted first run.
- Check `~/.prism-mcp/logs/calls.jsonl` (or your `logDir`) to see which tools were called, with what arguments, and whether they succeeded.
- Small local models occasionally pick the wrong tool. Naming the source helps: "show the SignalPrism valuation for FMN" rather than "show valuation for FMN", or "show my portfolio valuation" for the FolioPrism view.
