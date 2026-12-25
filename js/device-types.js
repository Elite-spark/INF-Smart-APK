// Extra Shelly device types (dimmer, RGB/RGBW, CCT, cover, energy meter) and password login.
(function () {
  const $ = id => document.getElementById(id), ch = d => parseInt(d.channel, 10) || 0;
  const TYPES = { switch: 'Switch / plug', dimmer: 'Dimmer', rgb: 'RGB light', rgbw: 'RGBW light', cct: 'CCT light', cover: 'Cover / shutter', meter: 'Energy meter' };
  const RPC = { dimmer: 'Light', rgb: 'RGB', rgbw: 'RGBW', cct: 'CCT', cover: 'Cover' };
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const extra = d => d.type && d.type !== 'switch';

  function urls(d, gen) {
    const b = `http://${d.ip}`, n = ch(d);
    if (d.type === 'meter') return { state: gen === 1 ? `${b}/emeter/${n}` : `${b}/rpc/${({ em: 'EM', em1: 'EM1' })[d.comp] || 'PM1'}.GetStatus?id=${n}` };
    if (gen === 1) {
      const p = d.type === 'cover' ? `${b}/roller/${n}` : d.type === 'dimmer' || d.type === 'cct' ? `${b}/light/${n}` : `${b}/color/${n}`;
      return d.type === 'cover' ? { on: `${p}?go=open`, off: `${p}?go=close`, state: p } : { on: `${p}?turn=on`, off: `${p}?turn=off`, state: p };
    }
    const p = `${b}/rpc/${RPC[d.type]}`;
    return d.type === 'cover' ? { on: `${p}.Open?id=${n}`, off: `${p}.Close?id=${n}`, state: `${p}.GetStatus?id=${n}` }
      : { on: `${p}.Set?id=${n}&on=true`, off: `${p}.Set?id=${n}&on=false`, state: `${p}.GetStatus?id=${n}` };
  }
  // URL that changes brightness, colour, temperature or cover position
  function changeUrl(d, gen, key, v) {
    const u = urls(d, gen), base = u.on.split('?')[0];
    if (d.type === 'cover') {
      if (key === 'stop') return gen === 1 ? `${base}?go=stop` : u.on.replace('.Open', '.Stop');
      return gen === 1 ? `${base}?go=to_pos&roller_pos=${v}` : `${u.on.replace('.Open', '.GoToPosition')}&pos=${v}`;
    }
    if (key === 'color') { const [r, g, b] = rgb(v); return gen === 1 ? `${base}?turn=on&red=${r}&green=${g}&blue=${b}` : `${u.on}&rgb=[${r},${g},${b}]`; }
    if (key === 'temp') return gen === 1 ? `${base}?turn=on&temp=${v}` : `${u.on}&ct=${v}`;
    const name = gen === 1 && (d.type === 'rgb' || d.type === 'rgbw') ? 'gain' : 'brightness';
    return gen === 1 ? `${base}?turn=on&${name}=${v}` : `${u.on}&brightness=${v}`;
  }
  function parse(d, j) {
    const power = [j.total_act_power, j.act_power, j.apower, j.power].find(v => typeof v === 'number') ?? null;
    if (d.type === 'meter') return { state: true, power };
    if (d.type === 'cover') {
      if (typeof j.current_pos === 'number' && j.current_pos >= 0) d.level = j.current_pos;
      const state = typeof d.level === 'number' ? d.level > 0 : j.state !== 'closed' && j.last_direction !== 'close';
      return { state, power };
    }
    const level = j.brightness ?? j.gain;
    if (typeof level === 'number') d.level = level;
    return { state: typeof j.output === 'boolean' ? j.output : j.ison, power };
  }
  function detect(j, status) {
    if (/^SHDM/.test(j.type)) return { type: 'dimmer' };
    if (/^SHRGBW/.test(j.type)) return { type: 'rgbw' };
    if (/^SHEM/.test(j.type)) return { type: 'meter' };
    const keys = Object.keys(status || {});
    for (const [prefix, type, comp] of [['cover', 'cover'], ['rgbw', 'rgbw'], ['rgb', 'rgb'], ['cct', 'cct'], ['light', 'dimmer'], ['switch', 'switch'], ['em', 'meter', 'em'], ['em1', 'meter', 'em1'], ['pm1', 'meter', 'pm1']]) {
      const ids = keys.filter(k => k.startsWith(prefix + ':')).map(k => Number(k.split(':')[1]));
      if (ids.length) return { type, comp, channels: ids };
    }
    return { type: 'switch' };
  }

  /* ---- controls on the device card ---- */
  function extras(d, card) {
    if (!extra(d)) return;
    const box = document.createElement('div'); box.className = 'inf-extras';
    if (d.type === 'meter') card.querySelector('.switch-toggle').style.visibility = 'hidden';
    const add = (tag, props) => { const n = Object.assign(document.createElement(tag), props); box.append(n); return n; };
    const send = (key, v) => window.INFDeviceEngine.change(d, key, v);
    if (d.type === 'cover') [['Open', () => window.INFDeviceEngine.requestCommand(d, 'on'), 'on'], ['Stop', () => send('stop')], ['Close', () => window.INFDeviceEngine.requestCommand(d, 'off'), 'off']]
      .forEach(([text, fn, state]) => add('button', { type: 'button', textContent: text, onclick: () => { if (d.kind === 'simulated' && state) { d.level = state === 'on' ? 100 : 0; d.state = state === 'on'; send('level', d.level); } else fn(); } }));
    if (d.type !== 'meter') {
      const range = add('input', { type: 'range', min: d.type === 'cover' ? 0 : 1, max: 100, value: d.level ?? 50, className: 'inf-level', title: d.type === 'cover' ? 'Position' : 'Brightness' });
      range.onchange = () => send('level', Number(range.value));
    }
    if (d.type === 'rgb' || d.type === 'rgbw') { const c = add('input', { type: 'color', value: d.color || '#ffb347', title: 'Colour' }); c.onchange = () => send('color', c.value); }
    if (d.type === 'cct') { const t = add('input', { type: 'range', min: 2700, max: 6500, step: 100, value: d.temp || 4000, title: 'Colour temperature' }); t.onchange = () => send('temp', Number(t.value)); }
    card.querySelector('.device-card-body').append(box);
  }

  /* ---- form fields ---- */
  // The dialog comes later in the page than this script, so the fields are added on first use.
  function ensure() {
    if ($('inf-device-type')) return;
    const fields = document.createElement('div'); fields.className = 'inf-type-fields';
    fields.innerHTML = '<label class="mode-field-label" for="inf-device-type">Device type</label><select id="inf-device-type" class="inf-mode-select"></select><label class="mode-field-label" for="inf-device-pass">Device password (only if set)</label><input id="inf-device-pass" type="password" class="mode-name-input" autocomplete="off">';
    $('inf-device-channel').parentElement.parentElement.after(fields);
    Object.entries(TYPES).forEach(([v, t]) => $('inf-device-type').add(new Option(t, v)));
  }
  const fill = d => { ensure(); $('inf-device-type').value = d?.type || 'switch'; $('inf-device-pass').value = d?.pass || ''; };
  const read = () => { ensure(); return { type: $('inf-device-type').value, pass: $('inf-device-pass').value }; };

  /* ---- login: Gen1 uses Basic, Gen2+ uses SHA-256 Digest ---- */
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
  async function authHeader(url, headers) {
    const u = new URL(url), list = window.INFDeviceEngine.getRegistry().devices;
    const pass = list.find(d => d.pass && d.ip === u.host)?.pass || $('inf-device-pass')?.value;
    if (!pass) return null;
    const challenge = Object.entries(headers || {}).find(([k]) => k.toLowerCase() === 'www-authenticate')?.[1] || '';
    if (!/^digest/i.test(challenge)) return 'Basic ' + btoa('admin:' + pass);
    const get = k => (challenge.match(new RegExp(k + '="?([^",]+)')) || [])[1];
    const realm = get('realm'), nonce = get('nonce'), uri = u.pathname + u.search, cnonce = String(Math.floor(Math.random() * 1e9)), nc = '00000001';
    const response = await sha([await sha(`admin:${realm}:${pass}`), nonce, nc, cnonce, 'auth', await sha('GET:' + uri)].join(':'));
    return `Digest username="admin", realm="${realm}", nonce="${nonce}", uri="${uri}", algorithm=SHA-256, qop=auth, nc=${nc}, cnonce="${cnonce}", response="${response}"`;
  }
  window.INFTypes = { extra, urls, changeUrl, parse, detect, extras, fill, read, authHeader };
})();
