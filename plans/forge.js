// plans/forge.js — FORGE: a dated recomp block that manages itself.
// Every target (calories, menu, times, supplements, session, activity) is a
// function of the DATE, so past days are judged by the phase they were lived
// in and nothing needs changing by hand. Phases: un-rust → build → light →
// hard → Ramadan → Eid → final → hold. Ramadan/Eid dates are editable
// (Settings: ramadanStart, eidDate) because they follow the moon.
// Design + evidence: docs/v9.0.0-forge-plan.md, UPDATE_LOG 9.0.0.

const START = '2026-12-24', END = '2027-03-31';
const p2 = n => String(n).padStart(2, '0');
const toD = ds => { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d); };
const toS = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const add = (ds, n) => { const d = toD(ds); d.setDate(d.getDate() + n); return toS(d); };
const diff = (a, b) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 86400000);
const ymd = ds => { const [y, m, d] = ds.split('-').map(Number); return [y, m - 1, d]; };
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toS(toD(s)) === s;
const S = () => (typeof getSettings === 'function') ? getSettings() : {};
const today = () => (typeof todayStr === 'function') ? todayStr() : toS(new Date());

// ─── DATES ───────────────────────────────────────────────────────────────────
// The moon can move Ramadan/Eid by a day or two; anything outside a sane range
// (typo, corrupt restore) falls back to the astronomical dates.
function keyDates() {
  const s = S();
  const ok = (v, def, span) => (isDate(v) && Math.abs(diff(def, v)) <= span) ? v : def;
  const ram = ok(s.ramadanStart, '2027-02-08', 3);
  const eid = ok(s.eidDate, '2027-03-09', 3);
  const hold = (isDate(s.holdFrom) && s.holdFrom >= START && s.holdFrom < '2027-03-22') ? s.holdFrom : '2027-03-22';
  return { ram, eid, hold };
}

const PH = {
  before:  { name: 'STARTS SOON', color: '#9aa', act: 1.42, scale: 0, progress: false, note: 'Nothing to train yet. Shop, sleep, start fresh on day 1.' },
  unrust:  { name: 'UN-RUST', color: '#f5a623', act: 1.42, scale: 0, progress: false, note: 'Two easy sets of everything. Joints first, ego later.' },
  build:   { name: 'BUILD', color: '#c8f542', act: 1.48, scale: 1, progress: true, note: 'Volume climbs to 100%. The app raises your numbers for you.' },
  light:   { name: 'LIGHT WEEK', color: '#70c8ff', act: 1.43, scale: .6, progress: false, note: 'Fewer sets, no stims, no 600-calorie day. Test yourself at the weekend.' },
  hard:    { name: 'HARD BLOCK', color: '#ff6b4a', act: 1.50, scale: 1, progress: true, note: 'The biggest two weeks. Everything heavy happens before Ramadan.' },
  ramadan: { name: 'RAMADAN', color: '#b388ff', act: 1.41, scale: 1, progress: true, note: 'Short heavy sessions just before iftar. Hold the muscle, keep leaning out.' },
  eid:     { name: 'EID · RECOVER', color: '#82e0aa', act: 1.38, scale: .6, progress: false, note: 'Eat more on purpose. Muscles refill, hunger settles.' },
  final:   { name: 'FINAL BLOCK', color: '#ff6b4a', act: 1.47, scale: 1, progress: true, note: 'One last push at normal hours.' },
  hold:    { name: 'HOLD', color: '#c8f542', act: 1.46, scale: .8, progress: true, note: 'Food comes up in steps. Staying put is the skill now.' }
};
// Raw phase list for the roadmap, in order.
function phases() {
  const { ram, eid, hold } = keyDates();
  const finalFrom = '2027-03-15';
  const list = [
    { id: 'unrust', from: START, to: '2027-01-03' },
    { id: 'build', from: '2027-01-04', to: '2027-01-17' },
    { id: 'light', from: '2027-01-18', to: '2027-01-24' },
    { id: 'hard', from: '2027-01-25', to: add(ram, -1) },
    { id: 'ramadan', from: ram, to: add(eid, -1) },
    { id: 'eid', from: eid, to: add(finalFrom, -1) },
    { id: 'final', from: finalFrom, to: '2027-03-21' },
    { id: 'hold', from: '2027-03-22', to: END }
  ];
  // "Start the hold early" cuts whatever phase it lands in.
  if (hold < '2027-03-22') {
    const cut = list.filter(p => p.from < hold && p.id !== 'hold').map(p => ({ ...p, to: p.to < hold ? p.to : add(hold, -1) }));
    return cut.concat({ id: 'hold', from: hold, to: END }).map(p => ({ ...p, ...PH[p.id], id: p.id }));
  }
  return list.map(p => ({ ...p, ...PH[p.id], id: p.id }));
}
const inRange = (a, ds) => (Array.isArray(a) ? a : []).find(r => r && ds >= r.from && ds <= r.to);
function phaseFor(ds) {
  // an early hold that was undone still counts for the days it was lived
  const past = inRange(S().holdLog, ds); if (past) return { id: 'hold', from: past.from, to: past.to, ...PH.hold };
  const l = phases();
  if (ds < START) return { id: 'before', from: ds, to: add(START, -1), ...PH.before };
  if (ds > END) return { ...l[l.length - 1], id: 'hold', to: null, done: true, note: 'The block is finished. Keep holding here until the next plan.' };
  return l.find(p => ds >= p.from && ds <= p.to) || l[0];
}
// Ramadan is a set of dates, not a phase: starting the hold early inside it
// raises the food but must keep the fasting-day timing.
const isRam = ds => { const k = keyDates(); return ds >= k.ram && ds < k.eid; };
const dow = ds => toD(ds).getDay();
const logOf = ds => (typeof getDayLog === 'function') ? getDayLog(ds) || {} : {};
// Marked sick and nothing trained: the day is rest. A session already logged stays.
const sickOff = ds => !!logOf(ds).sick && !((typeof gs === 'function' && gs(SK.trainLog)) || {})[ds];
const optsFor = ds => (typeof sessionOpts === 'function') ? sessionOpts(ds) : {};
const dayMins = t => { const [h, m] = t.split(':').map(Number); return ((h * 60 + m) - 240 + 1440) % 1440; }; // the day starts at 4AM

// ─── SUN (iftar / suhoor, Dubai) ─────────────────────────────────────────────
// Standard solar position maths; within ~2 minutes of the published UAE times.
// Display only: the local timetable always wins.
function sunTimes(ds) {
  const [y, m, d] = ymd(ds), n = Math.round((Date.UTC(y, m, d) - Date.UTC(2000, 0, 1)) / 86400000) - .17;
  const r = Math.PI / 180, lat = 25.2, lon = 55.27;
  const g = (357.529 + .98560028 * n) * r, q = 280.459 + .98564736 * n;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = (23.439 - 3.6e-7 * n) * r;
  const mod = (x, k) => ((x % k) + k) % k;
  const ra = mod(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / r / 15, 24);
  const eq = mod(q / 15 - ra + 12, 24) - 12, dec = Math.asin(Math.sin(e) * Math.sin(L));
  const H = a => Math.acos((Math.sin(a * r) - Math.sin(lat * r) * Math.sin(dec)) / (Math.cos(lat * r) * Math.cos(dec))) / r / 15;
  const noon = 12 + 4 - lon / 15 - eq;
  const f = h => { const t = Math.round(h * 60); return p2(Math.floor(t / 60)) + ':' + p2(t % 60); };
  return { fajr: f(noon - H(-18.2)), maghrib: f(noon + H(-.833) + 2 / 60) };
}
const shift = (t, min) => { const [h, m] = t.split(':').map(Number), x = ((h * 60 + m + min) % 1440 + 1440) % 1440; return p2(Math.floor(x / 60)) + ':' + p2(x % 60); };
const fmt = t => (typeof formatTime === 'function') ? formatTime(t) : t;

// ─── MENUS ───────────────────────────────────────────────────────────────────
// [id, time, title, detail, cal, protein, fat, carbs]
const M = {
  normal: [
    ['f1', '09:00', 'Oats, whey, 2 eggs', '30g oats + 1 scoop whey + 2 eggs', 387, 42, 12, 25],
    ['f2x', '11:30', 'Chicken, rice, veg', '130g chicken + 100g cooked rice + cooked veg + 1 tbsp olive oil', 499, 44, 19, 35],
    ['f3', '13:45', 'Yogurt, banana, almonds', '200g Greek yogurt + banana + 10g almonds. Kitchen closes at 2PM', 281, 23, 6, 36],
    ['f4', '20:30', 'Whey after training', '1 scoop in water. The only thing after 2PM', 130, 25, 1, 4]
  ],
  protein: [
    ['f1', '09:00', 'Whey + 1 egg', '1 scoop whey + 1 boiled egg', 202, 31, 6, 4],
    ['f2x', '11:30', 'Chicken + veg', '150g chicken breast + cooked veg, no oil', 283, 48, 6, 7],
    ['f3', '13:45', 'Greek yogurt', '200g, 0% fat', 118, 20, 1, 7]
  ],
  h1700: [
    ['f1', '09:00', 'Oats, whey, 2 eggs', '30g oats + 1 scoop whey + 2 eggs', 387, 42, 12, 25],
    ['f2x', '11:30', 'Chicken, big rice, veg', '130g chicken + 250g cooked rice + veg + 2 tbsp olive oil', 813, 48, 33, 77],
    ['f3', '13:45', 'Yogurt, 2 bananas, almonds', '200g Greek yogurt + 2 bananas + 10g almonds', 386, 24, 6, 63],
    ['f4', '20:30', 'Whey after training', '1 scoop in water', 130, 25, 1, 4]
  ],
  h2000: [
    ['f1', '09:00', 'Oats, whey, 2 eggs', '30g oats + 1 scoop whey + 2 eggs', 387, 42, 12, 25],
    ['f2x', '11:30', 'Chicken, big rice, veg', '130g chicken + 250g cooked rice + veg + 2 tbsp olive oil', 813, 48, 33, 77],
    ['f3', '13:45', 'Yogurt, 2 bananas, almonds', '200g Greek yogurt + 2 bananas + 10g almonds', 386, 24, 6, 63],
    ['f4', '20:30', 'Big shake after training', 'Whey + 300ml milk + 40g oats, blended', 427, 40, 9, 46]
  ],
  h2300: [
    ['f1', '09:00', 'Oats, whey, 4 eggs', '30g oats + 1 scoop whey + 4 eggs', 530, 55, 22, 26],
    ['f2x', '11:30', 'Chicken, big rice, veg', '130g chicken + 250g cooked rice + veg + 2 tbsp olive oil', 813, 48, 33, 77],
    ['f3', '13:45', 'Yogurt, 2 bananas, almonds, potato', '200g Greek yogurt + 2 bananas + 10g almonds + 150g potato', 516, 27, 6, 93],
    ['f4', '20:30', 'Big shake after training', 'Whey + 300ml milk + 40g oats, blended', 427, 40, 9, 46]
  ]
};
const EXTRA = ['fx', '12:30', 'Extra 200: banana + almonds', '1 banana + 20g almonds (added by your check-in)', 221, 5, 10, 31];

function ramadanMenu(ds) {
  const { fajr, maghrib } = sunTimes(ds);
  return [
    ['f0', shift(fajr, -60), 'Suhoor', '40g oats + 1 scoop whey + 2 eggs + 650ml water + pinch of salt. Finish before Fajr (≈ ' + fmt(fajr) + ')', 425, 43, 13, 31],
    ['f1', maghrib, 'Iftar: dates + whey', '3 dates + 1 scoop whey + 500ml water, sipped (Maghrib ≈ ' + fmt(maghrib) + ')', 200, 26, 1, 22],
    ['f2x', shift(maghrib, 50), 'Main meal', '150g chicken or fish + 120g cooked rice + cooked veg + 1 tbsp olive oil', 558, 51, 19, 41],
    ['f3', '21:15', 'Yogurt + berries', '200g Greek yogurt + 80g berries', 158, 21, 1, 17]
  ];
}
// Early hold inside Ramadan: the same steps up, eaten between iftar and sleep.
const RAM_UP = [
  ['fx', '20:15', 'Extra: rice, oil, banana', '150g cooked rice + 1 tbsp olive oil + 1 banana', 419, 5, 14, 69],
  ['fy', '21:45', 'Milk and oats', '300ml milk + 40g oats', 297, 15, 8, 42],
  ['fz', '22:00', 'Eggs and potato', '2 eggs + 150g potato', 273, 16, 10, 31]
];
function menuFor(ds) {
  const ph = phaseFor(ds), s = S();
  let m;
  if (isRam(ds)) { m = ramadanMenu(ds); if (ph.id === 'hold') m = m.concat(RAM_UP.slice(0, Math.min(3, 1 + Math.floor(diff(ph.from, ds) / 3)))); }
  else if (ph.id === 'eid') m = M.h2000;
  else if (ph.id === 'hold') { const n = Math.floor(diff(ph.from, ds) / 3); m = n <= 0 ? M.h1700 : n === 1 ? M.h2000 : M.h2300; }
  else if (dow(ds) === 3 && ph.id !== 'light' && ph.id !== 'before') m = M.protein;
  else m = M.normal;
  m = m.map(r => ({ id: r[0], time: r[1], title: r[2], detail: r[3], cal: r[4], p: r[5], f: r[6], c: r[7] }));
  // Check-in top-up: only on normal cutting days, only from the day it was switched on.
  const topUp = (s.calAdjust === 200 && (!isDate(s.calAdjustFrom) || ds >= s.calAdjustFrom)) || inRange(s.calLog, ds);
  if (topUp && m.length === 4 && !['hold', 'eid'].includes(ph.id)) {
    const x = { id: EXTRA[0], time: isRam(ds) ? '20:15' : EXTRA[1], title: EXTRA[2], detail: EXTRA[3], cal: EXTRA[4], p: EXTRA[5], f: EXTRA[6], c: EXTRA[7] };
    m.push(x);
  }
  if (!isRam(ds) && (![1, 2, 4, 5].includes(dow(ds)) || sickOff(ds))) m.forEach(x => { x.title = x.title.replace('Whey after training', 'Evening whey').replace('Big shake after training', 'Evening shake'); });
  return m.sort((a, b) => dayMins(a.time) - dayMins(b.time));
}
const sum = (m, k) => m.reduce((a, x) => a + x[k], 0);
const calForDate = ds => Math.ceil(sum(menuFor(ds), 'cal') / 10) * 10;
const macrosForDate = ds => { const m = menuFor(ds); return { cal: calForDate(ds), p: sum(m, 'p'), f: sum(m, 'f'), c: sum(m, 'c') }; };
const proteinFor = ds => { const p = sum(menuFor(ds), 'p'); return p < 110 ? 95 : 130; };

// ─── SUPPLEMENTS ─────────────────────────────────────────────────────────────
// Stimulant dose for a date: [scoops, note] or null.
function stimFor(ds) {
  const ph = phaseFor(ds), w = dow(ds), { ram } = keyDates();
  if (isRam(ds) || ['before', 'light', 'eid'].includes(ph.id) || ds < '2026-12-28') return null;
  if (w !== 1 && w !== 5) return null;
  if (ph.id === 'final') return ['¼', 'Restart small: your tolerance is gone'];
  const left = diff(ds, ram);
  if (ph.id === 'hard' && left <= 7) return left <= 3 ? ['¼', 'Last one before Ramadan, then none'] : ['½', 'Taper week: this is the last half scoop'];
  return ['½', 'Sip it over 15 min. Never on an empty day'];
}
function pumpFor(ds) {
  const ph = phaseFor(ds), w = dow(ds);
  if (isRam(ds) || ['before', 'light', 'eid'].includes(ph.id) || ![1, 2, 4, 5].includes(w)) return null;
  return ph.id === 'unrust' ? '½ scoop' : '½ to 1 scoop';
}

// ─── EXERCISES ───────────────────────────────────────────────────────────────
// load: 'pin' | 'kg' | null · ladder: harder variations in order · alt: no-equipment twin
const X = {
  pulldown: { name: 'Lat pulldown', cue: 'Chest up, pull to the collarbone, slow back up', load: 'pin', step: 1, start: 8, range: [6, 8], alt: 'rowT', m: 'Back' },
  row:      { name: 'Rows', cue: 'Squeeze the shoulder blades, 3s down', range: [8, 12], ladder: ['Table row, knees bent', 'Table row, legs straight', 'Feet-raised row', 'Feet-raised row, 3s lowering'], m: 'Back' },
  push:     { name: 'Push-ups', cue: 'Body straight, chest to the floor', range: [6, 12], startLv: 1, ladder: ['Hands-raised push-up', 'Push-up', 'Feet-raised push-up', 'Archer push-up', 'Pseudo-planche push-up'], m: 'Chest' },
  curl:     { name: 'Preacher curl', cue: 'Full stretch at the bottom, no swing', load: 'pin', step: 1, start: null, range: [8, 12], alt: 'curlT', m: 'Biceps' },
  rdelt:    { name: 'Y-T-W raises', cue: 'Face down, thumbs up, light and strict', range: [12, 15], ladder: ['Y-T-W raises', 'Y-T-W with 2s holds', 'Y-T-W holding a small weight'], m: 'Rear delts' },
  side:     { name: 'Side raises', cue: 'Lead with the elbows, stop at shoulder height', load: 'kg', step: 1, start: null, range: [12, 20], m: 'Side delts' },
  deadbug:  { name: 'Dead bugs', cue: 'Lower back glued to the floor. Reps per side', range: [8, 12], ladder: ['Dead bug', 'Dead bug, 3s lowering', 'Dead bug holding a weight'], m: 'Core' },
  neck:     { name: 'Neck holds', cue: 'Push your head into your hand: front, back, both sides', range: [15, 30], unit: 's', ladder: ['Neck holds'], m: 'Neck' },
  bss:      { name: 'Bulgarian split squats', cue: 'Reps per leg. Backpack on your chest for load', load: 'kg', step: 2.5, start: 0, range: [6, 10], m: 'Quads, glutes' },
  legext:   { name: 'Leg extension', cue: 'Pause 1s at the top', load: 'pin', step: 1, start: null, range: [12, 15], alt: 'wallsit', m: 'Quads' },
  ham:      { name: 'Sliding leg curls', cue: 'Hips high the whole time', range: [8, 12], ladder: ['Two-leg sliding curl', 'Two-leg, 4s lowering', 'One leg out, two back', 'One-leg sliding curl'], m: 'Hamstrings' },
  calf:     { name: 'Calf raises', cue: 'Full stretch at the bottom, 1s at the top', range: [12, 20], startLv: 0, ladder: ['Two-leg calf raise', 'One-leg calf raise', 'One-leg, 3s lowering'], m: 'Calves' },
  crunch:   { name: 'Loaded crunch', cue: 'Weight on the chest, curl up slowly, breathe out', load: 'kg', step: 2.5, start: 5, range: [10, 15], m: 'Abs' },
  copen:    { name: 'Copenhagen plank', cue: 'Top leg on a chair, hips up. Seconds per side', range: [12, 25], unit: 's', ladder: ['Copenhagen plank, knee on the chair', 'Copenhagen plank, foot on the chair'], m: 'Inner thigh, hips' },
  birddog:  { name: 'Bird dogs', cue: 'Slow, no twisting. Reps per side', range: [8, 12], ladder: ['Bird dog', 'Bird dog, 5s holds'], m: 'Lower back' },
  chest:    { name: 'Chest press', cue: 'Shoulder blades back, full range', load: 'pin', step: 1, start: null, range: [6, 10], alt: 'defpush', m: 'Chest' },
  pike:     { name: 'Pike push-ups', cue: 'Hips high, head to the floor in front of your hands', range: [6, 10], ladder: ['Pike push-up', 'Feet-raised pike push-up', 'Wall handstand, slow lowering', 'Wall handstand push-up'], m: 'Shoulders' },
  tri:      { name: 'Overhead triceps extension', cue: 'Elbows still, full stretch', load: 'kg', step: 1, start: null, range: [10, 15], m: 'Triceps' },
  thrust:   { name: 'Hip thrusts', cue: 'Upper back on the sofa, squeeze 1s at the top. One leg when 20kg gets easy', load: 'kg', step: 2.5, start: 10, range: [8, 12], m: 'Glutes' },
  rdl:      { name: 'Single-leg RDL', cue: 'Flat back, hips back. Stop if anything shoots down the leg', load: 'kg', step: 2.5, start: 0, range: [8, 10], m: 'Hamstrings, lower back' },
  stepup:   { name: 'Step-ups', cue: 'Drive through the heel. Reps per leg', load: 'kg', step: 2.5, start: 0, range: [10, 12], m: 'Quads, glutes' },
  backext:  { name: 'Back extensions', cue: 'Lift with the glutes, no jerking', range: [10, 15], ladder: ['Floor back raise', 'Floor back raise, arms long', 'Off a bench or bed', 'Off a bench holding a weight'], m: 'Lower back' },
  splank:   { name: 'Side plank', cue: 'Seconds per side', range: [20, 45], unit: 's', ladder: ['Side plank', 'Side plank, top leg up'], m: 'Obliques' },
  revc:     { name: 'Reverse crunch', cue: 'Curl the hips up, lower slowly', range: [10, 12], ladder: ['Reverse crunch', 'Reverse crunch, 3s lowering', 'Hanging knee raise', 'Hanging leg raise'], m: 'Lower abs' },
  shin:     { name: 'Shin raises', cue: 'Back on a wall, pull the toes up', range: [15, 25], ladder: ['Shin raises', 'Shin raises, feet further out'], m: 'Shins' },
  // no-equipment twins
  rowT:     { name: 'Heavy towel rows', cue: 'Towel round a post or table edge, lean back, pull hard', range: [6, 10], ladder: ['Towel row, upright', 'Towel row, leaning far', 'One-arm towel row'], m: 'Back' },
  curlT:    { name: 'Backpack curls', cue: 'Hold the top handle, no swing', load: 'kg', step: 1, start: null, range: [8, 12], m: 'Biceps' },
  wallsit:  { name: 'Wall sit', cue: 'Thighs level with the floor', range: [30, 60], unit: 's', ladder: ['Wall sit', 'Wall sit with backpack', 'One-leg wall sit'], m: 'Quads' },
  defpush:  { name: 'Deep push-ups', cue: 'Hands on two books, chest below your hands', range: [6, 12], ladder: ['Hands-raised push-up', 'Push-up', 'Deep push-up on books', 'Deep push-up with backpack'], startLv: 1, m: 'Chest' }
};
Object.keys(X).forEach(k => { X[k].id = k; });

const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
// [exercise, normal sets]
const WEEK = {
  1: { title: 'PULL', mins: 88, lifts: [['pulldown', 4], ['row', 4], ['push', 4], ['curl', 3], ['rdelt', 3], ['side', 3], ['deadbug', 2], ['neck', 2]], skill: true, finish: ['bob', 'Heavy bag or dummy', '3 rounds × 2 min, 1 min rest'] },
  2: { title: 'LEGS + CORE', mins: 61, lifts: [['bss', 4], ['legext', 3], ['ham', 3], ['calf', 3], ['crunch', 3], ['copen', 2], ['birddog', 2]] },
  4: { title: 'PUSH', mins: 91, lifts: [['chest', 4], ['pike', 3], ['pulldown', 3], ['row', 3], ['side', 3], ['tri', 3]], skill: true, finish: ['run', 'Easy run', '20–25 min, slow enough to talk'] },
  5: { title: 'GLUTES + BACK', mins: 70, lifts: [['thrust', 4], ['rdl', 3], ['stepup', 3], ['backext', 3], ['splank', 2], ['revc', 3], ['calf', 2], ['shin', 2]], finish: ['carry', 'One-sided bag carries', '3 × 30m per side, stand tall'] }
};
const RAM = {
  1: { title: 'PULL', mins: 38, lifts: [['pulldown', 3], ['row', 3], ['rdl', 2], ['rdelt', 2], ['curl', 2], ['deadbug', 2]] },
  3: { title: 'PUSH + LEGS', mins: 39, lifts: [['chest', 3], ['bss', 3], ['pike', 2], ['legext', 2], ['side', 2], ['splank', 2]] },
  5: { title: 'FULL BODY', mins: 42, lifts: [['push', 3], ['row', 3], ['thrust', 3], ['ham', 2], ['backext', 2], ['calf', 2], ['revc', 2]] }
};
const RUN = [
  ['2026-12-24', '8 rounds: 1 min jog, 2 min walk'], ['2027-01-02', '8 rounds: 2 min jog, 1 min walk'], ['2027-01-09', '7 rounds: 2.5 min jog, 1 min walk'],
  ['2027-01-16', '6 rounds: 3 min jog, 1 min walk'], ['2027-01-23', 'Light: 20 min easy'], ['2027-01-30', '2 × 10 min jog, 2 min walk between'], ['2027-02-06', '3K without stopping'],
  ['2027-03-09', '20 min easy'], ['2027-03-20', '5K without stopping, any pace'], ['2027-03-27', '20 min easy: 5K test on Tuesday'], ['2027-04-01', '30 min easy']
];
const runFor = ds => { let r = RUN[0][1]; RUN.forEach(([d, t]) => { if (ds >= d) r = t; }); return r; };

const TESTS = {
  '2027-01-23': ['Test day', 'One honest set each: push-ups, pull-ups or pulldown, plank. Write them in the day notes'],
  '2027-03-29': ['Test day', 'Same tests as January: push-ups, pull-ups or pulldown, plank'],
  '2027-03-30': ['5K TEST', 'Warm up first, legs session light. Aim for 35–37 min']
};
function setsFor(n, ds) {
  const ph = phaseFor(ds);
  if (isRam(ds)) return diff(keyDates().ram, ds) < 7 ? Math.max(1, n - 1) : n;
  if (ph.id === 'unrust' || ph.id === 'before') return Math.min(2, n);
  if (ph.id === 'build' && ds < '2027-01-11') return Math.max(2, Math.round(n * .75));
  return Math.max(Math.min(2, n), Math.round(n * ph.scale));
}
// The full session for a date. opts.travel swaps kit for no-equipment twins;
// opts.short keeps the first three exercises only.
function sessionFor(ds, opts = {}) {
  const ph = phaseFor(ds), w = dow(ds), ram = isRam(ds);
  const rows = [];
  const lift = ([id, n]) => { let x = X[id]; if (opts.travel && x.alt) x = X[x.alt]; rows.push({ kind: 'lift', id: x.id, ex: x, sets: setsFor(n, ds) }); };
  const doRow = (id, name, detail) => rows.push({ kind: 'do', id, name, detail });
  let title = '', mins = 0, rest = false, start = '19:00';
  if (ph.id === 'before') return { date: ds, title: 'STARTS ' + dd(START).toUpperCase(), mins: 0, rest: true, before: true, start, rows: [], progress: false, regress: false, phase: ph, lifts: false };
  if (sickOff(ds)) return { date: ds, title: 'SICK DAY · REST', mins: 0, rest: true, sick: true, start, rows: [], progress: false, regress: false, phase: ph, lifts: false };
  const src = (ram ? RAM : WEEK)[w];
  if (src) {
    title = src.title; mins = src.mins;
    if (src.skill && !opts.short) doRow('skill', 'Skills', opts.travel ? '8 min while fresh: frog stand' : '8 min while fresh: tuck lever holds, frog stand');
    src.lifts.forEach(lift);
    if (src.finish && !opts.short) {
      const [id, name, how] = src.finish;
      // Thursday's run follows the same jog/walk steps as Saturday until 20 min easy is reached
      doRow(id, id === 'bob' && opts.travel ? 'Shadowbox' : name, id === 'run' && ds < '2027-01-23' ? runFor(ds) : how);
    }
  } else if (ram && (w === 2 || w === 6)) { title = 'EASY RUN'; mins = 25; doRow('run', 'Easy run', '20–25 min, finish just before iftar. No hard running without water'); }
  else if (ram && w === 4) { title = 'SKILL + STRETCH'; mins = 25; doRow('skill', 'Skills', '10 min: frog stand, tuck holds'); doRow('react', 'Reaction drills', '5 min: ball off a wall, ball drops'); doRow('stretch', 'Long stretch', '10 min: hips, hamstrings, shoulders'); }
  else if (w === 6) { title = 'RUN + COMBAT'; mins = 70; start = '11:00'; doRow('run', 'Main run', runFor(ds)); doRow('shadow', 'Shadowbox', (ph.id === 'unrust' ? '2' : '4') + ' rounds × 3 min, 1 min rest'); doRow('necks', 'Neck holds', '2 × 20s each way'); }
  else if (w === 3) { title = 'WALK + MOBILITY'; mins = 70; doRow('walk', 'Walk', '45 min, easy'); doRow('react', 'Reaction drills', '5 min: ball off a wall, ball drops'); doRow('stretch', 'Long stretch', '25 min: hips, hamstrings, shoulders'); }
  else { title = 'REST'; rest = true; }
  if (TESTS[ds] && !opts.short) { rows.unshift({ kind: 'do', id: 'test', name: TESTS[ds][0], detail: TESTS[ds][1] }); title = TESTS[ds][0].toUpperCase() + ' + ' + title; rest = false; }
  let list = rows;
  if (opts.short) { const l = rows.filter(r => r.kind === 'lift'); if (l.length) { list = l.slice(0, 3); mins = 30; } }
  if (src && !opts.short && !ram && setsFor(4, ds) < 4) mins = Math.round(mins * .75 / 5) * 5;
  if (ram) start = shift(sunTimes(ds).maghrib, opts.short ? -35 : -50);
  return { date: ds, title, mins, rest, start, rows: list, progress: ph.progress, regress: !ram, phase: ph, lifts: !!src };
}

// ─── DAY TIMELINE ────────────────────────────────────────────────────────────
// auto: worked out by the app from logged data — never needs a tap.
function checklistFor(ds) {
  const ph = phaseFor(ds), ram = isRam(ds), w = dow(ds);
  const st = sunTimes(ds), ses = sessionFor(ds, optsFor(ds)), early = !ram && (w === 3 || w === 0), it = [];
  const push = (id, time, label, sub, extra = {}) => it.push({ id, time, label, sub, group: 'DAY', ...extra });
  if (ph.id === 'before') {
    push('p1', '05:30', 'Weigh in', 'After the toilet, before water', { auto: 'weight' });
    push('p2', '12:00', 'Eat normally, up to about 1,300', 'Log it with the FOOD tile. The menu starts on day 1');
    push('p3', '19:00', 'Get ready', 'Shop for the week, cook tomorrow\'s chicken and rice, pack the shaker');
    push('p4', '22:30', 'Bed on time', 'Screens off by 10:30PM');
    return it;
  }
  push('m1', ram ? shift(st.fajr, -70) : '05:30', 'Weigh in', ram ? 'Reads 0.5–1kg high in Ramadan. Compare it only with other Ramadan mornings' : 'After the toilet, before water', { auto: 'weight' });
  menuFor(ds).forEach(m => push(m.id, m.time, m.title, m.detail, { meal: { cal: m.cal, p: m.p, f: m.f, c: m.c } }));
  push('s1', ram ? shift(st.maghrib, 55) : '09:05', 'Creatine, D3, multivitamin', 'Creatine 5g · D3 1,000–2,000 IU · multivitamin, with food', { group: 'SUPPLEMENTS' });
  const pump = !ses.sick && pumpFor(ds), stim = !ses.sick && stimFor(ds);
  if (pump || stim) push('s2', '18:15', stim ? 'Pump + ' + stim[0] + ' scoop stim' : 'Pump', [pump ? 'Pump ' + pump : '', stim ? 'Stim ' + stim[0] + ' scoop: ' + stim[1] : ''].filter(Boolean).join(' · '), { group: 'SUPPLEMENTS' });
  if (ses.sick) push('e4', '17:00', 'Rest, no training', 'Water, sleep, light food. Not better in 3 days, or a high fever: see a doctor');
  else if (!ses.rest) push('e2', ses.start, ses.title + ' · ~' + ses.mins + ' min', ram ? 'Finish right before iftar. Dizzy = stop and break the fast' : 'Fills in as you log sets in TRAIN', { auto: 'workout' });
  else push('e4', '17:00', 'Easy walk + 20 min mobility', 'Rest day. Batch-cook for the week');
  if (ses.lifts) push('e3', ram ? '21:30' : shift(ses.start, 90), 'Stretch, 10 min', 'Hips, hamstrings, chest, shoulders. Mild pull, never pain');
  push('w1', early ? '21:45' : '23:00', 'Water', ram ? 'Spread it from iftar to suhoor, no chugging' : 'Most of it before 6PM', { type: 'water', waterTarget: 2.5 });
  push('n1', ram ? '22:15' : early ? '21:30' : '22:30', 'Magnesium, screens off', 'Magnesium 200mg', { group: 'SUPPLEMENTS' });
  push('n2', ram ? '22:30' : early ? '22:00' : '23:15', 'Lights out', ram ? 'Then an hour more after Fajr, head raised' : (early ? 'Early one tonight: 7.5 hours' : 'Asleep by 11:30PM = 6 hours'));
  return it.sort((a, b) => dayMins(a.time) - dayMins(b.time));
}
const timesFor = ds => {
  if (!isRam(ds)) return { wakeTime: '05:30', eatingWindowStart: '09:00', lastMealTime: '14:00', eveningSessionTime: '19:00' };
  const t = sunTimes(ds);
  return { wakeTime: shift(t.fajr, -70), eatingWindowStart: t.maghrib, lastMealTime: t.fajr, eveningSessionTime: shift(t.maghrib, -50) };
};

// ─── EXPECTED WEIGHT ─────────────────────────────────────────────────────────
// Kilos below the start weight, from the approved simulation (4,000 runs each):
// [date, sticking to it, about two slips a week]. Scaled to the start weight.
const CURVE = [[START, 0, 0], ['2026-12-31', 1.4, 1.3], ['2027-01-17', 4.8, 4.3], ['2027-01-31', 7.3, 6.6], ['2027-02-07', 8.6, 7.7], ['2027-02-14', 9.6, 8.6],
  ['2027-02-28', 11.5, 10.3], ['2027-03-08', 12.6, 11.2], ['2027-03-14', 13, 11.5], ['2027-03-21', 14.1, 12.5], [END, 14.8, 13]];
function expectedWeight(ds, startKg) {
  if (!(startKg > 0)) return null;
  const k = startKg / 102.5, h = keyDates().hold, cap = h < '2027-03-22' && ds > h ? h : ds, x = cap < START ? START : cap > END ? END : cap; // an early hold keeps the weight flat
  let i = 1; while (i < CURVE.length - 1 && x > CURVE[i][0]) i++;
  const a = CURVE[i - 1], b = CURVE[i], t = Math.min(1, Math.max(0, diff(a[0], x) / diff(a[0], b[0])));
  const lerp = n => startKg - (a[n] + (b[n] - a[n]) * t) * k;
  return { low: Math.round(lerp(1) * 10) / 10, high: Math.round(lerp(2) * 10) / 10 };
}

// ─── HTML ────────────────────────────────────────────────────────────────────
const dd = ds => toD(ds).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const card = (title, body, color) => '<div class="fg-card"' + (color ? ' style="border-left:3px solid ' + color + '"' : '') + '><div class="fg-card-t">' + title + '</div>' + body + '</div>';

export const forge = {
  name: 'FORGE', badge: 'FORGE', badgeClass: '', descClass: '', goalMode: 'cut',
  subtitle: 'Dec 24 → Mar 31. Calories, workouts and timing change by date on their own, Ramadan included.',
  bannerColor: 'var(--accent)', bannerBg: 'rgba(200,245,66,0.06)', bannerBorder: 'rgba(200,245,66,0.35)',
  tdee: 2600, caloriesMode: 'floor', minCalories: 1300,
  fastDaysPerWeek: 0, fastDaysDow: [], lightDaysPerWeek: 0, lightDaysDow: [],
  // Exact menus set the macros; the split is only a fallback for shared code.
  macroSplit: { base: [40, 32, 28], rest: [40, 32, 28], preFast: [40, 32, 28], stall: [40, 32, 28], satiety: [40, 32, 28] },
  proteinFloorMultiplier: 1.3,
  autoWorkoutIds: ['e2'],
  timeline: true, dated: true, maxAdaptation: 0.09, start: START, end: END,
  get weekIcons() { return isRam(today()) ? { 0: '😌', 1: '💪', 2: '🏃', 3: '💪', 4: '🤸', 5: '💪', 6: '🏃' } : { 0: '😌', 1: '💪', 2: '🦵', 3: '🚶', 4: '💪', 5: '🍑', 6: '🥊' }; },
  get defaultTimes() { return timesFor(today()); },
  morningSub: {}, eveningSub: {}, stretchSub: {},
  get checklistNormal() { return checklistFor(today()); },
  checklistFast: [
    { id: 'wf1', group: 'FAST', label: 'Water + pinch of salt', sub: '2.5–3L across the day', type: 'water', waterTarget: 2.5 },
    { id: 'wf2', group: 'FAST', label: 'Easy walk, no hard training', sub: '45 min at most' },
    { id: 'wf3', group: 'FAST', label: 'Creatine 5g', sub: 'Any time' },
    { id: 'wf4', group: 'FAST', label: 'Break it with a normal meal', sub: 'Never a huge one. Feeling faint = eat now' }
  ],
  foodGroupLabel: 'FOOD', foodGroupBg: '', foodGroupColor: '',

  // date hooks (see docs/v9.0.0-forge-plan.md §2)
  phases, phaseFor, calForDate, macrosForDate, proteinFor, menuFor, checklistFor, sessionFor, timesFor, expectedWeight, sunTimes, stimFor, pumpFor, keyDates, exercises: X,
  activityFor: ds => phaseFor(ds).act,
  dayOf: ds => ({ n: diff(START, ds) + 1, total: diff(START, END) + 1 }),

  // Classic card markup: the calendar's past-day editor and exports read this.
  workoutContent(s, ds) {
    const d = ds || today(), log = (typeof getDayLog === 'function') ? getDayLog(d) : {};
    const ses = sessionFor(d, { travel: !!(log.travel != null ? log.travel : (s || S()).travelMode), short: !!log.short });
    if (ses.rest) return workoutCard('REST DAY', 'WALK + MOBILITY', '', '', DOW[dow(d)]);
    const rows = ses.rows.map(r => {
      const u = r.ex && r.ex.unit === 's' ? 's' : '';
      const sets = r.kind === 'lift' ? r.sets + '×' + r.ex.range[0] + '–' + r.ex.range[1] + u : r.detail;
      return '<div class="exercise-row wex-row" data-wid="fg_' + r.id + '"><div><div class="ex-name">' + (r.ex ? r.ex.name : r.name) + '</div><div class="ex-detail">' + (r.ex ? r.ex.cue : '') + '</div></div><div class="ex-sets">' + sets + '</div></div>';
    }).join('');
    return workoutCard(ses.title.replace('WALK', 'EASY'), '~' + ses.mins + ' MIN', rows, '', DOW[dow(d)]);
  },

  nutritionContent() {
    const d = today(), ph = phaseFor(d), m = menuFor(d), t = macrosForDate(d);
    const line = x => '<div class="fg-row"><div><b>' + fmt(x.time) + ' · ' + x.title + '</b><span>' + x.detail + '</span></div><div class="fg-num">' + x.cal + '<span>' + x.p + 'P · ' + x.f + 'F · ' + x.c + 'C</span></div></div>';
    const ladder = [['Normal day', '1,300', 'Oats and eggs · chicken and rice · yogurt · whey'], ['Wednesday', '~600', 'Whey + egg · chicken + veg · yogurt'], ['Step 1', '~1,700', '+150g rice, 1 tbsp olive oil, 1 banana'], ['Step 2', '~2,000', '+ milk and oats in the evening whey'], ['Step 3', '~2,300', '+2 eggs, 150g potato']];
    return card('TODAY · ' + t.cal + ' CAL · ' + t.p + 'G PROTEIN', m.map(line).join(''), ph.color)
      + card('EASY SWAPS', '<p>Same calories, same job. All gentle on the gut.</p><div class="fg-row"><div><b>100g chicken</b><span>120g white fish or prawns · 100g turkey · 3 eggs</span></div></div><div class="fg-row"><div><b>100g cooked rice</b><span>150g potato · 2 slices sourdough · 35g oats</span></div></div><div class="fg-row"><div><b>200g Greek yogurt</b><span>400ml low-fat laban · 1 scoop whey</span></div></div>')
      + card('KEEP LOW', '<p>Protein bars (1 a week), beans, raw onion, broccoli, fizzy drinks, fried and creamy food. They are what sets off gas and burps.</p>', 'var(--accent2)')
      + card('HOW FOOD GOES UP', '<p>Used at Eid and in the final hold. The app switches by date.</p>' + ladder.map(r => '<div class="fg-row"><div><b>' + r[0] + '</b><span>' + r[2] + '</span></div><div class="fg-num">' + r[1] + '</div></div>').join(''))
      + card('SHOPPING, ONE WEEK', '<p>' + (isRam(d) && ph.id !== 'hold' ? '~1kg chicken or fish · 14 eggs · 1.4kg Greek yogurt · 300g raw rice · 300g oats · 21 dates · 560g berries · carrots, zucchini, spinach · olive oil · whey'
        : ph.id === 'eid' || ph.id === 'hold' ? '~900g chicken breast · 14 to 28 eggs · 1.4kg Greek yogurt · 600g raw rice · 500g oats · 14 bananas · 2L milk · 1kg potatoes (from 2,300) · carrots, zucchini, spinach · almonds · olive oil · whey' + (isRam(d) ? ' · 21 dates · berries' : '')
        : '~900g chicken breast · 14 eggs · 1.4kg Greek yogurt · 250g raw rice · 200g oats · 7 bananas · carrots, zucchini, spinach · almonds · olive oil · whey') + '</p>');
  },

  rulesContent() {
    const r = (t, b, c) => card(t, '<p>' + b + '</p>', c);
    return r('STOP AND GET HELP', 'Chest pain, fainting, a racing heart that will not settle, or trouble breathing: emergency services.', 'var(--danger)')
      + r('SEE A DOCTOR', 'Vomiting after meals, burps that last for days, or pain in the upper right belly after eating. Fast weight loss raises gallstone risk.', 'var(--danger)')
      + r('AFTER A SLIP', 'The next day is a normal day. Never fast, skip meals or add training to make up for it.')
      + r('FOOD', isRam(today()) ? 'Eat between iftar and Fajr. Never skip suhoor, and open iftar slowly: dates, whey, water, then the main meal 50 minutes later. Never under 1,300.'
        : ['eid', 'hold'].includes(phaseFor(today()).id) ? 'Finish every meal on the menu, even when you are not hungry. Meals finish by 2PM, plus the evening shake.'
        : phaseFor(today()).id === 'light' ? 'Meals finish by 2PM, plus the evening whey. No low Wednesday this week. Never under 1,300.'
        : 'Meals finish by 2PM so training feels good. The evening whey is the only exception. Never under 1,300 except the planned Wednesday.')
      + r('TRAINING', 'Stop every set 1–3 reps before failure. Tingling, numbness or pain shooting down a leg: that exercise is done for today.')
      + r('STIMULANTS', 'Half a scoop at most, Monday and Friday only, by 6:15PM, sipped. None in light weeks, Ramadan or Eid. No nicotine around training.')
      + r('WHILE FASTING', 'Faint, confused or heart racing: stop and break the fast. No hard running or boxing without water.', '#b388ff')
      + r('SLEEP', 'Six hours is the floor. 7.5 on days off. Short sleep turns fat loss into muscle loss.')
      + r('RUNNING', 'If you cannot say a full sentence, slow down. In for 3 steps, out for 2–3. Cramp: slow down, breathe out hard, press on it.');
  }
};
