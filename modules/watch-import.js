// modules/watch-import.js — EXPERIMENTAL: steps, sleep and weight from a Zepp
// (Amazfit) data export. A web app cannot read Health Connect: that API only
// exists for installed Android apps, so a file is the only route without a
// server. Parsing is by column name, not position, and never guesses.
const pad = n => String(n).padStart(2, '0');

export function parseCsv(text) {
  const rows = []; let f = '', r = [], q = false;
  const t = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { r.push(f); f = ''; }
    else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows.filter(x => x.some(y => y.trim()));
}
const day = v => { const m = String(v).trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null; return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]); };
const num = v => { const n = parseFloat(String(v).trim()); return isFinite(n) ? n : null; };

// → { days: { date: { steps?, sleepH?, weight? } }, kinds: [...] }
export function readWatchCsv(text) {
  const rows = parseCsv(text), out = { days: {}, kinds: [] };
  if (rows.length < 2) return out;
  const head = rows[0].map(h => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
  const col = (...names) => head.findIndex(h => names.includes(h));
  const cD = col('date', 'day', 'time', 'startdate'), cS = col('steps', 'stepcount', 'totalsteps'), cDeep = col('deepsleeptime', 'deepsleep', 'deepsleepminutes'),
    cLight = col('shallowsleeptime', 'lightsleeptime', 'lightsleep', 'shallowsleep'), cRem = col('remtime', 'remsleeptime', 'rem'), cW = col('weight', 'weightkg');
  if (cD < 0) return out;
  rows.slice(1).forEach(r => {
    const d = day(r[cD]); if (!d) return; const o = {};
    if (cS >= 0) { const s = num(r[cS]); if (s > 0 && s < 120000) o.steps = Math.round(s); }
    if (cDeep >= 0 && cLight >= 0) { const m = (num(r[cDeep]) || 0) + (num(r[cLight]) || 0) + (cRem >= 0 ? num(r[cRem]) || 0 : 0); if (m > 30 && m < 1200) o.sleepH = Math.round(m / 6) / 10; }
    if (cW >= 0) { const w = num(r[cW]); if (w >= 40 && w <= 250) o.weight = Math.round(w * 10) / 10; }
    if (Object.keys(o).length) out.days[d] = Object.assign(out.days[d] || {}, o);
  });
  const any = k => Object.values(out.days).some(x => k in x);
  out.kinds = [any('steps') && 'steps', any('sleepH') && 'sleep', any('weight') && 'weight'].filter(Boolean);
  return out;
}
// Fills gaps only: a number typed by hand is never overwritten.
export function mergeWatch(days, dayLogs, weights, todayS) {
  const logs = JSON.parse(JSON.stringify(dayLogs || {})), w = (weights || []).slice(), n = { steps: 0, sleep: 0, weight: 0 };
  Object.keys(days).sort().forEach(d => {
    if (d > todayS || d < '2020-01-01') return; const v = days[d], l = logs[d] || {};
    if (v.steps && !l.steps) { l.steps = v.steps; n.steps++; }
    if (v.sleepH && !l.sleepH) { l.sleepH = v.sleepH; n.sleep++; }
    if (v.weight && !w.some(x => x.date === d)) { w.push({ date: d, weight: v.weight, ts: Date.now() }); l.weight = v.weight; n.weight++; }
    if (Object.keys(l).length) logs[d] = l;
  });
  w.sort((a, b) => b.date.localeCompare(a.date));
  return { dayLogs: logs, weights: w, n };
}
export async function importWatchFiles(ev) {
  const files = [...(ev.target.files || [])]; ev.target.value = ''; if (!files.length) return;
  const days = {}; let bad = 0;
  for (const f of files) {
    if (f.size > 20e6 || /\.zip$/i.test(f.name)) { bad++; continue; }
    try { const r = readWatchCsv(await f.text()); if (!r.kinds.length) bad++; Object.entries(r.days).forEach(([d, o]) => { days[d] = Object.assign(days[d] || {}, o); }); } catch (e) { bad++; }
  }
  const m = mergeWatch(days, gs(SK.dayLogs), gs(SK.weights), todayStr());
  if (!(m.n.steps + m.n.sleep + m.n.weight)) { showAlert(bad ? 'Nothing usable found. Unzip the Zepp export first, then pick the ACTIVITY and SLEEP .csv files.' : 'Nothing new: those days already have numbers.'); return; }
  showConfirm('IMPORT FROM WATCH', m.n.steps + ' days of steps, ' + m.n.sleep + ' nights of sleep and ' + m.n.weight + ' weigh-ins. Only empty days are filled.', () => {
    ss(SK.dayLogs, m.dayLogs); ss(SK.weights, m.weights);
    syncCurrentKgFromLatestWeight(); recomputeAndApplyTDEE(); dispatch('WEIGHT_LOGGED'); dispatch('DAY_SAVED'); renderTodayChecklist();
  }, { yesLabel: 'IMPORT' });
}
