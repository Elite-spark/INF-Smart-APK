/* INF More: real phone / app / device information, backup + restore, and full reset. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), F = window.INFFiles, N = window.INFNative;
  const section = $('more'); if (!section || !F || !N) return;
  const E = () => window.INFDeviceEngine;
  const openedAt = Date.now();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const gb = b => (b / 1073741824 >= 10 ? (b / 1073741824).toFixed(0) : (b / 1073741824).toFixed(1)) + ' GB';
  const mb = b => Math.round(b / 1048576) + ' MB';
  let data = null, ping = null, timer = null;

  async function gather() {
    const d = {}, Dev = N.plugin('Device'), Net = N.plugin('Network'), App = N.plugin('App');
    try { d.info = Dev ? await Dev.getInfo() : null; } catch (e) { /* ignore */ }
    try { d.battery = Dev ? await Dev.getBatteryInfo() : null; } catch (e) { /* ignore */ }
    if (!d.battery && navigator.getBattery) { try { const b = await navigator.getBattery(); d.battery = { batteryLevel: b.level, isCharging: b.charging }; } catch (e) { /* ignore */ } }
    try { d.net = Net ? await Net.getStatus() : null; } catch (e) { /* ignore */ }
    if (!d.net) { const c = navigator.connection; d.net = { connected: navigator.onLine, connectionType: (c && (c.type || c.effectiveType)) || 'unknown' }; }
    try { d.app = App ? await App.getInfo() : null; } catch (e) { /* ignore */ }
    if (!d.info) d.info = { model: 'Web browser', operatingSystem: navigator.platform || '', osVersion: '', webViewVersion: ((navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1]) || '' };
    try { if (navigator.storage && navigator.storage.estimate) d.est = await navigator.storage.estimate(); } catch (e) { /* ignore */ }
    d.devices = E() && E().getStatuses ? E().getStatuses() : [];
    return d;
  }
  async function pingAll() {
    const eng = E(); if (!eng || !eng.ping) return { results: [], avg: null };
    const list = eng.getStatuses(), results = [];
    for (const dev of list) {
      try { results.push({ name: dev.name, ms: await eng.ping(dev.id) }); } catch (e) { results.push({ name: dev.name, error: e.message || 'No reply' }); }
    }
    const ok = results.filter(r => typeof r.ms === 'number');
    return { results, avg: ok.length ? Math.round(ok.reduce((a, r) => a + r.ms, 0) / ok.length) : null };
  }
  function box(title, value, pct, sub) {
    return '<div class="metric-box"><span class="metric-title">' + esc(title) + '</span><span class="metric-number">' + esc(value) +
      '</span><div class="metric-bar-bg"><div class="metric-bar-fill" style="width:' + Math.max(0, Math.min(100, pct || 0)) + '%;"></div></div><span class="metric-sub">' + esc(sub || '') + '</span></div>';
  }
  function render() {
    const d = data; if (!d) return;
    const b = d.battery, info = d.info || {}, boxes = [];
    if (b && typeof b.batteryLevel === 'number' && b.batteryLevel >= 0) { const p = Math.round(b.batteryLevel * 100); boxes.push(box('Battery', p + '%', p, b.isCharging ? 'Charging' : 'On battery')); }
    else boxes.push(box('Battery', '—', 0, 'Not available'));
    if (info.realDiskTotal > 0) { const used = info.realDiskTotal - info.realDiskFree; boxes.push(box('Phone Storage', gb(info.realDiskFree) + ' free', used / info.realDiskTotal * 100, 'of ' + gb(info.realDiskTotal))); }
    else if (d.est && d.est.quota) boxes.push(box('App Storage', mb(d.est.usage || 0), (d.est.usage || 0) / d.est.quota * 100, 'of ' + gb(d.est.quota) + ' available'));
    else boxes.push(box('Storage', '—', 0, 'Not available'));
    const ct = d.net.connectionType || 'unknown', conn = d.net.connected !== false;
    boxes.push(box('Network', conn ? ({ wifi: 'Wi-Fi', cellular: 'Mobile data', none: 'Offline' }[ct] || (ct === 'unknown' ? 'Connected' : ct)) : 'Offline', conn ? 100 : 0, conn ? 'Internet reachable' : 'No connection'));
    const direct = d.devices.length, online = d.devices.filter(x => x.status === 'online').length;
    if (!direct) boxes.push(box('Shelly Latency', '—', 0, 'No direct Shelly devices'));
    else if (ping && ping.avg != null) boxes.push(box('Shelly Latency', ping.avg + ' ms', Math.min(100, ping.avg / 3), online + '/' + direct + ' devices online'));
    else boxes.push(box('Shelly Latency', '—', 0, online + '/' + direct + ' devices online'));
    const mem = typeof info.memUsed === 'number' && info.memUsed > 0 ? info.memUsed : (performance && performance.memory ? performance.memory.usedJSHeapSize : 0);
    boxes.push(box('App Memory', mem ? mb(mem) : '—', mem ? Math.min(100, mem / 5242880) : 0, 'Used by INF Smart'));
    const ver = d.app && d.app.version ? 'v' + d.app.version + (d.app.build ? ' (' + d.app.build + ')' : '') : 'Web version';
    boxes.push(box('App & Phone', ver, 100, [info.manufacturer, info.model, info.operatingSystem && (info.operatingSystem + ' ' + (info.osVersion || ''))].filter(Boolean).join(' · ')));
    $('metrics-grid').innerHTML = boxes.join('');
    const health = document.querySelector('.more-active-text');
    if (health) health.textContent = direct ? online + '/' + direct + ' devices online' : 'Local mode';
    renderActivity();
  }
  function ago(t) {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'Just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function renderActivity() {
    const items = [{ at: openedAt, text: 'Panel opened' }];
    try { JSON.parse(localStorage.getItem('inf_device_events_v1') || '[]').forEach(e => items.push({ at: Date.parse(e.at) || 0, text: (e.deviceName || 'Device') + ' · ' + e.kind + ': ' + (e.detail || '') })); } catch (e) { /* ignore */ }
    try { const lb = JSON.parse(localStorage.getItem('inf_last_backup') || 'null'); if (lb && lb.at) items.push({ at: Date.parse(lb.at), text: 'Backup saved' }); } catch (e) { /* ignore */ }
    items.sort((a, b) => b.at - a.at);
    $('activity-feed-list').innerHTML = items.slice(0, 6).map(i => '<div class="activity-item"><span class="act-dot"></span><div class="act-text"><span>' + esc(i.text) + '</span><span class="act-time">' + esc(ago(i.at)) + '</span></div></div>').join('');
    renderBackupInfo();
  }
  function renderBackupInfo() {
    const el = $('backup-last'); if (!el) return;
    try { const lb = JSON.parse(localStorage.getItem('inf_last_backup') || 'null'); el.textContent = lb && lb.at ? 'Last backup: ' + new Date(lb.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + lb.name : 'No backup saved yet'; }
    catch (e) { el.textContent = 'No backup saved yet'; }
  }
  async function refresh(withPing) {
    data = await gather();
    if (withPing) ping = await pingAll();
    render();
  }

  /* ---- diagnostics ---- */
  async function runDiagnostics() {
    const btn = $('run-diag-btn'), sum = $('diag-summary');
    btn.disabled = true; btn.textContent = 'Scanning…';
    await refresh(true);
    const direct = data.devices.length, bad = ping.results.filter(r => r.error).length;
    const lines = [];
    lines.push(direct ? 'Shelly: ' + (direct - bad) + '/' + direct + ' answered' + (ping.avg != null ? ' · average ' + ping.avg + ' ms' : '') : 'Shelly: no direct devices configured');
    ping.results.filter(r => r.error).forEach(r => lines.push(r.name + ': ' + r.error));
    if (data.net.connected === false) lines.push('Internet: offline');
    sum.textContent = lines.join('  |  ');
    btn.disabled = false; btn.textContent = bad ? bad + ' issue' + (bad > 1 ? 's' : '') : 'Diagnostics OK';
    setTimeout(() => { btn.textContent = 'Run Diagnostics'; }, 3000);
  }

  /* ---- backup / restore / reset ---- */
  const isOurs = k => /^(inf_|desk_)/.test(k) && k !== 'inf_last_backup';
  function collect() { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (isOurs(k)) o[k] = localStorage.getItem(k); } return o; }
  async function backup() {
    const btn = $('backup-save-btn'); btn.disabled = true;
    try {
      const d = data || await gather(), keys = collect(); let reg = null; try { reg = JSON.parse(keys.inf_dynamic_registry_v1 || 'null'); } catch (e) { /* ignore */ }
      const payload = { app: 'INF Smart', format: 1, created: new Date().toISOString(),
        appVersion: d.app && d.app.version || 'web', phone: { model: d.info.model, os: ((d.info.operatingSystem || '') + ' ' + (d.info.osVersion || '')).trim() },
        summary: { settings: Object.keys(keys).length, devices: reg && reg.devices ? reg.devices.length : 0, rooms: reg && reg.rooms ? reg.rooms.length : 0 }, data: keys };
      const name = 'INF-Smart-backup_' + F.stamp() + '.json';
      const info = await F.saveFile('Backups', name, new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'application/json');
      localStorage.setItem('inf_last_backup', JSON.stringify({ at: payload.created, name }));
      F.toast(info.dir === 'DOWNLOADS' ? 'Backup downloaded: ' + name : 'Backup saved: ' + info.path + (info.dir === 'DOCUMENTS' ? ' (Documents)' : ''), 5500);
      renderActivity();
    } catch (e) { F.toast('Backup failed: ' + (e.message || e), 7000); }
    btn.disabled = false;
  }
  function deleteOne(name) {
    return new Promise(resolve => {
      if (!window.indexedDB) { resolve(); return; }
      let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
      try { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = fin; } catch (e) { fin(); }
      setTimeout(fin, 1500);
    });
  }
  const deleteDb = names => Promise.all((names || ['INFSmartLocal']).map(deleteOne));
  async function restore(file) {
    let p;
    try { p = JSON.parse(await file.text()); } catch (e) { F.toast('This file is not a valid backup.', 6000); return; }
    if (!p || p.app !== 'INF Smart' || p.format !== 1 || !p.data || typeof p.data !== 'object') { F.toast('This is not an INF Smart backup file.', 6000); return; }
    const s = p.summary || {};
    if (!confirm('Restore this backup?\nCreated: ' + new Date(p.created).toLocaleString() + '\nDevices: ' + (s.devices || 0) + ' · Rooms: ' + (s.rooms || 0) + '\n\nCurrent devices and settings will be replaced.')) return;
    window.__INF_RESETTING = true;
    try {
      const rm = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (isOurs(k)) rm.push(k); }
      rm.forEach(k => localStorage.removeItem(k));
      Object.keys(p.data).filter(isOurs).forEach(k => localStorage.setItem(k, String(p.data[k])));
    } catch (e) { window.__INF_RESETTING = false; F.toast('Restore failed: ' + (e.message || e), 7000); return; }
    await deleteDb(); location.reload();
  }
  async function resetAll() {
    if (!confirm('Reset the panel to its default state and delete all saved data?\n\n• Devices, rooms and custom names\n• Theme and appearance settings\n• Music library (playlists and imported songs)\n• Saved weather location and backup history\n\nVideos and backup files saved in Documents/INF-Smart are NOT deleted.')) return;
    window.__INF_RESETTING = true;
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* ignore */ }
    try { if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } } catch (e) { /* ignore */ }
    await deleteDb(['INFSmartLocal', 'INFMusicLoungeLibrary']); location.reload();
  }

  /* ---- wiring ---- */
  $('run-diag-btn').addEventListener('click', runDiagnostics);
  $('backup-save-btn').addEventListener('click', backup);
  $('backup-restore-btn').addEventListener('click', () => $('backup-file').click());
  $('backup-file').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) restore(f); });
  $('reset-storage-btn').addEventListener('click', resetAll);
  function onVisibility() {
    clearInterval(timer);
    if (section.classList.contains('active') && !document.hidden) { refresh(true); timer = setInterval(() => refresh(false), 15000); }
  }
  new MutationObserver(onVisibility).observe(section, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', onVisibility);
  const Net = N.plugin('Network'); if (Net && Net.addListener) Net.addListener('networkStatusChange', () => { if (section.classList.contains('active')) refresh(false); });
  renderBackupInfo(); onVisibility();
  window.INFMore = { refresh, runDiagnostics, backup, restore, resetAll, collect };
})();
