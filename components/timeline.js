// components/timeline.js — TODAY for dated plans: the day in time order.
// One tap on a meal logs its food. Weight, session, water and calories tick
// themselves from what is logged.
const mealId = (ds, id) => 'meal_' + ds + '_' + id;

// Is this item done? One rule for TODAY, the calendar, radar and exports.
export function isItemDone(item, ds, log) {
  log = log || getDayLog(ds);
  if (item.type === 'water') return (Number(log.water) || 0) >= item.waterTarget;
  if (item.auto === 'weight') return typeof log.weight === 'number' || (gs(SK.weights) || []).some(w => w.date === ds);
  if (item.auto === 'workout') { const s = (log.workoutSessions || {}).evening; return !!(s && s.total > 0 && s.done / s.total >= .8); }
  return !!(log.checks || {})[item.id];
}
export function dayDone(ds) {
  const items = dayChecklist(ds), log = getDayLog(ds);
  return { done: items.filter(i => isItemDone(i, ds, log)).length, total: items.length };
}
// Ticking a meal writes its food entry; unticking removes exactly that entry.
export function setItemDone(ds, id, on) {
  const item = dayChecklist(ds).find(i => i.id === id);
  if (!item || item.auto || item.type === 'water') return;
  const log = getDayLog(ds), checks = Object.assign({}, log.checks || {});
  checks[id] = !!on;
  saveDayLogField(ds, { checks });
  if (item.meal) {
    const fl = gs(SK.foodLog) || {}, key = mealId(ds, id);
    const list = (fl[ds] || []).filter(e => e.id !== key);
    if (!on) list.forEach(e => { if (e.for === id) delete e.for; });
    if (on && !list.some(e => e.for === id)) list.push({ id: key, name: item.label, calories: item.meal.cal, protein: item.meal.p, fat: item.meal.f, carbs: item.meal.c, notes: '', ts: Date.now() });
    if (list.length) fl[ds] = list; else delete fl[ds];
    ss(SK.foodLog, fl);
  }
}
const refresh = food => { if (food) dispatch('FOOD_LOGGED'); dispatch('DAY_SAVED'); renderTodayChecklist(); };
export function tlTap(id) {
  const ds = document.getElementById('todayChecklistContainer').dataset.renderedFor;
  if (ds !== todayStr()) { dispatch('PLAN_CHANGED'); return; }   // left open past midnight
  const item = dayChecklist(ds).find(i => i.id === id); if (!item) return;
  if (item.auto === 'workout') { goTab('workouts'); return; }
  if (item.auto === 'weight') { quickEdit('weight'); return; }
  if (item.type === 'water') { addWater(.25); return; }
  if (item.meal && swapFor(ds, id)) { openFoodModal(); return; } // typed by hand: edit it there, never drop it on a tap
  setItemDone(ds, id, !isItemDone(item, ds)); refresh(!!item.meal);
}
// "Ate something else": the meal only counts once something is added in the food window.
let _swap = null;
export function tlOther(id) { _swap = { ds: todayStr(), id }; openFoodModal(); }
export function endSwap() { _swap = null; }
export function swapMeal(ds) {
  if (!_swap || _swap.ds !== ds) return null;
  const { id } = _swap; saveDayLogField(ds, { checks: { ...(getDayLog(ds).checks || {}), [id]: true } });
  setTimeout(() => refresh(false)); return id;
}
export function swapFor(ds, id) {
  const l = ((gs(SK.foodLog) || {})[ds] || []).filter(e => e.for === id);
  return l.length ? { name: l.map(e => e.name).join(', '), cal: l.reduce((a, e) => a + (Number(e.calories) || 0), 0) } : null;
}
const mins = t => { const [h, m] = t.split(':').map(Number); return ((h * 60 + m) - 240 + 1440) % 1440; };
const nowMins = () => { const d = new Date(); return ((d.getHours() * 60 + d.getMinutes()) - 240 + 1440) % 1440; };
export function tlCatchUp() {
  const ds = todayStr(), now = nowMins(); let food = false;
  dayChecklist(ds).forEach(i => { if (!i.auto && i.type !== 'water' && mins(i.time) <= now && !isItemDone(i, ds)) { setItemDone(ds, i.id, true); if (i.meal) food = true; } });
  refresh(food);
}
export function addWater(n) {
  const ds = todayStr(), cur = Number(getDayLog(ds).water) || 0;
  saveDayLogField(ds, { water: Math.max(0, Math.min(20, Math.round((cur + n) * 100) / 100)) });
  dispatch('DAY_SAVED'); renderTodayChecklist();
}

export function renderTimeline(box) {
  const ds = todayStr(), items = dayChecklist(ds), log = getDayLog(ds), now = nowMins();
  box.dataset.renderedFor = ds;
  const open = items.filter(i => !isItemDone(i, ds, log));
  // a weigh-in missed this morning cannot be made up later today
  const due = open.filter(i => i.type !== 'water' && mins(i.time) <= now && !(i.auto === 'weight' && now - mins(i.time) > 180)), next = due.length ? due[due.length - 1] : open.find(i => i.type !== 'water' && mins(i.time) > now);
  const lateN = due.filter(i => !i.auto).length;
  let h = '';
  if (next) {
    const btn = next.auto === 'workout' ? 'OPEN SESSION' : next.auto === 'weight' ? 'LOG WEIGHT' : next.meal ? 'ATE IT' : 'DONE';
    h += '<div class="tl-now"><div class="tl-now-t">' + (mins(next.time) <= now - 150 ? 'NOT TICKED YET · ' + formatTime(next.time) : mins(next.time) <= now ? 'NOW' : 'NEXT · ' + formatTime(next.time)) + '</div><h3>' + next.label + '</h3><p>' + next.sub + '</p>' + (next.meal ? '<div class="tl-mac">' + next.meal.cal + ' cal · ' + next.meal.p + 'g protein</div>' : '')
      + '<div class="tl-btns"><button class="tl-go" onclick="tlTap(\'' + next.id + '\')">' + btn + '</button>' + (next.meal ? '<button class="tl-alt" onclick="tlOther(\'' + next.id + '\')">ate something else</button>' : '') + '</div>'
      + (lateN > 1 ? '<button class="tl-catch" onclick="tlCatchUp()">I did all ' + lateN + ' up to now</button>' : '') + '</div>';
  } else h += '<div class="tl-now all"><h3>Everything done</h3><p>Water, then sleep.</p></div>';
  h += '<div class="tl-list">' + items.filter(i => i.type !== 'water').map(i => {
    const d = isItemDone(i, ds, log), sw = d && i.meal && swapFor(ds, i.id);
    return '<button class="tl-i' + (d ? ' done' : '') + (next && i.id === next.id ? ' cur' : '') + (i.auto ? ' auto' : '') + '" data-id="' + i.id + '" onclick="tlTap(\'' + i.id + '\')"><span class="tl-t">' + formatTime(i.time) + '</span><span class="tl-c">✓</span><span class="tl-b"><b>' + (sw ? esc(sw.name) : i.label) + '</b>' + (d ? '' : '<i>' + i.sub + '</i>') + '</span>' + (i.meal ? '<span class="tl-k">' + (sw ? sw.cal : i.meal.cal) + '</span>' : i.auto ? '<span class="tl-k">auto</span>' : '') + '</button>';
  }).join('') + '</div>';
  box.innerHTML = h;
  const v = dayDone(ds), pct = v.total ? Math.round(v.done / v.total * 100) : 0;
  const a = document.getElementById('todayPct'), b = document.getElementById('todayFill');
  if (a) a.textContent = pct + '%'; if (b) b.style.width = pct + '%';
  fxCard(ds, next ? next.id : 'all'); fxDay(ds, pct);
}
