// BEAM venue relay
// Runs on the computer next to TouchDesigner / your DAW. Connects to the game server
// (e.g. on Render) and turns its events into local OSC (UDP) and MIDI.
//
//   npm run relay -- --server https://your-app.onrender.com --key YOUR_ADMIN_KEY
//
// Options (or environment variables):
//   --server  BEAM_SERVER   game server URL                         (required)
//   --key     ADMIN_KEY     admin key of that server                (required)
//   --osc     OSC_TARGETS   override OSC targets, e.g. 127.0.0.1:9000,127.0.0.1:7000
//                           (default: the targets set in the admin page, as seen from THIS computer)
//   --midi    MIDI_OUTPUT   override MIDI output port name (default: the port set in the admin page)
//   --in      OSC_IN_PORT   listen for OSC here and forward /beam/control/* to the game (0 = off)
//   --name    RELAY_NAME    name shown in the admin page (default: computer name)
'use strict';

const dgram = require('dgram');
const os = require('os');
const WebSocket = require('ws');
const osc = require('../lib/osc');

// ------------------------------------------------------------------ options
const argv = process.argv.slice(2);
const opt = (flag, env, def) => { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : process.env[env] || def; };
const SERVER = opt('--server', 'BEAM_SERVER', '').replace(/\/$/, '');
const KEY = opt('--key', 'ADMIN_KEY', '');
const OSC_OVERRIDE = opt('--osc', 'OSC_TARGETS', '');
const MIDI_OVERRIDE = opt('--midi', 'MIDI_OUTPUT', '');
const IN_PORT = Number(opt('--in', 'OSC_IN_PORT', '0')) || 0;
const NAME = opt('--name', 'RELAY_NAME', os.hostname());

if (!SERVER || !KEY) {
  console.log('Usage: npm run relay -- --server https://your-app.onrender.com --key YOUR_ADMIN_KEY [--osc 127.0.0.1:9000] [--midi "IAC Driver Bus 1"] [--in 9100]');
  process.exit(1);
}
const WS_URL = SERVER.replace(/^http/, 'ws') + '/ws?role=relay&key=' + encodeURIComponent(KEY);

const parseTargets = (str) => String(str || '').split(/[,\s]+/).filter(Boolean)
  .map((t) => { const [host, port] = t.split(':'); return { host: host || '127.0.0.1', port: Number(port) }; })
  .filter((t) => t.port > 0 && t.port < 65536);
const ts = () => new Date().toTimeString().slice(0, 8);
const log = (...a) => console.log(ts(), ...a);

// ------------------------------------------------------------------ MIDI (optional)
let easymidi = null;
try { easymidi = require('easymidi'); } catch (e) { /* MIDI optional */ }
const outputs = new Map();
function midiOutputs() { if (!easymidi) return []; try { return easymidi.getOutputs(); } catch (e) { return []; } }
function midiOut(name) {
  if (!easymidi) throw new Error('easymidi not installed on this computer (npm install easymidi)');
  const key = MIDI_OVERRIDE || name || '__virtual__';
  if (outputs.has(key)) return outputs.get(key);
  const out = key === '__virtual__' ? new easymidi.Output('BEAM Ocean', true) : new easymidi.Output(key);
  outputs.set(key, out);
  log(`MIDI   opened "${key === '__virtual__' ? 'BEAM Ocean (virtual)' : key}"`);
  return out;
}
function playMidi(m) {
  const out = midiOut(m.port);
  const ch = Math.max(0, Math.min(15, m.channel | 0));
  const c = (v) => Math.max(0, Math.min(127, v | 0));
  if (m.kind === 'noteon') out.send('noteon', { note: c(m.note), velocity: c(m.velocity), channel: ch });
  else if (m.kind === 'noteoff') out.send('noteoff', { note: c(m.note), velocity: 0, channel: ch });
  else if (m.kind === 'cc') out.send('cc', { controller: c(m.controller), value: c(m.value), channel: ch });
}

// ------------------------------------------------------------------ OSC out
const udp = dgram.createSocket('udp4');
udp.bind(() => { try { udp.setBroadcast(true); } catch (e) {} });
let serverTargets = [];
const targets = () => (OSC_OVERRIDE ? parseTargets(OSC_OVERRIDE) : serverTargets.length ? serverTargets : parseTargets('127.0.0.1:9000'));
function sendOsc(address, args) {
  const buf = osc.encodeMessage(address, args);
  for (const t of targets()) udp.send(buf, t.port, t.host, (err) => { if (err) report('err', `OSC to ${t.host}:${t.port}: ${err.message}`); });
}

// ------------------------------------------------------------------ connection
let ws = null, backoff = 1000, counts = { osc: 0, midi: 0 }, lastErr = '', lastErrAt = 0;
function report(kind, text) {
  const now = Date.now();
  if (text === lastErr && now - lastErrAt < 3000) return;
  lastErr = text; lastErrAt = now;
  log(kind.toUpperCase().padEnd(6), text);
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'relay-log', kind, text }));
}

function connect() {
  log(`Connecting to ${SERVER} …`);
  ws = new WebSocket(WS_URL, { handshakeTimeout: 90000 });   // first request may wake a sleeping free Render service (~1 min)
  let hb = null;
  ws.on('open', () => {
    backoff = 1000;
    log('Connected ✓  (OSC → ' + targets().map((t) => t.host + ':' + t.port).join(', ') + (MIDI_OVERRIDE ? `, MIDI → "${MIDI_OVERRIDE}"` : '') + ')');
    ws.send(JSON.stringify({ t: 'relay-hello', name: NAME, midi: { available: !!easymidi, outputs: midiOutputs() }, osc: { targets: targets().map((t) => t.host + ':' + t.port), inPort: IN_PORT } }));
    hb = setInterval(() => { if (ws.readyState === 1) ws.send('{"t":"hb"}'); }, 60000);
  });
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    try {
      if (m.t === 'hello' && m.config && m.config.osc) serverTargets = parseTargets(m.config.osc.targets);
      else if (m.t === 'config' && m.config && m.config.osc) { serverTargets = parseTargets(m.config.osc.targets); log('Config updated from admin · OSC → ' + targets().map((t) => t.host + ':' + t.port).join(', ')); }
      else if (m.t === 'osc') { if (m.targets && !OSC_OVERRIDE) serverTargets = m.targets; sendOsc(m.address, m.args || []); counts.osc++; }
      else if (m.t === 'midi') { playMidi(m); counts.midi++; }
      else if (m.t === 'test') runTest(m);
    } catch (e) { report('err', e.message); }
  });
  ws.on('close', (code, reason) => {
    clearInterval(hb);
    if (code === 4003) { log('✗ Server rejected the admin key. Check --key.'); process.exit(2); }
    log(`Disconnected (${code}${reason ? ' ' + reason : ''}). Reconnecting in ${Math.round(backoff / 1000)} s …`);
    setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, 30000);
  });
  ws.on('error', (e) => { if (!/closed before/.test(e.message)) log('Connection error:', e.message); });
}

function runTest(m) {
  const res = { t: 'relay-test-result', ok: true, osc: '', midi: '' };
  try { sendOsc('/beam/test', [{ type: 'i', value: 1 }]); res.osc = 'sent /beam/test 1 → ' + targets().map((t) => t.host + ':' + t.port).join(', '); }
  catch (e) { res.ok = false; res.osc = e.message; }
  try {
    playMidi({ kind: 'noteon', channel: 0, note: 60, velocity: 100, port: m.port });
    setTimeout(() => { try { playMidi({ kind: 'noteoff', channel: 0, note: 60, port: m.port }); } catch (e) {} }, 300);
    res.midi = `note C4 (60) → "${MIDI_OVERRIDE || (m.port === '__virtual__' ? 'BEAM Ocean (virtual)' : m.port)}"`;
  } catch (e) { res.midi = 'MIDI: ' + e.message; }
  res.detail = `${res.osc} · ${res.midi}`;
  log('TEST  ', res.detail);
  ws.send(JSON.stringify(res));
}

// ------------------------------------------------------------------ OSC in → game control
if (IN_PORT) {
  const inSock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  inSock.on('message', (buf) => {
    let msgs; try { msgs = osc.decode(buf); } catch (e) { return; }
    for (const m of msgs) if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'osc-in', address: m.address, args: m.args }));
  });
  inSock.bind(IN_PORT, () => log(`Listening for OSC control on udp ${IN_PORT}`));
}

setInterval(() => { if (counts.osc || counts.midi) { log(`…forwarded ${counts.osc} OSC, ${counts.midi} MIDI in the last minute`); counts = { osc: 0, midi: 0 }; } }, 60000);
process.on('SIGINT', () => { for (const o of outputs.values()) { try { o.close(); } catch (e) {} } process.exit(0); });

console.log(`\n  BEAM venue relay · ${NAME}\n  MIDI: ${easymidi ? 'ready — ports: ' + (midiOutputs().join(', ') || 'none') : 'not installed (OSC only)'}\n`);
connect();
