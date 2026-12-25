/* INF native helpers: Capacitor plugin access, file saving (Documents/INF-Smart), sharing and a global toast.
 * In a normal browser the same calls fall back to a download so the page still works for testing. */
(function () {
  'use strict';
  const ROOT = 'INF-Smart';
  const DIRS = ['DOCUMENTS', 'EXTERNAL', 'DATA'];   // first one that works is used
  const pad = n => String(n).padStart(2, '0');
  function plugin(name) {
    try { return window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? (window.Capacitor.Plugins || {})[name] || null : null; }
    catch (e) { return null; }
  }
  function stamp(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '_' + pad(d.getHours()) + '-' + pad(d.getMinutes()) + '-' + pad(d.getSeconds()); }
  function toast(msg, ms) {
    let t = document.getElementById('inf-global-toast');
    if (!t) { t = document.createElement('div'); t.id = 'inf-global-toast'; t.className = 'inf-global-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms || 3600);
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => { const s = String(r.result); resolve(s.slice(s.indexOf(',') + 1)); };
      r.onerror = () => reject(r.error || new Error('Could not read the data'));
      r.readAsDataURL(blob);
    });
  }
  function webDownload(name, blob) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function ensurePermission(fs) {
    try { const st = await fs.checkPermissions(); if (st && st.publicStorage && st.publicStorage !== 'granted') await fs.requestPermissions(); } catch (e) { /* not needed on newer Android */ }
  }
  /* Streaming writer: write(blob) as many times as needed, then close(). Chunks are appended to the file as they arrive. */
  async function openWriter(subdir, name, mime) {
    const dirs = subdir === 'Recordings' ? ['DATA'] : DIRS; // recordings stay private to the app
    const fs = plugin('Filesystem'), rel = ROOT + (subdir ? '/' + subdir : '') + '/' + name;
    if (!fs) {
      const parts = [];
      return { native: false, path: name, write: async b => { if (b && b.size) parts.push(b); }, close: async () => { webDownload(name, new Blob(parts, { type: mime || 'application/octet-stream' })); return { path: name, uri: null, dir: 'DOWNLOADS' }; } };
    }
    await ensurePermission(fs);
    let dir = null, first = true, failed = null, chain = Promise.resolve();
    async function put(b64) {
      if (first) {
        let err;
        for (const d of (dir ? [dir] : dirs)) {
          try { await fs.writeFile({ path: rel, data: b64, directory: d, recursive: true }); dir = d; first = false; return; } catch (e) { err = e; }
        }
        throw err || new Error('Could not write the file');
      }
      await fs.appendFile({ path: rel, data: b64, directory: dir });
    }
    return {
      native: true, path: rel,
      write(blob) {
        if (!blob || !blob.size) return chain;
        chain = chain.then(async () => { if (failed) return; try { await put(await blobToBase64(blob)); } catch (e) { failed = e; } });
        return chain;
      },
      async close() {
        await chain; if (failed) throw failed; if (first) throw new Error('Nothing was written');
        let uri = null; try { uri = (await fs.getUri({ path: rel, directory: dir })).uri; } catch (e) { /* optional */ }
        return { path: rel, uri, dir };
      }
    };
  }
  async function saveFile(subdir, name, blob, mime) { const w = await openWriter(subdir, name, mime); await w.write(blob); return w.close(); }
  async function list(subdir) {
    const fs = plugin('Filesystem'); if (!fs) return [];
    const out = [], seen = new Set();
    for (const d of DIRS) {
      try {
        const r = await fs.readdir({ path: ROOT + (subdir ? '/' + subdir : ''), directory: d });
        for (const f of (r.files || [])) { if (f.type === 'directory' || seen.has(f.name)) continue; seen.add(f.name); out.push({ name: f.name, size: f.size || 0, mtime: f.mtime || 0, uri: f.uri || null, dir: d, path: ROOT + (subdir ? '/' + subdir : '') + '/' + f.name }); }
      } catch (e) { /* folder not there in this location */ }
    }
    return out.sort((a, b) => b.mtime - a.mtime);
  }
  async function remove(item) { const fs = plugin('Filesystem'); if (!fs) return; await fs.deleteFile({ path: item.path, directory: item.dir }); }
  async function share(item) {
    const sh = plugin('Share'), fs = plugin('Filesystem');
    if (!sh) { toast('Sharing is available in the Android app.'); return; }
    let uri = item.uri; if (!uri && fs) { try { uri = (await fs.getUri({ path: item.path, directory: item.dir })).uri; } catch (e) { /* ignore */ } }
    if (!uri) { toast('This file cannot be shared.'); return; }
    await sh.share({ title: item.name, files: [uri] });
  }
  function fileSrc(uri) { return window.Capacitor && window.Capacitor.convertFileSrc ? window.Capacitor.convertFileSrc(uri) : uri; }
  window.INFNative = { plugin };
  window.INFFiles = { ROOT, stamp, toast, openWriter, saveFile, list, remove, share, fileSrc, isNative: () => !!plugin('Filesystem') };
})();
