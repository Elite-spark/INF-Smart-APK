// Copies the static site into www/ for Capacitor and makes it work without internet:
//   - Google Fonts  -> local woff2 files (from the @fontsource npm packages)
//   - Lucide icons  -> local script (from the lucide npm package)
//   - Unsplash wallpapers -> downloaded once at build time and referenced locally
// Anything that cannot be localized (for example no internet while building) is left as it was.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
const IMG_RE = /https:\/\/images\.unsplash\.com\/[^"'\s)<>]+/g;

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}
const rel = (fromFile, toFile) => path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');

async function download(url, destNoExt) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 2000) throw new Error('reply too small');
    const type = r.headers.get('content-type') || '';
    const file = destNoExt + (type.includes('webp') ? '.webp' : type.includes('png') ? '.png' : '.jpg');
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf);
    return file;
  } finally { clearTimeout(timer); }
}

async function localizeImages(dir, opts) {
  const pattern = (opts && opts.pattern) || IMG_RE, log = (opts && opts.log) || console.log;
  const files = walk(dir).filter(f => /\.(html|css|js)$/.test(f));
  const groups = new Map();                           // photo id -> { variants: Map(url -> width) }
  for (const f of files) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(new RegExp(pattern.source, 'g'))) {
      let u; try { u = new URL(m[0]); } catch (e) { continue; }
      const id = (u.pathname.match(/photo-[\w-]+/) || [u.pathname.replace(/\W+/g, '-')])[0];
      if (!groups.has(id)) groups.set(id, new Map());
      groups.get(id).set(m[0], Number(u.searchParams.get('w')) || 0);
    }
  }
  const mapping = new Map();                          // original url -> absolute local file
  for (const [id, variants] of groups) {
    const sorted = [...variants.entries()].sort((a, b) => a[1] - b[1]);
    const thumbUrl = sorted[0][0], fullUrl = sorted[sorted.length - 1][0];
    try {
      const full = await download(fullUrl, path.join(dir, 'assets/img', id + '-full'));
      const thumb = thumbUrl === fullUrl ? full : await download(thumbUrl, path.join(dir, 'assets/img', id + '-thumb'));
      for (const [url, w] of variants) mapping.set(url, (w && w <= 800 && thumb) ? thumb : full);
    } catch (e) { log('  could not download ' + id + ' (' + e.message + ') - the online address is kept'); }
  }
  let changed = 0;
  for (const f of files) {
    let text = fs.readFileSync(f, 'utf8'), edited = text;
    for (const [url, local] of mapping) edited = edited.split(url).join(rel(f, local));
    if (edited !== text) { fs.writeFileSync(f, edited); changed++; }
  }
  log(`images: ${mapping.size} of ${[...groups.values()].reduce((n, v) => n + v.size, 0)} addresses made local in ${changed} file(s)`);
  return { groups: groups.size, localized: mapping.size };
}

function localizeFontsAndIcons(dir) {
  const idx = path.join(dir, 'index.html'); let html = fs.readFileSync(idx, 'utf8');
  const lucide = path.join(root, 'node_modules/lucide/dist/umd/lucide.min.js');
  if (fs.existsSync(lucide) && html.includes('https://unpkg.com/lucide@latest')) {
    fs.mkdirSync(path.join(dir, 'assets/vendor'), { recursive: true });
    fs.copyFileSync(lucide, path.join(dir, 'assets/vendor/lucide.min.js'));
    html = html.replace('https://unpkg.com/lucide@latest', 'assets/vendor/lucide.min.js');
  }
  const families = [['manrope', 'Manrope', [300, 400, 500, 600, 700, 800]], ['outfit', 'Outfit', [300, 400, 500, 600, 700]]];
  let css = '';
  for (const [pkg, name, weights] of families) for (const w of weights) {
    const src = path.join(root, 'node_modules/@fontsource', pkg, 'files', `${pkg}-latin-${w}-normal.woff2`);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.join(dir, 'assets/fonts'), { recursive: true });
    fs.copyFileSync(src, path.join(dir, 'assets/fonts', path.basename(src)));
    css += `@font-face{font-family:'${name}';font-style:normal;font-weight:${w};font-display:swap;src:url('${path.basename(src)}') format('woff2');}\n`;
  }
  if (css) {
    fs.writeFileSync(path.join(dir, 'assets/fonts/fonts.css'), css);
    html = html.replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, '<link rel="stylesheet" href="assets/fonts/fonts.css">');
  }
  fs.writeFileSync(idx, html);
}

async function main() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const item of ['index.html', 'INF_Clock_Embedded.html', 'css', 'js', 'assets']) {
    const from = path.join(root, item);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(out, item), { recursive: true });
  }
  localizeFontsAndIcons(out);
  if (process.env.SKIP_ASSET_DOWNLOAD !== '1') await localizeImages(out);
  const left = walk(out).filter(f => /\.(html|css|js)$/.test(f)).flatMap(f => (fs.readFileSync(f, 'utf8').match(/https:\/\/(images\.unsplash\.com|fonts\.googleapis\.com|unpkg\.com|placehold\.co)[^"'\s)<>]*/g) || []).map(u => path.basename(f) + ': ' + u.slice(0, 70)));
  console.log('www ready:', fs.readdirSync(out).join(', '));
  if (left.length) console.log('still online (' + left.length + '):\n  ' + left.slice(0, 6).join('\n  '));
}
module.exports = { localizeImages, localizeFontsAndIcons };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
