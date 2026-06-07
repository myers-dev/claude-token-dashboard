import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELDS } from './collect.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Persistent history lives alongside the project so it survives Claude Code's
// ~30-day transcript cleanup. Override with HISTORY_FILE if you want.
export const HISTORY_FILE =
  process.env.HISTORY_FILE || join(__dirname, '..', 'data', 'history.json');

// Stored shape matches the in-memory cube: { day: { project: { model: bucket } } }.
export function loadHistory() {
  try {
    const parsed = JSON.parse(readFileSync(HISTORY_FILE, 'utf8'));
    return parsed && parsed.cube ? parsed.cube : {};
  } catch {
    return {};
  }
}

export function saveHistory(cube) {
  mkdirSync(dirname(HISTORY_FILE), { recursive: true });
  const payload = JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), cube });
  const tmp = HISTORY_FILE + '.tmp';
  writeFileSync(tmp, payload); // write-then-rename = atomic, never a half-written file
  renameSync(tmp, HISTORY_FILE);
}

// Merge two cubes cell-by-cell, taking the per-field MAX.
//
// Why max: per-(day,project,model) usage is cumulative. While a transcript is on
// disk, the live value is >= the stored value, so max picks the fresh number.
// Once Claude Code prunes the transcript, live drops to 0 and max keeps the
// stored history. Past days never gain new sessions, so this never double-counts.
export function mergeMax(base, add) {
  const out = {};
  const days = new Set([...Object.keys(base), ...Object.keys(add)]);
  for (const day of days) {
    const bP = base[day] || {};
    const aP = add[day] || {};
    const projects = new Set([...Object.keys(bP), ...Object.keys(aP)]);
    out[day] = {};
    for (const proj of projects) {
      const bM = bP[proj] || {};
      const aM = aP[proj] || {};
      const models = new Set([...Object.keys(bM), ...Object.keys(aM)]);
      out[day][proj] = {};
      for (const model of models) {
        const b = bM[model] || {};
        const a = aM[model] || {};
        const cell = {};
        for (const f of FIELDS) cell[f] = Math.max(b[f] || 0, a[f] || 0);
        out[day][proj][model] = cell;
      }
    }
  }
  return out;
}
