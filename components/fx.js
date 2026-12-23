// components/fx.js — movement and feedback. Looks only: nothing here reads or
// writes data, and everything switches off with the phone's "reduce motion" setting.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.2,.8,.2,1)';
export const ORDER = ['today', 'workouts', 'track', 'months', 'plan', 'nutrition', 'rules'];

export function fxRun(el, frames, ms) { if (el && el.animate && !calm()) el.animate(frames, { duration: ms || 320, easing: ease }); }
export function fxSlide(el, dir) { fxRun(el, [{ opacity: 0, transform: 'translateX(' + 28 * dir + 'px)' }, { opacity: 1, transform: 'none' }], 300); }

// Pages come in from the side you are heading to, one block after another.
let _at = 'today', _off = 0;
export function fxPage(id) {
  const el = document.getElementById('tab-' + id); if (!el || id === _at) return;
  const dir = ORDER.indexOf(id) >= ORDER.indexOf(_at) ? 1 : -1; _at = id;
  document.querySelectorAll('.section.enter').forEach(s => s.classList.remove('enter'));
  el.style.setProperty('--dx', 26 * dir + 'px');
  el.classList.add('enter');
  clearTimeout(_off); _off = setTimeout(() => el.classList.remove('enter'), 1100);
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
