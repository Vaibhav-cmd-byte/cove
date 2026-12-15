// The one context button: activities offer an action ("dock", "pick up", "light fire"); the closest/most recent offer wins.
const offers = new Map(); let shown = null;
const el = () => document.getElementById('ctx');
function refresh() {
  let best = null; for (const o of offers.values()) if (!best || o.priority > best.priority) best = o;
  const b = el(); if (!b) return;
  if (!best) { b.hidden = true; shown = null; return; }
  if (shown !== best) { shown = best; b.querySelector('span').textContent = best.label; }
  b.hidden = false;
}
export const contextButton = {
  offer(id, label, onPress, priority = 0) { const o = offers.get(id); if (o && o.label === label) { o.onPress = onPress; return; } offers.set(id, { id, label, onPress, priority }); refresh(); },
  withdraw(id) { if (offers.delete(id)) refresh(); },
  init() { const b = el(); if (b) b.addEventListener('click', e => { e.stopPropagation(); shown?.onPress?.(); }); },
};
