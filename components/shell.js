// components/shell.js — navigation, quick tiles, plan roadmap, check-in.
// The rule for this file: show what is touched every day, fold away the rest.

const GROUPS = { today: ['today'], train: ['workouts'], progress: ['track', 'months'], plan: ['plan', 'nutrition', 'rules'] };
const SEG = { track: 'Weight', months: 'Calendar', plan: 'Roadmap', nutrition: 'Food', rules: 'Rules' };
const groupOf = id => Object.keys(GROUPS).find(g => GROUPS[g].includes(id)) || 'today';
const lastIn = { progress: 'track', plan: null };

export function goGroup(g) {
  const dated = !!getActivePlan().dated;
  const id = g === 'plan' ? (lastIn.plan || (dated ? 'plan' : 'nutrition')) : g === 'progress' ? lastIn.progress : GROUPS[g][0];
  goTab(id);
}
export function goTab(id) { switchTab(id); window.scrollTo(0, 0); }
// Called by switchTab after a section is shown.
export function shellSync(id) {
  const g = groupOf(id); if (g in lastIn) lastIn[g] = id;
  document.body.style.setProperty('--n', Object.keys(GROUPS).indexOf(g)); fxPage(id);
  document.querySelectorAll('.nav-b').forEach(b => { const on = b.dataset.g === g; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  const seg = document.getElementById('segBar');
  // same group: keep the buttons so the highlight fades across instead of jumping
  if (seg && seg.dataset.g === g && seg.children.length) [...seg.children].forEach((b, i) => b.classList.toggle('on', GROUPS[g][i] === id));
  else if (seg) { seg.dataset.g = g; seg.innerHTML = GROUPS[g].length > 1 ? GROUPS[g].map(x => '<button class="' + (x === id ? 'on' : '') + '" onclick="goTab(\'' + x + '\')">' + SEG[x] + '</button>').join('') : ''; }
  if (id === 'plan') renderRoadmap();
  if (id === 'track') { renderCheckIn(); renderWeightChart(); }
}

// ─── HEADER + QUICK TILES ────────────────────────────────────────────────────
const n1 = x => Math.round(x * 10) / 10;
export function renderQuick() {
  const ds = todayStr(), plan = getActivePlan(), log = getDayLog(ds), pill = document.getElementById('phasePill');
  if (pill) {
    if (plan.dated) { const ph = plan.phaseFor(ds), d = plan.dayOf(ds); pill.textContent = ph.name + (d.n >= 1 && d.n <= d.total ? ' · ' + d.n + '/' + d.total : ''); pill.style.color = ph.color; pill.style.borderColor = ph.color; fxVibe(ph.color); }
    else { pill.textContent = plan.badge || plan.name; pill.style.color = ''; pill.style.borderColor = ''; fxVibe(''); }
  }
  const box = document.getElementById('quickTiles'); if (!box) return;
  const m = getDayMacros(ds), cal = dayCalTarget(ds), prot = dayProteinTarget(ds), fast = getDayType(ds) === 'fast';
  const wT = (dayChecklist(ds).find(i => i.type === 'water') || {}).waterTarget || 2.5, w = Number(log.water) || 0;
  const wt = (gs(SK.weights) || []).find(x => x.date === ds);
  const tile = (cls, lab, val, sub, pct, act, extra) => '<div class="qt ' + cls + '"><button class="qt-m" onclick="' + act + '"><span class="qt-l">' + lab + '</span><span class="qt-v">' + val + '</span><span class="qt-s">' + sub + '</span>' + (pct == null ? '' : '<span class="qt-bar"><i style="width:' + Math.max(0, Math.min(100, Math.round(pct * 100))) + '%"></i></span>') + '</button>' + (extra || '') + '</div>';
  const over = m.calories > cal * 1.03 && plan.goalMode !== 'bulk';
  box.innerHTML = tile('wide' + (over ? ' over' : ''), 'FOOD', m.calories + '<em>/ ' + (fast ? 0 : cal) + '</em>', fast ? 'fast day' : Math.round(m.protein) + 'g of ' + prot + 'g' + (plan.dated ? '+' : '') + ' protein', fast ? null : m.calories / cal, 'openFoodModal()')
    + tile('wide' + (w >= wT ? ' ok' : ''), 'WATER', n1(w) + '<em>/ ' + wT + 'L</em>', 'tap for +500ml', w / wT, 'addWater(.5)', w > 0 ? '<button class="qt-x" aria-label="Remove 250ml" onclick="addWater(-.25)">−</button>' : '')
    + tile(wt ? 'ok' : '', 'WEIGHT', wt ? wt.weight : '–', wt ? 'kg today' : 'tap to log', null, "quickEdit('weight')")
    + tile(log.sleepH ? 'ok' : '', 'SLEEP', log.sleepH ? n1(log.sleepH) + 'h' : '–', log.sleepH ? 'last night' : 'tap to log', null, "quickEdit('sleep')")
    + tile(log.steps ? 'ok' : '', 'STEPS', log.steps ? (log.steps >= 1000 ? n1(log.steps / 1000) + 'k' : log.steps) : '–', log.steps ? 'today' : 'tap to log', null, "quickEdit('steps')");
  fxTiles(box);
}
const Q = {
  weight: { t: 'Weight this morning', u: 'kg', step: .1, min: 40, max: 250, get: () => { const w = gs(SK.weights) || []; const d = w.find(x => x.date === todayStr()); return d ? d.weight : (getLatestWeight() || ''); } },
  sleep: { t: 'Sleep last night', u: 'hours', step: .5, min: 0, max: 16, get: () => getDayLog(todayStr()).sleepH || 6 },
  steps: { t: 'Steps today', u: 'steps', step: 500, min: 0, max: 80000, get: () => getDayLog(todayStr()).steps || 5000 }
};
let _q = null;
export function quickEdit(kind) {
  _q = kind; const c = Q[kind], el = document.getElementById('quickSheet');
  document.getElementById('qsTitle').textContent = c.t; document.getElementById('qsUnit').textContent = c.u;
  const i = document.getElementById('qsInput'); i.value = c.get(); i.min = c.min; i.max = c.max; i.step = c.step; i.classList.remove('bad');
  el.classList.add('active'); setTimeout(() => { i.focus(); i.select(); }, 60);
}
export function quickStep(d) { const c = Q[_q], i = document.getElementById('qsInput'); i.value = Math.max(c.min, Math.min(c.max, Math.round(((parseFloat(i.value) || 0) + d * c.step) * 100) / 100)); }
export function quickClose() { document.getElementById('quickSheet').classList.remove('active'); }
export function quickSave() {
  const c = Q[_q], i = document.getElementById('qsInput'), v = parseFloat(String(i.value).replace(',', '.'));
  if (isNaN(v) || v < c.min || v > c.max) { i.classList.add('bad'); return; }
  if (_q === 'weight') saveWeight(todayStr(), Math.round(v * 100) / 100);
  else { saveDayLogField(todayStr(), _q === 'sleep' ? { sleepH: v } : { steps: Math.round(v) }); dispatch('DAY_SAVED'); }
  quickClose(); renderTodayChecklist();
}

// ─── PLAN START ──────────────────────────────────────────────────────────────
// First weight logged from day 1 on; until then the latest one known.
export function planStartKg(plan) {
  const w = (gs(SK.weights) || []).filter(x => x && x.date >= plan.start && x.weight > 0).sort((a, b) => a.date < b.date ? -1 : 1);
  return w.length ? w[0].weight : (getSettings().forgeStartKg || getLatestWeight() || null);
}
export function startForge() {
  const f = PLANS.forge;
  showConfirm('START FORGE', 'This switches your plan and replaces the current schedule with ' + f.start.slice(8) + ' Dec → 31 Mar. Everything you have logged stays exactly as it is, and old days keep being judged by your old plan. A backup downloads first.', () => {
    try { backupData(); } catch (e) { console.warn('[forge] backup failed', e); }
    applyForge();
    showAlert('FORGE is on. Open TODAY each morning and tap what you have done. The rest changes by itself.');
    goTab('today');
  }, { yesLabel: 'START' });
}
export function applyForge() {
  const f = PLANS.forge, s = getSettings(), td = todayStr();
  const oldKey = s.plan || 'default';
  // Kept so that going back to the old plan really goes back.
  if (oldKey !== 'forge') {
    const keep = {}; BACK.forEach(k => { keep[k] = s[k] ?? null; });
    const ahead = k => Object.keys(gs(k) || {}).filter(d => d >= td);
    s.beforeForge = { s: { ...keep, plan: oldKey }, schedule: gs(SK.schedule), fast: ahead(SK.fastDays), light: ahead(SK.lightDays) };
  }
  Object.assign(s, { plan: 'forge', startDate: f.start, forgeStartKg: getLatestWeight() || null, calories: 1300, tdeeSource: 'formula', tdeeCalibrationRatio: null, tdeeManualOverride: false,
    linkedOffsetMode: false, activityByDayType: null, wakeTime: null, lastMealTime: null, eatingWindowStart: null, eveningSessionTime: null, engineEnabled: false, calAdjust: 0, calAdjustFrom: null, holdFrom: null, calLog: [], holdLog: [], supplementsEnabled: true });
  saveSettings(s);
  // Old plan's future fast/protein days would fight the new calendar.
  clearPlanMarks(oldKey, td, true); if (td >= f.start) swapTodayChecks(oldKey, 'forge');
  if (typeof endActiveFastQuietly === 'function') endActiveFastQuietly();
  const days = []; for (let d = strToDate(f.start), e = strToDate(f.end); d <= e; d.setDate(d.getDate() + 1)) days.push(dateToStr(d));
  ss(SK.schedule, { days, startDate: f.start, totalDays: days.length, planName: f.name, startWeight: getLatestWeight() || null, scheduleMode: 'dated' });
  applyPlanUI('forge'); recomputeAndApplyTDEE();
  dispatch('PLAN_CHANGED'); dispatch('SCHEDULE_SET'); dispatch('FAST_DAY_TOGGLED');
}

const BACK = ['calories', 'activityLevel', 'startDate', 'tdeeSource', 'tdeeCalibrationRatio', 'tdeeManualOverride', 'linkedOffsetMode', 'activityByDayType', 'wakeTime', 'lastMealTime', 'eatingWindowStart', 'eveningSessionTime', 'engineEnabled', 'supplementsEnabled'];
// Leaving FORGE. Same plan as before: everything returns, including its upcoming
// days. Another plan: the old calorie number, starting today.
export function leaveForge(newKey) {
  const s = getSettings(), b = s.beforeForge, td = todayStr(); if (!b || !b.s) { s.startDate = td; saveSettings(s); return; }
  const same = normalizePlanKey(b.s.plan) === newKey;
  if (same) { BACK.forEach(k => { if (k in b.s) s[k] = b.s[k]; }); } else { s.startDate = td; if (b.s.calories) s.calories = b.s.calories; s.linkedOffsetMode = !!b.s.linkedOffsetMode; }
  s.beforeForge = null; saveSettings(s);
  if (!same) return;
  [[SK.fastDays, b.fast], [SK.lightDays, b.light]].forEach(([k, l]) => { const m = gs(k) || {}; (l || []).forEach(d => { if (d >= td) m[d] = true; }); ss(k, m); });
  if (b.schedule) { ss(SK.schedule, b.schedule); dispatch('SCHEDULE_SET'); }
}

// ─── ROADMAP ─────────────────────────────────────────────────────────────────
const sd = ds => strToDate(ds).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export function setKeyDate(which, v) {
  const s = getSettings(), prev = s[which]; s[which] = v || null; saveSettings(s);
  const k = PLANS.forge.keyDates(), got = which === 'ramadanStart' ? k.ram : k.eid;
  if (v && got !== v) { s[which] = prev || null; saveSettings(s); showAlert('That date is more than 3 days from the forecast, so nothing was changed. Check the month and year.'); }
  dispatch('PLAN_CHANGED'); renderRoadmap();
}
export function startHold() {
  showConfirm('START THE HOLD NOW', 'Calories step up to about 1,700, then 2,000, then 2,300 from today, and stay there. Do this if you have reached your weight early.', () => { const s = getSettings(); s.holdFrom = todayStr(); saveSettings(s); dispatch('PLAN_CHANGED'); goTab('today'); }, { yesLabel: 'START HOLD' });
}
// Past days keep what applied then: a switch that is turned off becomes a closed date range.
function closeRange(s, key, from) {
  const y = strToDate(todayStr()); y.setDate(y.getDate() - 1); const to = dateToStr(y);
  if (from && from <= to) s[key] = (s[key] || []).concat({ from, to }).slice(-50);
}
export function undoHold() { const s = getSettings(); closeRange(s, 'holdLog', s.holdFrom); s.holdFrom = null; saveSettings(s); dispatch('PLAN_CHANGED'); goTab('plan'); }
export function renderRoadmap() {
  const box = document.getElementById('roadmap'); if (!box) return;
  const plan = getActivePlan(), td = todayStr(), f = PLANS.forge;
  if (!plan.dated) {
    box.innerHTML = '<div class="fg-card"><div class="fg-card-t">NEW PLAN READY</div><h3 class="fg-h">FORGE</h3><p>' + f.subtitle + '</p><button class="tl-go" onclick="startForge()">START FORGE</button></div><div class="fg-card"><p>You are on <b>' + esc(plan.name) + '</b>. Its workouts, food and rules are in the other tabs.</p></div>';
    return;
  }
  const kg = planStartKg(plan), s = getSettings(), list = plan.phases(), k = plan.keyDates();
  let h = '';
  if (td > plan.end) { const w0 = planStartKg(plan), w1 = getLatestWeight(); h += '<div class="fg-card" style="border-left:3px solid var(--accent)"><div class="fg-card-t">FINISHED</div><h3 class="fg-h">' + (w0 && w1 ? w0 + ' → ' + w1 + 'kg' : 'Block done') + '</h3><p>Keep eating and training like the last week of the hold until you pick the next plan in Settings.</p></div>'; }
  list.forEach(p => {
    const now = td >= p.from && td <= p.to, past = td > p.to, ex = kg ? plan.expectedWeight(p.to, kg) : null;
    const lo = plan.calForDate(p.from), hi = plan.calForDate(p.to), c = p.id === 'hold' ? lo + ' → ' + hi : String(p.id === 'eid' ? lo : Math.max(lo, hi));
    h += '<div class="rm' + (now ? ' now' : past ? ' past' : '') + '" style="--c:' + p.color + '"><div class="rm-d">' + sd(p.from) + ' – ' + sd(p.to) + (now ? '<b>YOU ARE HERE</b>' : '') + '</div><div class="rm-n">' + p.name + '</div><p>' + p.note + '</p><div class="rm-k"><span>' + c + ' cal' + (['unrust', 'build', 'hard', 'final'].includes(p.id) ? ' · Wed ~600' : '') + '</span>' + (ex ? '<span>ends ~' + ex.low + (ex.high !== ex.low ? '–' + ex.high : '') + 'kg</span>' : '') + '</div></div>';
  });
  h += '<div class="fg-card"><div class="fg-card-t">RAMADAN AND EID DATES</div><p>Forecast dates. If the moon moves them, change them here and everything follows.</p><div class="rm-dates"><label>First fasting day<input type="date" value="' + k.ram + '" onchange="setKeyDate(\'ramadanStart\',this.value)"></label><label>Eid<input type="date" value="' + k.eid + '" onchange="setKeyDate(\'eidDate\',this.value)"></label></div></div>';
  if (s.holdFrom || td < '2027-03-22') h += '<div class="fg-card"><div class="fg-card-t">REACHED YOUR WEIGHT EARLY?</div><p>' + (s.holdFrom ? 'Hold started ' + sd(s.holdFrom) + '.' : 'Start eating up to maintenance now instead of on 22 March.') + '</p>' + (s.holdFrom ? '<button class="tl-alt" onclick="undoHold()">undo</button>' : '<button class="tl-alt" onclick="startHold()">start the hold now</button>') + '</div>';
  box.innerHTML = h;
}

// ─── CHECK-IN ────────────────────────────────────────────────────────────────
// Least-squares slope over the last 14 days: one salty meal can't swing it.
export function weightRate(ds, span = 14) {
  const from = strToDate(ds); from.setDate(from.getDate() - span + 1); const a = dateToStr(from);
  const pts = (gs(SK.weights) || []).filter(w => w && w.date >= a && w.date <= ds && w.weight > 0).map(w => [strToDate(w.date).getTime() / 86400000, w.weight]);
  if (pts.length < 4) return null;
  const xs = pts.map(p => p[0]), mx = xs.reduce((s, x) => s + x, 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const width = Math.max(...xs) - Math.min(...xs), den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  if (width < 8 || !den) return null;
  return { perWeek: Math.round(pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / den * 7 * 100) / 100, n: pts.length, avg: n1(my), now: my + pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / den * (strToDate(ds).getTime() / 86400000 - mx) };
}
export function setCalAdjust(v) { const s = getSettings(); if (!v && s.calAdjust) closeRange(s, 'calLog', s.calAdjustFrom); s.calAdjust = v; s.calAdjustFrom = v ? todayStr() : null; saveSettings(s); dispatch('PLAN_CHANGED'); dispatch('CALORIES_CHANGED'); renderCheckIn(); }
export function checkIn(ds) {
  const plan = getActivePlan(), s = getSettings(); if (!plan.dated) return null;
  const ph = plan.phaseFor(ds), day = plan.dayOf(ds).n, r = weightRate(ds), last7 = weightRate(ds, 10);
  if (day < 1) return { t: 'Starts ' + sd(plan.start), m: 'Weigh in most mornings and this fills in by itself.' };
  if (!r) return { t: 'Not enough weigh-ins yet', m: 'Needs 4 or more over at least 9 days.' };
  const loss = -r.perWeek, say = (loss >= 0 ? 'Losing ' + n1(loss) : 'Gaining ' + n1(-loss)) + 'kg a week';
  const k = plan.keyDates(), since = d => Math.round((strToDate(ds) - strToDate(d)) / 86400000);
  if ((since(k.ram) >= 0 && since(k.ram) < 14) || (since(k.eid) >= 0 && since(k.eid) < 14)) return { t: say, m: 'Meal times just changed, which moves the scale by up to 1kg on its own. Judge it again in two weeks.' };
  if (ph.done) return { t: 'Block finished', m: 'You are ' + say.toLowerCase() + '. Keep holding here until you pick the next plan.' };
  if (ph.id === 'hold') return { t: say, m: Math.abs(loss) <= .5 ? 'Holding. This is what winning looks like now.' : loss > .5 ? 'Still dropping: finish every meal on the menu.' : 'A small rise is stored carbs and water. Wait a week.' };
  if (s.targetKg && (last7 || r).avg <= s.targetKg && day > 30) return { t: 'You have reached ' + s.targetKg + 'kg', m: 'You can start the hold now and protect the muscle.', a: ['startHold()', 'Start the hold'] };
  if (day <= 14) return { t: say, m: 'The first two weeks are mostly water. Nothing to change yet.' };
  if (loss > 1.5 && s.calAdjust !== 200) return { t: say, m: 'Faster than 1.5kg a week costs muscle. Add 200 calories.', a: ['setCalAdjust(200)', 'Add 200 calories'], warn: true };
  if (s.calAdjust === 200 && loss < .7) return { t: say, m: 'It has slowed. The extra 200 can go again.', a: ['setCalAdjust(0)', 'Remove the extra 200'] };
  if (loss < .5) return { t: say, m: 'Slow for two weeks: add about 1,500 steps a day. Leave the food alone.', warn: true };
  return { t: say, m: 'On track. Change nothing.' };
}
export function renderCheckIn() {
  const el = document.getElementById('checkIn'); if (!el) return;
  const c = checkIn(todayStr()); if (!c) { el.innerHTML = ''; return; }
  const b = (typeof bestLifts === 'function') ? bestLifts(getActivePlan()) : [];
  el.innerHTML = '<div class="fg-card" style="border-left:3px solid ' + (c.warn ? 'var(--accent2)' : 'var(--accent)') + '"><div class="fg-card-t">CHECK-IN</div><h3 class="fg-h">' + c.t + '</h3><p>' + c.m + '</p>' + (c.a ? '<button class="tl-go" onclick="' + c.a[0] + '">' + c.a[1] + '</button>' : '') + '</div>'
    + (b.length ? '<div class="fg-card"><div class="fg-card-t">BEST LIFTS</div>' + b.map(x => '<div class="fg-row"><div><b>' + x.name + '</b></div><div class="fg-num">' + x.val + '</div></div>').join('') + '</div>' : '');
}
// Actual weight against the plan's expected band.
export function renderWeightChart() {
  const el = document.getElementById('weightChart'); if (!el) return;
  const plan = getActivePlan(), td = todayStr(), all = (gs(SK.weights) || []).filter(w => w && w.weight > 0 && /^\d{4}-\d{2}-\d{2}$/.test(w.date));
  const dated = plan.dated, kg = dated ? planStartKg(plan) : null;
  let from, to;
  if (dated) { from = plan.start; to = plan.end; } else { const d = strToDate(td); d.setDate(d.getDate() - 60); from = dateToStr(d); to = td; }
  const pts = all.filter(w => w.date >= from && w.date <= to).sort((a, b) => a.date < b.date ? -1 : 1);
  if (!pts.length && !kg) { el.innerHTML = ''; return; }
  const T = d => strToDate(d).getTime(), x0 = T(from), x1 = Math.max(T(to), x0 + 86400000), W = 340, H = 170, L = 30, B = 18;
  const band = []; if (kg) for (let i = 0; i <= 24; i++) { const d = dateToStr(new Date(x0 + (x1 - x0) * i / 24)); band.push([T(d), plan.expectedWeight(d, kg)]); }
  const ys = pts.map(p => p.weight).concat(band.flatMap(b => [b[1].low, b[1].high])), lo = Math.floor(Math.min(...ys) - 1), hi = Math.ceil(Math.max(...ys) + 1);
  const X = t => L + (t - x0) / (x1 - x0) * (W - L - 6), Y = v => 8 + (hi - v) / (hi - lo) * (H - B - 8);
  const st = Math.max(1, Math.ceil((hi - lo) / 5)); let g = '';
  for (let v = hi; v >= lo; v -= st) g += '<line x1="' + L + '" x2="' + (W - 6) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#222"/><text x="' + (L - 5) + '" y="' + (Y(v) + 3) + '" text-anchor="end">' + v + '</text>';
  const poly = band.length ? '<polygon points="' + band.map(b => X(b[0]) + ',' + Y(b[1].high)).concat(band.slice().reverse().map(b => X(b[0]) + ',' + Y(b[1].low))).join(' ') + '" fill="rgba(200,245,66,.14)"/>' : '';
  const line = pts.length > 1 ? '<polyline points="' + pts.map(p => X(T(p.date)) + ',' + Y(p.weight)).join(' ') + '" class="wl" pathLength="1" fill="none" stroke="#c8f542" stroke-width="2" stroke-linejoin="round"/>' : '';
  const last = pts[pts.length - 1];
  el.innerHTML = '<div class="fg-card"><div class="fg-card-t">WEIGHT' + (dated ? ' · SHADED = WHERE THE PLAN EXPECTS YOU' : ' · LAST 60 DAYS') + '</div><svg viewBox="0 0 ' + W + ' ' + H + '" class="wc" role="img" aria-label="Weight chart">' + g + poly + line + (last ? '<circle cx="' + X(T(last.date)) + '" cy="' + Y(last.weight) + '" r="4" fill="#c8f542"/>' : '') + '<text x="' + L + '" y="' + (H - 3) + '">' + sd(from) + '</text><text x="' + (W - 6) + '" y="' + (H - 3) + '" text-anchor="end">' + sd(to) + '</text></svg></div>';
}
