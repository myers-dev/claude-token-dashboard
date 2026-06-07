# Claude Token Dashboard

A GitHub-style contribution heatmap of your **Claude Code** token usage — built for
**subscription users** (Pro / Max), who have no usage API to call.

![preview](docs/preview.png)

<img src="docs/preview-mobile.png" width="240" alt="mobile preview" />
<img src="docs/preview-drill.png" width="240" alt="project drill-down" />

## Why it reads local files instead of calling an API

Anthropic exposes usage programmatically **only** through the Admin API, which
requires an API (pay-per-token) account and an admin key. **Subscription usage is
not available through any public endpoint** — not the Admin API, not `/usage`, not
claude.ai.

But you don't need a server: Claude Code writes the exact `usage` block Claude
returns for **every request** to local transcripts at `~/.claude/projects/**/*.jsonl`.
That's authoritative per-response accounting (input / output / cache-create /
cache-read tokens, model, timestamp, project) — this tool just aggregates it. No
API key, no network, works entirely offline.

## Run it

```bash
# Web dashboard (heatmap + breakdowns) at http://localhost:4317
npm start

# One-shot terminal summary with an ASCII heatmap
npm run report
```

No dependencies to install — pure Node (≥18) standard library.

## Run it always (auto-start, survives reboot)

Install it as a macOS **LaunchAgent** — it starts at login, restarts if it crashes,
and comes back after every reboot:

```bash
# localhost only (private)
./scripts/install-service.sh

# OR reachable from your phone / other devices on the same Wi-Fi
HOST=0.0.0.0 ./scripts/install-service.sh
```

With `HOST=0.0.0.0` the installer prints your Mac's LAN URL (e.g.
`http://<your-mac-ip>:4317`) — open that on your phone. **Anyone on your network
can view it (no password)**; re-run with `HOST=127.0.0.1` to lock it back to
localhost.

```bash
# status / logs / removal
launchctl print gui/$(id -u)/com.claude.token-dashboard | grep state
tail -f ~/Library/Logs/com.claude.token-dashboard.log
./scripts/uninstall-service.sh
```

The page is **responsive** — cards, bars, and the heatmap reflow for phone screens,
and tapping a heatmap cell shows its detail.

### Options (env vars)

| Var | Default | Purpose |
|-----|---------|---------|
| `PORT` | `4317` | Web server port |
| `HOST` | `127.0.0.1` | Bind address. `0.0.0.0` = reachable on your LAN (phone) |
| `CLAUDE_PROJECTS_DIR` | `~/.claude/projects` | Where to read transcripts from |

## What you get

- **Contribution heatmap** — last 53 weeks, one cell per day, toggle between
  **tokens / cost / messages**, and **filter by model** via the dropdown (a native
  picker on phones). Hover (or tap) any cell for that day's detail. Deep-linkable:
  `…/?model=claude-opus-4-8`.
- **Summary cards** — total tokens, API-equivalent cost, messages, active days,
  input/output split, cache reads/writes, busiest day.
- **By model** — total tokens per model across everything.
- **By project** — total tokens per project.
- **Drill-down** — tap any model or project for a breakdown the other way
  (project → per-model, or model → per-project) with per-row share %, in a modal.
  Deep-linkable: `…/#drill=project:my-app` opens that breakdown directly.

## Updating & history

- **How often it updates:** the page **auto-refreshes every 60 s**, and the server
  re-reads your logs on every request — so it's effectively live. The header shows
  the last update time. (Auto-refresh pauses while a drill-down modal is open.)
- **Where history is stored:** in **`data/history.json`** next to this project.
  Claude Code deletes its transcripts after ~30 days, so the server captures a
  rolling snapshot — on every request **and** hourly in the background (even with no
  visitors) — and merges it cell-by-cell (per day × project × model), keeping the
  larger value. That means **history accumulates indefinitely** and survives the
  transcript cleanup, as long as the service runs at least once within the ~30-day
  window. The CLI report reads this file too (read-only).

## About the cost number

The "API-equivalent cost" estimates what your usage **would** cost on pay-per-token
billing (current Anthropic Messages API rates, including cache read/write
multipliers). As a subscription user **you don't pay this** — it's a gauge of the
value your plan delivers. Pricing lives in [`src/pricing.js`](src/pricing.js); edit
it if rates change.

## Layout

```
src/
  collect.js   scans + dedupes transcripts into a day×project×model cube
  store.js     persistent history (data/history.json) + merge logic
  pricing.js   model rate table + per-request cost estimate
  server.js    zero-dependency HTTP server (JSON API + static files)
  report.js    terminal report (npm run report)
public/
  index.html, app.js, styles.css   dashboard UI, heatmap, drill-down modal
data/
  history.json   accumulated usage history (created at runtime)
```
