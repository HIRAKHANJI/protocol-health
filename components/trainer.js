// components/trainer.js — the TRAIN screen for dated plans (plan.sessionFor).
// Shows one session, one tap per set. Targets come from modules/progression.js;
// the user never picks a level by hand unless they want to.
import { nextTarget, bestOf } from '../modules/progression.js';

let _date = null;           // date being logged (null = today)
let _shown = null;          // date the screen was last drawn for
let _edit = null;           // exercise whose weight/variation is being changed
let _sel = null;            // 'exId:setIndex' with the +/- stepper open
export const trainerDate = () => _date || todayStr();
// The screen may still show the last session after the day has turned over (4AM).
// Show the new day instead of saving to the wrong one.
function logDate() {
  if (_shown && !_date && _shown < todayStr()) { trainerToday(); showAlert('A new day started, so this now shows today\'s session. To add to an older day, open it in the calendar.'); return null; }
  return trainerDate();
}

const readLog = () => { const l = gs(SK.trainLog); return (l && typeof l === 'object' && !Array.isArray(l)) ? l : {}; };
const cleanLoad = v => (typeof v === 'number' && isFinite(v) && v >= 0) ? v : null;

export function sessionOpts(ds) {
  const log = getDayLog(ds), s = getSettings();
  return { travel: !!(log.travel != null ? log.travel : (ds === todayStr() && s.travelMode)), short: !!log.short };
}
// First sick day among today and the last 3 days, or null.
function sickSince(ds) {
  for (let i = 3; i >= 0; i--) { const d = strToDate(ds); d.setDate(d.getDate() - i); if (getDayLog(dateToStr(d)).sick) return dateToStr(d); }
  return null;
}
export function buildSession(ds, planArg) {
  const plan = planArg || planOnDate(ds);
  const ses = plan.sessionFor(ds, sessionOpts(ds));
  const since = sickSince(ds), back = !!since, log = readLog(), day = log[ds] || {};
  ses.comeback = back;
  ses.rows = ses.rows.map(r => {
    if (r.kind !== 'lift') return r;
    const sets = back ? Math.max(1, Math.round(r.sets * .7)) : r.sets;
    const t = nextTarget(r.ex, log, ds, { sets, progress: ses.progress, regress: ses.regress, comeback: back && !Object.keys(log).some(d => d >= since && d < ds && log[d] && log[d][r.id]) }); // step down once, not every session
    const got = day[r.id] || {};
    const lv = Number.isInteger(got.lv) ? Math.max(0, Math.min((r.ex.ladder || [1]).length - 1, got.lv)) : t.lv;
    const w = 'w' in got ? cleanLoad(got.w) : t.w;
    const reps = Array.from({ length: Math.max(sets, (got.r || []).length) }, (_, i) => Number((got.r || [])[i]) || 0);
    return { ...r, sets, target: t, lv, w, reps, done: reps.filter(x => x > 0).length >= sets };
  });
  return ses;
}
const doneCount = (ses, checks) => ses.rows.filter(r => r.kind === 'lift' ? r.done : !!checks['fg_' + r.id]).length;

// Mirrors the session into the day log, where the calendar, radar and the
// TODAY session item read it.
export function syncSession(ds) {
  const ses = buildSession(ds), log = getDayLog(ds);
  const checks = Object.assign({}, log.workoutChecks || {});
  ses.rows.forEach(r => { if (r.kind === 'lift') { if (r.reps.some(x => x > 0) || r.done) checks['fg_' + r.id] = r.done; } });
  const total = ses.rows.length, done = doneCount(ses, checks);
  const ch = Object.assign({}, log.checks || {});
  getAutoWorkoutIds(planOnDate(ds)).forEach(id => { ch[id] = total > 0 && done / total >= .8; });
  saveDayLogField(ds, { travel: sessionOpts(ds).travel, workoutChecks: checks, workoutTodayTotal: total, workoutTodayDone: done, workoutSessions: total ? { evening: { total, done } } : {}, checks: ch });
  return { total, done };
}
function write(ds, exId, patch) {
  const log = readLog(), ses = buildSession(ds), row = ses.rows.find(r => r.id === exId);
  if (!row) return;
  const cur = (log[ds] || {})[exId] || { r: [], w: row.w, lv: row.lv };
  const next = Object.assign({ r: [], w: row.w, lv: row.lv }, cur, patch);
  log[ds] = Object.assign({}, log[ds] || {}, { [exId]: next });
  if (!ss(SK.trainLog, log)) return;
  syncSession(ds);
  dispatch('WORKOUT_CHECKED');
  renderTrainer();
}
const rowOf = (ds, id) => buildSession(ds).rows.find(r => r.id === id);

export function trainSet(exId, i) {
  const ds = logDate(), row = ds && rowOf(ds, exId); if (!row) return;
  const key = exId + ':' + i;
  if (row.reps[i] > 0) { _sel = _sel === key ? null : key; renderTrainer(); return; }
  const r = row.reps.slice(); r[i] = row.target.reps[Math.min(i, row.target.reps.length - 1)];
  _sel = key; write(ds, exId, { r });
}
export function trainReps(exId, i, delta) {
  const ds = logDate(), row = ds && rowOf(ds, exId); if (!row) return;
  const r = row.reps.slice(), step = row.ex.unit === 's' ? 5 : 1;
  r[i] = Math.max(0, Math.min(300, (r[i] || 0) + delta * step));
  if (!r[i]) _sel = null;
  write(ds, exId, { r });
}
export function trainAll(exId) {
  const ds = logDate(), row = ds && rowOf(ds, exId); if (!row) return;
  _sel = null;
  write(ds, exId, { r: row.reps.map((x, i) => x > 0 ? x : row.target.reps[Math.min(i, row.target.reps.length - 1)]) });
}
export function trainLoad(exId, delta) {
  const ds = logDate(), row = ds && rowOf(ds, exId); if (!row) return;
  write(ds, exId, { w: Math.max(0, Math.min(500, Math.round(((row.w || 0) + delta * row.ex.step) * 100) / 100)) });
}
export function trainLoadInput(exId, v) {
  const n = parseFloat(v); const ds = logDate(); if (!ds) return; write(ds, exId, { w: isNaN(n) ? null : Math.max(0, Math.min(500, n)) });
}
export function trainLevel(exId, delta) {
  const ds = logDate(), row = ds && rowOf(ds, exId); if (!row || !row.ex.ladder) return;
  write(ds, exId, { lv: Math.max(0, Math.min(row.ex.ladder.length - 1, row.lv + delta)) });
}
export function trainDo(id) {
  const ds = logDate(); if (!ds) return; const log = getDayLog(ds), c = Object.assign({}, log.workoutChecks || {});
  c['fg_' + id] = !c['fg_' + id];
  saveDayLogField(ds, { workoutChecks: c });
  syncSession(ds); dispatch('WORKOUT_CHECKED'); renderTrainer();
}
export function trainMode(which) {
  const ds = logDate(); if (!ds) return; const o = sessionOpts(ds);
  if (which === 'travel') {
    saveDayLogField(ds, { travel: !o.travel });
    if (ds === todayStr()) { const s = getSettings(); s.travelMode = !o.travel; saveSettings(s); }
  } else saveDayLogField(ds, { short: !o.short });
  _sel = null; syncSession(ds); dispatch('WORKOUT_CHECKED');
  fxSwap(document.getElementById('workoutContent'), o[which] ? -1 : 1, renderTrainer); // the other version slides in
}
export function openTrainerFor(ds) { _date = ds === todayStr() ? null : ds; _sel = null; closeModal(); const d = _date; goTab('workouts'); _date = d; renderTrainer(); }
export function trainerReset() { _date = null; _sel = null; _edit = null; }
export function trainEdit(id) { _edit = _edit === id ? null : id; renderTrainer(); }
export function trainerToday() { trainerReset(); fxSwap(document.getElementById('workoutContent'), 1, renderWorkouts); }

const why = { up: '▲', first: '★', comeback: '↺', down: '▽' };
function liftHtml(r) {
  const u = r.ex.unit === 's' ? 's' : '', next = r.target;
  const name = r.ex.ladder ? r.ex.ladder[r.lv] : r.ex.name;
  const last = next.last ? 'Last: ' + next.last.r.join(' · ') + u + (next.last.w ? ' @ ' + next.last.w + (r.ex.load === 'pin' ? ' plates' : 'kg') : '') : '';
  const load = r.ex.load ? '<div class="tr-load"><button onclick="trainLoad(\'' + r.id + '\',-1)" aria-label="Less weight">−</button><input inputmode="decimal" type="number" min="0" max="500" value="' + (r.w === null ? '' : r.w) + '" placeholder="?" aria-label="Weight" onchange="trainLoadInput(\'' + r.id + '\',this.value)"><span>' + (r.ex.load === 'pin' ? 'plates' : 'kg') + '</span><button onclick="trainLoad(\'' + r.id + '\',1)" aria-label="More weight">+</button></div>' : '';
  const lv = r.ex.ladder && r.ex.ladder.length > 1 ? '<div class="tr-lv"><button ' + (r.lv === 0 ? 'disabled' : '') + ' onclick="trainLevel(\'' + r.id + '\',-1)">easier</button><span>' + (r.lv + 1) + '/' + r.ex.ladder.length + '</span><button ' + (r.lv === r.ex.ladder.length - 1 ? 'disabled' : '') + ' onclick="trainLevel(\'' + r.id + '\',1)">harder</button></div>' : '';
  // one quiet button instead of four; the weight box shows by itself until there is a number
  const open = _edit === r.id, cur = r.ex.load && r.w !== null ? (r.w ? r.w + (r.ex.load === 'pin' ? ' plates' : 'kg') : 'No added weight') : r.ex.ladder && r.ex.ladder.length > 1 ? 'Level ' + (r.lv + 1) + ' of ' + r.ex.ladder.length : '';
  const ed = cur ? '<button class="tr-ed" aria-expanded="' + open + '" onclick="trainEdit(\'' + r.id + '\')">' + cur + '<em>' + (open ? 'close' : 'change') + '</em></button>' : '';
  const chips = r.reps.map((x, i) => {
    const k = r.id + ':' + i, on = x > 0;
    return '<button class="tr-set' + (on ? ' on' : '') + (_sel === k ? ' sel' : '') + '" onclick="trainSet(\'' + r.id + '\',' + i + ')" aria-label="Set ' + (i + 1) + '">' + (on ? x : next.reps[Math.min(i, next.reps.length - 1)]) + u + '</button>';
  }).join('');
  const si = _sel && _sel.split(':')[0] === r.id ? +_sel.split(':')[1] : -1;
  const step = si >= 0 && r.reps[si] > 0 ? '<div class="tr-step"><span>Set ' + (si + 1) + ' was</span><button onclick="trainReps(\'' + r.id + '\',' + si + ',-1)">−</button><b>' + r.reps[si] + u + '</b><button onclick="trainReps(\'' + r.id + '\',' + si + ',1)">+</button><button class="ghost" onclick="trainReps(\'' + r.id + '\',' + si + ',-999)">undo</button></div>' : '';
  return '<div class="tr-ex' + (r.done ? ' done' : '') + '"><div class="tr-top">' + moveThumb(name, next.reps.length + ' × ' + next.reps[0] + u) + '<div class="tr-t"><div class="tr-name">' + name + '</div><div class="tr-cue">' + r.ex.cue + '</div></div><div class="tr-m">' + r.ex.m + '</div></div>'
    + '<div class="tr-note ' + next.why + '">' + (why[next.why] ? why[next.why] + ' ' : '') + next.note + (last ? '<span>' + last + '</span>' : '') + '</div>'
    + (r.ex.load && r.w === null && r.reps.some(x => x > 0) ? '<div class="tr-note down">Type the weight you used, so the app can raise it next time.</div>' : '')
    + (r.ex.load && (open || r.w === null) ? load : '') + '<div class="tr-sets">' + chips + (r.done ? '<span class="tr-ok">✓</span>' : '<button class="tr-all" onclick="trainAll(\'' + r.id + '\')">all done</button>') + '</div>' + step + ed + (open ? lv : '') + '</div>';
}
export function renderTrainer() {
  const box = document.getElementById('workoutContent'); if (!box) return;
  const ds = trainerDate(), plan = planOnDate(ds);
  if (!plan || !plan.sessionFor) { _date = null; return; }
  _shown = ds;
  const ses = buildSession(ds), checks = getDayLog(ds).workoutChecks || {}, o = sessionOpts(ds);
  const n = ses.rows.length, dn = doneCount(ses, checks), hasLift = ses.rows.some(r => r.kind === 'lift');
  const past = ds !== todayStr() ? '<div class="tr-past">Logging ' + strToDate(ds).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }) + '<button onclick="trainerToday()">back to today</button></div>' : '';
  const bar = document.getElementById('workoutProgressBar'); if (bar) bar.innerHTML = '';
  let h = past + '<div class="tr-head" style="border-color:' + ses.phase.color + '"><div class="tr-ph" style="color:' + ses.phase.color + '">' + ses.phase.name + '</div><h2>' + ses.title + '</h2>'
    + (ses.before ? '<p>Nothing to log yet. Your first session appears here on day 1.</p>' : ses.sick ? '<p>No training today. Water, sleep, light food. Sessions ease back in for three days after.</p>' : ses.rest ? '<p>Walk, 20 min of mobility, cook for the week. Growing happens today.</p>' : '<p>~' + ses.mins + ' min · start ' + formatTime(ses.start) + '</p><div class="tr-bar"><i style="width:' + (n ? Math.round(dn / n * 100) : 0) + '%"></i></div>') + '</div>';
  if (ses.comeback && hasLift) h += '<div class="tr-flag">Coming back from being sick: fewer sets today.</div>';
  if (!ses.rest) {
    if (hasLift) h += '<div class="tr-modes"><button class="' + (o.travel ? 'on' : '') + '" onclick="trainMode(\'travel\')">✈ No equipment</button><button class="' + (o.short ? 'on' : '') + '" onclick="trainMode(\'short\')">⏱ Short on time</button></div>';
    if (hasLift) h += '<div class="tr-warm">Warm up 8 min: joint circles, then one easy set of the first exercise.</div>';
    h += watchBtn();
    h += ses.rows.map(r => r.kind === 'lift' ? liftHtml(r) : '<div class="tr-row"><button class="tr-do' + (checks['fg_' + r.id] ? ' done' : '') + '" onclick="trainDo(\'' + r.id + '\')"><span class="tr-box">✓</span><span><b>' + r.name + '</b><i>' + r.detail + '</i></span></button>' + moveThumb(r.name, '') + '</div>').join('');
    if (n && dn === n) h += '<div class="tr-fin">Session complete. Shake, stretch, bed.</div>';
  }
  box.innerHTML = h;
}
export function bestLifts(plan) {
  const log = readLog(), X = plan.exercises || {};
  return ['pulldown', 'row', 'push', 'chest', 'bss', 'thrust'].filter(k => X[k]).map(k => { const b = bestOf(X[k], log); return b ? { name: X[k].ladder ? X[k].ladder[b.lv] || X[k].name : X[k].name, val: (b.w ? b.w + (X[k].load === 'pin' ? ' plates × ' : 'kg × ') : '') + Math.max(...b.r) } : null; }).filter(Boolean);
}
