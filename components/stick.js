// components/stick.js — the stick figure that shows how each exercise is done.
// Draws the moves in plans/moves.js as small looping SVGs, plus the exercise
// window and the library. Looks only: nothing here reads or writes saved data.
import { MOVES, CATS, movesFor } from '../plans/moves.js';

// ─── SKELETON ────────────────────────────────────────────────────────────────
// Units: a standing person is about 100 high, floor is y = 0, up is positive.
// Side view faces right. Limb lengths are fixed; elbows and knees are worked out.
const SHIN = 24, THIGH = 24, TORSO = 30, UP = 15, FORE = 14, HEAD = 7, FOOT = 7, rad = Math.PI / 180;
const go = (p, deg, d) => [p[0] + Math.cos(deg * rad) * d, p[1] + Math.sin(deg * rad) * d];
const mid = (a, b, k) => a + (b - a) * k;

// A limb is {x,y,e}: put the hand or foot here (e = which way the joint bends),
// or {u,l}: angles of the upper and lower half.
function limb(from, s, L1, L2) {
  if ('u' in s) { const j = go(from, s.u, L1); return [from, j, go(j, s.l, L2)]; }
  let dx = s.x - from[0], dy = s.y - from[1], d = Math.hypot(dx, dy) || .01;
  const r = Math.min(d, (L1 + L2) * .999), a = Math.atan2(dy, dx) / rad;
  const c = Math.max(-1, Math.min(1, (L1 * L1 + r * r - L2 * L2) / (2 * L1 * r)));
  return [from, go(from, a + s.e * Math.acos(c) / rad, L1), go(from, a, r)];
}
const mirror = s => 'u' in s ? { u: 180 - s.u, l: 180 - s.l } : { x: -s.x, y: s.y, e: -s.e };
const shift = (s, d) => 'u' in s ? { u: s.u + d, l: s.l + d } : { x: s.x - d, y: s.y, e: s.e };

// Fill in what a pose leaves out: the far arm and leg follow the near ones.
function full(p, front) {
  const q = { t: 90, n: 0, c: 0, ts: 1, ls: 1, g: [0], ...p };
  q.a = [q.a[0], q.a[1] || (front ? mirror(q.a[0]) : shift(q.a[0], 2.5))];
  q.l = [q.l[0], q.l[1] || (front ? mirror(q.l[0]) : shift(q.l[0], Math.abs(q.t - 90) > 60 ? .6 : 3))];
  q.g = [q.g[0], q.g[1] ?? (front ? 180 - q.g[0] : q.g[0])];
  return q;
}
function joints(p, front, soft) {
  const sh = go(p.h, p.t, TORSO * p.ts), nx = Math.cos((p.t - 90) * rad), ny = Math.sin((p.t - 90) * rad), w = front ? 1 : 0;
  const off = (c, d) => [c[0] + nx * d * w, c[1] + ny * d * w];
  // elbows and knees rest on the floor, never under it
  const up = (from, s, a, b) => { const j = limb(from, s, a, b); if (!soft && j[1][1] < 1 && from[1] > 1) j[1][1] = 1; return j; };
  const A = [up(off(sh, 9), p.a[0], UP, FORE), up(off(sh, -9), p.a[1], UP, FORE)];
  const L = [up(off(p.h, 5.5), p.l[0], THIGH * p.ls, SHIN * p.ls), up(off(p.h, -5.5), p.l[1], THIGH * p.ls, SHIN * p.ls)];
  return { h: p.h, sh, hd: go(sh, p.t + p.n, 12.5), A, L, toe: L.map((l, i) => go(l[2], p.g[i], FOOT)), t: p.t, n: p.n, c: p.c, front, nx, ny };
}
// Where a joint would go deep under the floor, bend it the other way instead.
function unbury(q, front, soft) {
  if (soft) return q;
  const raw = joints(q, front, true);
  const fix = (s, j, a, b) => 'u' in s || j[1][1] > -2 || j[0][1] < 1 || limb(j[0], { ...s, e: -s.e }, a, b)[1][1] < j[1][1] ? s : { ...s, e: -s.e };
  q.a = q.a.map((s, i) => fix(s, raw.A[i], UP, FORE)); q.l = q.l.map((s, i) => fix(s, raw.L[i], THIGH * q.ls, SHIN * q.ls));
  return q;
}
const turn = (a, b, k) => { let d = b - a; if (d > 230) d -= 360; if (d < -230) d += 360; return a + d * k; };
const lerpLimb = (a, b, k, J, i, from) => {
  if ('u' in a && 'u' in b) return { u: turn(a.u, b.u, k), l: turn(a.l, b.l, k) };
  // angles meeting a fixed point: use where the hand is and which way the joint is bent
  const pt = (s, [o, m, z]) => 'u' in s ? { x: z[0], y: z[1], e: (z[0] - o[0]) * (m[1] - o[1]) - (z[1] - o[1]) * (m[0] - o[0]) > 0 ? 1 : -1 } : s, p = pt(a, J[0]), q = pt(b, J[1]);
  return { x: mid(p.x, q.x, k), y: mid(p.y, q.y, k), e: mid(p.e, q.e, k) };
};

// ─── TIMELINE ────────────────────────────────────────────────────────────────
// Each frame is [pose, ms to reach the next one, ms to hold]. Later poses only
// list what changes.
const _built = {};
function build(id) {
  if (_built[id]) return _built[id];
  const m = MOVES[id], front = m.v === 'f', fr = []; let last = {}, total = 0;
  m.f.forEach(([p, ms = 900, hold = 0]) => { last = { ...last, ...p }; const q = unbury(full(last, front), front, m.nf); q.lift = !!m.gr; fr.push({ p: q, j: joints(q, front, m.nf), ms, hold, at: total }); total += ms + hold; });
  const b = { m, front, fr, total };
  // frame the picture around everywhere the body goes
  let x0 = 1e9, x1 = -1e9, y0 = 0, y1 = -1e9;
  for (let i = 0; i < 16; i++) { const J = at(b, total * i / 16); [J.hd, J.h, ...J.toe, ...J.A.flat(), ...J.L.flat()].forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); y1 = Math.max(y1, J.hd[1] + HEAD); x0 = Math.min(x0, J.hd[0] - HEAD); x1 = Math.max(x1, J.hd[0] + HEAD); }
  if (m.box) { x0 = Math.min(x0, m.box[0]); x1 = Math.max(x1, m.box[1]); y1 = Math.max(y1, m.box[2] || 0); }
  x0 -= 6; x1 += 6; y0 -= 6; y1 += 6;
  let w = Math.max(x1 - x0, 84), h = Math.max(y1 - y0, 66); if (w / h < 1.25) w = h * 1.25; else h = w / 1.25;
  const cx = (x0 + x1) / 2; b.vb = [cx - w / 2, -(y0 + h), w, h].map(v => +v.toFixed(1));
  if (y1 - y0 < h * .8) b.vb[1] = +(-(y0 + h) + (h - (y1 - y0)) * .35).toFixed(1);
  return _built[id] = b;
}
function at(b, ms) {
  const { fr, total, front } = b; ms = ((ms % total) + total) % total;
  let i = fr.length - 1; while (fr[i].at > ms) i--;
  const A = fr[i], B = fr[(i + 1) % fr.length]; let k = Math.max(0, Math.min(1, (ms - A.at - A.hold) / A.ms));
  if (!b.m.lin) k = k * k * (3 - 2 * k);
  const p = A.p, q = B.p, o = { h: [mid(p.h[0], q.h[0], k), mid(p.h[1], q.h[1], k)] };
  ['t', 'n', 'c', 'ts', 'ls'].forEach(x => { o[x] = mid(p[x], q[x], k); });
  o.a = [0, 1].map(s => lerpLimb(p.a[s], q.a[s], k, [A.j.A[s], B.j.A[s]]));
  o.l = [0, 1].map(s => lerpLimb(p.l[s], q.l[s], k, [A.j.L[s], B.j.L[s]]));
  o.g = [0, 1].map(s => mid(p.g[s], q.g[s], k));
  let J = joints(o, front, b.m.nf);
  if (b.m.gr) { const low = Math.min(...J.L.map(l => l[2][1]), ...J.toe.map(t => t[1])); o.h[1] -= low; J = joints(o, front, b.m.nf); }
  J.k = ms / total; J.ms = ms; return J;
}

// ─── DRAWING ─────────────────────────────────────────────────────────────────
const N = v => v.toFixed(1), pt = p => N(p[0]) + ' ' + N(-p[1]);
const poly = a => 'M' + a.map(pt).join('L');
function shape(b, J) {
  const { m, front } = b, back = J.sh, dx = J.sh[0] - J.h[0], dy = J.sh[1] - J.h[1];
  const spine = J.c ? 'M' + pt(J.h) + 'Q' + pt([J.h[0] + dx / 2 + J.nx * J.c, J.h[1] + dy / 2 + J.ny * J.c]) + ' ' + pt(J.sh) : poly([J.h, J.sh]);
  const neck = poly([J.sh, go(J.sh, J.t + J.n, 12.5 - HEAD)]);
  const girdle = front ? poly([J.A[1][0], J.A[0][0]]) + (m.nl ? '' : poly([J.L[1][0], J.L[0][0]])) : '';
  const arm = i => poly(J.A[i]), leg = i => m.nl ? '' : poly([...J.L[i], J.toe[i]]);
  let far = front ? '' : arm(1) + leg(1); const near = spine + neck + girdle + arm(0) + leg(0) + (front ? arm(1) + leg(1) : '');
  if (m.gd) for (let i = 0; i < 9; i++) far += 'M' + N(b.vb[0] - 20 + i * 20 + (1 - J.k) * m.gd * 20 % 20) + ' 3h8'; // the ground slides past
  // the working muscles, in green
  const S = (a, z, o) => { const q = k => [J.h[0] + dx * k + J.nx * o + (J.c ? J.nx * J.c * 2 * k * (1 - k) : 0), J.h[1] + dy * k + J.ny * o + (J.c ? J.ny * J.c * 2 * k * (1 - k) : 0)]; return poly([q(a), q((a + z) / 2), q(z)]); };
  const seg = (l, i, k0 = .1, k1 = .92) => poly([0, 1].map(q => { const k = q ? k1 : k0; return [mid(l[i][0], l[i + 1][0], k), mid(l[i][1], l[i + 1][1], k)]; }));
  const both = m.one ? [0] : front ? [0, 1] : [0];
  const G = { ch: () => front ? [-1, 1].map(i => poly([[J.sh[0] - dx * .2 + J.nx * i * 1.5, J.sh[1] - dy * .2 + J.ny * i * 1.5], [J.sh[0] - dx * .16 + J.nx * i * 7.5, J.sh[1] - dy * .16 + J.ny * i * 7.5]])).join('') : S(.6, .92, 2.6), bk: () => front ? S(.4, .85, 4) + S(.4, .85, -4) : S(.42, .92, -2.6), lb: () => S(.06, .45, front ? 0 : -2.4), ab: () => S(.12, .6, front ? 0 : 2.4), ob: () => front ? S(.1, .6, 5) + S(.1, .6, -5) : S(.1, .6, 0),
    gl: () => front ? both.map(i => poly([J.L[i][0], go(J.L[i][0], -90, 5)])).join('') : poly([[J.h[0] - J.nx * 3, J.h[1] - J.ny * 3], [J.h[0] - J.nx * 3 + dx * .12, J.h[1] - J.ny * 3 + dy * .12]]),
    ua: () => both.map(i => seg(J.A[i], 0)).join(''), fa: () => both.map(i => seg(J.A[i], 1)).join(''), th: () => both.map(i => seg(J.L[i], 0)).join(''), sn: () => both.map(i => seg(J.L[i], 1)).join(''),
    sd: () => both.map(i => poly([J.A[i][0], [mid(J.A[i][0][0], J.A[i][1][0], .3), mid(J.A[i][0][1], J.A[i][1][1], .3)]])).join(''), nk: () => neck };
  const hot = (m.hl || '').split(' ').filter(Boolean).map(k => G[k]()).join('');
  const f = J.t + J.n - 90, E = front ? (m.bv ? [] : [[-2.4, 1], [2.4, 1]]) : [[2.1, 1.2], [4.9, 1.2]];
  const eyes = E.map(([x, y]) => { const c = Math.cos(f * rad), s = Math.sin(f * rad), q = [J.hd[0] + x * c - y * s, J.hd[1] + x * s + y * c]; return 'M' + pt(q) + 'h.01'; }).join('');
  return { far, near, hot, eyes, w: m.w ? m.w(J) : '' };
}
const floorOf = b => { const m = b.m, v = b.vb; return (m.nf ? '' : 'M' + v[0] + ' 0H' + (v[0] + v[2])) + (m.pr || ''); };
export function moveSvg(id, big) {
  const b = build(id), J = at(b, b.fr[b.m.show ?? Math.min(1, b.fr.length - 1)].at), d = shape(b, J);
  return '<svg class="mv' + (big ? ' big' : '') + '" data-m="' + id + '" viewBox="' + b.vb.join(' ') + '" aria-hidden="true"><path class="mp" d="' + floorOf(b) + '"/><path class="mf" d="' + d.far + '"/><path class="mg" d="' + d.hot + '"/><path class="mn" d="' + d.near + '"/><path class="mh" d="' + d.hot + '"/><circle class="mc" cx="' + N(J.hd[0]) + '" cy="' + N(-J.hd[1]) + '" r="' + HEAD + '"/><path class="me" d="' + d.eyes + '"/><path class="mw" d="' + d.w + '"/></svg>';
}
export function moveFrame(svg, ms) {
  const b = build(svg.dataset.m), J = at(b, ms), d = shape(b, J), c = svg.children;
  c[1].setAttribute('d', d.far); c[2].setAttribute('d', d.hot); c[3].setAttribute('d', d.near); c[4].setAttribute('d', d.hot);
  c[5].setAttribute('cx', N(J.hd[0])); c[5].setAttribute('cy', N(-J.hd[1])); c[6].setAttribute('d', d.eyes); c[7].setAttribute('d', d.w);
}

// ─── ONE CLOCK FOR ALL FIGURES ───────────────────────────────────────────────
// Only figures on screen move, small ones at 20 frames a second. With the
// phone's "reduce motion" setting only the big one you opened yourself moves.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const live = new Set(); let raf = 0, lastSmall = 0, slow = false, clock = 0, prev = 0;
function tick(now) {
  raf = 0; clock += Math.min(60, now - prev || 0) * (slow ? .4 : 1); prev = now;
  const small = now - lastSmall > 48; if (small) lastSmall = now;
  live.forEach(s => { if (!s.isConnected) { live.delete(s); return; } if (s.classList.contains('big')) moveFrame(s, clock - s._t0); else if (small && !calm()) moveFrame(s, now); });
  if (live.size) raf = requestAnimationFrame(tick);
}
const wake = () => { if (!raf && live.size) { prev = performance.now(); raf = requestAnimationFrame(tick); } };
const eye = new IntersectionObserver(l => { l.forEach(e => { if (e.isIntersecting) { e.target._t0 = clock; live.add(e.target); } else live.delete(e.target); }); wake(); });
function scan() { document.querySelectorAll('svg.mv:not([data-on])').forEach(s => { s.dataset.on = 1; if (!s.closest('.ghost, .ghost-win, .still')) eye.observe(s); }); }
new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });

// ─── THE LITTLE PICTURE NEXT TO EACH EXERCISE ────────────────────────────────
const attr = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function moveThumb(name, sets) {
  const ids = movesFor(name); if (!ids.length) return '';
  return '<button type="button" class="mvt" data-ids="' + ids.join(',') + '" data-name="' + attr(name) + '" data-sets="' + attr(sets) + '" aria-label="Show me ' + attr(name) + '" onclick="event.stopPropagation();openMove(this)">' + moveSvg(ids[0]) + '</button>';
}
export const watchBtn = () => '<button type="button" class="mv-watch" onclick="event.stopPropagation();watchWorkout(this)">▶ Watch this workout</button>';

// ─── EXERCISE WINDOW ─────────────────────────────────────────────────────────
let _list = [], _i = 0;
const flat = b => b.dataset.ids.split(',').map(id => ({ id, name: b.dataset.name, sets: b.dataset.sets, many: b.dataset.ids.includes(',') }));
export function openMove(btn) {
  const box = btn.closest('.workout-card, #workoutContent') || btn.parentElement, all = [...box.querySelectorAll('.mvt')];
  _list = all.flatMap(flat); _i = all.slice(0, all.indexOf(btn)).reduce((n, b) => n + flat(b).length, 0); showMove(0);
}
export function watchWorkout(btn) { const b = (btn.closest('.workout-card') || document.getElementById('workoutContent')).querySelector('.mvt'); if (b) openMove(b); }
export function openMoveId(id) { const g = MOVES[id].c; _list = Object.keys(MOVES).filter(k => MOVES[k].c === g).map(k => ({ id: k, name: MOVES[k].n, sets: '' })); _i = _list.findIndex(x => x.id === id); showMove(0); }
function showMove(dir) {
  const x = _list[_i], m = MOVES[x.id], el = document.getElementById('moveSheet'), n = _list.length; slow = false;
  document.getElementById('mvBody').innerHTML = '<div class="mv-stage" onclick="slowMove()">' + moveSvg(x.id, true) + '<span id="mvSlow">tap for slow motion</span></div>'
    + '<h3 id="mvTitle">' + m.n + '</h3><div class="mv-m">' + m.m + (x.sets ? '<b>' + attr(x.sets) + '</b>' : '') + '</div>'
    + (x.many ? '<div class="mv-from">Part of: ' + attr(x.name) + '</div>' : '')
    + '<ol>' + m.s.split('|').map(s => '<li>' + s + '</li>').join('') + '</ol>' + (m.x ? '<p class="mv-x">' + m.x + '</p>' : '');
  document.getElementById('mvNav').innerHTML = n > 1 ? '<button class="tl-alt" onclick="stepMove(-1)"' + (_i ? '' : ' disabled') + ' aria-label="Previous exercise">‹</button><span>' + (_i + 1) + ' / ' + n + '</span><button class="tl-alt" onclick="stepMove(1)"' + (_i < n - 1 ? '' : ' disabled') + ' aria-label="Next exercise">›</button>' : '';
  document.getElementById('mvBody').scrollTop = 0; el.classList.add('active');
  if (dir && !calm()) document.getElementById('mvBody').animate([{ transform: 'translateX(' + 40 * dir + '%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
export function stepMove(d) { const j = _i + d; if (j < 0 || j >= _list.length) return; _i = j; showMove(d); }
export function slowMove() { slow = !slow; document.getElementById('mvSlow').textContent = slow ? 'slow motion · tap for normal' : 'tap for slow motion'; }
export function closeMove() { document.getElementById('moveSheet').classList.remove('active'); }

// ─── LIBRARY ─────────────────────────────────────────────────────────────────
export function openMoveLib(cat) {
  const c = cat || 'push', el = document.getElementById('moveLib');
  document.getElementById('mlCats').innerHTML = Object.keys(CATS).map(k => '<button class="' + (k === c ? 'on' : '') + '" onclick="openMoveLib(\'' + k + '\')">' + CATS[k] + '</button>').join('');
  const g = document.getElementById('mlGrid'); g.innerHTML = Object.keys(MOVES).filter(k => MOVES[k].c === c).map(k => '<button class="ml-t" onclick="openMoveId(\'' + k + '\')">' + moveSvg(k) + '<span>' + MOVES[k].n + '</span></button>').join('');
  g.scrollTop = 0; el.classList.add('active');
}
export function closeMoveLib() { document.getElementById('moveLib').classList.remove('active'); }

// swipe left and right between exercises
const sheet = document.getElementById('moveSheet'); let sx = null, sy = 0;
if (sheet) {
  sheet.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener('touchend', e => { if (sx === null) return; const t = e.changedTouches[0], dx = t.clientX - sx; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(t.clientY - sy)) stepMove(dx < 0 ? 1 : -1); sx = null; }, { passive: true });
}
