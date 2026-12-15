// Settings panel: the rows of options and their handlers.
import { PRESETS, S, $ } from './settings.js';

const pct = v => Math.round(v * 100) + '%';
const UI = [
  ['h', 'Graphics'],
  ['mood', 'Vibe', 'seg', [['sunrise', 'Sunrise'], ['golden', 'Golden'], ['dusk', 'Dusk'], ['day', 'Day'], ['night', 'Night']]],
  ['preset', 'Quality preset', 'seg', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]],
  ['res', 'Resolution', 'range', .5, 1, .05, pct],
  ['refl', 'Reflections', 'seg', [[0, 'Off'], [.35, 'Low'], [.7, 'High']]],
  ['refr', 'Water refraction', 'seg', [[0, 'Off'], [.5, 'Low'], [1, 'High']]],
  ['shadow', 'Shadows', 'seg', [[0, 'Off'], [1024, 'Low'], [2048, 'High']]],
  ['detail', 'Wave detail', 'range', 2, 9, 1, v => v],
  ['trees', 'Forest density', 'range', .2, 1, .05, pct],
  ['bloom', 'Sun glow', 'seg', [[0, 'Off'], [1, 'On']]],
  ['clouds', 'Clouds', 'seg', [[0, 'Off'], [1, 'On']]],
  ['aa', 'Anti-aliasing', 'seg', [[0, 'Off'], [1, 'On']]],
  ['fps', 'Show FPS', 'seg', [[0, 'Off'], [1, 'On']]],
  ['h', 'World'],
  ['cycle', 'Time flows', 'seg', [[0, 'Off'], [1, 'On']]],
  ['mist', 'Morning mist', 'seg', [[0, 'Off'], [1, 'On']]],
  ['rain', 'Passing showers', 'seg', [[0, 'Off'], [1, 'On']]],
  ['camp', 'Family camp', 'seg', [[0, 'Off'], [1, 'On']]],
  ['deer', 'Deer', 'seg', [[0, 'Off'], [1, 'On']]],
  ['h', 'Sound'],
  ['master', 'Master volume', 'range', 0, 1, .05, pct],
  ['engine', 'Engine', 'range', 0, 1, .05, pct],
  ['nature', 'Water and nature', 'range', 0, 1, .05, pct],
  ['music', 'Chill music', 'range', 0, 1, .05, pct],
];
export function renderUI() {
  $('rows').innerHTML = UI.map(([k, label, type, a, b, st, fmt]) => {
    if (k === 'h') return `<h3>${label}</h3>`;
    if (type === 'seg') return `<div class="row"><span>${label}</span><div class="seg" role="group" aria-label="${label}">${a.map(([v, t]) =>
      `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${S[k] === v}">${t}</button>`).join('')}</div></div>`;
    return `<div class="row"><label for="r-${k}">${label} <b id="o-${k}">${fmt(S[k])}</b></label><input id="r-${k}" type="range" min="${a}" max="${b}" step="${st}" value="${S[k]}" data-k="${k}"></div>`;
  }).join('') + (S.preset === 'custom' ? '<p class="note">Custom settings</p>' : '');
}
function markCustom() { const p = PRESETS[S.preset]; if (p && Object.keys(p).some(k => p[k] !== S[k])) S.preset = 'custom'; }
// apply: re-apply settings after a change
export function initSettingsUI(apply) {
  $('rows').addEventListener('click', e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k, v = (k === 'preset' || k === 'mood') ? b.dataset.v : +b.dataset.v;
    if (k === 'preset') Object.assign(S, PRESETS[v], { preset: v }); else { S[k] = v; if (!['mood', 'cycle', 'mist', 'rain', 'camp', 'deer'].includes(k)) markCustom(); }
    apply(); renderUI();
  });
  $('rows').addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k) return; S[k] = +e.target.value;
    const row = UI.find(r => r[0] === k); $('o-' + k).textContent = row[6](S[k]);
    if (!['master', 'engine', 'nature', 'music'].includes(k)) markCustom();
    apply();
  });
  $('rows').addEventListener('change', renderUI);
  $('set').onclick = () => { renderUI(); $('panel').hidden = false; };
  $('close').onclick = () => { $('panel').hidden = true; };
}
