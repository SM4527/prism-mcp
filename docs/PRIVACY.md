# Privacy

[← Back to README](../README.md)

**Where results go.** Whatever a tool returns goes into the AI model's conversation. With a local model (LM Studio) nothing leaves your machine. With a cloud app such as Claude Desktop, results go to that provider.

Small local models can add details that aren't in the tool's answer. Expand the tool result in your chat app to see exactly what came back.

**Detail levels.**

| Level | Tools return | Use with |
|---|---|---|
| `percent` (default) | Percentages, tickers and names. No dollar values of your holdings, no portfolio total. SignalPrism still shows public insider purchase amounts from SEC filings | Any client |
| `full` | Adds dollar values (`valueUsd`, the yearly fee in `folioprism_prism_view`) and the portfolio total (`totalUsd` in `folioprism_summary`) | Local models only |

**Sample vs. personal stack.** The sample stack (FolioPrism `:8420`, SignalPrism `:8500`) is the built-in default and needs no config file. A personal stack runs on ports of your own choice and needs an external config file; set `detail: "full"` only there.

The server refuses any base URL that is not `127.0.0.1`, `localhost` or `[::1]`, and only sends GET requests.

`npm run privacy-scan` runs on pre-push (`.githooks/pre-push`) and blocks local config, env files and logs. `npm install` activates the hook through the `prepare` script; if you skipped it, run `git config core.hooksPath .githooks` once.
