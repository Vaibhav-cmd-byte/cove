// Tiny event bus: activities announce what happened ("fire.lit", "tea.poured"), and audio, prompts and the journal listen.
const map = new Map();
export const events = {
  on(name, fn) { if (!map.has(name)) map.set(name, new Set()); map.get(name).add(fn); return () => map.get(name).delete(fn); },
  off(name, fn) { map.get(name)?.delete(fn); },
  emit(name, data) { const s = map.get(name); if (s) for (const fn of [...s]) { try { fn(data); } catch (e) { console.error(e); } } },
};
