/* INF Smart Dynamic Device Engine
 * Local-first registry, rooms, device editor and HTTP(S) adapter foundation.
 * Devices with an IP address (or custom URLs) are controlled directly over local HTTP (Shelly Gen1 and Gen2+).
 * Existing Shelly App Inventor bridge devices keep working through the bridge unless an IP is entered.
 */
(() => {
  'use strict';
  const DB_NAME = 'INFSmartLocal';
  const DB_VERSION = 1;
  const STORE_KEY = 'inf_dynamic_registry_v1';
  const EVENT_KEY = 'inf_device_events_v1';
  const icons = ['lightbulb','lamp-desk','plug','monitor','snowflake','sparkles','fan','tv','speaker','router','lock','camera','thermometer','blinds','power'];
  const seed = {
    version: 1,
    rooms: [
      { id:'room-living', name:'Living Room', icon:'sofa' },
      { id:'room-entertainment', name:'Entertainment', icon:'tv' },
      { id:'room-unassigned', name:'Unassigned Devices', icon:'inbox', system:true }
    ],
    devices: [
      {id:'device-1',name:'Living Room Main',icon:'lightbulb',roomId:'room-living',bridgeId:'relay2',kind:'real',state:true,wattage:4.62,favorite:true,onUrl:'',offUrl:'',stateUrl:''},
      {id:'device-2',name:'Audio LED Strip',icon:'lamp-desk',roomId:'room-entertainment',bridgeId:'relay3',kind:'real',state:true,wattage:4.62,favorite:true,onUrl:'',offUrl:'',stateUrl:''},
      {id:'device-3',name:'Smart Outlet',icon:'plug',roomId:'room-living',bridgeId:'light1',kind:'real',state:false,wattage:10.94,favorite:true,onUrl:'',offUrl:'',stateUrl:''},
      {id:'device-4',name:'INF Wall Display',icon:'monitor',roomId:'room-entertainment',kind:'simulated',state:true,wattage:15,favorite:false,onUrl:'',offUrl:'',stateUrl:''},
      {id:'device-5',name:'Climate Control (AC)',icon:'snowflake',roomId:'room-unassigned',kind:'simulated',state:false,wattage:0,favorite:false,onUrl:'',offUrl:'',stateUrl:''},
      {id:'device-6',name:'Ambient Mood Lighting',icon:'sparkles',roomId:'room-living',kind:'simulated',state:false,wattage:0,favorite:false,onUrl:'',offUrl:'',stateUrl:''}
    ]
  };
  let registry = loadRegistry();
  let events = loadEvents();
  let activeRoom = 'all';
  let dbPromise = openDB();
  function loadRegistry(){ try { const v=JSON.parse(localStorage.getItem(STORE_KEY)); if(v&&Array.isArray(v.rooms)&&Array.isArray(v.devices)) return normalize(v); } catch(e){} return structuredClone(seed); }
  function normalize(v){ if(!v.rooms.some(r=>r.id==='room-unassigned'))v.rooms.push({id:'room-unassigned',name:'Unassigned Devices',icon:'inbox',system:true}); v.devices.forEach(d=>{if(!v.rooms.some(r=>r.id===d.roomId))d.roomId='room-unassigned';}); return v; }
  function loadEvents(){try{const v=JSON.parse(localStorage.getItem(EVENT_KEY));return Array.isArray(v)?v.slice(-10):[];}catch(e){return[];}}
  function openDB(){return new Promise(resolve=>{if(!('indexedDB'in window)){resolve(null);return;}const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('records'))db.createObjectStore('records');};req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};req.onerror=()=>resolve(null);});}
  async function persist(){if(window.__INF_RESETTING)return;localStorage.setItem(STORE_KEY,JSON.stringify(registry));const db=await dbPromise;if(db){try{const tx=db.transaction('records','readwrite');tx.objectStore('records').put(registry,'registry');tx.objectStore('records').put(events,'events');}catch(e){console.warn('INF IndexedDB save failed; localStorage fallback remains active.',e);}}}
  async function hydrateFromIndexedDB(){const db=await dbPromise;if(!db)return;try{const tx=db.transaction('records','readonly');const req=tx.objectStore('records').get('registry');req.onsuccess=()=>{const stored=req.result;if(stored&&!localStorage.getItem(STORE_KEY)){registry=normalize(stored);try{const ev=tx.objectStore('records').get('events');ev.onsuccess=()=>{if(Array.isArray(ev.result))events=ev.result.slice(-10);};}catch(e){}render();}};}catch(e){console.warn('INF IndexedDB restore unavailable; using localStorage.',e);}}
  function logEvent(device,kind,detail){if(window.__INF_RESETTING)return;events.push({at:new Date().toISOString(),deviceId:device.id,deviceName:device.name,kind,detail});events=events.slice(-10);localStorage.setItem(EVENT_KEY,JSON.stringify(events));persist();}
  function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
  function makeId(prefix){return prefix+'-'+(window.crypto?.randomUUID?crypto.randomUUID():`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`);}
  function icon(name){const i=document.createElement('i');i.setAttribute('data-lucide',icons.includes(name)||name==='sofa'||name==='inbox'?name:'plug');return i;}
  function refreshIcons(){if(window.lucide)window.lucide.createIcons();}
  function ensureTools(){const host=document.querySelector('#devices .devices-dashboard-container');if(!host)return;const bar=el('div','inf-device-tools');bar.innerHTML='<div class="inf-room-strip"><button type="button" class="inf-room-arrow" id="inf-room-prev" aria-label="Scroll rooms left" hidden>&#8249;</button><div class="inf-room-tabs" id="inf-room-tabs"></div><button type="button" class="inf-room-arrow" id="inf-room-next" aria-label="Scroll rooms right" hidden>&#8250;</button></div><div class="inf-device-actions"></div><div class="inf-device-note">Local registry · Devices with an IP address are controlled for real · Devices without one stay in simulation.</div><div class="inf-lna" id="inf-lna" hidden><span id="inf-lna-text"></span><button type="button" class="master-btn on-btn" id="inf-lna-btn">Allow local network access</button></div>';
    const grid=host.querySelector('.devices-grid');grid.id='inf-devices-grid';grid.innerHTML='';host.insertBefore(bar,grid);
    const modal=el('div','inf-device-modal');modal.id='inf-device-modal';modal.setAttribute('aria-hidden','true');modal.innerHTML='<section class="inf-device-dialog" role="dialog" aria-modal="true" aria-labelledby="inf-device-dialog-title"><header><div><span class="badge-status">DEVICE REGISTRY</span><h3 id="inf-device-dialog-title">Add device</h3></div><button type="button" class="modal-close-btn" id="inf-device-close" aria-label="Close"><i data-lucide="x"></i></button></header><form id="inf-device-form"><input type="hidden" id="inf-device-id"><label>Device name<input id="inf-device-name" maxlength="40" required></label><div class="inf-form-grid"><label>Icon<select id="inf-device-icon"></select></label><label>Room<select id="inf-device-room"></select></label></div><label class="inf-checkline"><input type="checkbox" id="inf-device-favorite"> Show in Home quick controls</label><div class="inf-connection-fields"><strong>Connection settings</strong><p>Enter the Shelly IP address and press Detect &amp; test. The generation is detected automatically and the ON / OFF / State commands are generated for you.</p><label>Device IP address<input id="inf-device-ip" placeholder="192.168.1.50" inputmode="decimal" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="inf-form-grid"><label>Generation<select id="inf-device-gen"><option value="auto">Auto-detect</option><option value="1">Gen1 (e.g. Shelly 2.5)</option><option value="2">Gen2 / Gen3 / Gen4</option></select></label><label>Channel (0 = first)<input id="inf-device-channel" type="number" min="0" max="7" value="0"></label></div><label>Rated power in watts (used only when the device has no power meter)<input id="inf-device-watt" type="number" min="0" step="0.1" value="0"></label><div class="inf-scan"><div class="inf-scan-row"><label>Network (first three numbers)<input id="inf-scan-prefix" placeholder="192.168.0" inputmode="decimal" autocomplete="off"></label><button type="button" class="master-btn on-btn" id="inf-scan-btn">Search for Shelly devices</button></div><div class="inf-scan-progress" id="inf-scan-progress" hidden><div class="inf-scan-bar"><span id="inf-scan-bar"></span></div><small id="inf-scan-text"></small></div><div class="inf-scan-results" id="inf-scan-results"></div></div><button type="button" class="master-btn" id="inf-device-test">Detect &amp; test connection</button><div id="inf-device-test-result" class="inf-test-result" role="status" aria-live="polite" hidden></div><details class="inf-advanced"><summary>Advanced: custom URLs (override the generated ones)</summary><label>ON URL<input id="inf-device-on" type="url" placeholder="http://192.168.1.50/relay/0?turn=on"></label><label>OFF URL<input id="inf-device-off" type="url" placeholder="http://192.168.1.50/relay/0?turn=off"></label><label>State URL<input id="inf-device-state" type="url" placeholder="http://192.168.1.50/relay/0"></label></details></div><div class="inf-form-actions"><button type="button" class="master-btn" id="inf-device-cancel">Cancel</button><button type="submit" class="master-btn on-btn">Save device</button></div><button type="button" class="inf-delete-btn" id="inf-device-delete" hidden>Delete device</button></form></section>';
    document.body.appendChild(modal);
    const roomModal=el('div','inf-device-modal');roomModal.id='inf-room-modal';roomModal.setAttribute('aria-hidden','true');roomModal.innerHTML='<section class="inf-device-dialog inf-room-dialog" role="dialog" aria-modal="true"><header><div><span class="badge-status">ROOM MANAGEMENT</span><h3 id="inf-room-dialog-title">Add room</h3></div><button type="button" class="modal-close-btn" id="inf-room-close" aria-label="Close"><i data-lucide="x"></i></button></header><form id="inf-room-form"><label>Room name<input id="inf-room-name" maxlength="32" required></label><label>Room icon<select id="inf-room-icon"></select></label><div class="inf-form-actions"><button type="button" class="master-btn" id="inf-room-cancel">Cancel</button><button type="submit" class="master-btn on-btn">Save room</button></div><button type="button" class="inf-delete-btn" id="inf-room-delete" hidden>Delete room</button></form></section>';
    document.body.appendChild(roomModal);
    icons.forEach(n=>{const o=document.createElement('option');o.value=n;o.textContent=n;o.selected=n==='lightbulb';document.getElementById('inf-device-icon').appendChild(o);});
    [...icons,'sofa','inbox'].forEach(n=>{const o=document.createElement('option');o.value=n;o.textContent=n;document.getElementById('inf-room-icon').appendChild(o);});
  }
  function renderRooms(){const tabs=document.getElementById('inf-room-tabs');if(!tabs)return;tabs.innerHTML='';const all=el('button','inf-room-tab'+(activeRoom==='all'?' active':''),'All devices');all.onclick=()=>{activeRoom='all';render();};tabs.appendChild(all);registry.rooms.forEach(room=>{const b=el('button','inf-room-tab'+(activeRoom===room.id?' active':''));b.append(icon(room.icon));b.append(document.createTextNode(room.name));b.onclick=()=>{activeRoom=room.id;render();};if(!room.system){const edit=el('span','inf-room-edit','···');edit.title='Edit room';edit.onclick=e=>{e.stopPropagation();openRoom(room.id);};b.append(edit);}tabs.appendChild(b);});}
  function makeCard(d){const card=el('article','device-card'+(d.state?' active':''));card.dataset.deviceId=d.id;card.dataset.wattage=String(d.wattage||0);if(d.bridgeId)card.dataset.bridgeId=d.bridgeId;const head=el('div','device-card-header');const ib=el('div','icon-3d-box');ib.append(icon(d.icon));head.append(ib);const label=el('label','switch-toggle');const check=document.createElement('input');check.type='checkbox';check.className='dev-checkbox';check.checked=!!d.state;const slider=el('span','slider-round');label.append(check,slider);head.append(label);card.append(head);const body=el('div','device-card-body');const name=el('h4','device-name editable-name',d.name);name.contentEditable='true';name.title='Click to rename';body.append(name);const meta=el('div','device-meta-row');meta.append(el('span','device-status-text',d.kind==='real'?(isDirect(d)?directStatus(d):'Waiting for device state'):'Simulation'));meta.append(el('span','device-watt-badge',wattLabel(d)));body.append(meta);const foot=el('div','inf-device-card-foot');foot.append(el('span','inf-device-kind',d.kind==='real'?(isDirect(d)?`Shelly · ${d.ip||'custom URL'}`:(d.bridgeId?'Shelly bridge':'Network device')):'Simulation'));const edit=el('button','inf-card-edit','Edit');edit.type='button';edit.onclick=()=>openDevice(d.id);foot.append(edit);body.append(foot);card.append(body);
    check.addEventListener('change',()=>{if(d.kind==='simulated'){d.state=check.checked;card.classList.toggle('active',d.state);const s=card.querySelector('.device-status-text');if(s)s.textContent=d.state?'Simulation · ON':'Simulation · OFF';logEvent(d,'Simulation',d.state?'Turned ON (simulated)':'Turned OFF (simulated)');persist();}else{const want=check.checked;check.checked=!!d.state;requestCommand(d,want?'on':'off');}});
    name.addEventListener('blur',()=>{const v=name.textContent.trim();if(v){d.name=v.slice(0,40);persist();renderQuickToggles();}});return card;}
  function render(){renderRooms();const grid=document.getElementById('inf-devices-grid');if(!grid)return;grid.innerHTML='';const list=registry.devices.filter(d=>activeRoom==='all'||d.roomId===activeRoom);if(!list.length)grid.append(el('p','inf-empty-room','No devices in this room yet. Add a device or move one here from its settings.'));else list.forEach(d=>{const c=makeCard(d);window.INFTypes?.extras(d,c);grid.append(c);});renderQuickToggles();refreshIcons();window.dispatchEvent(new Event('INF_DEVICE_REGISTRY_UPDATED'));}
  function renderQuickToggles(){const host=document.querySelector('.home-bento-grid .toggles-grid');if(!host)return;host.innerHTML='';registry.devices.filter(d=>d.favorite&&d.type!=='meter').forEach(d=>{const b=el('button','quick-toggle-item'+(d.state?' active':'')+(isDirect(d)&&['offline','error'].includes(rt(d).status)?' inf-unreachable':''));b.dataset.device=d.id;b.dataset.isOn=String(!!d.state);const ic=el('span','toggle-icon');ic.append(icon(d.icon));b.append(ic,el('span','toggle-name',d.name),el('span','toggle-state',d.state?'ON':'OFF'));b.addEventListener('click',()=>{if(d.kind==='simulated'){d.state=!d.state;logEvent(d,'Simulation',d.state?'Turned ON (simulated)':'Turned OFF (simulated)');persist();render();}else requestCommand(d,d.state?'off':'on');});host.append(b);});if(!host.children.length)host.append(el('p','inf-empty-shortcuts','Mark devices as favorites to add Home shortcuts.'));refreshIcons();}
  function showModal(id){const m=document.getElementById(id);m.classList.add('open');m.setAttribute('aria-hidden','false');document.body.classList.add('home-modal-open');refreshIcons();}
  function hideModal(id){const m=document.getElementById(id);m.classList.remove('open');m.setAttribute('aria-hidden','true');document.body.classList.remove('home-modal-open');}
  function fillRoomSelect(selected){const s=document.getElementById('inf-device-room');s.innerHTML='';registry.rooms.forEach(r=>{const o=el('option','',r.name);o.value=r.id;s.append(o);});s.value=selected||'room-unassigned';}
  function iconGrid(selectId){
    const s=document.getElementById(selectId); let g=s.nextElementSibling;
    if(!g||!g.classList.contains('inf-icon-grid')){ g=el('div','inf-icon-grid'); s.after(g); s.style.display='none'; }
    g.textContent='';
    [...s.options].forEach(o=>{ const b=el('button',o.value===s.value?'active':''); b.type='button'; b.title=o.textContent; b.setAttribute('aria-label',o.textContent);
      const i=document.createElement('i'); i.setAttribute('data-lucide',o.value); b.append(i);
      b.onclick=e=>{ e.preventDefault(); s.value=o.value; g.querySelector('.active')?.classList.remove('active'); b.classList.add('active'); }; g.append(b); });
    refreshIcons();
  }
  function openDevice(id){const d=id?registry.devices.find(x=>x.id===id):null;document.getElementById('inf-device-dialog-title').textContent=d?'Edit device':'Add device';document.getElementById('inf-device-id').value=d?.id||'';document.getElementById('inf-device-name').value=d?.name||'';document.getElementById('inf-device-icon').value=d?.icon||'plug';fillRoomSelect(d?.roomId);document.getElementById('inf-device-favorite').checked=!!d?.favorite;document.getElementById('inf-device-on').value=d?.onUrl||'';document.getElementById('inf-device-off').value=d?.offUrl||'';document.getElementById('inf-device-state').value=d?.stateUrl||'';document.getElementById('inf-device-ip').value=d?.ip||'';document.getElementById('inf-device-watt').value=d?.wattage??0;document.getElementById('inf-device-gen').value=d?.gen||'auto';document.getElementById('inf-device-channel').value=d?.channel??0;const tr=document.getElementById('inf-device-test-result');tr.hidden=true;tr.textContent='';document.querySelector('.inf-advanced').open=!!(d?.onUrl||d?.offUrl||d?.stateUrl);document.getElementById('inf-device-delete').hidden=!d;document.getElementById('inf-device-delete').textContent='Delete device';iconGrid('inf-device-icon');window.INFTypes?.fill(d);showModal('inf-device-modal');}
  let editingRoomId=null;function openRoom(id){const r=id?registry.rooms.find(x=>x.id===id):null;editingRoomId=id||null;document.getElementById('inf-room-dialog-title').textContent=r?'Edit room':'Add room';document.getElementById('inf-room-name').value=r?.name||'';document.getElementById('inf-room-icon').value=r?.icon||'sofa';document.getElementById('inf-room-delete').hidden=!r||!!r.system;iconGrid('inf-room-icon');showModal('inf-room-modal');}
  function validUrl(v){if(!v)return true;try{const u=new URL(v);return ['http:','https:'].includes(u.protocol);}catch(e){return false;}}
  function bind(){bindConnection();document.getElementById('inf-add-device').onclick=()=>openDevice();document.getElementById('inf-add-room').onclick=()=>openRoom();['inf-device-close','inf-device-cancel'].forEach(id=>document.getElementById(id).onclick=()=>hideModal('inf-device-modal'));['inf-room-close','inf-room-cancel'].forEach(id=>document.getElementById(id).onclick=()=>hideModal('inf-room-modal'));
    document.getElementById('inf-device-form').onsubmit=e=>{e.preventDefault();const id=document.getElementById('inf-device-id').value;const vals=readForm();if(!vals.name)return;if(![vals.onUrl,vals.offUrl,vals.stateUrl].every(validUrl)){alert('Only valid HTTP or HTTPS URLs are supported.');return;}if(!validHost(vals.ip)){alert('Enter the device address as an IP such as 192.168.1.50 (no path).');return;}let d;if(id){d=registry.devices.find(x=>x.id===id);if(d.ip!==vals.ip){delete d.mac;delete d.hwId;}Object.assign(d,vals);}else{d={id:makeId('device'),...vals,state:false};registry.devices.push(d);}d.kind=(d.bridgeId||vals.ip||vals.onUrl||vals.offUrl||vals.stateUrl)?'real':'simulated';runtime.delete(d.id);persist();hideModal('inf-device-modal');render();if(isDirect(d)){startPolling();refreshDevice(d);}};
    document.getElementById('inf-device-delete').onclick=()=>{const id=document.getElementById('inf-device-id').value;const d=registry.devices.find(x=>x.id===id);if(!d)return;if(confirm(`Delete ${d.name}?`+(d.bridgeId?'\n\nThis is one of the original bridge devices. You can add it again later with its IP address.':''))){registry.devices=registry.devices.filter(x=>x.id!==id);runtime.delete(id);persist();hideModal('inf-device-modal');render();window.dispatchEvent(new CustomEvent('INF_DEVICE_DELETED',{detail:{id}}));if(typeof window.calculateTotalPower==='function')window.calculateTotalPower();}};
    document.getElementById('inf-room-form').onsubmit=e=>{e.preventDefault();const name=document.getElementById('inf-room-name').value.trim();if(!name)return;if(editingRoomId){const r=registry.rooms.find(x=>x.id===editingRoomId);if(r&&!r.system){r.name=name;r.icon=document.getElementById('inf-room-icon').value;}}else registry.rooms.push({id:makeId('room'),name,icon:document.getElementById('inf-room-icon').value});persist();hideModal('inf-room-modal');render();};
    document.getElementById('inf-room-delete').onclick=()=>{const r=registry.rooms.find(x=>x.id===editingRoomId);if(!r||r.system)return;if(confirm(`Delete ${r.name}? Its devices will move to Unassigned Devices.`)){registry.devices.filter(d=>d.roomId===r.id).forEach(d=>d.roomId='room-unassigned');registry.rooms=registry.rooms.filter(x=>x.id!==r.id);activeRoom='all';persist();hideModal('inf-room-modal');render();}};
    document.querySelectorAll('.inf-device-modal').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)hideModal(m.id);}));document.addEventListener('keydown',e=>{if(e.key==='Escape'){hideModal('inf-device-modal');hideModal('inf-room-modal');}});
  }
  /* ===== Real device connectivity: Shelly Gen1 + Gen2/3/4 over local HTTP =====
   * Rules: never show ON/OFF/Online from a command alone - state is read back from the device.
   * Only idempotent on/off calls are used (never toggle), so a retry can never flip a device.
   */
  const runtime = new Map();      // deviceId -> {status, fails, msg, busy}
  const genCache = new Map();     // host -> 1 | 2
  const REQUEST_TIMEOUT = 5000;
  const POLL_MS = 5000;
  const HOST_RE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*)(?::\d{1,5})?$/i;
  let gated = false;
  function validHost(v){ if(!v)return true; if(!HOST_RE.test(v))return false; const h=v.split(':')[0]; if(/^\d{1,3}(\.\d{1,3}){3}$/.test(h))return h.split('.').every(n=>Number(n)<=255); return true; }
  function fail(code,msg,detail){ const e=new Error(msg); e.code=code; if(detail)e.detail=detail; return e; }
  function delay(ms){ return new Promise(r=>setTimeout(r,ms)); }
  function isLocalTarget(url){ try{ const h=new URL(url).hostname; return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(h)||h.endsWith('.local')||h==='localhost'||!h.includes('.'); }catch(e){ return false; } }
  function isDirect(d){ return d.kind==='real' && !!(d.ip||d.onUrl||d.offUrl||d.stateUrl); }
  function rt(d){ if(!runtime.has(d.id))runtime.set(d.id,{status:'unknown',fails:0,msg:'',busy:false}); return runtime.get(d.id); }
  async function rawFetch(url,opts={}){
    const ctl=new AbortController(); const timer=setTimeout(()=>ctl.abort(),REQUEST_TIMEOUT);
    try{
      const o={method:'GET',mode:opts.noCors?'no-cors':'cors',cache:'no-store',credentials:'omit',signal:ctl.signal};
      if(isLocalTarget(url))o.targetAddressSpace='local';   // Chrome Local Network Access: allows http:// LAN targets from an https:// page
      return await fetch(url,o);
    }catch(e){ if(e&&e.name==='AbortError')throw fail('TIMEOUT','No reply from the device within 5 seconds'); throw e; }
    finally{ clearTimeout(timer); }
  }
  // Inside the Android app (Capacitor) requests go through the native HTTP layer: no CORS, no mixed-content, real timeouts.
  function isNative(){ try{ return !!(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins&&window.Capacitor.Plugins.CapacitorHttp); }catch(e){ return false; } }
  async function nativeJson(url){
    let r,last=null;
    for(let attempt=0;attempt<2&&!r;attempt++){   // ESP32 based devices sometimes drop the very first connection
      try{ r=await window.Capacitor.Plugins.CapacitorHttp.request({url,method:'GET',connectTimeout:8000,readTimeout:8000}); }
      catch(e){ last=e; if(attempt===0)await delay(700); }
    }
    if(!r){
      const m=String((last&&(last.message||last.code))||last)+' ['+url+']';
      throw /time|after \d+ ?ms/i.test(m)?fail('TIMEOUT','The device did not answer in time',m):fail('NETWORK','Cannot reach the device (wrong IP, or the phone is not on the same Wi-Fi)',m);
    }
    if(r.status===401){ const a=await window.INFTypes?.authHeader(url,r.headers); if(a)r=await window.Capacitor.Plugins.CapacitorHttp.request({url,method:'GET',headers:{Authorization:a},connectTimeout:8000,readTimeout:8000}); }
    if(r.status===401||r.status===403)throw fail('AUTH','Wrong or missing device password');
    if(r.status<200||r.status>=300)throw fail('HTTP',`The device answered HTTP ${r.status}`);
    let j=r.data; if(typeof j==='string'){ try{ j=JSON.parse(j); }catch(e){ throw fail('PARSE','The device reply is not valid JSON'); } }
    return j;
  }
  async function getJson(url){
    if(isNative())return nativeJson(url);
    let res;
    try{ res=await rawFetch(url); }
    catch(e){
      if(e.code==='TIMEOUT')throw e;
      // Reachable-but-unreadable (CORS) vs not reachable at all. A blind (no-cors) GET is safe: on/off calls are idempotent.
      try{ await rawFetch(url,{noCors:true}); }
      catch(e2){ throw fail('NETWORK','Cannot reach the device (wrong IP, different Wi-Fi, local-network permission denied, or blocked by the browser)'); }
      throw fail('CORS','The device is reachable, but the browser blocks reading its reply (CORS)');
    }
    if(res.status===401||res.status===403)throw fail('AUTH','The device asks for a password (not supported yet)');
    if(!res.ok)throw fail('HTTP',`The device answered HTTP ${res.status}`);
    try{ return await res.json(); }catch(e){ throw fail('PARSE','The device reply is not valid JSON'); }
  }
  async function detectInfo(host){
    const j=await getJson(`http://${host}/shelly`);
    const gen=Number(j.gen)>=2?2:1; genCache.set(host,gen);
    return {gen,model:j.model||j.type||'Shelly',outputs:j.num_outputs,auth:!!(j.auth||j.auth_en)};
  }
  // When /shelly cannot be read, ask the device in both dialects (legacy /relay and RPC) which one it speaks.
  async function probeGen(host,ch){
    const tries=[[1,`http://${host}/relay/${ch}`],[2,`http://${host}/rpc/Switch.GetStatus?id=${ch}`]];
    for(const [g,u] of tries){ try{ if(typeof parseState(await getJson(u))==='boolean')return g; }catch(e){ if(e.code==='AUTH')throw e; } }
    return 0;
  }
  async function resolveGen(d){
    if(d.gen==='1'||d.gen==='2')return Number(d.gen); if(genCache.has(d.ip))return genCache.get(d.ip);
    try{ return (await detectInfo(d.ip)).gen; }
    catch(e){ if(e.code==='AUTH')throw e; const g=await probeGen(d.ip,Math.max(0,parseInt(d.channel,10)||0)); if(g){ genCache.set(d.ip,g); return g; } throw e; }
  }
  /* ---- device identity (MAC + channel) and IP recovery ---- */
  const normMac=m=>String(m||'').replace(/[^0-9a-f]/gi,'').toUpperCase();
  const ipOf=d=>{ const s=d.stateUrl||d.onUrl||d.offUrl; const h=s?(s.match(/^https?:\/\/(\d+\.\d+\.\d+\.\d+)(?=[:\/]|$)/)||[])[1]:d.ip; return /^\d+\.\d+\.\d+\.\d+$/.test(h||'')?h:''; };
  const usesIp=d=>!!ipOf(d);
  function moveDevice(d,ip){ const old=ipOf(d); if(d.ip)d.ip=ip; ['onUrl','offUrl','stateUrl'].forEach(k=>{ if(d[k])d[k]=d[k].replace('//'+old,'//'+ip); }); }
  async function verifyIdentity(d){
    if(!usesIp(d))return;
    const r=rt(d); // a recent, healthy check is reused so commands go out at once
    if(d.mac&&r.fails===0&&r.verifiedIp===ipOf(d)&&Date.now()-r.verifiedAt<30000)return;
    const j=await getJson(`http://${ipOf(d)}/shelly`), mac=normMac(j&&j.mac);
    if(!d.mac){ if(mac&&d.id!=='__test'){ d.mac=mac; if(j.id)d.hwId=j.id; persist(); } return; }
    if(mac!==d.mac){ genCache.delete(ipOf(d)); throw fail('IDENTITY','Identity mismatch: a different device answers at '+ipOf(d)); }
    r.verifiedIp=ipOf(d); r.verifiedAt=Date.now();
  }
  let scanning=false, nextScan=0, scanCount=0;
  async function recoverLost(){
    const say=(d,t)=>{ rt(d).search=t; updateCardUI(d); };
    registry.devices.filter(d=>isDirect(d)&&!d.mac&&rt(d).fails>=3).forEach(d=>say(d,'identity not saved yet'));
    const lost=registry.devices.filter(d=>isDirect(d)&&usesIp(d)&&d.mac&&rt(d).fails>=3&&['offline','error'].includes(rt(d).status));
    if(!lost.length){ nextScan=0; scanCount=0; return; }
    if(!isNative()){ lost.forEach(d=>say(d,'auto search needs the Android app')); return; }
    if(scanning||Date.now()<nextScan)return;
    scanning=true; lost.forEach(d=>say(d,'searching the network…'));
    try{
      const prefixes=[...new Set(lost.map(d=>(ipOf(d).match(/^(\d+\.\d+\.\d+)\.\d+/)||[])[1]).filter(Boolean))];
      for(const prefix of prefixes){
        for(const info of await scanNetwork(prefix,{workers:12,timeout:2500})){
          const mac=normMac(info.mac);
          for(const d of registry.devices.filter(x=>usesIp(x)&&x.mac===mac&&ipOf(x)!==info.ip)){
            moveDevice(d,info.ip); runtime.delete(d.id); rt(d).movedAt=Date.now(); persist(); logEvent(d,'Connection','IP changed to '+info.ip+' · reconnected'); await refreshDevice(d); render();
          }
        }
      }
    }catch(e){ /* try again later */ }
    finally{ lost.filter(d=>rt(d).fails>=3).forEach(d=>say(d,'not found, will search again')); scanning=false; scanCount++; nextScan=Date.now()+(scanCount<8?30000:180000); }
  }
  async function resolveUrls(d){
    await verifyIdentity(d);
    if(d.ip&&window.INFTypes?.extra(d)) return window.INFTypes.urls(d,await resolveGen(d));
    let on=d.onUrl,off=d.offUrl,state=d.stateUrl;
    if(d.ip&&!(on&&off&&state)){
      const ch=Math.max(0,parseInt(d.channel,10)||0), gen=await resolveGen(d), b=`http://${d.ip}`;
      if(gen===1){ on=on||`${b}/relay/${ch}?turn=on`; off=off||`${b}/relay/${ch}?turn=off`; state=state||`${b}/relay/${ch}`; }
      else{ on=on||`${b}/rpc/Switch.Set?id=${ch}&on=true`; off=off||`${b}/rpc/Switch.Set?id=${ch}&on=false`; state=state||`${b}/rpc/Switch.GetStatus?id=${ch}`; }
    }
    return {on,off,state};
  }
  function parseState(j){
    if(typeof j==='boolean')return j; if(!j||typeof j!=='object')return undefined;
    for(const k of ['ison','output','on','state']){ const v=j[k]; if(typeof v==='boolean')return v; if(typeof v==='string'){const s=v.toLowerCase(); if(s==='on')return true; if(s==='off')return false;} }
    return undefined;
  }
  function directStatus(d){
    const r=rt(d), s=d.state?'ON':'OFF';
    if(r.status==='online')return r.movedAt&&Date.now()-r.movedAt<60000?'IP changed · Reconnected':`Online · ${s}`;
    if(r.code==='IDENTITY'&&r.status!=='busy')return 'Identity mismatch';
    if(r.status==='offline'){ const all=registry.devices.filter(isDirect); return all.length>1&&all.every(x=>rt(x).status==='offline')?'Network issue':`Offline · ${r.search||'Unreachable'}`; }
    if(r.status==='unverified')return 'Command sent · not confirmed';
    if(r.status==='busy')return 'Sending command…';
    if(r.status==='error')return 'Connection problem';
    return 'Waiting for device state';
  }
  function updateCardUI(d){
    const r=rt(d);
    const card=document.querySelector(`.device-card[data-device-id="${d.id}"]`);
    if(card){
      card.classList.toggle('active',!!d.state&&r.status!=='offline');
      card.classList.toggle('inf-offline',r.status==='offline');
      const cb=card.querySelector('.dev-checkbox'); if(cb)cb.checked=!!d.state;
      const lv=card.querySelector('.inf-level'); if(lv&&typeof d.level==='number'&&document.activeElement!==lv)lv.value=d.level;
      const st=card.querySelector('.device-status-text'); if(st){st.textContent=directStatus(d);st.title=r.msg||'';}
      const bd=card.querySelector('.device-watt-badge'); if(bd){bd.textContent=wattLabel(d);bd.title=isLive(d)?'Live reading from the device':(isDirect(d)?'Rated power (no live reading)':'Rated power');}
    }
    const q=document.querySelector(`.quick-toggle-item[data-device="${d.id}"]`);
    if(q){ q.classList.toggle('inf-unreachable',r.status==='offline'||r.status==='error'); q.classList.toggle('active',!!d.state); q.dataset.isOn=String(!!d.state); const s=q.querySelector('.toggle-state'); if(s)s.textContent=d.state?'ON':'OFF'; }
    if(typeof window.calculateTotalPower==='function')window.calculateTotalPower();
  }
  function fmtW(w){ w=Number(w)||0; return w>=1000?(w/1000).toFixed(2)+' kW':w.toFixed(1)+' W'; }
  function isLive(d){ const r=rt(d); return isDirect(d)&&r.status==='online'&&typeof r.power==='number'; }
  function effectiveWatts(d){ if(!d.state||d.type==='meter')return 0; return isLive(d)?rt(d).power:(Number(d.wattage)||0); }
  function wattLabel(d){
    if(d.type==='meter')return typeof rt(d).power==='number'?fmtW(rt(d).power):'— W';
    if(!isDirect(d))return fmtW(d.wattage);
    if(!d.state)return fmtW(0);
    if(isLive(d))return fmtW(rt(d).power);
    return (Number(d.wattage)>0?'≈ '+fmtW(d.wattage):'— W');
  }
  function parsePower(j){ if(!j||typeof j!=='object')return null; const c=[j.apower,j.power,j.meters&&j.meters[0]&&j.meters[0].power]; for(const v of c){ if(typeof v==='number'&&isFinite(v)&&v>=0)return v; } return null; }
  async function probeMeter(host,ch){ try{ return parsePower(await getJson(`http://${host}/meter/${ch}`)); }catch(e){ return e.code==='HTTP'?false:null; } }   // false = this device has no meter
  async function readPower(d,j){
    const p=parsePower(j); if(p!==null)return p;
    if(d.ip&&d.hasMeter!==false){
      let gen; try{ gen=await resolveGen(d); }catch(e){ return null; }
      if(gen===1){ const m=await probeMeter(d.ip,Math.max(0,parseInt(d.channel,10)||0)); if(m===false){ d.hasMeter=false; persist(); return null; } return m; }
    }
    return null;
  }
  async function readFull(d,u){
    const j=await getJson(u.state);
    if(window.INFTypes?.extra(d)){ const x=window.INFTypes.parse(d,j); if(typeof x.state!=='boolean')throw fail('PARSE','The reply did not match the selected device type'); return x; }
    const s=parseState(j);
    if(typeof s!=='boolean')throw fail('PARSE','The reply did not contain an ON/OFF state');
    return {state:s,power:s?await readPower(d,j):0};
  }
  function markOnline(d,state,power){
    const r=rt(d), changed=d.state!==state; r.power=(typeof power==='number')?power:null;
    r.status='online'; r.code=''; r.fails=0; r.msg=''; r.lastOk=Date.now();
    if(changed){ d.state=state; logEvent(d,'Observed change',state?'Device reported ON':'Device reported OFF'); persist(); }
    updateCardUI(d);
  }
  function markFailure(d,e,force){
    const r=rt(d), network=(e.code==='NETWORK'||e.code==='TIMEOUT'); r.fails++; r.code=e.code; r.msg=e.message+(e.detail?' · '+e.detail:'');
    const was=r.status;
    r.status=network?((force||r.fails>=2)?'offline':(was==='unknown'?'unknown':was)):'error';
    if(r.status!==was&&(r.status==='offline'||r.status==='error'))logEvent(d,'Connection',e.message);
    updateCardUI(d);
  }
  async function refreshDevice(d){
    if(!isDirect(d))return; const r=rt(d); if(r.busy)return;
    try{
      const u=await resolveUrls(d); if(!u.state)throw fail('CONFIG','No State URL is configured for this device');
      const f=await readFull(d,u);
      markOnline(d,f.state,f.power);
    }catch(e){ if(!r.busy)markFailure(d,e); }
  }
  async function refreshAll(){ await Promise.all(registry.devices.filter(isDirect).map(refreshDevice)); recoverLost(); }
  async function directCommand(d,action){
    const r=rt(d); if(r.busy||!['on','off'].includes(action))return;
    r.busy=true; r.status='busy'; updateCardUI(d);
    logEvent(d,'Command',`INF requested ${action.toUpperCase()}`);
    try{
      const u=await resolveUrls(d), url=action==='on'?u.on:u.off; if(!url)throw fail('CONFIG',`No ${action.toUpperCase()} URL is configured`);
      let confirmed=false, note='';
      try{ await getJson(url); }
      catch(e){ if(e.code!=='CORS'&&e.code!=='PARSE')throw e; note=e.message; }   // command reached the device; only the reply is unreadable
      if(d.type==='cover'){ r.busy=false; markOnline(d,action==='on',null); return; }   // a cover needs time to move
      if(u.state){
        try{
          await delay(350);
          const f=await readFull(d,u), s=f.state;
          {
            r.busy=false; markOnline(d,s,f.power); confirmed=true;
            if(s!==(action==='on')){ r.msg=`The device did not switch ${action.toUpperCase()}`; logEvent(d,'Command',r.msg); updateCardUI(d); }
          }
        }catch(e){ note=e.message; }
      }
      if(!confirmed){ r.status='unverified'; r.msg=`Command sent, but the state could not be read back${note?': '+note:''}`; logEvent(d,'Command','Sent; state not confirmed'); }
    }catch(e){ r.busy=false; markFailure(d,e,true); }
    finally{ r.busy=false; updateCardUI(d); }
  }
  async function change(d,key,v){
    if(key==='level')d.level=v; if(key==='color')d.color=v; if(key==='temp')d.temp=v;
    if(d.type!=='cover'&&key!=='stop')d.state=true;
    if(!isDirect(d)){ persist(); render(); return; }
    try{ await getJson(window.INFTypes.changeUrl(d,await resolveGen(d),key,v)); persist(); await delay(350); await refreshDevice(d); }
    catch(e){ markFailure(d,e,true); }
  }
  function requestCommand(d,action){
    if(isDirect(d))return directCommand(d,action);
    window.dispatchEvent(new CustomEvent('INF_DEVICE_COMMAND',{detail:{deviceId:d.id,bridgeId:d.bridgeId,action}}));
  }
  function hintFor(code){
    if(code==='NETWORK'||code==='TIMEOUT')return 'Check: same Wi-Fi as the device, correct IP, answer Allow when the browser asks for local network access, and that guest/isolated Wi-Fi is not in use.';
    if(code==='CORS')return 'Commands can still be sent, but this browser will not show the device state. The Android app build (Capacitor) avoids this limit.';
    if(code==='AUTH')return 'Turn off the password in the device web page (Settings → Authentication) for now.';
    if(code==='CONFIG'||code==='PARSE'||code==='HTTP')return 'Check the IP, generation and channel, or the custom URLs.';
    return '';
  }
  async function testConnection(v){
    const res={ok:false,lines:[]}; const d={id:'__test',ip:v.ip,gen:v.gen,channel:v.channel,onUrl:v.onUrl,offUrl:v.offUrl,stateUrl:v.stateUrl};
    try{
      if(v.ip){
        let info=null,derr=null;
        try{ info=await detectInfo(v.ip); }catch(e){ derr=e; }
        if(info){
          res.gen=info.gen;
          res.lines.push(`Found ${info.model} · ${info.gen===1?'Gen1':'Gen2+'}${info.outputs?` · ${info.outputs} outputs`:''}`);
          if(info.auth)res.lines.push('Warning: this device has a password set. INF cannot send passwords yet.');
          if(v.gen==='auto')d.gen=String(info.gen);
        }else{
          if(derr.code==='AUTH')throw derr;
          if(v.onUrl&&v.offUrl&&v.stateUrl){ res.lines.push('The /shelly page could not be read ('+derr.message+'); testing your custom URLs instead.'); }
          else{
            const g=await probeGen(v.ip,Math.max(0,parseInt(v.channel,10)||0));
            if(!g)throw derr;
            res.gen=g; if(v.gen==='auto')d.gen=String(g);
            res.lines.push(`The device did not answer /shelly, but it answers the ${g===1?'Gen1 (/relay)':'RPC'} address, so that one is used.`);
          }
        }
      }
      const u=await resolveUrls(d); if(!u.state)throw fail('CONFIG','Enter an IP address or a State URL first');
      const j=await getJson(u.state), s=parseState(j); if(typeof s!=='boolean')throw fail('PARSE','Reply received, but no ON/OFF state was found in it');
      let pw=parsePower(j); if(pw===null&&v.ip&&String(d.gen)==='1'){ const m=await probeMeter(v.ip,Math.max(0,parseInt(v.channel,10)||0)); pw=typeof m==='number'?m:null; }
      res.state=s; res.power=pw; res.ok=true; res.lines.push(`State read OK · currently ${s?'ON':'OFF'}`+(pw!==null?` · power ${fmtW(pw)} (live meter)`:' · no power meter reported (enter the rated power below)'));
    }catch(e){ res.code=e.code; res.lines.push('Failed: '+e.message); if(e.detail)res.lines.push('Technical details: '+e.detail); res.hint=hintFor(e.code); }
    return res;
  }
  function readForm(){
    const g=i=>document.getElementById(i).value.trim();
    return {...window.INFTypes?.read(),name:g('inf-device-name'),icon:g('inf-device-icon'),roomId:g('inf-device-room'),favorite:document.getElementById('inf-device-favorite').checked,
      ip:g('inf-device-ip').replace(/^https?:\/\//i,'').replace(/\/.*$/,''),gen:g('inf-device-gen')||'auto',channel:Math.max(0,parseInt(g('inf-device-channel'),10)||0),wattage:Math.max(0,parseFloat(g('inf-device-watt'))||0),
      onUrl:g('inf-device-on'),offUrl:g('inf-device-off'),stateUrl:g('inf-device-state')};
  }
  function showLna(kind){
    const box=document.getElementById('inf-lna'); if(!box)return;
    document.getElementById('inf-lna-text').textContent=kind==='denied'
      ?'Local network access is blocked for this site. Allow it in the site settings (lock icon in the address bar), then press Try again.'
      :'To control devices on your home network, the browser needs your permission. Press the button and choose Allow.';
    document.getElementById('inf-lna-btn').textContent=kind==='denied'?'Try again':'Allow local network access';
    box.hidden=false;
  }
  function startPolling(){ gated=false; const b=document.getElementById('inf-lna'); if(b)b.hidden=true; refreshAll(); }
  async function initPolling(){
    let state='granted'; try{ state=(await navigator.permissions.query({name:'local-network'})).state; }catch(e){ /* permission not available here: nothing to ask */ }
    if(!isNative()&&(state==='prompt'||state==='denied')&&registry.devices.some(isDirect)){ gated=true; showLna(state); }
    setInterval(()=>{ if(!document.hidden&&!gated)refreshAll(); },POLL_MS);
    document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&!gated)refreshAll(); });
    if(!gated)refreshAll();
  }

  /* ---- search the local network for Shelly devices (Android app only) ---- */
  const SHELLY_NAMES={'SHSW-25':'Shelly 2.5','SHSW-1':'Shelly 1','SHSW-PM':'Shelly 1PM','SHSW-L':'Shelly 1L','SHSW-21':'Shelly 2','SHPLG-S':'Shelly Plug S','SHPLG2-1':'Shelly Plug','SHDM-1':'Shelly Dimmer','SHDM-2':'Shelly Dimmer 2','SHRGBW2':'Shelly RGBW2','SHEM':'Shelly EM','SHEM-3':'Shelly 3EM'};
  function safeJson(t){ try{ return JSON.parse(t); }catch(e){ return null; } }
  async function nativeProbe(url,ms){ const r=await window.Capacitor.Plugins.CapacitorHttp.request({url,method:'GET',connectTimeout:ms,readTimeout:ms}); return {status:r.status,data:typeof r.data==='string'?safeJson(r.data):r.data}; }
  async function identify(ip,ms){
    let r; try{ r=await nativeProbe(`http://${ip}/shelly`,ms||1200); }catch(e){ return null; }
    const j=r&&r.status===200?r.data:null; if(!j||typeof j!=='object'||!j.mac||!(j.type||j.model||j.gen))return null;
    const gen=Number(j.gen)>=2?2:1, info={ip,gen,mac:j.mac,auth:!!(j.auth||j.auth_en),name:'',channels:[0]};
    if(gen===1){
      info.title=SHELLY_NAMES[j.type]||j.type; info.type=window.INFTypes?.detect(j).type; const n=Number(j.num_outputs); if(n>0)info.channels=Array.from({length:n},(_,i)=>i);
      try{ const st=await nativeProbe(`http://${ip}/settings`,2500); if(st.data&&typeof st.data.name==='string')info.name=st.data.name; if(st.data&&st.data.mode==='roller'){info.type='cover';info.channels=[0];} }catch(e){ /* optional */ }
    }else{
      info.title='Shelly '+(j.app||j.model); info.name=typeof j.name==='string'?j.name:'';
      try{ const st=await nativeProbe(`http://${ip}/rpc/Shelly.GetStatus`,3000); const ks=Object.keys((st.data)||{}).filter(k=>/^switch:\d+$/.test(k)).map(k=>Number(k.slice(7))).sort((a,b)=>a-b); const t=window.INFTypes?.detect(j,st.data); if(t){ info.type=t.type; info.comp=t.comp; if(t.channels)info.channels=t.channels.sort((a,b)=>a-b); } else if(ks.length)info.channels=ks; }catch(e){ /* keep channel 0 */ }
    }
    return info;
  }
  async function scanNetwork(prefix,opts){
    opts=opts||{}; if(!isNative())throw fail('UNSUPPORTED','Network search works inside the Android app.');
    const base=String(prefix||'').trim().replace(/\.$/,''); if(!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(base))throw fail('CONFIG','Enter the network as three numbers, for example 192.168.0');
    const ips=[]; for(let i=1;i<=254;i++)ips.push(`${base}.${i}`);
    let next=0,done=0; const found=[];
    async function worker(){ while(next<ips.length&&!(opts.isCancelled&&opts.isCancelled())){ const ip=ips[next++]; const info=await identify(ip,opts.timeout).catch(()=>null); done++; if(info){ found.push(info); if(opts.onFound)opts.onFound(info); } if(opts.onProgress)opts.onProgress(done,ips.length); } }
    await Promise.all(Array.from({length:opts.workers||24},worker));
    return found;
  }
  function localPrefixViaRtc(){
    return new Promise(resolve=>{
      try{
        const pc=new RTCPeerConnection({iceServers:[]}); pc.createDataChannel(''); const t=setTimeout(()=>{ try{pc.close();}catch(e){} resolve(null); },1500);
        pc.onicecandidate=e=>{ if(!e||!e.candidate)return; const m=/(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}/.exec(e.candidate.candidate); if(m&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(m[1])){ clearTimeout(t); try{pc.close();}catch(x){} resolve(m[1]); } };
        pc.createOffer().then(o=>pc.setLocalDescription(o)).catch(()=>resolve(null));
      }catch(e){ resolve(null); }
    });
  }
  async function suggestPrefix(){
    for(const d of registry.devices){ const m=String(d.ip||'').match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\./); if(m)return m[1]; }
    return (await localPrefixViaRtc())||'192.168.0';
  }
  function addScanned(info,ch){
    if(registry.devices.some(d=>(d.mac?d.mac===normMac(info.mac):d.ip===info.ip)&&(parseInt(d.channel,10)||0)===ch))return false;
    const base=info.name||info.title, sel=document.getElementById('inf-device-room');
    const d={id:makeId('device'),name:(info.channels.length>1?`${base} ${ch+1}`:base).slice(0,40),icon:'plug',roomId:(sel&&sel.value)||(registry.rooms[0]&&registry.rooms[0].id)||'room-unassigned',favorite:false,ip:info.ip,gen:String(info.gen),channel:ch,type:info.type||'switch',comp:info.comp,mac:normMac(info.mac),onUrl:'',offUrl:'',stateUrl:'',kind:'real',state:false,wattage:0};
    registry.devices.push(d); persist(); render(); startPolling(); refreshDevice(d); return true;
  }
  function renderScanItem(info,box){
    const row=el('div','inf-scan-item'), head=el('div','inf-scan-head');
    head.append(el('strong','',info.name||info.title), el('small','',`${info.title} · Gen${info.gen===1?'1':'2+'} · ${info.ip}${info.auth?' · password protected':''}`));
    row.append(head); const acts=el('div','inf-scan-actions');
    const btns=info.channels.map(ch=>{
      const b=el('button','master-btn on-btn',''); b.type='button';
      const refresh=()=>{ const have=registry.devices.some(d=>(d.mac?d.mac===normMac(info.mac):d.ip===info.ip)&&(parseInt(d.channel,10)||0)===ch); b.textContent=have?'Added':(info.channels.length>1?`Add channel ${ch+1}`:'Add'); b.disabled=have; };
      refresh(); b.onclick=()=>{ addScanned(info,ch); refresh(); }; acts.append(b); return {b,ch,refresh};
    });
    if(info.channels.length>1){ const all=el('button','master-btn','Add all'); all.type='button'; all.onclick=()=>{ info.channels.forEach(ch=>addScanned(info,ch)); btns.forEach(x=>x.refresh()); }; acts.append(all); }
    row.append(acts); box.append(row);
  }
  function bindScan(){
    const btn=document.getElementById('inf-scan-btn'), input=document.getElementById('inf-scan-prefix'), box=document.getElementById('inf-scan-results');
    if(!btn)return; let running=false, cancelled=false;
    if(!isNative()){ btn.disabled=true; box.textContent='Network search works inside the Android app. In a browser, type the IP address instead.'; box.className='inf-scan-results inf-scan-note'; return; }
    suggestPrefix().then(p=>{ if(!input.value)input.value=p; });
    btn.onclick=async()=>{
      if(running){ cancelled=true; return; }
      running=true; cancelled=false; btn.textContent='Stop'; box.textContent=''; box.className='inf-scan-results';
      const prog=document.getElementById('inf-scan-progress'), bar=document.getElementById('inf-scan-bar'), txt=document.getElementById('inf-scan-text'); prog.hidden=false; bar.style.width='0%'; txt.textContent='Searching…';
      let count=0;
      try{
        await scanNetwork(input.value,{isCancelled:()=>cancelled,onProgress:(n,t)=>{ bar.style.width=Math.round(n/t*100)+'%'; txt.textContent=`Checked ${n} of ${t} addresses · found ${count}`; },onFound:info=>{ count++; renderScanItem(info,box); }});
        txt.textContent=cancelled?`Stopped · found ${count}`:`Done · found ${count} Shelly device${count===1?'':'s'}`;
        if(!count){ box.textContent='No Shelly devices answered. Check that the phone is on the same Wi-Fi and the network numbers are right.'; box.className='inf-scan-results inf-scan-note'; }
      }catch(e){ txt.textContent=''; prog.hidden=true; box.textContent=e.message; box.className='inf-scan-results inf-scan-note'; }
      running=false; btn.textContent='Search for Shelly devices';
    };
  }
  function initRoomStrip(){
    const tabs=document.getElementById('inf-room-tabs'), prev=document.getElementById('inf-room-prev'), next=document.getElementById('inf-room-next'); if(!tabs||!prev||!next)return;
    const upd=()=>{ const max=tabs.scrollWidth-tabs.clientWidth; prev.hidden=!(max>4&&tabs.scrollLeft>4); next.hidden=!(max>4&&tabs.scrollLeft<max-4); };
    const reveal=()=>{ const a=tabs.querySelector('.inf-room-tab.active'); if(a){ const left=Math.max(0,a.offsetLeft-(tabs.clientWidth-a.offsetWidth)/2); if(tabs.scrollTo)tabs.scrollTo({left}); else tabs.scrollLeft=left; } upd(); };
    const by=dx=>{ if(tabs.scrollBy)tabs.scrollBy({left:dx,behavior:'smooth'}); else tabs.scrollLeft+=dx; }; prev.onclick=()=>by(-tabs.clientWidth*0.7); next.onclick=()=>by(tabs.clientWidth*0.7);
    tabs.addEventListener('scroll',upd,{passive:true}); window.addEventListener('resize',upd); new MutationObserver(reveal).observe(tabs,{childList:true}); reveal();
  }
  function bindConnection(){
    bindScan(); initRoomStrip();
    document.getElementById('inf-lna-btn').onclick=startPolling;
    document.getElementById('inf-device-test').onclick=async()=>{
      const btn=document.getElementById('inf-device-test'), box=document.getElementById('inf-device-test-result'), v=readForm();
      if(!validHost(v.ip)){ alert('Enter the device address as an IP such as 192.168.1.50 (no path).'); return; }
      if(![v.onUrl,v.offUrl,v.stateUrl].every(validUrl)){ alert('Only valid HTTP or HTTPS URLs are supported.'); return; }
      btn.disabled=true; btn.textContent='Testing…'; box.hidden=false; box.className='inf-test-result'; box.textContent='Contacting the device…';
      const res=await testConnection(v);
      box.className='inf-test-result '+(res.ok?'ok':'bad'); box.textContent='';
      res.lines.forEach(l=>box.append(el('div','',l))); if(res.hint)box.append(el('div','inf-test-hint',res.hint));
      if(res.ok&&res.gen&&v.gen==='auto')document.getElementById('inf-device-gen').value=String(res.gen);
      btn.disabled=false; btn.textContent='Detect & test connection';
    };
  }
  async function ping(id){
    const d=registry.devices.find(x=>x.id===id); if(!d||!isDirect(d))throw fail('CONFIG','Not a direct device');
    const url=d.ip?`http://${d.ip}/shelly`:d.stateUrl; if(!url)throw fail('CONFIG','No address to test');
    const t0=performance.now(); await getJson(url); return Math.round(performance.now()-t0);
  }
  function getStatuses(){ return registry.devices.filter(isDirect).map(d=>{const r=rt(d);return {id:d.id,name:d.name,ip:d.ip||'',status:r.status,lastOk:r.lastOk||0,msg:r.msg||''};}); }
  window.INFDeviceEngine={change,scanNetwork,effectiveWatts,ping,getStatuses,testConnection,directCommand,refreshAll,requestCommand,getRegistry:()=>registry,getDevice:id=>registry.devices.find(d=>d.id===id),applyObservedState:(id,state)=>{const d=registry.devices.find(x=>x.id===id);if(!d||typeof state!=='boolean')return;d.state=state;logEvent(d,'Observed change',state?'Device reported ON':'Device reported OFF');persist();render();},recordCommand:(id,action)=>{const d=registry.devices.find(x=>x.id===id);if(d)logEvent(d,'Command',`INF requested ${action.toUpperCase()}`);},recordObservedState:(id,state)=>{const d=registry.devices.find(x=>x.id===id);if(d&&typeof state==='boolean'){d.state=state;logEvent(d,'Observed change',state?'Device reported ON':'Device reported OFF');}},httpAdapter:{async request(url){if(!validUrl(url)||!url)throw new Error('A valid HTTP/HTTPS URL is required.');const response=await rawFetch(url);if(!response.ok)throw new Error(`HTTP ${response.status}`);return response;}}};
  document.addEventListener('DOMContentLoaded',()=>{ensureTools();bind();render();persist();hydrateFromIndexedDB();initPolling();});
  // app.js binds legacy listeners to the first-rendered cards; rebuild once after load so only engine listeners remain.
  window.addEventListener('load',()=>render());
})();

inf-devices-grid
