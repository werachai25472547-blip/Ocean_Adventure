// BEAM · Ocean Adventure — server
// Serves the game + admin page, and delivers game events as OSC / MIDI:
//   • directly from this machine (local / venue install), and/or
//   • through a "relay" running on the venue computer (cloud hosting, e.g. Render)
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const dgram = require('dgram');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const osc = require('./lib/osc');

const PORT = Number(process.env.PORT || 8080);
const ROOT = path.join(__dirname, 'public');
const CONFIG_DIR = process.env.CONFIG_DIR || __dirname;               // e.g. a Render persistent disk: /var/data
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const DEFAULT_CONFIG_FILE = path.join(__dirname, 'config.default.json'); // committed to GitHub (optional)
const KEY_FILE = path.join(CONFIG_DIR, '.admin-key');
// DIRECT_OUTPUT=0 on cloud hosts: no UDP/MIDI from the server itself, relays only
const DIRECT = process.env.DIRECT_OUTPUT !== '0';
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');

try { fs.mkdirSync(CONFIG_DIR, { recursive: true }); } catch (e) {}

// ---------------------------------------------------------------- admin key
// Set ADMIN_KEY env var (recommended on Render), or one is generated once and kept in .admin-key
let keyFromEnv = !!process.env.ADMIN_KEY;
function loadAdminKey() {
  if (process.env.ADMIN_KEY) return process.env.ADMIN_KEY;
  try { const k = fs.readFileSync(KEY_FILE, 'utf8').trim(); if (k) return k; } catch (e) {}
  const k = crypto.randomBytes(9).toString('base64url');
  try { fs.writeFileSync(KEY_FILE, k); } catch (e) {}
  return k;
}
const ADMIN_KEY = loadAdminKey();
const isKey = (k) => typeof k === 'string' && k.length === ADMIN_KEY.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(ADMIN_KEY));

// ---------------------------------------------------------------- config
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
let config = readJson(CONFIG_FILE) || readJson(DEFAULT_CONFIG_FILE);
const configSource = readJson(CONFIG_FILE) ? CONFIG_FILE : readJson(DEFAULT_CONFIG_FILE) ? 'config.default.json' : 'built-in defaults';

function parseTargets(str) {
  return String(str || '127.0.0.1:9000').split(/[,\s]+/).filter(Boolean)
    .map((t) => { const [host, port] = t.split(':'); return { host: host || '127.0.0.1', port: Number(port) }; })
    .filter((t) => t.port > 0 && t.port < 65536);
}
const oscTargets = () => parseTargets(config && config.osc && config.osc.targets);
const midiPort = () => (config && config.midi && config.midi.output) || '__virtual__';

// ---------------------------------------------------------------- MIDI (optional, direct)
let easymidi = null;
if (DIRECT) { try { easymidi = require('easymidi'); } catch (e) { /* optional dependency */ } }
const midiOutputs = new Map();
const VIRTUAL_NAME = 'BEAM Ocean';

function listMidiOutputs() {
  if (!easymidi) return [];
  try { return easymidi.getOutputs(); } catch (e) { return []; }
}
function getMidiOutput(name) {
  if (!easymidi) throw new Error(DIRECT ? 'easymidi is not installed (npm install easymidi)' : 'direct MIDI is off on this server (DIRECT_OUTPUT=0) — use the relay');
  const key = name || '__virtual__';
  if (midiOutputs.has(key)) return midiOutputs.get(key);
  const out = key === '__virtual__' ? new easymidi.Output(VIRTUAL_NAME, true) : new easymidi.Output(key);
  midiOutputs.set(key, out);
  return out;
}
function sendMidiDirect(m) {
  const out = getMidiOutput(midiPort());
  const channel = Math.max(0, Math.min(15, m.channel | 0));
  const clamp = (v) => Math.max(0, Math.min(127, v | 0));
  if (m.kind === 'noteon') out.send('noteon', { note: clamp(m.note), velocity: clamp(m.velocity), channel });
  else if (m.kind === 'noteoff') out.send('noteoff', { note: clamp(m.note), velocity: 0, channel });
  else if (m.kind === 'cc') out.send('cc', { controller: clamp(m.controller), value: clamp(m.value), channel });
  else throw new Error('unknown MIDI kind ' + m.kind);
}

// ---------------------------------------------------------------- delivery (direct + relays)
const udp = dgram.createSocket('udp4');
udp.bind(() => { try { udp.setBroadcast(true); } catch (e) {} });

function deliverOsc(address, args) {
  const buf = osc.encodeMessage(address, args);   // validates address + args
  if (DIRECT) {
    for (const t of oscTargets()) {
      udp.send(buf, t.port, t.host, (err) => { if (err) toAdmins({ t: 'log', kind: 'err', text: `OSC send to ${t.host}:${t.port} failed: ${err.message}` }); });
    }
  }
  toRelays({ t: 'osc', address, args, targets: oscTargets() });
}
function deliverMidi(m) {
  let err = null;
  if (DIRECT && easymidi) { try { sendMidiDirect(m); } catch (e) { err = e; } }
  const relays = toRelays({ t: 'midi', ...m, port: midiPort() });
  if (err && !relays) throw err;
  if (!err && !relays && !(DIRECT && easymidi)) throw new Error('no MIDI output: Node MIDI unavailable here and no relay connected');
}

// ---------------------------------------------------------------- OSC in (remote control)
let oscIn = null, oscInPort = 0;
function handleOscIn(address, args, from) {
  toPlayers({ t: 'osc-in', address, args });
  toAdmins({ t: 'log', kind: 'in', text: `${address} ${args.join(' ')}  (from ${from})` });
}
function setOscInPort(port) {
  port = Number(port) || 0;
  if (!DIRECT) port = 0;                 // on cloud the relay listens instead
  if (port === oscInPort) return;
  if (oscIn) { try { oscIn.close(); } catch (e) {} oscIn = null; }
  oscInPort = port;
  if (!port) return;
  oscIn = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  oscIn.on('message', (buf, rinfo) => {
    let msgs; try { msgs = osc.decode(buf); } catch (e) { return; }
    for (const m of msgs) handleOscIn(m.address, m.args, rinfo.address);
  });
  oscIn.on('error', (e) => toAdmins({ t: 'log', kind: 'err', text: `OSC input port ${port}: ${e.message}` }));
  oscIn.bind(port, () => console.log(`  OSC input listening on udp ${port}`));
}
if (config && config.osc) setOscInPort(config.osc.inPort);

// ---------------------------------------------------------------- the ocean: released fish (shown on /mapping)
const FISH_FILE = path.join(CONFIG_DIR, 'fish.json');
const MAX_STORED = 500;
const CHAR_IDS = ['goldfish', 'leaf', 'blossom', 'koi', 'puffer', 'shadow'];
const COLOR_IDS = ['red', 'orange', 'yellow', 'blue', 'green', 'pink', 'purple', 'navy'];
const EMOTE_IDS = ['crown', 'sailor', 'glasses', 'bow', 'star', 'flower'];
let ocean = (readJson(FISH_FILE) || []).filter((f) => f && f.id);
let oceanTimer = null;
function saveOcean() {
  clearTimeout(oceanTimer);
  oceanTimer = setTimeout(() => { try { fs.writeFileSync(FISH_FILE, JSON.stringify(ocean)); } catch (e) {} }, 300);
}
const num = (v, lo, hi, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
function cleanFish(f = {}) {
  const name = String(f.name || 'Fish').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20) || 'Fish';
  return {
    id: crypto.randomBytes(6).toString('hex'),
    name,
    char: CHAR_IDS.includes(f.char) ? f.char : CHAR_IDS[0],
    color: COLOR_IDS.includes(f.color) ? f.color : null,
    emote: EMOTE_IDS.includes(f.emote) ? f.emote : null,
    emoteOffset: { x: num(f.emoteOffset && f.emoteOffset.x, -0.5, 0.7), y: num(f.emoteOffset && f.emoteOffset.y, -0.5, 0.7) },
    score: Math.round(num(f.score, 0, 9999)),
    at: Date.now(),
  };
}
function addFish(f) {
  const fish = cleanFish(f);
  ocean.push(fish);
  if (ocean.length > MAX_STORED) ocean.splice(0, ocean.length - MAX_STORED);
  saveOcean();
  toMappings({ t: 'fish-add', fish });
  clientStats();
  return fish;
}

// ---------------------------------------------------------------- self-test (admin)
const sampleArg = (t) => (t === 'i' ? { type: 'i', value: 7 } : t === 'f' ? { type: 'f', value: 0.5 } : { type: 's', value: 'test' });
function oscLoopback(routes) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const results = routes.map((r) => ({ id: r.id, event: r.event, address: r.address, ok: false, detail: 'no reply' }));
    let expected = 0;
    sock.on('message', (buf) => {
      try {
        const [m] = osc.decode(buf);
        const idx = Number(m.args[m.args.length - 1]);
        const r = results[idx]; if (!r) return;
        const sent = r._args;
        const same = m.address === r.address && sent.every((a, k) => (a.type === 'f' ? Math.abs(m.args[k] - a.value) < 1e-6 : m.args[k] === a.value));
        r.ok = same; r.detail = same ? `decoded: ${m.address} ${m.args.slice(0, -1).map((a) => JSON.stringify(a)).join(' ')}` : 'mismatch after decode';
      } catch (e) { /* ignore */ }
    });
    sock.bind(0, '127.0.0.1', () => {
      const port = sock.address().port;
      routes.forEach((r, k) => {
        const res = results[k];
        if (!r.address || r.address[0] !== '/') { res.detail = 'address must start with "/"'; return; }
        res._args = (r.argTypes || []).map(sampleArg);
        try { sock.send(osc.encodeMessage(r.address, [...res._args, { type: 'i', value: k }]), port, '127.0.0.1'); expected++; }
        catch (e) { res.detail = e.message; }
      });
      setTimeout(() => { sock.close(); resolve(results.map(({ _args, ...x }) => x)); }, expected ? 400 : 10);
    });
  });
}
function midiSelfTest() {
  const res = { available: !!easymidi, outputs: listMidiOutputs(), port: midiPort(), ok: false, detail: '' };
  if (!DIRECT) { res.detail = 'direct MIDI is off on this server (cloud mode) — use “Test through relay”'; return res; }
  if (!easymidi) { res.detail = 'easymidi not installed — Node MIDI unavailable (Web MIDI in browser may still work)'; return res; }
  try {
    sendMidiDirect({ kind: 'noteon', channel: 0, note: 60, velocity: 100 });
    setTimeout(() => { try { sendMidiDirect({ kind: 'noteoff', channel: 0, note: 60 }); } catch (e) {} }, 300);
    res.ok = true; res.detail = `note C4 (60) sent to "${res.port === '__virtual__' ? VIRTUAL_NAME + ' (virtual)' : res.port}"`;
  } catch (e) { res.detail = e.message; }
  return res;
}

// ---------------------------------------------------------------- static server + API
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };

  if (url.pathname === '/healthz') return json(200, { ok: true, uptime: Math.round(process.uptime()) });
  if (url.pathname === '/api/config') {
    if (req.method === 'GET') return json(200, config);
    if (req.method === 'POST') {
      if (!isKey(req.headers['x-admin-key'])) return json(403, { ok: false, error: 'admin key required' });
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
      req.on('end', () => {
        try {
          config = JSON.parse(body);
          fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
          if (config.osc) setOscInPort(config.osc.inPort);
          toAll({ t: 'config', config });            // live-update every open screen + relays
          json(200, { ok: true });
        } catch (e) { json(400, { ok: false, error: e.message }); }
      });
      return;
    }
  }
  if (url.pathname === '/api/admin/check') return json(isKey(url.searchParams.get('key')) ? 200 : 403, { ok: isKey(url.searchParams.get('key')) });

  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  if (p === '/admin' || p === '/admin/') p = '/admin.html';
  if (p === '/mapping' || p === '/mapping/') p = '/mapping.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
});

// ---------------------------------------------------------------- websocket bridge
const wss = new WebSocketServer({ server, path: '/ws' });
let nextId = 1;
const send = (ws, obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };
function toAll(obj) { for (const c of wss.clients) send(c, obj); }
function toAdmins(obj) { for (const c of wss.clients) if (c.role === 'admin') send(c, obj); }
function toPlayers(obj) { for (const c of wss.clients) if (c.role === 'screen') send(c, obj); }
function toMappings(obj) { for (const c of wss.clients) if (c.role === 'mapping') send(c, obj); }
function toRelays(obj) { let n = 0; for (const c of wss.clients) if (c.role === 'relay' && c.readyState === 1) { send(c, obj); n++; } return n; }
function relayList() { return [...wss.clients].filter((c) => c.role === 'relay').map((c) => ({ id: c.id, ...(c.info || {}) })); }
function allMidiOutputs() {
  const set = new Set(listMidiOutputs());
  for (const r of relayList()) for (const o of (r.midi && r.midi.outputs) || []) set.add(o);
  return [...set];
}
function midiInfo() {
  return { available: !!easymidi || relayList().some((r) => r.midi && r.midi.available), outputs: allMidiOutputs(), virtualName: VIRTUAL_NAME, platform: process.platform, direct: DIRECT };
}
function clientStats() {
  let players = 0, admins = 0, mappings = 0;
  for (const c of wss.clients) { if (c.role === 'screen') players++; else if (c.role === 'admin') admins++; else if (c.role === 'mapping') mappings++; }
  toAdmins({ t: 'clients', players, admins, mappings, relays: relayList(), direct: DIRECT, oceanCount: ocean.length });
}
const fmtArgs = (args) => args.map((a) => (a && typeof a === 'object' && 'value' in a ? a.value : a)).map((v) => (typeof v === 'string' ? JSON.stringify(v) : typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(3) : String(v))).join(' ');

wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const wanted = q.get('role');
  const keyOk = isKey(q.get('key'));
  if ((wanted === 'admin' || wanted === 'relay') && !keyOk) { ws.close(4003, 'bad key'); return; }
  ws.role = wanted === 'admin' || wanted === 'relay' ? wanted : wanted === 'mapping' ? 'mapping' : 'screen';
  ws.id = nextId++;
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  const tag = ws.role === 'screen' ? `screen#${ws.id}` : `${ws.role}#${ws.id}`;
  send(ws, { t: 'hello', admin: ws.role === 'admin', role: ws.role, id: ws.id, config: ws.role === 'relay' || ws.role === 'mapping' ? config : undefined, midi: midiInfo() });
  if (ws.role === 'mapping') send(ws, { t: 'fish-list', fish: ocean });
  clientStats();

  ws.on('message', async (raw) => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    try {
      // ---- relay (venue computer) messages
      if (ws.role === 'relay') {
        if (m.t === 'relay-hello') { ws.info = { name: String(m.name || 'relay').slice(0, 60), midi: m.midi, osc: m.osc }; clientStats(); toAll({ t: 'midi-outputs', available: midiInfo().available, outputs: allMidiOutputs() }); }
        else if (m.t === 'osc-in') handleOscIn(m.address, m.args || [], `relay ${ws.info ? ws.info.name : ws.id}`);
        else if (m.t === 'relay-log') toAdmins({ t: 'log', kind: m.kind || 'err', text: m.text, from: `relay ${ws.info ? ws.info.name : ws.id}` });
        else if (m.t === 'relay-test-result') toAdmins({ t: 'relay-test-result', relay: ws.info ? ws.info.name : String(ws.id), ...m });
        return;
      }
      // ---- mapping screens only listen
      if (ws.role === 'mapping') return;
      // ---- game screens + admin
      if (m.t === 'release') {
        const now = Date.now();                     // max one fish per screen every 3 s
        if (ws.role === 'screen' && now - (ws.lastRelease || 0) < 3000) return;
        ws.lastRelease = now;
        const fish = addFish(m.fish || {});
        toAdmins({ t: 'log', kind: 'in', text: `fish released: ${fish.name} (${fish.char}, ${fish.score} pts) · ocean: ${ocean.length}`, from: tag });
      } else if (m.t === 'osc') {
        deliverOsc(m.address, m.args || []);
        if (ws.role === 'screen') toAdmins({ t: 'log', kind: 'osc', text: `${m.address} ${fmtArgs(m.args || [])}`, from: tag });
      } else if (m.t === 'midi') {
        const list = Array.isArray(m.msgs) ? m.msgs : [m];
        list.forEach(deliverMidi);
        if (ws.role === 'screen') list.filter((x) => x.kind !== 'noteoff').forEach((x) => toAdmins({ t: 'log', kind: 'midi', text: x.kind === 'cc' ? `cc ch${x.channel + 1} #${x.controller} = ${x.value}` : `note on ch${x.channel + 1} #${x.note} vel ${x.velocity}`, from: tag }));
      } else if (m.t === 'clog') {
        if (ws.role === 'screen') toAdmins({ t: 'log', kind: m.kind, text: m.text, from: tag });
      } else if (m.t === 'midi-list') {
        send(ws, { t: 'midi-outputs', available: midiInfo().available, outputs: allMidiOutputs() });
      } else if (m.t === 'hb') {
        /* heartbeat from a screen: counts as traffic */
      }
      // ---- admin only below
      else if (ws.role !== 'admin') { /* ignore */ }
      else if (m.t === 'control') { toPlayers({ t: 'control', action: m.action, screen: m.screen }); }
      else if (m.t === 'osc-in-port') { setOscInPort(m.port); toRelays({ t: 'config', config }); }
      else if (m.t === 'ocean-clear') { ocean = []; saveOcean(); toMappings({ t: 'fish-clear' }); clientStats(); }
      else if (m.t === 'ocean-remove') { ocean = ocean.filter((f) => f.id !== m.id); saveOcean(); toMappings({ t: 'fish-remove', id: m.id }); clientStats(); }
      else if (m.t === 'ocean-list') { send(ws, { t: 'ocean-list', fish: ocean }); }
      else if (m.t === 'ocean-test') {
        const names = ['BEAM', 'Mew', 'PAO', 'Nemo', 'Bubbles', 'Finn', 'Coral', 'Mochi'];
        addFish({ name: names[Math.floor(Math.random() * names.length)], char: CHAR_IDS[Math.floor(Math.random() * 6)], color: Math.random() < 0.6 ? COLOR_IDS[Math.floor(Math.random() * 8)] : null, emote: Math.random() < 0.6 ? EMOTE_IDS[Math.floor(Math.random() * 6)] : null, score: Math.floor(Math.random() * 60) });
      }
      else if (m.t === 'relay-test') {
        const n = toRelays({ t: 'test', targets: oscTargets(), port: midiPort() });
        if (!n) send(ws, { t: 'relay-test-result', relay: '', ok: false, detail: 'no relay connected — run “npm run relay” on the venue computer' });
      } else if (m.t === 'selftest') {
        const oscRes = await oscLoopback(m.routes || []);
        send(ws, { t: 'selftest-result', osc: oscRes, midi: m.midi ? midiSelfTest() : null, targets: oscTargets(), direct: DIRECT, relays: relayList() });
      }
    } catch (e) {
      const now = Date.now();                       // don't flood the log with the same error (e.g. 30 Hz CC)
      if (ws.lastErr === e.message && now - ws.lastErrAt < 3000) return;
      ws.lastErr = e.message; ws.lastErrAt = now;
      send(ws, { t: 'error', msg: e.message });
      toAdmins({ t: 'log', kind: 'err', text: `${tag}: ${e.message}` });
    }
  });
  ws.on('close', clientStats);
});

// keep WebSockets healthy behind cloud proxies; drop dead connections
setInterval(() => {
  for (const c of wss.clients) {
    if (!c.alive) { c.terminate(); continue; }
    c.alive = false;
    try { c.ping(); } catch (e) {}
  }
}, 30000);

server.listen(PORT, () => {
  const base = PUBLIC_URL || `http://localhost:${PORT}`;
  console.log('\n  BEAM · Ocean Adventure');
  console.log(`  Game:    ${base}`);
  if (!PUBLIC_URL) for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`           http://${i.address}:${PORT}`);
  console.log(keyFromEnv ? `  Admin:   ${base}/admin   (key = your ADMIN_KEY environment variable)` : `  Admin:   ${base}/admin?key=${ADMIN_KEY}   (keep private)`);
  console.log(`  Mapping: ${base}/mapping   (released fish: ${ocean.length})`);
  console.log(`  Config:  ${configSource}`);
  console.log(`  Output:  ${DIRECT ? 'direct OSC → ' + oscTargets().map((t) => t.host + ':' + t.port).join(', ') + ' + relays' : 'relays only (DIRECT_OUTPUT=0) — run the relay on the venue computer'}`);
  if (DIRECT) console.log(`  MIDI (Node): ${easymidi ? 'easymidi ready — outputs: ' + (listMidiOutputs().join(', ') || 'none') : 'not installed (Web MIDI in the browser still works)'}`);
  console.log('');
});

process.on('SIGINT', () => { for (const o of midiOutputs.values()) { try { o.close(); } catch (e) {} } process.exit(0); });
process.on('SIGTERM', () => process.exit(0));
