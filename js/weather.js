/* INF Weather - Open-Meteo (no API key). Location: saved/allowed GPS, otherwise a default city.
 * Powers the Home "Weather" button and its details dialog. */
(function () {
  'use strict';
  const DEFAULT_PLACE = { lat: 36.1912, lon: 44.0092, name: 'Erbil' };
  const COORDS_KEY = 'inf_weather_coords', CACHE_KEY = 'inf_weather_cache_v2';
  const REFRESH_MS = 30 * 60 * 1000, FRESH_MS = 10 * 60 * 1000;
  let state = null, loading = null;
  function safeSet(k, v) { if (window.__INF_RESETTING) return; localStorage.setItem(k, v); }

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : '--');

  function info(code, isDay) {
    if (code === 0 || code === 1) return [code === 0 ? 'Clear sky' : 'Mostly clear', isDay === 0 ? 'moon' : 'sun'];
    if (code === 2) return ['Partly cloudy', isDay === 0 ? 'cloud-moon' : 'cloud-sun'];
    if (code === 3) return ['Overcast', 'cloud'];
    if (code === 45 || code === 48) return ['Fog', 'cloud-fog'];
    if (code >= 51 && code <= 57) return ['Drizzle', 'cloud-drizzle'];
    if (code >= 61 && code <= 67) return ['Rain', 'cloud-rain'];
    if (code >= 80 && code <= 82) return ['Rain showers', 'cloud-rain'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['Snow', 'cloud-snow'];
    if (code >= 95) return ['Thunderstorm', 'cloud-lightning'];
    return ['Cloudy', 'cloud'];
  }
  function savedCoords() {
    try { const c = JSON.parse(localStorage.getItem(COORDS_KEY) || 'null'); if (c && isFinite(c.lat) && isFinite(c.lon)) return c; } catch (e) { /* ignore */ }
    return null;
  }
  function cached() {
    try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c && c.data && c.data.current) return c; } catch (e) { /* ignore */ }
    return null;
  }
  function geolocate() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('unsupported'));
      navigator.geolocation.getCurrentPosition(p => {
        const c = { lat: p.coords.latitude, lon: p.coords.longitude };
        try { safeSet(COORDS_KEY, JSON.stringify(c)); } catch (e) { /* ignore */ }
        resolve(c);
      }, reject, { timeout: 12000, maximumAge: 600000 });
    });
  }
  async function fetchForecast(lat, lon) {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
      '&hourly=temperature_2m,weather_code,precipitation_probability' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max' +
      '&forecast_days=6&timezone=auto&wind_speed_unit=kmh';
    const r = await fetch(url);
    if (!r.ok) throw new Error('weather ' + r.status);
    return r.json();
  }
  async function load(opts) {
    if (loading) return loading;
    loading = (async () => {
      let coords = null, label = 'Current location', note = '';
      if (opts && opts.ask) { try { coords = await geolocate(); } catch (e) { note = 'Location permission was not granted, so the saved or default place is used.'; } }
      if (!coords) coords = savedCoords();
      if (!coords) { coords = DEFAULT_PLACE; label = DEFAULT_PLACE.name; if (!note) note = 'Showing ' + DEFAULT_PLACE.name + '. Press "Use my location" for local weather.'; }
      try {
        const data = await fetchForecast(coords.lat, coords.lon);
        state = { data, label, note, updated: Date.now(), stale: false };
        try { safeSet(CACHE_KEY, JSON.stringify({ data, label, updated: state.updated })); } catch (e) { /* ignore */ }
      } catch (e) {
        const c = cached();
        state = c ? { data: c.data, label: c.label, updated: c.updated, stale: true, note: 'No connection - showing the last saved forecast.' }
                  : { error: true, note: 'Weather is unavailable right now. Check the internet connection and press Refresh.' };
      }
      render();
      return state;
    })();
    try { return await loading; } finally { loading = null; }
  }

  function icons() { if (window.lucide && window.lucide.createIcons) window.lucide.createIcons(); }
  function render() {
    const sub = $('weather-trigger-sub'), body = $('weather-body'), place = $('weather-place');
    if (!state || state.error) {
      if (sub) sub.textContent = 'View conditions';
      if (place) place.textContent = '';
      if (body) body.innerHTML = '<p class="weather-note">' + esc(state ? state.note : 'Loading weather...') + '</p>';
      return;
    }
    const d = state.data, c = d.current, dy = d.daily, hr = d.hourly;
    const [label, icon] = info(c.weather_code, c.is_day);
    if (sub) sub.textContent = num(c.temperature_2m) + '°C · ' + label;
    if (place) place.textContent = state.label + (state.stale ? ' · saved forecast' : '');
    const nowKey = String(c.time || '').slice(0, 13) + ':00';
    let start = (hr.time || []).findIndex(t => t >= nowKey); if (start < 0) start = 0;
    const hours = [];
    for (let i = start; i < Math.min(start + 12, hr.time.length); i++) {
      hours.push('<div><span>' + esc(hr.time[i].slice(11, 16)) + '</span><i data-lucide="' + info(hr.weather_code[i], 1)[1] + '"></i><strong>' + num(hr.temperature_2m[i]) + '°</strong></div>');
    }
    const days = dy.time.map((t, i) => {
      const name = i === 0 ? 'Today' : new Date(t + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' });
      const di = info(dy.weather_code[i], 1);
      return '<div><span>' + esc(name) + '</span><i data-lucide="' + di[1] + '"></i><span>' + di[0] + '</span><strong>' + num(dy.temperature_2m_max[i]) + '° / ' + num(dy.temperature_2m_min[i]) + '°</strong></div>';
    });
    const tm = s => (s ? esc(String(s).slice(11, 16)) : '--');
    if (body) body.innerHTML =
      '<div class="weather-hero"><i data-lucide="' + icon + '" class="weather-hero-icon"></i><div><div class="weather-temp-big">' + num(c.temperature_2m) + '°C</div><div class="weather-cond-big">' + label + '</div><div class="weather-feels">Feels like ' + num(c.apparent_temperature) + '° · H ' + num(dy.temperature_2m_max[0]) + '° L ' + num(dy.temperature_2m_min[0]) + '°</div></div></div>' +
      '<div class="weather-stats">' +
        '<div><i data-lucide="droplets"></i><span>Humidity</span><strong>' + num(c.relative_humidity_2m) + '%</strong></div>' +
        '<div><i data-lucide="wind"></i><span>Wind</span><strong>' + num(c.wind_speed_10m) + ' km/h</strong></div>' +
        '<div><i data-lucide="umbrella"></i><span>Rain chance</span><strong>' + num(dy.precipitation_probability_max[0]) + '%</strong></div>' +
        '<div><i data-lucide="sun"></i><span>UV index</span><strong>' + num(dy.uv_index_max[0], 1) + '</strong></div>' +
        '<div><i data-lucide="sunrise"></i><span>Sunrise</span><strong>' + tm(dy.sunrise[0]) + '</strong></div>' +
        '<div><i data-lucide="sunset"></i><span>Sunset</span><strong>' + tm(dy.sunset[0]) + '</strong></div>' +
      '</div><h4 class="weather-sub">Next hours</h4><div class="weather-hours">' + hours.join('') + '</div>' +
      '<h4 class="weather-sub">Next days</h4><div class="weather-days">' + days.join('') + '</div>' +
      (state.note ? '<p class="weather-note">' + esc(state.note) + '</p>' : '') +
      '<p class="weather-note">Updated ' + new Date(state.updated).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) + ' · Data: Open-Meteo</p>';
    icons();
  }
  function open() {
    const m = $('weather-modal'); if (!m) return;
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false'); document.body.classList.add('home-modal-open');
    render(); icons();
    if (!state || state.error || state.stale || Date.now() - state.updated > FRESH_MS) load();
  }
  function close() {
    const m = $('weather-modal'); if (!m) return;
    m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); document.body.classList.remove('home-modal-open');
  }
  function bind() {
    const t = $('weather-trigger'); if (t) t.addEventListener('click', open);
    const x = $('weather-close'); if (x) x.addEventListener('click', close);
    const m = $('weather-modal'); if (m) m.addEventListener('click', e => { if (e.target === m) close(); });
    const r = $('weather-refresh'); if (r) r.addEventListener('click', () => load());
    const l = $('weather-locate'); if (l) l.addEventListener('click', () => load({ ask: true }));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    const c = cached(); if (c) { state = { data: c.data, label: c.label, updated: c.updated, stale: true, note: '' }; render(); }
    load();
    setInterval(() => load(), REFRESH_MS);
  }
  window.INFWeather = { load, open, close, getState: () => state };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
