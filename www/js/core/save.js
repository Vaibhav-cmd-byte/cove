// One save file for everything that should survive a reload (journal, time of day, camp state, what you carry).
// Settings keep their own key ('cove.settings') so graphics choices never mix with progress.
const KEY = 'cove.save';
let data = {};
try { data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { data = {}; }
// one-time move of the old separate journal into the save file
try { const old = localStorage.getItem('cove.journal'); if (old && !data.journal) { data.journal = JSON.parse(old); localStorage.removeItem('cove.journal'); } } catch (e) {}
let timer = 0;
const flush = () => { timer = 0; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };
export const save = {
  get(k, fallback) { return k in data ? data[k] : fallback; },
  set(k, v) { data[k] = v; if (!timer) timer = setTimeout(flush, 400); },   // batched, never blocks a frame
  flush,
};
addEventListener('pagehide', flush);
