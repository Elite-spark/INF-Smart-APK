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
  function ensureTools(){const host=document.querySelector('#devices .devices-dashboard-container');if(!host)return;const bar=el('div','inf-device-tools');bar.innerHTML='<div class="inf-room-tabs" id="inf-room-tabs"></div><div class="inf-device-actions"><button type="button" class="master-btn" id="inf-add-room"><i data-lucide="folder-plus"></i> Add room</button><button type="button" class="master-btn on-btn" id="inf-add-device"><i data-lucide="plus"></i> Add device</button></div><div class="inf-device-note">Local registry · Devices with an IP address are controlled for real · Devices without one stay in simulation.</div><div class="inf-lna" id="inf-lna" hidden><span id="inf-lna-text"></span><button type="button" class="master-btn on-btn" id="inf-lna-btn">Allow local network access</button></div>';
    const grid=host.querySelector('.devices-grid');grid.id='inf-devices-grid';grid.innerHTML='';host.insertBefore(bar,grid);
    const modal=el('div','inf-device-modal');modal.id='inf-device-modal';modal.setAttribute('aria-hidden','true');modal.innerHTML='<section class="inf-device-dialog" role="dialog" aria-modal="true" aria-labelledby="inf-device-dialog-title"><header><div><span class="badge-status">DEVICE REGISTRY</span><h3 id="inf-device-dialog-title">Add device</h3></div><button type="button" class="modal-close-btn" id="inf-device-close" aria-label="Close"><i data-lucide="x"></i></button></header><form id="inf-device-form"><input type="hidden" id="inf-device-id"><label>Device name<input id="inf-device-name" maxlength="40" required></label><div class="inf-form-grid"><label>Icon<select id="inf-device-icon"></select></label><label>Room<select id="inf-device-room"></select></label></div><label class="inf-checkline"><input type="checkbox" id="inf-device-favorite"> Show in Home quick controls</label><div class="inf-connection-fields"><strong>Connection settings</strong><p>Enter the Shelly IP address and press Detect &amp; test. The generation is detected automatically and the ON / OFF / State commands are generated for you.</p><label>Device IP address<input id="inf-device-ip" placeholder="192.168.1.50" inputmode="decimal" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="inf-form-grid"><label>Generation<select id="inf-device-gen"><option value="auto">Auto-detect</option><option value="1">Gen1 (e.g. Shelly 2.5)</option><option value="2">Gen2 / Gen3 / Gen4</option></select></label><label>Channel (0 = first)<input id="inf-device-channel" type="number" min="0" max="7" value="0"></label></div><button type="button" class="master-btn" id="inf-device-test">Detect &amp; test connection</button><div id="inf-device-test-result" class="inf-test-result" role="status" aria-live="polite" hidden></div><details class="inf-advanced"><summary>Advanced: custom URLs (override the generated ones)</summary><label>ON URL<input id="inf-device-on" type="url" placeholder="http://192.168.1.50/relay/0?turn=on"></label><label>OFF URL<input id="inf-device-off" type="url" placeholder="http://192.168.1.50/relay/0?turn=off"></label><label>State URL<input id="inf-device-state" type="url" placeholder="http://192.168.1.50/relay/0"></label></details></div><div class="inf-form-actions"><button type="button" class="master-btn" id="inf-device-cancel">Cancel</button><button type="submit" class="master-btn on-btn">Save device</button></div><button type="button" class="inf-delete-btn" id="inf-device-delete" hidden>Delete device</button></form></section>';
    document.body.appendChild(modal);
    const roomModal=el('div','inf-device-modal');roomModal.id='inf-room-modal';roomModal.setAttribute('aria-hidden','true');roomModal.innerHTML='<section class="inf-device-dialog inf-room-dialog" role="dialog" aria-modal="true"><header><div><span class="badge-status">ROOM MANAGEMENT</span><h3 id="inf-room-dialog-title">Add room</h3></div><button type="button" class="modal-close-btn" id="inf-room-close" aria-label="Close"><i data-lucide="x"></i></button></header><form id="inf-room-form"><label>Room name<input id="inf-room-name" maxlength="32" required></label><label>Room icon<select id="inf-room-icon"></select></label><div class="inf-form-actions"><button type="button" class="master-btn" id="inf-room-cancel">Cancel</button><button type="submit" class="master-btn on-btn">Save room</button></div><button type="button" class="inf-delete-btn" id="inf-room-delete" hidden>Delete room</button></form></section>';
    document.body.appendChild(roomModal);
    icons.forEach(n=>{const o=document.createElement('option');o.value=n;o.textContent=n;o.selected=n==='lightbulb';document.getElementById('inf-device-icon').appendChild(o);});
    [...icons,'sofa','inbox'].forEach(n=>{const o=document.createElement('option');o.value=n;o.textContent=n;document.getElementById('inf-room-icon').appendChild(o);});
  }
  function renderRooms(){const tabs=document.getElementById('inf-room-tabs');if(!tabs)return;tabs.innerHTML='';const all=el('button','inf-room-tab'+(activeRoom==='all'?' active':''),'All devices');all.onclick=()=>{activeRoom='all';render();};tabs.appendChild(all);registry.rooms.forEach(room=>{const b=el('button','inf-room-tab'+(activeRoom===room.id?' active':''));b.append(icon(room.icon));b.append(document.createTextNode(room.name));b.onclick=()=>{activeRoom=room.id;render();};if(!room.system){const edit=el('span','inf-room-edit','···');edit.title='Edit room';edit.onclick=e=>{e.stopPropagation();openRoom(room.id);};b.append(edit);}tabs.appendChild(b);});}
  function makeCard(d){const card=el('article','device-card'+(d.state?' active':''));card.dataset.deviceId=d.id;card.dataset.wattage=String(d.wattage||0);if(d.bridgeId)card.dataset.bridgeId=d.bridgeId;const head=el('div','device-card-header');const ib=el('div','icon-3d-box');ib.append(icon(d.icon));head.append(ib);const label=el('label','switch-toggle');const check=document.createElement('input');check.type='checkbox';check.className='dev-checkbox';check.checked=!!d.state;const slider=el('span','slider-round');label.append(check,slider);head.append(label);card.append(head);const body=el('div','device-card-body');const name=el('h4','device-name editable-name',d.name);name.contentEditable='true';name.title='Click to rename';body.append(name);const meta=el('div','device-meta-row');meta.append(el('span','device-status-text',d.kind==='real'?(isDirect(d)?directStatus(d):'Waiting for device state'):'Simulation'));meta.append(el('span','device-watt-badge',`${Number(d.wattage||0).toFixed(2)} W`));body.append(meta);const foot=el('div','inf-device-card-foot');foot.append(el('span','inf-device-kind',d.kind==='real'?(isDirect(d)?`Shelly · ${d.ip||'custom URL'}`:(d.bridgeId?'Shelly bridge':'Network device')):'Simulation'));const edit=el('button','inf-card-edit','Edit');edit.type='button';edit.onclick=()=>openDevice(d.id);foot.append(edit);body.append(foot);card.append(body);
    check.addEventListener('change',()=>{if(d.kind==='simulated'){d.state=check.checked;card.classList.toggle('active',d.state);const s=card.querySelector('.device-status-text');if(s)s.textContent=d.state?'Simulation · ON':'Simulation · OFF';logEvent(d,'Simulation',d.state?'Turned ON (simulated)':'Turned OFF (simulated)');persist();}else{const want=check.checked;check.checked=!!d.state;requestCommand(d,want?'on':'off');}});
    name.addEventListener('blur',()=>{const v=name.textContent.trim();if(v){d.name=v.slice(0,40);persist();renderQuickToggles();}});return card;}
  function render(){renderRooms();const grid=document.getElementById('inf-devices-grid');if(!grid)return;grid.innerHTML='';const list=registry.devices.filter(d=>activeRoom==='all'||d.roomId===activeRoom);if(!list.length)grid.append(el('p','inf-empty-room','No devices in this room yet. Add a device or move one here from its settings.'));else list.forEach(d=>grid.append(makeCard(d)));renderQuickToggles();refreshIcons();window.dispatchEvent(new Event('INF_DEVICE_REGISTRY_UPDATED'));}
  function renderQuickToggles(){const host=document.querySelector('.home-bento-grid .toggles-grid');if(!host)return;host.innerHTML='';registry.devices.filter(d=>d.favorite).forEach(d=>{const b=el('button','quick-toggle-item'+(d.state?' active':''));b.dataset.device=d.id;b.dataset.isOn=String(!!d.state);const ic=el('span','toggle-icon');ic.append(icon(d.icon));b.append(ic,el('span','toggle-name',d.name),el('span','toggle-state',d.state?'ON':'OFF'));b.addEventListener('click',()=>{if(d.kind==='simulated'){d.state=!d.state;logEvent(d,'Simulation',d.state?'Turned ON (simulated)':'Turned OFF (simulated)');persist();render();}else requestCommand(d,d.state?'off':'on');});host.append(b);});if(!host.children.length)host.append(el('p','inf-empty-shortcuts','Mark devices as favorites to add Home shortcuts.'));refreshIcons();}
  function showModal(id){const m=document.getElementById(id);m.classList.add('open');m.setAttribute('aria-hidden','false');document.body.classList.add('home-modal-open');refreshIcons();}
  function hideModal(id){const m=document.getElementById(id);m.classList.remove('open');m.setAttribute('aria-hidden','true');document.body.classList.remove('home-modal-open');}
  function fillRoomSelect(selected){const s=document.getElementById('inf-device-room');s.innerHTML='';registry.rooms.forEach(r=>{const o=el('option','',r.name);o.value=r.id;s.append(o);});s.value=selected||'room-unassigned';}
  function openDevice(id){const d=id?registry.devices.find(x=>x.id===id):null;document.getElementById('inf-device-dialog-title').textContent=d?'Edit device':'Add device';document.getElementById('inf-device-id').value=d?.id||'';document.getElementById('inf-device-name').value=d?.name||'';document.getElementById('inf-device-icon').value=d?.icon||'plug';fillRoomSelect(d?.roomId);document.getElementById('inf-device-favorite').checked=!!d?.favorite;document.getElementById('inf-device-on').value=d?.onUrl||'';document.getElementById('inf-device-off').value=d?.offUrl||'';document.getElementById('inf-device-state').value=d?.stateUrl||'';document.getElementById('inf-device-ip').value=d?.ip||'';document.getElementById('inf-device-gen').value=d?.gen||'auto';document.getElementById('inf-device-channel').value=d?.channel??0;const tr=document.getElementById('inf-device-test-result');tr.hidden=true;tr.textContent='';document.querySelector('.inf-advanced').open=!!(d?.onUrl||d?.offUrl||d?.stateUrl);document.getElementById('inf-device-delete').hidden=!d||!!d.bridgeId;document.getElementById('inf-device-delete').textContent=d?.bridgeId?'Protected system device':'Delete device';showModal('inf-device-modal');}
  let editingRoomId=null;function openRoom(id){const r=id?registry.rooms.find(x=>x.id===id):null;editingRoomId=id||null;document.getElementById('inf-room-dialog-title').textContent=r?'Edit room':'Add room';document.getElementById('inf-room-name').value=r?.name||'';document.getElementById('inf-room-icon').value=r?.icon||'sofa';document.getElementById('inf-room-delete').hidden=!r||!!r.system;showModal('inf-room-modal');}
  function validUrl(v){if(!v)return true;try{const u=new URL(v);return ['http:','https:'].includes(u.protocol);}catch(e){return false;}}
  function bind(){bindConnection();document.getElementById('inf-add-device').onclick=()=>openDevice();document.getElementById('inf-add-room').onclick=()=>openRoom();['inf-device-close','inf-device-cancel'].forEach(id=>document.getElementById(id).onclick=()=>hideModal('inf-device-modal'));['inf-room-close','inf-room-cancel'].forEach(id=>document.getElementById(id).onclick=()=>hideModal('inf-room-modal'));
    document.getElementById('inf-device-form').onsubmit=e=>{e.preventDefault();const id=document.getElementById('inf-device-id').value;const vals=readForm();if(!vals.name)return;if(![vals.onUrl,vals.offUrl,vals.stateUrl].every(validUrl)){alert('Only valid HTTP or HTTPS URLs are supported.');return;}if(!validHost(vals.ip)){alert('Enter the device address as an IP such as 192.168.1.50 (no path).');return;}let d;if(id){d=registry.devices.find(x=>x.id===id);Object.assign(d,vals);}else{d={id:makeId('device'),...vals,state:false,wattage:0};registry.devices.push(d);}d.kind=(d.bridgeId||vals.ip||vals.onUrl||vals.offUrl||vals.stateUrl)?'real':'simulated';runtime.delete(d.id);persist();hideModal('inf-device-modal');render();if(isDirect(d)){startPolling();refreshDevice(d);}};
    document.getElementById('inf-device-delete').onclick=()=>{const id=document.getElementById('inf-device-id').value;const d=registry.devices.find(x=>x.id===id);if(!d||d.bridgeId)return;if(confirm(`Delete ${d.name}?`)){registry.devices=registry.devices.filter(x=>x.id!==id);persist();hideModal('inf-device-modal');render();}};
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
    if(r.status===401||r.status===403)throw fail('AUTH','The device asks for a password (not supported yet)');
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
  async function resolveUrls(d){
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
    if(r.status==='online')return `Online · ${s}`;
    if(r.status==='offline')return 'Offline';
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
      const st=card.querySelector('.device-status-text'); if(st){st.textContent=directStatus(d);st.title=r.msg||'';}
    }
    const q=document.querySelector(`.quick-toggle-item[data-device="${d.id}"]`);
    if(q){ q.classList.toggle('active',!!d.state); q.dataset.isOn=String(!!d.state); const s=q.querySelector('.toggle-state'); if(s)s.textContent=d.state?'ON':'OFF'; }
    if(typeof window.calculateTotalPower==='function')window.calculateTotalPower();
  }
  function markOnline(d,state){
    const r=rt(d), changed=d.state!==state;
    r.status='online'; r.fails=0; r.msg=''; r.lastOk=Date.now();
    if(changed){ d.state=state; logEvent(d,'Observed change',state?'Device reported ON':'Device reported OFF'); persist(); }
    updateCardUI(d);
  }
  function markFailure(d,e,force){
    const r=rt(d), network=(e.code==='NETWORK'||e.code==='TIMEOUT'); r.fails++; r.msg=e.message+(e.detail?' · '+e.detail:'');
    const was=r.status;
    r.status=network?((force||r.fails>=2)?'offline':(was==='unknown'?'unknown':was)):'error';
    if(r.status!==was&&(r.status==='offline'||r.status==='error'))logEvent(d,'Connection',e.message);
    updateCardUI(d);
  }
  async function refreshDevice(d){
    if(!isDirect(d))return; const r=rt(d); if(r.busy)return;
    try{
      const u=await resolveUrls(d); if(!u.state)throw fail('CONFIG','No State URL is configured for this device');
      const s=parseState(await getJson(u.state)); if(typeof s!=='boolean')throw fail('PARSE','The reply did not contain an ON/OFF state');
      markOnline(d,s);
    }catch(e){ if(!r.busy)markFailure(d,e); }
  }
  async function refreshAll(){ await Promise.all(registry.devices.filter(isDirect).map(refreshDevice)); }
  async function directCommand(d,action){
    const r=rt(d); if(r.busy||!['on','off'].includes(action))return;
    r.busy=true; r.status='busy'; updateCardUI(d);
    logEvent(d,'Command',`INF requested ${action.toUpperCase()}`);
    try{
      const u=await resolveUrls(d), url=action==='on'?u.on:u.off; if(!url)throw fail('CONFIG',`No ${action.toUpperCase()} URL is configured`);
      let confirmed=false, note='';
      try{ await getJson(url); }
      catch(e){ if(e.code!=='CORS'&&e.code!=='PARSE')throw e; note=e.message; }   // command reached the device; only the reply is unreadable
      if(u.state){
        try{
          await delay(350);
          const s=parseState(await getJson(u.state));
          if(typeof s==='boolean'){
            r.busy=false; markOnline(d,s); confirmed=true;
            if(s!==(action==='on')){ r.msg=`The device did not switch ${action.toUpperCase()}`; logEvent(d,'Command',r.msg); updateCardUI(d); }
          }
        }catch(e){ note=e.message; }
      }
      if(!confirmed){ r.status='unverified'; r.msg=`Command sent, but the state could not be read back${note?': '+note:''}`; logEvent(d,'Command','Sent; state not confirmed'); }
    }catch(e){ r.busy=false; markFailure(d,e,true); }
    finally{ r.busy=false; updateCardUI(d); }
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
      const s=parseState(await getJson(u.state)); if(typeof s!=='boolean')throw fail('PARSE','Reply received, but no ON/OFF state was found in it');
      res.state=s; res.ok=true; res.lines.push(`State read OK · currently ${s?'ON':'OFF'}`);
    }catch(e){ res.code=e.code; res.lines.push('Failed: '+e.message); if(e.detail)res.lines.push('Technical details: '+e.detail); res.hint=hintFor(e.code); }
    return res;
  }
  function readForm(){
    const g=i=>document.getElementById(i).value.trim();
    return {name:g('inf-device-name'),icon:g('inf-device-icon'),roomId:g('inf-device-room'),favorite:document.getElementById('inf-device-favorite').checked,
      ip:g('inf-device-ip').replace(/^https?:\/\//i,'').replace(/\/.*$/,''),gen:g('inf-device-gen')||'auto',channel:Math.max(0,parseInt(g('inf-device-channel'),10)||0),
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
  function bindConnection(){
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
  window.INFDeviceEngine={ping,getStatuses,testConnection,directCommand,refreshAll,requestCommand,getRegistry:()=>registry,getDevice:id=>registry.devices.find(d=>d.id===id),applyObservedState:(id,state)=>{const d=registry.devices.find(x=>x.id===id);if(!d||typeof state!=='boolean')return;d.state=state;logEvent(d,'Observed change',state?'Device reported ON':'Device reported OFF');persist();render();},recordCommand:(id,action)=>{const d=registry.devices.find(x=>x.id===id);if(d)logEvent(d,'Command',`INF requested ${action.toUpperCase()}`);},recordObservedState:(id,state)=>{const d=registry.devices.find(x=>x.id===id);if(d&&typeof state==='boolean'){d.state=state;logEvent(d,'Observed change',state?'Device reported ON':'Device reported OFF');}},httpAdapter:{async request(url){if(!validUrl(url)||!url)throw new Error('A valid HTTP/HTTPS URL is required.');const response=await rawFetch(url);if(!response.ok)throw new Error(`HTTP ${response.status}`);return response;}}};
  document.addEventListener('DOMContentLoaded',()=>{ensureTools();bind();render();persist();hydrateFromIndexedDB();initPolling();});
  // app.js binds legacy listeners to the first-rendered cards; rebuild once after load so only engine listeners remain.
  window.addEventListener('load',()=>render());
})();
