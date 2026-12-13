// Arma www/index.html a partir de src/miflota.html (la misma app que corre en Claude).
// Uso: node tools/build.js   (lee la versión de package.json)
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
let h = fs.readFileSync(path.join(root, 'src/miflota.html'), 'utf8');

const rep = (a, b) => { if (!h.includes(a)) throw new Error('No encontré: ' + a); h = h.split(a).join(b); };
// librerías locales (funcionan sin internet)
rep('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js', 'lib/exceljs.min.js');
rep('https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js', 'lib/docx.umd.js');
rep('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'lib/xlsx.full.min.js');
// fotos guardadas en Supabase Storage
h = h.replace(/\/_blob\/\$\{esc\(([^)]*)\)\}/g, (_, x) => '${esc(mfBlob(' + x + '))}');
if (h.includes('/_blob/')) throw new Error('Quedó una ruta /_blob/ sin convertir');
// textos: la lectura no siempre la hace Claude
h = h.split('Claude está leyendo').join('Leyendo').split('Claude lee la matrícula').join('La app lee la matrícula');
// capa propia antes del código de la app
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'app.config.json'), 'utf8'));
const conf = `<script>window.MF_CONFIG=${JSON.stringify({ url: cfg.supabaseUrl, anon: cfg.supabaseAnonKey, repo: cfg.githubRepo, version: pkg.version })};</script>`;
h = h.replace(/<meta name="viewport" content="([^"]*)">/, (m, c) => `<meta name="viewport" content="${c.includes('viewport-fit') ? c : c + ', viewport-fit=cover'}">`);
const i = h.indexOf('<script>');
h = h.slice(0, i) + `<meta name="theme-color" content="#164aa6">\n<script src="lib/supabase.js"></script>\n${conf}\n<script src="shim.js"></script>\n` + h.slice(i);
fs.writeFileSync(path.join(root, 'www/index.html'), h);
console.log('www/index.html listo · versión', pkg.version);
