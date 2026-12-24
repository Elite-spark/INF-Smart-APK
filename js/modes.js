// INF Home Modes: three fixed, fully customizable modes (devices, camera guard, music).
// Public API for the future Scheduling section: window.INFModes.activate(id)
(function () {
  const $ = id => document.getElementById(id), KEY = 'inf_home_modes_v2';
  const ICONS = ['sunrise','sun','coffee','sofa','sunset','moon','moon-star','bed','book-open','film','music','party-popper','utensils','briefcase','shield','plane'];
  const make = (id, name, icon) => ({ id, name, icon, devices: [], camera: 'off', music: '' });
  const defaults = [make('mode-morning','Morning','sunrise'), make('mode-relax','Relax','coffee'), make('mode-night','Evening','moon-star')];
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const saved = read(KEY) || read('inf_home_modes_v1') || [];
  const modes = defaults.map(d => ({ ...d, ...saved.find(s => s && s.id === d.id) }));
  const persist = () => { if (!window.__INF_RESETTING) localStorage.setItem(KEY, JSON.stringify(modes)); };
  const engine = () => window.INFDeviceEngine;
  const allDevices = () => engine()?.getRegistry().devices || [];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const ico = name => { const i = el('i'); i.setAttribute('data-lucide', name); return i; };
  const icons = () => window.lucide?.createIcons();
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  let toastTimer, running = false;
  function toast(text) { const t = $('home-toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 6000); }

  async function sendToDevice(item) {
    const d = engine().getDevice(item.id);
    if (!d) return null;
    if (!d.ip && !d.onUrl && !d.offUrl) return d.name + ' (not connected)';
    await engine().directCommand(d, item.state);
    const status = engine().getStatuses().find(s => s.id === d.id)?.status;
    return status === 'online' && d.state === (item.state === 'on') ? '' : d.name;
  }

  async function activate(id) {
    const mode = modes.find(m => m.id === id);
    if (!mode || running) return;
    running = true; toast(`${mode.name}: applying…`);
    try {
      // Music first, so it starts while the tap still counts as a user gesture.
      if (mode.music === 'stop') window.INFMusic?.stop();
      else if (mode.music) window.INFMusic?.play(mode.music);
      window.INFCamera?.guard(mode.camera === 'motion');
      localStorage.setItem('inf_active_mode', id); renderHome();
      const results = (await Promise.all(mode.devices.map(sendToDevice))).filter(r => r !== null);
      const failed = results.filter(Boolean);
      toast(!results.length ? `${mode.name} activated.` : failed.length
        ? `${mode.name}: ${results.length - failed.length} of ${results.length} confirmed. Check: ${failed.join(', ')}`
        : `${mode.name}: all ${results.length} devices confirmed.`);
    } finally { running = false; }
  }

  /* ---- home buttons ---- */
  const anchor = document.querySelector('#home .home-actions-grid');
  const bar = el('div', 'inf-mode-bar'), watch = btn('inf-mode-watch', 'Motion watch is on · Tap to stop', () => { window.INFCamera?.guard(false); renderHome(); });
  anchor.before(bar, watch);
  function renderHome() {
    bar.textContent = '';
    const active = localStorage.getItem('inf_active_mode');
    modes.forEach(m => { const b = btn('inf-mode-btn' + (m.id === active ? ' active' : ''), '', () => activate(m.id)); b.append(ico(m.icon), el('span', '', m.name)); bar.append(b); });
    watch.hidden = !window.INFCamera?.isGuarding();
    icons();
  }

  /* ---- customize dialog ---- */
  const modal = $('home-modes-modal'), list = $('home-modes-list'), editor = $('home-mode-editor');
  $('home-modes-footnote').remove();
  $('home-modes-title').nextElementSibling.textContent = 'Customize your three routines.';
  const open = show => { modal.classList.toggle('open', show); modal.setAttribute('aria-hidden', String(!show)); document.body.classList.toggle('home-modal-open', show); if (show) renderList(); };
  function renderList() {
    editor.hidden = true; list.hidden = false; list.textContent = '';
    modes.forEach(m => {
      const row = btn('inf-mode-row', '', () => edit(m));
      const extra = [`${m.devices.length} devices`, m.camera === 'motion' && 'camera', m.music && 'music'].filter(Boolean).join(' · ');
      row.append(ico(m.icon), el('strong', '', m.name), el('small', '', extra), ico('pencil'));
      list.append(row);
    });
    icons();
  }
  function select(options, value, onChange) {
    const s = el('select', 'inf-mode-select');
    options.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.append(o); });
    s.value = value; s.onchange = () => onChange(s.value); return s;
  }
  function edit(source) {
    const draft = JSON.parse(JSON.stringify(source));
    list.hidden = true; editor.hidden = false; editor.textContent = '';
    const name = el('input', 'mode-name-input'); name.maxLength = 24; name.value = draft.name;
    const grid = el('div', 'inf-icon-grid');
    ICONS.forEach(n => { const b = btn(n === draft.icon ? 'active' : '', '', () => { draft.icon = n; grid.querySelector('.active')?.classList.remove('active'); b.classList.add('active'); }); b.setAttribute('aria-label', n); b.append(ico(n)); grid.append(b); });
    const devices = el('div', 'inf-mode-devices');
    allDevices().forEach(d => {
      const item = draft.devices.find(x => x.id === d.id), row = el('label', 'inf-mode-device');
      row.append(el('span', '', d.name), select([['', 'No change'], ['on', 'Turn ON'], ['off', 'Turn OFF']], item?.state || '', v => {
        draft.devices = draft.devices.filter(x => x.id !== d.id); if (v) draft.devices.push({ id: d.id, state: v });
      }));
      devices.append(row);
    });
    const camera = select([['off', 'Camera off'], ['motion', 'Record when motion is detected']], draft.camera, v => draft.camera = v);
    const songs = (window.INFMusic?.getTracks() || []).map(t => [t.id, 'Play: ' + (t.title || t.name || 'Untitled')]);
    const music = select([['', 'No change'], ['stop', 'Stop music'], ...songs], draft.music, v => draft.music = v);
    const label = t => el('label', 'mode-field-label', t);
    editor.append(btn('mode-back-btn', '← All modes', renderList), label('Mode name'), name, label('Icon'), grid,
      label('Devices'), devices, label('Security camera'), camera, label('Music'), music,
      btn('mode-save-btn', 'Save changes', () => {
        draft.devices = draft.devices.filter(x => engine().getDevice(x.id));
        draft.name = name.value.trim() || source.name;
        Object.assign(source, draft); persist(); renderHome(); renderList(); toast('Mode saved.');
      }));
    icons();
  }
  $('home-modes-trigger').addEventListener('click', () => open(true));
  $('home-modes-close').addEventListener('click', () => open(false));
  modal.addEventListener('click', e => { if (e.target === modal) open(false); });

  // Resume motion watch after a restart or power cut.
  const last = modes.find(m => m.id === localStorage.getItem('inf_active_mode'));
  if (last?.camera === 'motion') window.INFCamera?.guard(true);
  renderHome();
  window.INFModes = { activate, getModes: () => JSON.parse(JSON.stringify(modes)) };
})();
