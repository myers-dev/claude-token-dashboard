// API-equivalent pricing, USD per 1,000,000 tokens.
// Source: Anthropic public pricing for the Messages API. These are used only to
// estimate what your usage WOULD have cost on pay-per-token billing — as a
// subscription user you don't actually pay this. It's a "value of my plan" gauge.
//
// Cache multipliers (relative to the model's input rate):
//   - cache read:           0.1x
//   - cache write (5m TTL):  1.25x
//   - cache write (1h TTL):  2.0x
const PRICING = {
  // Opus 4.5+ : $5 / $25
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-opus-4-7': { input: 5, output: 25 },
  'claude-opus-4-6': { input: 5, output: 25 },
  'claude-opus-4-5': { input: 5, output: 25 },
  // Older Opus : $15 / $75
  'claude-opus-4-1': { input: 15, output: 75 },
  'claude-opus-4-0': { input: 15, output: 75 },
  'claude-opus-4': { input: 15, output: 75 },
  'claude-3-opus': { input: 15, output: 75 },
  // Sonnet : $3 / $15
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-sonnet-4-5': { input: 3, output: 15 },
  'claude-sonnet-4-0': { input: 3, output: 15 },
  'claude-sonnet-4': { input: 3, output: 15 },
  'claude-3-7-sonnet': { input: 3, output: 15 },
  'claude-3-5-sonnet': { input: 3, output: 15 },
  // Haiku
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-3-5-haiku': { input: 0.8, output: 4 },
  'claude-3-haiku': { input: 0.25, output: 1.25 },
};

const FALLBACK = { input: 5, output: 25 }; // assume Opus-class if unknown

// Longest-prefix match so dated/suffixed IDs (e.g. claude-opus-4-8-20260101) resolve.
export function rateFor(model) {
  if (!model) return FALLBACK;
  const m = String(model).toLowerCase();
  let best = null;
  for (const key of Object.keys(PRICING)) {
    if (m.startsWith(key) && (!best || key.length > best.length)) best = key;
  }
  return best ? PRICING[best] : FALLBACK;
}

const PER_TOKEN = 1 / 1_000_000;

// Estimate USD for one usage block.
export function costOf(usage, model) {
  const rate = rateFor(model);
  const inTok = usage.input_tokens || 0;
  const outTok = usage.output_tokens || 0;
  const cacheRead = usage.cache_read_input_tokens || 0;

  // Split cache writes by TTL when the breakdown is present; otherwise treat the
  // whole cache_creation_input_tokens as 5m (the common case).
  const cc = usage.cache_creation || {};
  const write5m = cc.ephemeral_5m_input_tokens ?? null;
  const write1h = cc.ephemeral_1h_input_tokens ?? null;
  let cost = 0;
  cost += inTok * rate.input * PER_TOKEN;
  cost += outTok * rate.output * PER_TOKEN;
  cost += cacheRead * rate.input * 0.1 * PER_TOKEN;

  if (write5m !== null || write1h !== null) {
    cost += (write5m || 0) * rate.input * 1.25 * PER_TOKEN;
    cost += (write1h || 0) * rate.input * 2.0 * PER_TOKEN;
  } else {
    const cacheWrite = usage.cache_creation_input_tokens || 0;
    cost += cacheWrite * rate.input * 1.25 * PER_TOKEN;
  }
  return cost;
}
