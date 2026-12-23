// modules/day-core.js — one answer to "what applied on this date?"
// Every date-dependent read goes through here, so a past day is judged by the
// plan and target it was lived under, and a dated plan (FORGE) can change its
// calories, menu and session by date.
//
// settings.planLog = [{ from:'YYYY-MM-DD', plan, cal }] sorted ascending. It is
// maintained by saveSettings() (see recordPlanChange), never by hand.

const FIRST = '0000-01-01';
const okDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// Called by saveSettings with the settings already stored and the new ones.
export function recordPlanChange(old, s, today) {
  const nowPlan = s.plan || 'default', nowCal = s.calories || null;
  let log = Array.isArray(s.planLog) ? s.planLog.filter(e => e && (okDate(e.from) || e.from === FIRST) && e.plan) : [];
  // a dated plan switched on early does not claim the days before it starts
  const st = (PLANS[normalizePlanKey(nowPlan)] || {}).start, from = st && st > today ? st : today;
  log = log.filter(e => e.from <= today);
  if (!log.length) log = [{ from: FIRST, plan: (old && old.plan) || nowPlan, cal: old ? (old.calories || null) : nowCal }];
  const last = log[log.length - 1];
  if (last.plan !== nowPlan || last.cal !== nowCal) {
    if (last.from === from && log.length > 1) { last.plan = nowPlan; last.cal = nowCal; }
    else log.push({ from, plan: nowPlan, cal: nowCal });
    // collapse entries that ended up identical (switched back the same day)
    log = log.filter((e, i) => i === 0 || e.plan !== log[i - 1].plan || e.cal !== log[i - 1].cal);
  }
  s.planLog = log.slice(-200);
  return s;
}
function entryOn(ds) {
  const s = getSettings(), log = Array.isArray(s.planLog) ? s.planLog : [];
  let e = null;
  for (const x of log) if (x && x.from <= ds) e = x;
  return e || log[0] || { plan: s.plan, cal: s.calories };
}
export function planOnDate(ds) {
  if (ds >= todayStr()) return getActivePlan();
  return PLANS[normalizePlanKey(entryOn(ds).plan)] || getActivePlan();
}
export function dayChecklist(ds) {
  const p = planOnDate(ds), t = getDayType(ds);
  const raw = t === 'fast' ? (p.checklistFast || []) : p.checklistFor ? p.checklistFor(ds)
    : (t === 'light' && p.checklistLight) ? p.checklistLight : (p.checklistNormal || []);
  const sup = getSettings().supplementsEnabled !== false;
  return raw.filter(i => sup || i.group !== 'SUPPLEMENTS');
}
// Eating target for a date. A fast day is 0; use dayCeiling for display.
export function dayCalTarget(ds) { return getDayType(ds) === 'fast' ? 0 : dayCeiling(ds); }
export function dayCeiling(ds) {
  const p = planOnDate(ds), s = getSettings();
  if (p.calForDate) return p.calForDate(ds);
  if (getDayType(ds) === 'light') return Math.round((s.tdee || 2600) * getLightDayFraction(p));
  return (ds >= todayStr() ? s.calories : entryOn(ds).cal) || s.calories || 1500;
}
export function dayProteinTarget(ds) {
  const p = planOnDate(ds);
  return p.proteinFor && getDayType(ds) !== 'fast' ? p.proteinFor(ds) : computeMacros(ds).proteinG;
}

// Completion for any date. Water, calories, weight and sessions are derived when
// read, so nothing about a past day is ever rewritten.
export function getValidCheckCompletion(ds) {
  const p = planOnDate(ds), type = getDayType(ds), out = (done, total) => ({ done, total, pct: total > 0 ? Math.round(done / total * 100) : 0 });
  if (p.checklistFor && type !== 'fast') { const v = dayDone(ds); return out(v.done, v.total); }
  const log = getDayLog(ds), checks = log.checks || {}, items = dayChecklist(ds), dow = strToDate(ds).getDay();
  const auto = getAutoWorkoutIds(p), none = getCountableWorkoutRows(ds) === 0, ses = log.workoutSessions || {};
  let done = 0, total = 0;
  const add = ok => { total++; if (ok) done++; };
  items.forEach(it => {
    if (auto.includes(it.id)) {
      if (none) return;
      const k = WORKOUT_ITEM_SESSION[it.id] || 'evening', x = ses[k] || (k === 'morning' ? ses.evening : null);
      add(x && x.total > 0 ? x.done / x.total >= .8 : !!checks[it.id]);
    } else if (it.subItems && it.subItems.length) it.subItems.forEach(si => { if (!si.days || si.days.includes(dow)) add(!!checks[si.id]); });
    else if (it.type === 'water') add(log.water != null ? Number(log.water) >= it.waterTarget : !!checks[it.id]);
    else if (it.type === 'info') { const c = getDayCalories(ds); add(evalCalorieStatus(c.total, dayCeiling(ds), p.goalMode || 'cut', c.hasData).calPass); }
    else add(!!checks[it.id]);
  });
  if (!items.some(i => auto.includes(i.id)) && !none) {
    add(log.workoutTodayTotal > 0 ? (log.workoutTodayDone || 0) / log.workoutTodayTotal >= .8 : !!checks._workout);
  }
  return out(done, total);
}
// Boot: give back ticks that older versions moved to checksArchive when the day
// was judged by the wrong plan. Never removes anything.
export function healArchivedChecks() {
  const logs = gs(SK.dayLogs) || {}; let changed = false;
  Object.keys(logs).forEach(ds => {
    const l = logs[ds]; if (!l || !l.checksArchive || !okDate(ds)) return;
    const ids = new Set(); dayChecklist(ds).forEach(i => { ids.add(i.id); (i.subItems || []).forEach(x => ids.add(x.id)); });
    Object.keys(l.checksArchive).forEach(k => {
      if (!ids.has(k)) return; l.checks = l.checks || {};
      if (!(k in l.checks)) l.checks[k] = l.checksArchive[k];
      delete l.checksArchive[k]; changed = true;
    });
    if (!Object.keys(l.checksArchive).length) { delete l.checksArchive; changed = true; }
  });
  if (changed) ss(SK.dayLogs, logs);
}
const WORK = ['workoutChecks', 'workoutSessions', 'workoutTodayTotal', 'workoutTodayDone'];
// Switching plan part-way through a day: ids mean different things in each plan,
// so today's ticks are parked under the old plan and come back if you switch back.
export function swapTodayChecks(oldKey, newKey) {
  if (!oldKey || !newKey || oldKey === newKey) return;
  const ds = todayStr(), all = gs(SK.dayLogs) || {}, l = all[ds]; if (!l) return;
  const arch = l.checksArchive || {}, back = {};
  Object.keys(arch).forEach(k => { if (k.startsWith(newKey + ':')) { back[k.slice(newKey.length + 1)] = arch[k]; delete arch[k]; } });
  Object.keys(l.checks || {}).forEach(k => { arch[oldKey + ':' + k] = l.checks[k]; });
  l.checks = back; l.checksArchive = arch;
  // Workout ticks are per plan too: park them the same way.
  const parked = l.parked || {}, mine = {}, theirs = parked[newKey] || {};
  WORK.forEach(k => { if (k in l) mine[k] = l[k]; delete l[k]; });
  delete parked[newKey]; if (Object.keys(mine).length) parked[oldKey] = mine;
  Object.assign(l, theirs);
  if (Object.keys(parked).length) l.parked = parked; else delete l.parked;
  ss(SK.dayLogs, all);
}
// Drop the old plan's automatic fast/light marks from today on. Marks on
// weekdays the old plan did not schedule were made by hand, so they stay.
// Weekdays the new plan also uses stay marked.
export function clearPlanMarks(oldKey, from, everything, newKey) {
  const p = PLANS[normalizePlanKey(oldKey)] || {}, q = (newKey && PLANS[normalizePlanKey(newKey)]) || {};
  [[SK.fastDays, p.fastDaysDow, q.fastDaysDow], [SK.lightDays, p.lightDaysDow, q.lightDaysDow]].forEach(([k, old, now]) => {
    const dow = (old || []).filter(d => !(now || []).includes(d));
    const m = gs(k) || {}; let ch = false;
    Object.keys(m).forEach(d => { if (d >= from && (everything || dow.includes(strToDate(d).getDay()))) { delete m[d]; ch = true; } });
    if (ch) ss(k, m);
  });
}
// The one place a weigh-in is written. A dated entry replaces that date's entry.
export function saveWeight(ds, kg) {
  const w = (gs(SK.weights) || []).filter(x => x && x.date !== ds);
  w.push({ date: ds, weight: kg, ts: Date.now() });
  w.sort((a, b) => b.date.localeCompare(a.date));
  ss(SK.weights, w); saveDayLogField(ds, { weight: kg });
  renderWeights(); syncCurrentKgFromLatestWeight(); recomputeAndApplyTDEE(); dispatch('WEIGHT_LOGGED');
}

// ─── RESTORE SAFETY ──────────────────────────────────────────────────────────
// A backup is a file, so treat it as untrusted: keep only values of the right
// shape. Bad entries are dropped, never repaired by guessing.
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const n = (v, lo, hi) => { const x = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof x === 'number' && isFinite(x) && x >= lo && x <= hi ? x : undefined; };
const put = (o, k, v) => { if (v === undefined) delete o[k]; else o[k] = v; };
const text = v => typeof v === 'string' ? v : undefined;
const safeId = v => typeof v === 'string' && /^[\w:.\-]{1,120}$/.test(v);
const plain = v => typeof v === 'string' ? v.replace(/[<>"'`&]/g, '') : undefined;
export function sanitiseBackup(key, v) {
  const byDate = f => { const o = {}; if (isObj(v)) Object.keys(v).forEach(d => { if (!okDate(d)) return; const x = f(v[d]); if (x !== undefined) o[d] = x; }); return o; };
  switch (key) {
    case 'weights': {
      const seen = {}, t = todayStr();
      (Array.isArray(v) ? v : []).forEach(e => { if (isObj(e) && okDate(e.date) && e.date <= t && !seen[e.date]) { const w = n(e.weight, 20, 400); if (w !== undefined) seen[e.date] = { date: e.date, weight: w, ts: n(e.ts, 0, 1e14) || 0 }; } });
      return Object.values(seen).sort((a, b) => b.date.localeCompare(a.date));
    }
    case 'dayLogs': return byDate(l => {
      if (!isObj(l)) return undefined; const o = { ...l };
      if ('weight' in o) put(o, 'weight', n(o.weight, 20, 400)); if ('water' in o) put(o, 'water', n(o.water, 0, 20));
      if ('steps' in o) put(o, 'steps', n(o.steps, 0, 200000)); if ('sleepH' in o) put(o, 'sleepH', n(o.sleepH, 0, 24));
      if ('notes' in o) put(o, 'notes', text(o.notes)); if ('energy' in o) put(o, 'energy', plain(o.energy));
      ['workoutTodayTotal', 'workoutTodayDone'].forEach(k => { if (k in o) put(o, k, n(o[k], 0, 1000)); });
      ['checks', 'workoutChecks', 'checksArchive'].forEach(k => { if (!(k in o)) return; if (!isObj(o[k])) { delete o[k]; return; } const c = {}; Object.keys(o[k]).forEach(i => { if (safeId(i)) c[i] = !!o[k][i]; }); o[k] = c; });
      if ('workoutSessions' in o) { const c = {}; if (isObj(o.workoutSessions)) ['morning', 'evening', 'daily'].forEach(k => { const x = o.workoutSessions[k]; if (isObj(x)) c[k] = { total: n(x.total, 0, 500) || 0, done: n(x.done, 0, 500) || 0 }; }); o.workoutSessions = c; }
      if ('parked' in o) { const c = {}; if (isObj(o.parked)) Object.keys(o.parked).forEach(k => { if (safeId(k) && isObj(o.parked[k])) { const x = {}; WORK.forEach(w => { if (w in o.parked[k]) x[w] = o.parked[k][w]; }); c[k] = sanitiseBackup('dayLogs', { '2000-01-01': x })['2000-01-01']; } }); o.parked = c; }
      return o;
    });
    case 'foodLog': return byDate(l => {
      if (!Array.isArray(l)) return undefined;
      const a = l.filter(e => isObj(e) && typeof e.name === 'string').map((e, i) => { const o = { id: safeId(e.id) ? e.id : 'r' + i, name: e.name, calories: n(e.calories, 0, 20000) || 0, ts: n(e.ts, 0, 1e14) || 0 }; if (typeof e.notes === 'string') o.notes = e.notes; if (safeId(e.for)) o.for = e.for; ['protein', 'carbs', 'fat'].forEach(k => { const x = n(e[k], 0, 5000); if (x !== undefined) o[k] = x; }); return o; });
      return a.length ? a : undefined;
    });
    case 'foodLib': return (Array.isArray(v) ? v : []).filter(e => isObj(e) && typeof e.name === 'string').map(e => { const o = { name: e.name, lastCalories: n(e.lastCalories, 0, 20000) || 0, useCount: n(e.useCount, 0, 1e6) || 1 }; ['lastProtein', 'lastCarbs', 'lastFat'].forEach(k => { const x = n(e[k], 0, 5000); if (x !== undefined) o[k] = x; }); return o; });
    case 'fastDays': case 'lightDays': case 'fastDayUnsets': case 'lightDayUnsets': return byDate(x => x ? true : undefined);
    case 'fastSessions': return (Array.isArray(v) ? v : []).filter(x => isObj(x) && !isNaN(Date.parse(x.start)) && (!x.end || !isNaN(Date.parse(x.end)))).map(x => ({ ...x, id: safeId(x.id) ? x.id : 'fs_' + Date.parse(x.start), dates: (Array.isArray(x.dates) ? x.dates : []).filter(okDate), brokenBy: (Array.isArray(x.brokenBy) ? x.brokenBy : []).filter(safeId) }));
    case 'trainLog': return byDate(l => { if (!isObj(l)) return undefined; const o = {}; Object.keys(l).forEach(k => { const e = l[k]; if (safeId(k) && isObj(e) && Array.isArray(e.r)) o[k] = { r: e.r.slice(0, 20).map(x => n(x, 0, 1000) || 0), w: n(e.w, 0, 1000) ?? null, lv: Number.isInteger(e.lv) ? Math.max(0, Math.min(20, e.lv)) : 0 }; }); return Object.keys(o).length ? o : undefined; });
    case 'exLevels': return byDate(l => { if (!isObj(l)) return undefined; const o = {}; Object.keys(l).forEach(k => { const x = n(l[k], 0, 50); if (safeId(k) && x !== undefined) o[k] = x; }); return o; });
    case 'backupHistory': return (Array.isArray(v) ? v : []).filter(isObj).slice(0, 5).map(e => ({ ts: n(e.ts, 0, 1e14) || 0, filename: plain(e.filename) || 'backup.json' }));
    case 'schedule': {
      if (!isObj(v) || !okDate(v.startDate)) return null;
      const d = (Array.isArray(v.days) ? v.days : []).filter(okDate);
      return { ...v, days: d, totalDays: n(v.totalDays, 0, 5000) || d.length, planName: plain(v.planName) || 'PLAN', startWeight: n(v.startWeight, 20, 400) ?? null };
    }
    case 'settings': {
      if (!isObj(v)) return {}; const o = { ...v }, num = { calories: [0, 20000], tdee: [500, 10000], currentKg: [20, 400], targetKg: [20, 400], age: [5, 120], height: [80, 260], targetOffset: [-5000, 5000], tdeeCalibrationRatio: [.3, 3], calAdjust: [0, 1000], forgeStartKg: [20, 400] };
      Object.keys(num).forEach(k => { if (k in o && o[k] !== null) put(o, k, n(o[k], ...num[k])); });
      ['wakeTime', 'lastMealTime', 'eveningSessionTime', 'eatingWindowStart'].forEach(k => { if (o[k] && !/^\d{1,2}:\d{2}$/.test(o[k])) o[k] = null; });
      ['startDate', 'ramadanStart', 'eidDate', 'holdFrom', 'calAdjustFrom'].forEach(k => { if (o[k] && !okDate(o[k])) o[k] = null; });
      ['sex', 'risk', 'plan', 'activityLevel', 'tdeeSource'].forEach(k => { if (k in o) put(o, k, plain(String(o[k] ?? ''))); });
      if ('planLog' in o) o.planLog = (Array.isArray(o.planLog) ? o.planLog : []).filter(e => isObj(e) && (okDate(e.from) || e.from === FIRST) && safeId(e.plan)).map(e => ({ from: e.from, plan: e.plan, cal: n(e.cal, 0, 20000) ?? null })).sort((a, b) => a.from < b.from ? -1 : 1);
      ['calLog', 'holdLog'].forEach(k => { if (k in o) o[k] = (Array.isArray(o[k]) ? o[k] : []).filter(e => isObj(e) && okDate(e.from) && okDate(e.to)).slice(-50).map(e => ({ from: e.from, to: e.to })); });
      if (o.beforeForge) { const b = isObj(o.beforeForge) ? o.beforeForge : {}, dates = a => (Array.isArray(a) ? a : []).filter(okDate); const flat = isObj(b.s) ? { ...b.s } : null; if (flat) delete flat.beforeForge; o.beforeForge = flat ? { s: sanitiseBackup('settings', flat), schedule: sanitiseBackup('schedule', b.schedule), fast: dates(b.fast), light: dates(b.light) } : null; }
      if ('name' in o) put(o, 'name', text(o.name));
      return o;
    }
    default: return v;
  }
}
export const EMPTY = { weights: [], dayLogs: {}, fastDays: {}, lightDays: {}, fastDayUnsets: {}, lightDayUnsets: {}, fastWindows: {}, fastSessions: [], activityHistory: [], schedule: null, foodLog: {}, foodLib: [], exLevels: {}, exerciseCompletion: {}, exerciseLevelLocks: {}, progressionEvents: [], trainLog: {} };
