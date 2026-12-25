// Security: motion alert and motion recording, PIN, siren, private recordings.
(function () {
  const $ = id => document.getElementById(id), KEY = 'inf_security_v1';
  const cfg = Object.assign({ alert: false, record: false, sensitivity: 0.04, delay: 30, siren: true, keep: 50, devices: [], pin: '', question: '', answer: '' },
    JSON.parse(localStorage.getItem(KEY) || '{}'));
  const save = () => { if (!window.__INF_RESETTING) localStorage.setItem(KEY, JSON.stringify(cfg)); };
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const btn = (text, onclick, cls = 'inf-sec-btn') => el('button', { type: 'button', className: cls, textContent: text, onclick });
  const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('inf:' + s)))].map(x => x.toString(16).padStart(2, '0')).join('');

  /* ---- dialogs (PIN and settings) ---- */
  function dialog(title) {
    const box = el('div', { className: 'inf-sec-box' }, el('h3', { textContent: title }));
    const back = el('div', { className: 'inf-sec-back' }, box); document.body.append(back);
    return { box, close: () => back.remove() };
  }
  let wrong = 0, lockedUntil = 0;
  function unlock() {
    if (!cfg.pin) return Promise.resolve(true);
    return new Promise(resolve => {
      const d = dialog('Enter PIN'), input = el('input', { type: 'password', inputMode: 'numeric', maxLength: 8 }), msg = el('small');
      const done = ok => { d.close(); resolve(ok); };
      const ok = async () => {
        if (Date.now() < lockedUntil) { msg.textContent = 'Too many tries. Wait 30 seconds.'; return; }
        if (await hash(input.value) === cfg.pin) { wrong = 0; return done(true); }
        if (++wrong >= 5) { wrong = 0; lockedUntil = Date.now() + 30000; }
        msg.textContent = 'Wrong PIN.'; input.value = '';
      };
      const forgot = () => {
        d.box.querySelector('h3').textContent = cfg.question; input.value = ''; input.type = 'text';
        okBtn.onclick = async () => { if (await hash(input.value.trim().toLowerCase()) === cfg.answer) { cfg.pin = ''; save(); done(true); } else msg.textContent = 'Wrong answer.'; };
      };
      const okBtn = btn('OK', ok);
      d.box.append(input, msg, okBtn, btn('Forgot PIN', forgot), btn('Cancel', () => done(false)));
      input.focus();
    });
  }
  async function settings() {
    if (!await unlock()) return;
    const d = dialog('Security settings');
    const select = (label, options, value) => { const s = el('select'); options.forEach(([v, t]) => s.add(new Option(t, v))); s.value = value; d.box.append(el('label', { textContent: label }), s); return s; };
    const sens = select('Motion sensitivity', [[0.1, 'Low'], [0.04, 'Medium'], [0.015, 'High']], cfg.sensitivity);
    const delay = select('Exit delay', [[10, '10 seconds'], [30, '30 seconds'], [60, '60 seconds']], cfg.delay);
    const siren = select('Alert siren', [[1, 'Sound for 1 minute'], [0, 'Silent']], cfg.siren ? 1 : 0);
    const keep = select('Recordings to keep', [[20, '20'], [50, '50'], [100, '100']], cfg.keep);
    const list = el('div', { className: 'inf-mode-devices' }), picks = [];
    window.INFDeviceEngine.getRegistry().devices.filter(x => x.type !== 'meter').forEach(x => {
      const s = el('select', { className: 'inf-mode-select' }); [['', 'No change'], ['on', 'Turn ON'], ['off', 'Turn OFF']].forEach(([v, t]) => s.add(new Option(t, v)));
      s.value = cfg.devices.find(i => i.id === x.id)?.state || ''; picks.push([x.id, s]);
      list.append(el('label', { className: 'inf-mode-device' }, el('span', { textContent: x.name }), s));
    });
    const pin = el('input', { type: 'password', inputMode: 'numeric', maxLength: 8, placeholder: cfg.pin ? 'New PIN (empty = keep)' : 'New PIN, 4 to 8 digits' });
    const q = el('input', { value: cfg.question, placeholder: 'Security question' }), a = el('input', { placeholder: 'Answer' }), msg = el('small');
    d.box.append(el('label', { textContent: 'On alert, control devices' }), list, el('label', { textContent: 'PIN protection' }), pin, q, a, msg,
      btn('Save', async () => {
        if (pin.value) {
          if (!/^\d{4,8}$/.test(pin.value) || !q.value.trim() || !a.value.trim()) { msg.textContent = 'A PIN needs 4–8 digits, a question and an answer.'; return; }
          cfg.pin = await hash(pin.value); cfg.question = q.value.trim(); cfg.answer = await hash(a.value.trim().toLowerCase());
        }
        Object.assign(cfg, { sensitivity: Number(sens.value), delay: Number(delay.value), siren: sens && siren.value === '1', keep: Number(keep.value) });
        cfg.devices = picks.filter(p => p[1].value).map(p => ({ id: p[0], state: p[1].value }));
        save(); d.close();
      }), btn('Cancel', d.close));
  }

  /* ---- alert ---- */
  let audio = null, sirenTimer = null, lastAlert = 0;
  function silence() { clearInterval(sirenTimer); audio?.close(); audio = null; stopBtn.hidden = true; }
  function sound() {
    audio = new AudioContext(); const o = audio.createOscillator(); o.type = 'square'; o.connect(audio.destination); o.start(); audio.resume();
    let n = 0; sirenTimer = setInterval(() => { o.frequency.value = n % 2 ? 1100 : 700; if (++n > 120) silence(); }, 500);
  }
  function motion() {
    if (!cfg.alert || Date.now() - lastAlert < 60000) return;
    lastAlert = Date.now(); silence(); stopBtn.hidden = false;
    window.INFCamera.ignore(5000); // lights switched by the alert must not count as motion
    if (cfg.siren) sound();
    cfg.devices.forEach(i => { const x = window.INFDeviceEngine.getDevice(i.id); if (x) window.INFDeviceEngine.requestCommand(x, i.state); });
    window.INFFiles?.toast('Motion detected!', 8000);
  }
  const stopBtn = btn('Motion alert · Tap to stop', async () => { if (await unlock()) silence(); }, 'inf-sec-alarm');
  stopBtn.hidden = true; document.body.append(stopBtn);

  /* ---- arm / disarm ---- */
  function apply() {
    save(); window.INFCamera.guard(cfg.alert || cfg.record);
    if (!cfg.alert) silence();
    for (const [key, b] of [['alert', alertBtn], ['record', recordBtn]]) { b.textContent = cfg[key] ? 'On' : 'Off'; b.classList.toggle('inf-on', cfg[key]); b.classList.toggle('unlocked-state', cfg[key]); }
    const on = [cfg.alert && 'Alert', cfg.record && 'Recording'].filter(Boolean);
    if (status) status.textContent = on.length ? on.join(' + ') + ' armed' : 'Disarmed';
  }
  const wanted = mode => ({ disarm: [false, false], alert: [true, false], motion: [false, true], both: [true, true] })[mode];
  const lowers = (a, r) => (cfg.alert && !a) || (cfg.record && !r);
  async function set(alert, record) { if (lowers(alert, record) && !await unlock()) return false; cfg.alert = alert; cfg.record = record; apply(); return true; }

  /* ---- page ---- */
  const icon = name => { const i = el('i'); i.setAttribute('data-lucide', name); return i; };
  const row = (name, title, sub, b) => el('div', { className: 'lock-item' }, el('div', { className: 'lock-info' }, el('span', { className: 'lock-icon' }, icon(name)),
    el('div', {}, el('h5', { textContent: title }), el('span', { className: 'lock-sub', textContent: sub }))), b);
  const alertBtn = btn('Off', () => set(!cfg.alert, cfg.record), 'lock-toggle-btn'), recordBtn = btn('Off', () => set(cfg.alert, !cfg.record), 'lock-toggle-btn');
  const gear = btn('', settings, 'inf-sec-gear'); gear.append(icon('settings'), ' PIN');
  document.querySelector('#security .access-card').replaceChildren(
    el('div', { className: 'inf-sec-head' }, el('h4', { className: 'security-card-title', textContent: 'Motion Protection' }), gear),
    el('div', { className: 'locks-list' }, row('siren', 'Motion Alert', 'Siren • Device actions', alertBtn), row('video', 'Motion Recording', 'Video • With sound', recordBtn)));
  const view = btn('View recordings', async () => { if (await unlock()) window.INFCamera.openRecordings(); }, 'lockdown-btn inf-view-btn');
  $('emergency-card-box').replaceChildren(el('div', { className: 'emergency-content' }, el('div', { className: 'emergency-icon-box' }, icon('film')),
    el('div', {}, el('h4', { className: 'security-card-title', textContent: 'Recordings' }), el('p', { className: 'emergency-desc', textContent: 'Saved privately inside the app.' }))), view);
  window.lucide?.createIcons();
  $('cam-files-btn').hidden = true;
  const status = document.querySelector('#security .security-status-widget .power-val');
  document.querySelectorAll('#security span').forEach(s => { if (/^(Motion Sensors|Night Vision)/.test(s.textContent.trim())) s.remove(); });
  document.addEventListener('play', e => { if (e.target.srcObject) e.target.muted = true; }, true); // no live-audio echo
  window.INFSecurity = { cfg, motion, unlock, set, lowers, wanted };
  apply();
})();
