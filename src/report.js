#!/usr/bin/env node
// Quick terminal summary + ASCII contribution heatmap. Run: npm run report
import { buildCube, deriveFromCube } from './collect.js';
import { loadHistory, mergeMax } from './store.js';

const fmtTok = (n) => {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return String(Math.round(n));
};
const usd = (n) => '$' + n.toFixed(2);
const C = { dim: '\x1b[2m', reset: '\x1b[0m', bold: '\x1b[1m', accent: '\x1b[36m' };
// 24-bit green ramp for the heatmap blocks.
const BLOCKS = ['\x1b[38;2;48;54;61m·', '\x1b[38;2;14;68;41m▪', '\x1b[38;2;0;109;50m▪', '\x1b[38;2;38;166;65m▪', '\x1b[38;2;57;211;83m▪'];

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Read-only: merge live logs with persisted history so the CLI shows full
// history too, but never writes (only the server owns the history file).
const live = buildCube();
const merged = mergeMax(loadHistory(), live.cube);
const data = { projectsDir: live.projectsDir, sessions: live.sessions, ...deriveFromCube(merged) };
if (!data.firstDay) {
  console.log(`No Claude Code usage found in ${data.projectsDir}`);
  process.exit(0);
}
const t = data.totals;

console.log(`\n${C.bold}Claude Token Dashboard${C.reset} ${C.dim}— ${data.projectsDir}${C.reset}\n`);
console.log(`  Total tokens     ${C.accent}${fmtTok(t.totalTokens)}${C.reset}  ${C.dim}(${t.totalTokens.toLocaleString()})${C.reset}`);
console.log(`  API-equiv cost   ${C.accent}${usd(t.cost)}${C.reset}  ${C.dim}if billed per-token${C.reset}`);
console.log(`  Messages         ${t.messages.toLocaleString()}  ${C.dim}across ${data.sessions} sessions${C.reset}`);
console.log(`  Input / Output   ${fmtTok(t.input)} / ${fmtTok(t.output)}`);
console.log(`  Cache rd / wr    ${fmtTok(t.cacheRead)} / ${fmtTok(t.cacheCreate)}`);
console.log(`  Span             ${data.firstDay} → ${data.lastDay}\n`);

// Heatmap: last 26 weeks (fits most terminals).
const today = new Date(); today.setHours(0, 0, 0, 0);
const end = new Date(today); end.setDate(end.getDate() + (6 - end.getDay()));
const WEEKS = 26;
const start = new Date(end); start.setDate(start.getDate() - (WEEKS * 7 - 1));
let max = 0;
for (const b of Object.values(data.daily)) max = Math.max(max, b.totalTokens);
const level = (v) => {
  if (v <= 0 || max <= 0) return 0;
  const r = v / max;
  return r > 0.66 ? 4 : r > 0.33 ? 3 : r > 0.1 ? 2 : 1;
};
const rows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const grid = Array.from({ length: 7 }, () => []);
let cur = new Date(start);
for (let w = 0; w < WEEKS; w++) {
  for (let d = 0; d < 7; d++) {
    const v = cur > today ? -1 : (data.daily[ymd(cur)]?.totalTokens || 0);
    grid[d].push(v);
    cur.setDate(cur.getDate() + 1);
  }
}
console.log(`  ${C.dim}Last ${WEEKS} weeks (tokens/day):${C.reset}`);
for (let d = 0; d < 7; d++) {
  if (d % 2 === 0) {
    let line = `  ${C.dim}${rows[d]}${C.reset} `;
    for (const v of grid[d]) line += v < 0 ? '  ' : BLOCKS[level(v)] + C.reset + ' ';
    console.log(line);
  } else {
    let line = `      `;
    for (const v of grid[d]) line += v < 0 ? '  ' : BLOCKS[level(v)] + C.reset + ' ';
    console.log(line);
  }
}
console.log(`  ${C.dim}less ${BLOCKS.map((b) => b + C.reset).join(' ')} more${C.reset}\n`);

function top(obj, n = 6) {
  return Object.entries(obj).sort((a, b) => b[1].totalTokens - a[1].totalTokens).slice(0, n);
}
console.log(`  ${C.bold}By model${C.reset}`);
for (const [name, b] of top(data.byModel))
  console.log(`    ${name.padEnd(22)} ${fmtTok(b.totalTokens).padStart(8)}  ${C.dim}${usd(b.cost)}${C.reset}`);
console.log(`\n  ${C.bold}Top projects${C.reset}`);
for (const [name, b] of top(data.byProject))
  console.log(`    ${name.padEnd(22)} ${fmtTok(b.totalTokens).padStart(8)}  ${C.dim}${usd(b.cost)}${C.reset}`);
console.log('');
