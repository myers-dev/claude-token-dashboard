#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCube, deriveFromCube } from './collect.js';
import { loadHistory, saveHistory, mergeMax, HISTORY_FILE } from './store.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 4317;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function serveStatic(res, file) {
  try {
    const body = readFileSync(join(PUBLIC, file));
    res.writeHead(200, {
      'content-type': MIME[extname(file)] || 'application/octet-stream',
      'cache-control': 'no-store', // always serve the current build (live dashboard)
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

// Read the live logs, merge into persisted history (keeping pruned days), and
// optionally write the merged history back. Returns the full dashboard payload.
function snapshot({ save } = { save: true }) {
  const live = buildCube();
  const merged = mergeMax(loadHistory(), live.cube);
  if (save) {
    try {
      saveHistory(merged);
    } catch (e) {
      console.error(`[${new Date().toISOString()}] could not write history: ${e.message}`);
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    projectsDir: live.projectsDir,
    sessions: live.sessions,
    historyFile: HISTORY_FILE,
    ...deriveFromCube(merged),
  };
}

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/api/usage') {
    try {
      const data = snapshot({ save: true });
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: String((err && err.message) || err) }));
    }
    return;
  }
  if (url.pathname === '/' || url.pathname === '/index.html') return serveStatic(res, 'index.html');
  if (url.pathname === '/app.js') return serveStatic(res, 'app.js');
  if (url.pathname === '/styles.css') return serveStatic(res, 'styles.css');
  res.writeHead(404).end('Not found');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use — is the dashboard already running?`);
    process.exit(0);
  }
  console.error('Server error:', err.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`[${new Date().toISOString()}] Claude Token Dashboard listening on http://${HOST}:${PORT}`);
  console.log(`Reading logs from ${process.env.CLAUDE_PROJECTS_DIR || '~/.claude/projects'}`);
  console.log(`History stored at ${HISTORY_FILE}`);
  // Capture history immediately, then hourly — so days are recorded even if the
  // page is never opened (before Claude Code prunes the transcript).
  try {
    snapshot({ save: true });
  } catch (e) {
    console.error('initial history capture failed:', e.message);
  }
  setInterval(() => {
    try {
      snapshot({ save: true });
      console.log(`[${new Date().toISOString()}] history snapshot captured`);
    } catch (e) {
      console.error('history snapshot failed:', e.message);
    }
  }, 60 * 60 * 1000).unref();
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    console.log(`[${new Date().toISOString()}] received ${sig}, shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
