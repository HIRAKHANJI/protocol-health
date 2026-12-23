// components/fx.js — movement and feedback. Looks only: nothing here reads or
// writes data, and everything switches off with the phone's "reduce motion" setting.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.2,.8,.2,1)', glide = 'cubic-bezier(.45,.05,.15,1)', away = 'cubic-bezier(.4,0,.9,.6)';
export const ORDER = ['today', 'workouts', 'track', 'months', 'plan', 'nutrition', 'rules'];

export function fxRun(el, frames, ms, curve) { if (el && el.animate && !calm()) el.animate(frames, { duration: ms || 320, easing: curve || ease }); }

// A picture of what is leaving, laid over the page while the new screen comes in.
// It has no ids, cannot be tapped and is gone after the move.
function ghost(el, top) {
  const r = el.getBoundingClientRect(), g = el.cloneNode(true), box = document.createElement('div');
  [g, ...g.querySelectorAll('[id]')].forEach(x => x.removeAttribute('id'));
  g.querySelectorAll('[name]').forEach(x => x.removeAttribute('name'));
  box.className = 'ghost'; box.inert = true; box.setAttribute('aria-hidden', 'true');
  box.style.top = top + 'px';
  g.style.cssText += ';position:absolute;margin:0;left:' + r.left + 'px;top:' + (r.top - top) + 'px;width:' + r.width + 'px;height:' + r.height + 'px;';
  box.appendChild(g); document.body.appendChild(box);
  return { box, g };
}
function leave(node, box, frames, ms, curve) {
  const end = () => box.remove(), a = node.animate(frames, { duration: ms, easing: curve || glide, fill: 'forwards' });
  a.onfinish = end; a.oncancel = end; setTimeout(end, ms + 400);
}

// Swap the content of a box sideways: old one out, new one in (calendar months).
export function fxSwap(el, dir, draw) {
  if (calm() || !el || !el.animate) { draw(); return; }
  const top = Math.max(0, el.getBoundingClientRect().top), { box, g } = ghost(el, top);
  draw(); leave(g, box, [{ transform: 'none' }, { transform: 'translateX(' + -100 * dir + 'vw)' }], 420);
  fxRun(el, [{ transform: 'translateX(' + 100 * dir + 'vw)' }, { transform: 'none' }], 420, glide);
}

// Pages: the old one slides out whole, the new one follows block by block from the side you head to.
let _at = 'today', _off = 0;
export function fxLeave(id) {
  const old = document.getElementById('tab-' + _at); document.querySelectorAll('.ghost.page').forEach(g => g.remove());
  if (id === _at || !old || !old.classList.contains('active') || calm() || !old.animate || !window._PH_INIT_DONE) return;
  const dir = ORDER.indexOf(id) >= ORDER.indexOf(_at) ? 1 : -1;
  const { box, g } = ghost(old, 0); box.classList.add('page');
  // once the new page is in place, keep the picture below the header and its buttons
  queueMicrotask(() => { const el = document.getElementById('tab-' + id); if (el) box.style.clipPath = 'inset(' + Math.max(0, el.getBoundingClientRect().top) + 'px 0 0 0)'; });
  leave(g, box, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + -100 * dir + 'vw)', opacity: .35 }], 440);
}
export function fxPage(id) {
  const el = document.getElementById('tab-' + id); if (!el || id === _at) return;
  const dir = ORDER.indexOf(id) >= ORDER.indexOf(_at) ? 1 : -1; _at = id;
  document.querySelectorAll('.section.enter').forEach(s => s.classList.remove('enter'));
  el.style.setProperty('--dx', 100 * dir + 'vw');
  el.classList.add('enter');
  clearTimeout(_off); _off = setTimeout(() => el.classList.remove('enter'), 1200);
}

// Windows: settings slide in like a page, sheets rise from the bottom, the rest
// grow out of the spot you tapped. Closing plays the same move backwards.
const WIN = '.modal-overlay, .export-overlay, .settings-overlay, .popup-overlay, .level-modal-overlay, .food-modal-overlay, .notes-mgr-overlay, .qs';
let _tap = { x: innerWidth / 2, y: innerHeight / 2 };
document.addEventListener('pointerdown', e => { _tap = { x: e.clientX, y: e.clientY }; }, true);
const kind = o => o.matches('.settings-overlay') ? 'side' : o.matches('.food-modal-overlay, .level-modal-overlay, .qs') ? 'sheet' : 'grow';
const OUT = { side: { transform: 'translateX(100%)' }, sheet: { transform: 'translateY(100%)' }, grow: { transform: 'scale(.25)', opacity: 0 } };
const _from = new WeakMap();
function winOpen(o) {
  const k = kind(o), p = k === 'side' ? o : o.firstElementChild; if (!p) return;
  if (k === 'grow') { const r = p.getBoundingClientRect(), at = (_tap.x - r.left) + 'px ' + (_tap.y - r.top) + 'px'; p.style.transformOrigin = at; _from.set(o, at); }
  fxRun(p, [OUT[k], { transform: 'none', opacity: 1 }], k === 'grow' ? 300 : 360);
  if (k !== 'side') fxRun(o, [{ backgroundColor: 'transparent' }, {}], 260);
}
function winClose(o) {
  if (!o.animate || calm()) return;
  const k = kind(o), c = o.cloneNode(true), inner = c.firstElementChild; if (!inner) return;
  [c, ...c.querySelectorAll('[id]')].forEach(x => x.removeAttribute('id'));
  c.classList.add('active', 'ghost-win'); c.inert = true; c.setAttribute('aria-hidden', 'true');
  document.body.appendChild(c); c.scrollTop = o._y || 0;
  if (k === 'grow') inner.style.transformOrigin = _from.get(o) || '50% 50%';
  if (k !== 'side') c.animate([{}, { backgroundColor: 'transparent' }], { duration: 220, fill: 'forwards' });
  leave(k === 'side' ? c : inner, c, [{ transform: 'none', opacity: 1 }, OUT[k]], 230, away);
}
const _seen = new MutationObserver(list => new Set(list.map(m => m.target)).forEach(o => {
  const on = o.classList.contains('active'); if (on === !!o._on) return;
  o._on = on; on ? winOpen(o) : winClose(o);
}));
document.querySelectorAll(WIN).forEach(o => { o._on = o.classList.contains('active'); o.addEventListener('scroll', () => { o._y = o.scrollTop; }, { passive: true }); _seen.observe(o, { attributes: true, attributeFilter: ['class'] }); });

// The big card on TODAY: when one thing is done the next one slides in.
let _card = null;
export function fxCard(ds, id) {
  const c = document.querySelector('.tl-now'), k = ds + id;
  if (_card && _card !== k && _card.slice(0, 10) === ds) fxRun(c, [{ transform: 'translateX(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], 380);
  _card = k;
}

// The glow behind the header takes the colour of the current phase.
export function fxVibe(color) { document.documentElement.style.setProperty('--vibe', color || '#c8f542'); }

// Bars and numbers move from the old value to the new one instead of jumping.
const _last = {};
export function fxTiles(box) {
  box.querySelectorAll('.qt').forEach((t, i) => {
    const bar = t.querySelector('.qt-bar i'), val = t.querySelector('.qt-v'), now = bar ? bar.style.width : '', txt = val.textContent, was = _last[i];
    if (was && bar && was.w !== now) fxRun(bar, [{ width: was.w || '0%' }, { width: now }], 550);
    if (was && was.t !== txt) fxRun(val, [{ transform: 'translateY(9px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 340);
    _last[i] = { w: now, t: txt };
  });
}

// Finishing the day gets one small moment. Only when it happens, not on every open.
let _day = null;
export function fxDay(ds, pct) {
  if (_day && _day.ds === ds && _day.pct < 100 && pct === 100) {
    const c = document.querySelector('.tl-now');
    fxRun(c, [{ transform: 'scale(.94)', boxShadow: '0 0 0 0 rgba(61,220,132,.6)' }, { transform: 'scale(1.02)', offset: .5 }, { transform: 'none', boxShadow: '0 0 0 28px rgba(61,220,132,0)' }], 900);
    buzz([18, 50, 18]);
  }
  _day = { ds, pct };
}
function buzz(p) { try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.isActive) navigator.vibrate(p); } catch (e) { /* no motor */ } }

// Taps answer back. Most taps redraw the list, so the new copy of the same button is found by its action.
const POP = '.tl-i, .tr-set, .tr-do, .tl-go, .tr-all, .check-item';
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest(POP); if (!b) return;
  buzz(9);
  const k = b.getAttribute('onclick'), live = b.isConnected ? b : k && [...document.querySelectorAll(POP)].find(x => x.getAttribute('onclick') === k);
  if (live) fxRun(live.querySelector('.tl-c, .tr-box') || live, [{ transform: 'scale(.82)' }, { transform: 'scale(1.12)', offset: .55 }, { transform: 'none' }], 300);
});
