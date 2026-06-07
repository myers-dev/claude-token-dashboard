'use strict';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
let DATA = null;
let metric = 'totalTokens';
// 'all' or a model id — filters the heatmap only. Deep-linkable via ?model=…
let modelFilter = new URLSearchParams(location.search).get('model') || 'all';

// Daily buckets for the current heatmap model filter.
function currentDaily() {
  if (modelFilter === 'all') return DATA.daily || {};
  return (DATA.dailyByModel || {})[modelFilter] || {};
}

const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const fmtTok = (n) => {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return String(Math.round(n));
};
const fmtUsd = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function metricValue(bucket) {
  if (!bucket) return 0;
  return bucket[metric] || 0;
}
function metricLabel(v) {
  if (metric === 'cost') return fmtUsd(v);
  if (metric === 'messages') return fmtInt(v) + ' msgs';
  return fmtTok(v) + ' tokens';
}

function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Build a 53-week grid ending today (GitHub layout: columns = weeks, rows = Sun..Sat).
function buildGrid() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // End on the Saturday of the current week so the last column is full-height.
  const end = new Date(today);
  end.setDate(end.getDate() + (6 - end.getDay()));
  const start = new Date(end);
  start.setDate(start.getDate() - (53 * 7 - 1));

  const weeks = [];
  let cur = new Date(start);
  for (let w = 0; w < 53; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const key = ymd(cur);
      col.push({ date: new Date(cur), key, future: cur > today });
      cur.setDate(cur.getDate() + 1);
    }
    weeks.push(col);
  }
  return weeks;
}

function levelFor(value, max) {
  if (value <= 0 || max <= 0) return 0;
  const r = value / max;
  if (r > 0.66) return 4;
  if (r > 0.33) return 3;
  if (r > 0.10) return 2;
  return 1;
}

function renderHeatmap() {
  const weeks = buildGrid();
  const daily = currentDaily();

  // Max over the visible window for the current metric → color scaling.
  let max = 0;
  for (const col of weeks)
    for (const cell of col) {
      if (cell.future) continue;
      max = Math.max(max, metricValue(daily[cell.key]));
    }

  const heat = document.getElementById('heatmap');
  const months = document.getElementById('months');
  heat.innerHTML = '';
  months.innerHTML = '';

  weeks.forEach((col) => {
    // One fixed-width slot per column (same width as a heat cell) so the labels
    // stay aligned with the columns below; the label text overflows to the right.
    // A month is labelled on the week that CONTAINS its 1st — so the current
    // month appears on the current (right-most) week as soon as the 1st has
    // passed (e.g. early June shows "Jun" on today's column).
    const lbl = document.createElement('div');
    lbl.className = 'month-lbl';
    const first = col.find((c) => c.date.getDate() === 1);
    if (first) lbl.textContent = MONTHS[first.date.getMonth()];
    months.appendChild(lbl);

    const colEl = document.createElement('div');
    colEl.className = 'heat-col';
    col.forEach((cell) => {
      const div = document.createElement('div');
      if (cell.future) {
        div.className = 'heat-cell empty';
      } else {
        const v = metricValue(daily[cell.key]);
        div.className = 'heat-cell' + (v > 0 ? ' l' + levelFor(v, max) : '');
        div.dataset.key = cell.key;
        div.dataset.value = v;
      }
      colEl.appendChild(div);
    });
    heat.appendChild(colEl);
  });

  // Open scrolled to the most recent weeks (where the activity is).
  const scroller = document.querySelector('.heatmap-scroll');
  if (scroller) scroller.scrollLeft = scroller.scrollWidth;
}

// Tooltip
const tip = document.getElementById('tip');
function showTip(e) {
  const el = e.target;
  if (!el.classList || !el.classList.contains('heat-cell') || el.classList.contains('empty')) {
    tip.style.opacity = '0';
    return;
  }
  const key = el.dataset.key;
  const b = currentDaily()[key];
  const v = b ? metricValue(b) : 0;
  const date = new Date(key + 'T00:00:00');
  const human = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  tip.innerHTML = `<div class="d">${human}</div>` +
    (b
      ? `<b>${metricLabel(v)}</b> · ${fmtInt(b.messages)} msgs · ${fmtUsd(b.cost)}`
      : 'No activity');
  tip.style.opacity = '1';
  const pad = 14;
  let x = e.clientX + pad, y = e.clientY + pad;
  const r = tip.getBoundingClientRect();
  if (x + r.width > window.innerWidth) x = e.clientX - r.width - pad;
  if (y + r.height > window.innerHeight) y = e.clientY - r.height - pad;
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}

function renderCards() {
  const t = DATA.totals;
  const activeDays = Object.keys(DATA.daily).length;
  // Busiest day by tokens.
  let peak = { key: '—', v: 0 };
  for (const [k, b] of Object.entries(DATA.daily))
    if (b.totalTokens > peak.v) peak = { key: k, v: b.totalTokens };

  const cards = [
    { label: 'Total tokens', value: fmtTok(t.totalTokens), small: `${fmtInt(t.totalTokens)}` },
    { label: 'API-equiv. cost', value: fmtUsd(t.cost), small: "if billed per-token" },
    { label: 'Messages', value: fmtInt(t.messages), small: `${DATA.sessions} sessions` },
    { label: 'Active days', value: fmtInt(activeDays), small: span() },
    { label: 'Output tokens', value: fmtTok(t.output), small: `${fmtTok(t.input)} in` },
    { label: 'Cache reads', value: fmtTok(t.cacheRead), small: `${fmtTok(t.cacheCreate)} written` },
    { label: 'Busiest day', value: fmtTok(peak.v), small: peak.key },
  ];
  document.getElementById('cards').innerHTML = cards
    .map((c) => `<div class="card"><div class="label">${c.label}</div><div class="value">${c.value} <small>${c.small || ''}</small></div></div>`)
    .join('');

  function span() {
    if (!DATA.firstDay) return '';
    return `${DATA.firstDay} → ${DATA.lastDay}`;
  }
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// kind: 'project' | 'model' | null. When set, rows are clickable → drill-down.
function renderBars(containerId, obj, kind) {
  const entries = Object.entries(obj).sort((a, b) => b[1].totalTokens - a[1].totalTokens);
  const max = Math.max(1, ...entries.map(([, b]) => b.totalTokens));
  const html = entries
    .map(([name, b]) => {
      const pct = (b.totalTokens / max) * 100;
      const attrs = kind ? ` class="bar-row clickable" data-kind="${kind}" data-name="${esc(name)}" tabindex="0" role="button"` : ' class="bar-row"';
      return `<div${attrs}>
        <div class="name" title="${esc(name)}">${esc(name)}${kind ? ' <span class="chev">›</span>' : ''}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        <div class="num">${fmtTok(b.totalTokens)} · ${fmtUsd(b.cost)}</div>
      </div>`;
    })
    .join('');
  document.getElementById(containerId).innerHTML = html || '<div class="muted">No data</div>';
}

// ---- Drill-down modal ----
const overlay = document.getElementById('overlay');

function statChip(label, value) {
  return `<div class="chip"><span class="chip-label">${label}</span><span class="chip-value">${value}</span></div>`;
}

function openDrill(kind, name) {
  const breakdown = kind === 'project' ? DATA.byProjectModel[name] : DATA.byModelProject[name];
  const agg = (kind === 'project' ? DATA.byProject : DATA.byModel)[name];
  if (!breakdown || !agg) return;

  const childLabel = kind === 'project' ? 'model' : 'project';
  const entries = Object.entries(breakdown).sort((a, b) => b[1].totalTokens - a[1].totalTokens);
  const max = Math.max(1, ...entries.map(([, b]) => b.totalTokens));
  const totalTokens = agg.totalTokens || 1;

  document.getElementById('modal-title').innerHTML =
    `<span class="modal-kind">${kind}</span><span class="modal-name">${esc(name)}</span>`;

  document.getElementById('modal-stats').innerHTML =
    statChip('Tokens', fmtTok(agg.totalTokens)) +
    statChip('API-equiv cost', fmtUsd(agg.cost)) +
    statChip('Messages', fmtInt(agg.messages)) +
    statChip('Output', fmtTok(agg.output)) +
    statChip('Input', fmtTok(agg.input)) +
    statChip('Cache read', fmtTok(agg.cacheRead));

  document.getElementById('modal-body').innerHTML =
    `<div class="modal-sub">By ${childLabel}</div>` +
    entries
      .map(([cname, b]) => {
        const pct = (b.totalTokens / max) * 100;
        const share = ((b.totalTokens / totalTokens) * 100).toFixed(b.totalTokens / totalTokens >= 0.1 ? 0 : 1);
        return `<div class="bar-row drill">
          <div class="name" title="${esc(cname)}">${esc(cname)}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          <div class="num">${fmtTok(b.totalTokens)} · ${fmtUsd(b.cost)} <span class="share">${share}%</span></div>
        </div>`;
      })
      .join('');

  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
  history.replaceState(null, '', `#drill=${kind}:${encodeURIComponent(name)}`);
}

function closeDrill() {
  overlay.hidden = true;
  document.body.style.overflow = '';
  history.replaceState(null, '', location.pathname + location.search);
}

// Deep-link / shareable drill-down: #drill=project:NAME or #drill=model:NAME
function openFromHash() {
  const m = /^#drill=(project|model):(.+)$/.exec(location.hash);
  if (m && overlay.hidden) openDrill(m[1], decodeURIComponent(m[2]));
}

function setMetric(m) {
  metric = m;
  document.querySelectorAll('button.metric').forEach((b) =>
    b.classList.toggle('active', b.dataset.metric === m)
  );
  renderHeatmap();
}

// Rebuild the model dropdown (most-used first), keeping the current selection.
function populateModelSelect() {
  const sel = document.getElementById('model-select');
  const models = Object.entries(DATA.byModel || {})
    .sort((a, b) => b[1].totalTokens - a[1].totalTokens)
    .map(([m]) => m);
  if (modelFilter !== 'all' && !models.includes(modelFilter)) modelFilter = 'all';
  sel.innerHTML =
    '<option value="all">All models</option>' +
    models.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
  sel.value = modelFilter;
}

const REFRESH_MS = 60000;

async function load(silent) {
  let data;
  try {
    const res = await fetch('/api/usage', { cache: 'no-store' });
    data = await res.json();
    if (data.error) throw new Error(data.error);
  } catch (err) {
    if (!silent) {
      document.getElementById('subtitle').innerHTML =
        `<span class="error">Failed to read usage: ${err.message}</span>`;
    }
    return;
  }
  DATA = data;

  if (!DATA.firstDay) {
    document.getElementById('subtitle').textContent =
      'No Claude Code usage found in ' + DATA.projectsDir;
    return;
  }

  const updated = new Date(DATA.generatedAt).toLocaleTimeString();
  document.getElementById('subtitle').innerHTML =
    `<code>${esc(DATA.projectsDir)}</code> · updated ${updated} · auto-refreshes every ${REFRESH_MS / 1000}s`;
  document.getElementById('footer').innerHTML =
    `Cost is an estimate of pay-per-token API pricing — not what you pay on a subscription. ` +
    `History is persisted to <code>${esc(DATA.historyFile || 'data/history.json')}</code>, so it ` +
    `survives Claude Code's ~30-day transcript cleanup.`;

  renderCards();
  populateModelSelect();
  renderHeatmap();
  renderBars('projects', DATA.byProject, 'project');
  renderBars('models', DATA.byModel, 'model');

  if (!load._opened) { load._opened = true; openFromHash(); } // open deep-link once
}

// Metric toggle
document.querySelectorAll('button.metric').forEach((b) =>
  b.addEventListener('click', () => setMetric(b.dataset.metric))
);

// Model filter for the heatmap (native <select> → works as a touch picker on phones)
document.getElementById('model-select').addEventListener('change', (e) => {
  modelFilter = e.target.value;
  const u = new URL(location.href);
  if (modelFilter === 'all') u.searchParams.delete('model');
  else u.searchParams.set('model', modelFilter);
  history.replaceState(null, '', u);
  renderHeatmap();
});

// Heatmap tooltip (hover + tap)
const heatmapEl = document.getElementById('heatmap');
heatmapEl.addEventListener('mousemove', showTip);
heatmapEl.addEventListener('mouseleave', () => (tip.style.opacity = '0'));
heatmapEl.addEventListener('click', showTip);
document.addEventListener('click', (e) => {
  if (!(e.target.classList && e.target.classList.contains('heat-cell'))) tip.style.opacity = '0';
});

// Drill-down: clicking/tapping a project or model row opens the modal.
function bindDrill(containerId) {
  const el = document.getElementById(containerId);
  el.addEventListener('click', (e) => {
    const row = e.target.closest('.clickable');
    if (row) openDrill(row.dataset.kind, row.dataset.name);
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest('.clickable');
    if (row) { e.preventDefault(); openDrill(row.dataset.kind, row.dataset.name); }
  });
}
bindDrill('projects');
bindDrill('models');

// Modal close: button, click on backdrop, Escape.
document.getElementById('modal-close').addEventListener('click', closeDrill);
overlay.addEventListener('click', (e) => { if (e.target === overlay) closeDrill(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) closeDrill(); });

// Live auto-refresh (paused while the modal is open to avoid disrupting it).
setInterval(() => { if (overlay.hidden) load(true); }, REFRESH_MS);

load();
