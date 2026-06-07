import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { costOf } from './pricing.js';

export const PROJECTS_DIR =
  process.env.CLAUDE_PROJECTS_DIR || join(homedir(), '.claude', 'projects');

export const FIELDS = ['messages', 'input', 'output', 'cacheCreate', 'cacheRead', 'totalTokens', 'cost'];

export function emptyBucket() {
  return { messages: 0, input: 0, output: 0, cacheCreate: 0, cacheRead: 0, totalTokens: 0, cost: 0 };
}

// Sum `from` into `into` (used to roll the cube up into aggregates).
export function addBucket(into, from) {
  for (const f of FIELDS) into[f] += from[f] || 0;
  return into;
}

function bucketFromUsage(usage, cost) {
  const input = usage.input_tokens || 0;
  const output = usage.output_tokens || 0;
  const cc = usage.cache_creation_input_tokens || 0;
  const cr = usage.cache_read_input_tokens || 0;
  return {
    messages: 1,
    input,
    output,
    cacheCreate: cc,
    cacheRead: cr,
    totalTokens: input + output + cc + cr,
    cost,
  };
}

function findJsonl(dir) {
  let out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out = out.concat(findJsonl(full));
    else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(full);
  }
  return out;
}

function localDay(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function projectName(rec, encodedDir) {
  const cwd = rec.cwd;
  if (cwd && typeof cwd === 'string') return cwd.split('/').filter(Boolean).pop() || cwd;
  if (encodedDir) return encodedDir.replace(/^-/, '').split('-').pop();
  return 'unknown';
}

// Read all transcripts into a cube: cube[day][project][model] = bucket.
// This granular shape powers every aggregate and the project→model drill-down.
export function buildCube() {
  const files = findJsonl(PROJECTS_DIR);
  const cube = {};
  const seen = new Set();

  for (const file of files) {
    const rel = file.slice(PROJECTS_DIR.length + 1);
    const encodedDir = rel.split('/')[0];
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let rec;
      try {
        rec = JSON.parse(line);
      } catch {
        continue;
      }
      if (rec.type !== 'assistant') continue;
      const msg = rec.message;
      const usage = msg && msg.usage;
      if (!usage) continue;
      const model = msg.model || '';
      if (!model.startsWith('claude')) continue;

      const key = `${msg.id || ''}:${rec.requestId || ''}`;
      if (key !== ':' && seen.has(key)) continue;
      if (key !== ':') seen.add(key);

      const day = localDay(rec.timestamp);
      if (!day) continue;
      const proj = projectName(rec, encodedDir);
      const b = bucketFromUsage(usage, costOf(usage, model));

      const byProj = (cube[day] ||= {});
      const byModel = (byProj[proj] ||= {});
      addBucket((byModel[model] ||= emptyBucket()), b);
    }
  }
  return { cube, sessions: files.length, projectsDir: PROJECTS_DIR };
}

// Roll a cube up into the aggregates the dashboard renders.
export function deriveFromCube(cube) {
  const daily = {};
  const byModel = {};
  const byProject = {};
  const byProjectModel = {}; // project → model → bucket (drill-down)
  const byModelProject = {}; // model → project → bucket (reverse drill-down)
  const dailyByModel = {};   // model → day → bucket (heatmap model filter)
  const totals = emptyBucket();
  let firstDay = null;
  let lastDay = null;

  for (const day of Object.keys(cube)) {
    for (const proj of Object.keys(cube[day])) {
      for (const model of Object.keys(cube[day][proj])) {
        const b = cube[day][proj][model];
        addBucket((daily[day] ||= emptyBucket()), b);
        addBucket((byModel[model] ||= emptyBucket()), b);
        addBucket((byProject[proj] ||= emptyBucket()), b);
        addBucket(((byProjectModel[proj] ||= {})[model] ||= emptyBucket()), b);
        addBucket(((byModelProject[model] ||= {})[proj] ||= emptyBucket()), b);
        addBucket(((dailyByModel[model] ||= {})[day] ||= emptyBucket()), b);
        addBucket(totals, b);
      }
    }
    if (!firstDay || day < firstDay) firstDay = day;
    if (!lastDay || day > lastDay) lastDay = day;
  }

  return { daily, byModel, byProject, byProjectModel, byModelProject, dailyByModel, totals, firstDay, lastDay };
}

// Convenience: live snapshot straight from the logs (no persistence).
export function collect() {
  const { cube, sessions, projectsDir } = buildCube();
  return {
    generatedAt: new Date().toISOString(),
    projectsDir,
    sessions,
    ...deriveFromCube(cube),
  };
}
