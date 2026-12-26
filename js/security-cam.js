/* INF Security: live camera feed (front / rear), switch, record to phone, recordings list. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), F = window.INFFiles;
  const section = $('security'), box = $('cam-viewport-box');
  if (!section || !box || !F) return;
  const title = $('cam-title-text'), overlay = box.querySelector('.cam-overlay-text'), msg = $('cam-message'), msgText = $('cam-message-text');
  const recBtn = $('cam-rec-btn'), switchBtn = $('switch-cam-btn'), badge = $('cam-rec-badge'), filesBtn = $('cam-files-btn');
  const video = document.createElement('video');
  video.id = 'cam-video'; video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
  box.insertBefore(video, box.firstChild);

  let stream = null, facing = 'environment', busy = false, wantOn = false, rec = null, recName = '', recStart = 0, tick = null;

  const label = () => (facing === 'user' ? 'CAM-02: Front Camera' : 'CAM-01: Rear Camera');
  function setMsg(text, retry) {
    msgText.textContent = text || ''; msg.hidden = !text; $('cam-retry-btn').hidden = !retry;
  }
  function friendly(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Camera permission is blocked. Allow the camera for INF Smart in the phone settings, then press Try again.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera was found on this device.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'The camera is being used by another app. Close it and press Try again.';
    return (e && e.message) || 'The camera could not be started.';
  }
  function updateButtons() {
    recBtn.disabled = !stream || busy; recBtn.textContent = rec ? 'Stop' : 'Record'; recBtn.classList.toggle('is-recording', !!rec);
    switchBtn.disabled = busy; badge.hidden = !rec; box.classList.toggle('cam-recording', !!rec);
  }
  function updateBadge() {
    const s = Math.floor((Date.now() - recStart) / 1000);
    badge.textContent = '● REC ' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function stopTracks() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } video.srcObject = null; box.classList.remove('cam-live'); }

  async function start() {
    if (busy || stream) return; busy = true; wantOn = true; updateButtons();
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('The camera is not available in this view.');
      setMsg('Starting camera…');
      const wanted = { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } };
      const s = await navigator.mediaDevices.getUserMedia({ video: wanted, audio: false });
      if (!wantOn) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; video.srcObject = s; try { await video.play(); } catch (e) { /* autoplay will retry */ }
      const tr = s.getVideoTracks()[0], st = tr && tr.getSettings ? tr.getSettings() : {};
      if (st.facingMode === 'user' || st.facingMode === 'environment') facing = st.facingMode;
      box.classList.toggle('cam-front', facing === 'user'); box.classList.add('cam-live');
      title.textContent = label();
      overlay.textContent = 'LIVE STREAM • ' + (st.width && st.height ? st.width + '×' + st.height : 'HD') + ' INF-SECURE';
      setMsg('');
    } catch (e) { stream = null; setMsg(friendly(e), true); }
    finally { busy = false; updateButtons(); }
  }
  async function stop() { wantOn = false; await stopRecording(); stopTracks(); updateButtons(); }
  async function switchCamera() {
    if (busy) return;
    if (rec) { await stopRecording(); F.toast('Recording saved. Switching camera…'); }
    facing = facing === 'user' ? 'environment' : 'user';
    stopTracks(); await start();
  }

  function pickMime() {
    if (!window.MediaRecorder) return '';
    const sound = stream?.getAudioTracks().length;
    return [...(sound ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'] : ['video/mp4;codecs=avc1']), 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  }
  async function startRecording() {
    if (rec || !stream || opening) return;
    opening = true; try { await addSound(stream); } finally { opening = false; }
    if (rec || !stream) return;
    if (!window.MediaRecorder) { F.toast('Video recording is not supported on this device.'); return; }
    const mime = pickMime(), name = 'INF-CAM_' + F.stamp() + '.' + (/mp4/.test(mime) ? 'mp4' : 'webm');
    let w, r;
    try { w = await F.openWriter('Recordings', name, mime || 'video/webm'); } catch (e) { F.toast('Could not prepare the file: ' + (e.message || e), 6000); return; }
    try { r = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : { videoBitsPerSecond: 2500000 }); }
    catch (e) { F.toast('Could not start recording: ' + (e.message || e), 6000); return; }
    r.ondataavailable = ev => { if (ev.data && ev.data.size) w.write(ev.data); };
    r._writer = w; rec = r; recName = name; recStart = Date.now();
    r.start(1000); updateBadge(); tick = setInterval(updateBadge, 500); updateButtons();
  }
  async function addSound(target) {
    if (target.getAudioTracks().length) return;
    const ask = navigator.mediaDevices.getUserMedia({ audio: true });
    const late = new Promise(resolve => setTimeout(resolve, 8000, null));
    try {
      const a = await Promise.race([ask, late]);
      if (a && stream === target) a.getAudioTracks().forEach(t => target.addTrack(t));
      else ask.then(x => x.getTracks().forEach(t => t.stop())).catch(() => {});
      if (!a) F.toast('No microphone access. Recording without sound.');
    } catch (e) { F.toast(`Microphone error (${e.name}). Recording without sound.`, 8000); }
  }
  let opening = false;
  function stopRecording() {
    return new Promise(resolve => {
      if (!rec) { resolve(); return; }
      const r = rec, w = r._writer; rec = null; clearInterval(tick); updateButtons();
      r.onstop = async () => {
        try {
          const info = await w.close();
          const dur = JSON.parse(localStorage.getItem('inf_rec_dur') || '{}'); dur[recName] = Math.round((Date.now() - recStart) / 1000); localStorage.setItem('inf_rec_dur', JSON.stringify(dur));
          if (w.native) { // drop the oldest private recordings above the limit
            const old = (await F.list('Recordings')).filter(i => i.dir === 'DATA').sort((a, b) => b.mtime - a.mtime).slice(window.INFSecurity.cfg.keep);
            for (const item of old) await F.remove(item);
          }
          F.toast(w.native ? 'Video saved: ' + info.path + (info.dir === 'DOCUMENTS' ? ' (Documents)' : '') : 'Video downloaded: ' + recName, 5000);
        } catch (e) { F.toast('Could not save the video: ' + (e.message || e), 7000); }
        resolve();
      };
      try { r.stop(); } catch (e) { r.onstop(); }
    });
  }

  /* ---- recordings dialog ---- */
  const modal = $('rec-modal'), listBox = $('rec-list'), player = $('rec-player');
  if (modal) document.body.appendChild(modal);
  const fmtSize = b => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  function closeModal() { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); document.body.classList.remove('home-modal-open'); player.pause(); player.hidden = true; player.removeAttribute('src'); }
  async function openModal() {
    modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false'); document.body.classList.add('home-modal-open'); await renderList();
  }
  async function renderList() {
    listBox.textContent = '';
    if (!F.isNative()) { const p = document.createElement('p'); p.className = 'weather-note'; p.textContent = 'In a browser, recordings are downloaded to the Downloads folder. The list is available in the Android app.'; listBox.append(p); return; }
    const items = (await F.list('Recordings')).filter(i => /\.(mp4|webm)$/i.test(i.name));
    if (!items.length) { const p = document.createElement('p'); p.className = 'weather-note'; p.textContent = 'No recordings yet. Press Record on the camera to save one.'; listBox.append(p); return; }
    items.forEach(it => {
      const row = document.createElement('div'); row.className = 'rec-row';
      const info = document.createElement('div'); info.className = 'rec-info';
      const n = document.createElement('strong'); n.textContent = it.name;
      const m = document.createElement('span'); const sec = JSON.parse(localStorage.getItem('inf_rec_dur') || '{}')[it.name];
      m.textContent = (sec ? sec + ' s · ' : '') + fmtSize(it.size) + (it.mtime ? ' · ' + new Date(it.mtime).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '');
      info.append(n, m);
      const acts = document.createElement('div'); acts.className = 'rec-actions';
      const mk = (text, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'cam-switch-btn'; b.textContent = text; b.addEventListener('click', fn); acts.append(b); };
      mk('Play', () => { player.hidden = false; player.src = F.fileSrc(it.uri); player.play().catch(() => {}); });
      mk('Share', () => F.share(it).catch(e => F.toast('Could not share: ' + (e.message || e))));
      mk('Delete', async () => { if (!confirm('Delete this recording?\n' + it.name)) return; try { await F.remove(it); } catch (e) { F.toast('Could not delete: ' + (e.message || e)); } renderList(); });
      row.append(info, acts); listBox.append(row);
    });
  }

  /* ---- wiring ---- */
  switchBtn.addEventListener('click', switchCamera);
  recBtn.addEventListener('click', () => (rec ? stopRecording() : startRecording()));
  $('cam-retry-btn').addEventListener('click', start);
  filesBtn.addEventListener('click', openModal);
  $('rec-close').addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('open')) closeModal(); });
  const isActive = () => section.classList.contains('active');
  new MutationObserver(() => { if (isActive()) start(); else if (!guarding && (stream || wantOn)) stop(); }).observe(section, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (stream) stop(); } else if (isActive() || guarding) start(); });
  /* ---- motion guard (used by Home Modes) ---- */
  let guarding = false, guardTimer = null, prev = null, readyAt = 0, lastMotion = 0, autoRec = false;
  const probe = document.createElement('video'); probe.muted = true; probe.playsInline = true;
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 48;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  async function watchFrame() {
    if (!stream) { prev = null; if (!busy && !document.hidden) start(); return; }
    if (probe.srcObject !== stream) { probe.srcObject = stream; prev = null; probe.play().catch(() => {}); }
    if (probe.readyState < 2) return;
    ctx.drawImage(probe, 0, 0, 64, 48);
    const data = ctx.getImageData(0, 0, 64, 48).data, gray = new Uint8Array(3072);
    let changed = 0;
    for (let i = 0; i < 3072; i++) { gray[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3; if (prev && Math.abs(gray[i] - prev[i]) > 25) changed++; }
    prev = gray;
    const ratio = changed / 3072, now = Date.now();
    if (now < readyAt) return;
    const cfg = window.INFSecurity.cfg;
    if (ratio > cfg.sensitivity && ratio < 0.7) { lastMotion = now; window.INFSecurity.motion(); if (cfg.record && !rec) { autoRec = true; await startRecording(); } }
    else if (rec && autoRec && (!cfg.record || now - lastMotion > 15000)) { autoRec = false; await stopRecording(); }
  }
  function guard(on) {
    if (on === guarding) return;
    guarding = on; clearInterval(guardTimer);
    if (on) { prev = null; readyAt = Date.now() + window.INFSecurity.cfg.delay * 1000; start(); guardTimer = setInterval(watchFrame, 500); }
    else { probe.srcObject = null; autoRec = false; if (!isActive()) stop(); else stopRecording(); }
  }
  updateButtons();
  if (isActive()) start();
  window.INFCamera = { openRecordings: openModal, ignore: ms => { readyAt = Date.now() + ms; }, guard, isGuarding: () => guarding, start, stop, switchCamera, startRecording, stopRecording, isRecording: () => !!rec, facing: () => facing };
})();
