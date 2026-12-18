// Builds dist/portal: Cove for game portals. Self-contained (nothing loaded from other sites), without the radio,
// the "install app" button and the fullscreen button (portals have their own).
// Run after scripts/vendor.sh:  node scripts/portal.mjs   then zip the *contents* of dist/portal.
// For Game Jolt add --fullscreen: phones get the game with the browser bar on top there, so the button stays.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), src = path.join(root, 'www'), args = process.argv.slice(2), keepFull = args.includes('--fullscreen'), out = path.resolve(root, args.find(a => !a.startsWith('--')) || 'dist/portal');
if (!fs.existsSync(path.join(src, 'vendor/three.module.js'))) { console.error('run scripts/vendor.sh first'); process.exit(1); }
if (fs.existsSync(out)) { console.error(out + ' already exists: delete it or pass another folder'); process.exit(1); }
const put = (rel, data) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const must = (t, re, to, what) => { if (!re.test(t)) throw new Error('portal build: could not find ' + what); return t.replace(re, to); };

// scripts: follow the imports from main.js, take only what is used, and write plain relative paths (no import map needed)
const seen = new Set(), isRadio = rel => rel === 'js/activities/radio.js';
function script(rel) {
  if (seen.has(rel)) return; seen.add(rel);
  const code = fs.readFileSync(isRadio(rel) ? path.join(root, 'portal/radio.js') : path.join(src, rel), 'utf8');
  put(rel, code.replace(/(\bfrom\s*|\bimport\s*)(['"])([^'"\n]+)\2/g, (all, kw, q, spec) => {
    const to = spec === 'three' ? 'vendor/three.module.js' : spec.startsWith('three/addons/') ? 'vendor/jsm/' + spec.slice(13) : spec.startsWith('.') ? path.posix.join(path.posix.dirname(rel), spec) : null;
    if (!to || !to.endsWith('.js')) return all;
    script(to); let r = path.posix.relative(path.posix.dirname(rel), to); if (!r.startsWith('.')) r = './' + r;
    return kw + q + r + q;
  }));
}
script('js/main.js');

let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
const face = (fam, w, f) => `@font-face{font-family:"${fam}";font-weight:${w};font-display:swap;src:url(fonts/${f}.woff2) format("woff2")}`;
html = must(html, /<link rel="preconnect"[^>]*>\s*<link href="https:\/\/fonts\.googleapis[^>]*>/, '<style>' + [face('Red Hat Display', 500, 'RedHatDisplay-Medium'), face('Red Hat Display', 800, 'RedHatDisplay-ExtraBold'), face('Red Hat Text', 400, 'RedHatText-Regular'), face('Red Hat Text', 500, 'RedHatText-Medium')].join('') + `\n#radioBtn,#inst${keepFull ? '' : ',#full'}{display:none!important}</style>`, 'font links');
html = must(html, /<!--radio-->[\s\S]*?<!--\/radio-->/, '<div id="radioPanel" hidden></div>', 'radio panel');
html = must(html, /<script async src="https:\/\/cdn\.jsdelivr[^>]*><\/script>\s*<script type="importmap">[\s\S]*?<\/script>\s*/, '', 'import map');
html = must(html, /<link rel="manifest"[^>]*>\s*/, '', 'manifest link');
html = html.replace(/<meta name="claude:search"[^>]*>\s*/, '');
put('index.html', html);

const copy = (from, rel) => fs.cpSync(from, path.join(out, rel), { recursive: true });
copy(path.join(src, 'models'), 'models'); copy(path.join(src, 'yoga'), 'yoga'); copy(path.join(src, 'icons/icon-192.png'), 'icons/icon-192.png'); copy(path.join(root, 'portal/fonts'), 'fonts');
put('status.json', '{"state": "ok"}\n');

// nothing may point at another site
const files = fs.readdirSync(out, { recursive: true }).filter(f => fs.statSync(path.join(out, f)).isFile());
const bad = files.filter(f => /\.(js|html)$/.test(f) && !f.startsWith('vendor')).flatMap(f => [...fs.readFileSync(path.join(out, f), 'utf8').matchAll(/(?:src|href)=["']https?:[^"']+|fetch\(["']https?:[^"']+|\.src\s*=\s*["']https?:[^"']+|youtube\.com|somafm\.com|radioparadise\.com/gi)].map(m => f + ': ' + m[0]));
if (bad.length) { console.error('outside links left in the portal build:\n' + bad.join('\n')); process.exit(1); }
console.log(`portal build ready: ${files.length} files, ${(files.reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0) / 1e6).toFixed(1)} MB in ${out}`);
