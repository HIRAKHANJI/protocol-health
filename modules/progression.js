// modules/progression.js — automatic progression from the training log.
// Pure functions: the next target is always worked out from what was actually
// logged (SK.trainLog), so there is no second copy of "the current level" that
// could drift, and a restored backup restores progression with it.
//
// Log entry: { r:[reps or seconds per set], w: load|null, lv: ladder index }
// Exercise:  { id, range:[lo,hi], load:'pin'|'kg'|null, step, start, ladder:[names]|null, startLv }

const DAY = 86400000;
const _t = ds => { const [y, m, d] = ds.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysBetween = (a, b) => Math.round((_t(b) - _t(a)) / DAY);
const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;

// Clean, date-sorted history for one exercise before `beforeDate`.
export function exerciseHistory(log, exId, beforeDate) {
  if (!log || typeof log !== 'object') return [];
  return Object.keys(log)
    .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < beforeDate && log[d] && log[d][exId] && Array.isArray(log[d][exId].r))
    .sort()
    .map(d => {
      const e = log[d][exId];
      return { date: d, r: e.r.filter(x => num(x) !== null && x > 0), w: num(e.w), lv: Number.isInteger(e.lv) ? e.lv : 0 };
    })
    .filter(e => e.r.length);
}

const same = (a, b) => a.lv === b.lv && a.w === b.w;

function up(ex, cur) {
  if (ex.load) {
    // A machine/weight with no number logged yet cannot be raised automatically.
    if (cur.w === null) return null;
    return { w: Math.round((cur.w + ex.step) * 100) / 100, lv: cur.lv };
  }
  if (ex.ladder && cur.lv < ex.ladder.length - 1) return { w: cur.w, lv: cur.lv + 1 };
  return null;
}
function down(ex, cur) {
  if (ex.load) return { w: cur.w === null ? null : Math.max(0, Math.round((cur.w - ex.step) * 100) / 100), lv: cur.lv };
  return { w: cur.w, lv: Math.max(0, cur.lv - 1) };
}

// nextTarget: what to do today.
//   opts.sets       sets prescribed today
//   opts.progress   false in un-rust / light weeks: repeat, never raise
//   opts.regress    false in Ramadan's dry training: a weak day is not a failure
//   opts.comeback   true after sickness: one step easier
// Returns { w, lv, reps:[…], why, note, last }
export function nextTarget(ex, log, dateStr, opts = {}) {
  const [lo, hi] = ex.range;
  const sets = Math.max(1, opts.sets || 3);
  const maxLv = ex.ladder ? ex.ladder.length - 1 : 0;
  const hist = exerciseHistory(log, ex.id, dateStr);
  const fill = n => Array.from({ length: sets }, () => n);
  if (!hist.length) {
    return { w: ex.load ? num(ex.start) : null, lv: Math.min(maxLv, ex.startLv || 0), reps: fill(lo), why: 'first', last: null,
      note: ex.load && num(ex.start) === null ? 'First time: pick a load you could lift ' + (hi + 3) + ' times' : 'First time: easy, learn the move' };
  }
  const last = hist[hist.length - 1];
  const cur = { w: last.w, lv: Math.min(maxLv, Math.max(0, last.lv)) };
  const gap = daysBetween(last.date, dateStr);

  if (opts.comeback || gap >= 14) {
    const d = down(ex, cur);
    return { ...d, reps: fill(lo), why: 'comeback', last, note: same(d, cur) ? 'Coming back: fewest reps, same move' : 'Coming back: one step easier today' };
  }
  const hitTop = last.r.length >= 2 && last.r.every(x => x >= hi);
  if (hitTop && opts.progress !== false) {
    const u = up(ex, cur);
    if (u) {
      return { ...u, reps: fill(lo), why: 'up', last,
        note: ex.load ? 'Moved up: every set hit ' + hi : 'New level: ' + ex.ladder[u.lv] };
    }
    return { ...cur, reps: fill(hi), why: 'top', last,
      note: ex.load ? 'Type your load so the app can raise it' : 'Top level: slow each rep down' };
  }
  const missed = e => e.r.some(x => x < lo);
  const prev = hist[hist.length - 2];
  if (opts.regress !== false && missed(last) && prev && same(prev, last) && missed(prev)) {
    const d = down(ex, cur);
    if (!same(d, cur)) return { ...d, reps: fill(lo), why: 'down', last, note: 'Two hard days in a row: one step easier' };
  }
  if (opts.progress === false) {
    return { ...cur, reps: fill(Math.max(lo, Math.min(hi, Math.min(...last.r)))), why: 'hold', last, note: 'Easy on purpose: same as last time' };
  }
  // Same load: one more rep than last time on each set, inside the range.
  const reps = Array.from({ length: sets }, (_, i) => {
    const base = last.r[Math.min(i, last.r.length - 1)];
    return Math.max(lo, Math.min(hi, base + 1));
  });
  return { ...cur, reps, why: 'reps', last, note: 'One more rep than last time' };
}

// personal bests for the PROGRESS screen
export function bestOf(ex, log) {
  const h = exerciseHistory(log, ex.id, '9999-12-31');
  if (!h.length) return null;
  return h.reduce((b, e) => {
    const s = [e.lv, e.w || 0, Math.max(...e.r)], t = [b.lv, b.w || 0, Math.max(...b.r)];
    for (let i = 0; i < 3; i++) { if (s[i] !== t[i]) return s[i] > t[i] ? e : b; }
    return b;
  });
}
