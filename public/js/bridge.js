// Bridge: turns app events into OSC messages and MIDI notes / CCs
import { EVENT_MAP } from './config.js';

export class Bridge extends EventTarget {
  constructor(config, { role = 'screen', key = '' } = {}) {
    super();
    this.config = config;
    this.role = role;
    this.key = key;
    this.isAdmin = false;
    this.clients = { players: 0, admins: 0 };
    this.ws = null;
    this.connected = false;
    this.serverMidi = { available: false, outputs: [] };
    this.webMidi = null;            // MIDIAccess
    this.webMidiError = '';
    this.log = [];
    this.lastSent = {};             // throttle for continuous events
    this.lastCC = {};               // de-duplicate CC values
    this.ctx = {};                  // shared placeholders (name, character, ...)
    this.connect();
  }

  // ------------------------------------------------------------ websocket
  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    let ws;
    const q = this.role === 'admin' ? `?role=admin&key=${encodeURIComponent(this.key)}` : '';
    try { ws = new WebSocket(`${proto}://${location.host}/ws${q}`); } catch (e) { return; }
    this.ws = ws;
    ws.onopen = () => { this.connected = true; this.fire('status'); };
    ws.onclose = () => { this.connected = false; this.fire('status'); setTimeout(() => this.connect(), 1500); };
    ws.onerror = () => {};
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'hello') { this.isAdmin = !!m.admin; this.serverMidi = m.midi; this.fire('midi-outputs'); this.fire('status'); }
      else if (m.t === 'config') { replaceInPlace(this.config, m.config); this.fire('config'); }
      else if (m.t === 'control') this.dispatchEvent(new CustomEvent('control', { detail: m }));
      else if (m.t === 'log') this.addLog(m.kind, m.from ? `[${m.from}] ${m.text}` : m.text, true);
      else if (m.t === 'clients') { this.clients = m; this.fire('status'); }
      else if (m.t === 'selftest-result') this.dispatchEvent(new CustomEvent('selftest', { detail: m }));
      else if (m.t === 'relay-test-result') this.dispatchEvent(new CustomEvent('relaytest', { detail: m }));
      else if (m.t === 'midi-outputs') { this.serverMidi = { ...this.serverMidi, available: m.available, outputs: m.outputs }; this.fire('midi-outputs'); }
      else if (m.t === 'error') this.addLog('err', m.msg);
      else if (m.t === 'osc-in') this.dispatchEvent(new CustomEvent('osc-in', { detail: m }));
    };
  }
  send(obj) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(obj)); return true; } return false; }
  fire(name) { this.dispatchEvent(new Event(name)); }

  // ------------------------------------------------------------ web midi
  async initWebMidi() {
    if (this.webMidi || !navigator.requestMIDIAccess) {
      if (!navigator.requestMIDIAccess) this.webMidiError = 'Web MIDI not supported in this browser (use Chrome / Edge, or Node mode)';
      return;
    }
    try {
      this.webMidi = await navigator.requestMIDIAccess({ sysex: false });
      this.webMidi.onstatechange = () => this.fire('midi-outputs');
      this.webMidiError = '';
    } catch (e) { this.webMidiError = 'Web MIDI permission denied: ' + e.message; }
    this.fire('midi-outputs');
  }
  refreshMidi() { this.send({ t: 'midi-list' }); this.initWebMidi(); }
  midiOutputNames() {
    if (this.config.midi.mode === 'server') return this.serverMidi.outputs || [];
    if (!this.webMidi) return [];
    return [...this.webMidi.outputs.values()].map((o) => o.name);
  }
  webMidiOut() {
    if (!this.webMidi) return null;
    const outs = [...this.webMidi.outputs.values()];
    return outs.find((o) => o.name === this.config.midi.output) || outs[0] || null;
  }

  // ------------------------------------------------------------ OSC
  targets() {
    return String(this.config.osc.targets || '')
      .split(/[,\s]+/).filter(Boolean)
      .map((t) => { const [host, port] = t.split(':'); return { host: host || '127.0.0.1', port: Number(port) }; })
      .filter((t) => t.port > 0);
  }
  sendOsc(address, args) {
    if (!address || address[0] !== '/') { this.addLog('err', `Invalid OSC address "${address}"`); return; }
    const ok = this.send({ t: 'osc', address, args });
    this.addLog('osc', `${address} ${args.map(fmtArg).join(' ')}${ok ? '' : '  (server offline)'}`);
  }

  // ------------------------------------------------------------ MIDI
  sendMidi(kind, channel, a, b) {
    const ch = Math.max(1, Math.min(16, channel | 0)) - 1;
    const cfg = this.config.midi;
    let note = '';
    if (kind === 'noteon') note = `note on  ch${ch + 1} #${a} vel ${b}`;
    else if (kind === 'noteoff') note = `note off ch${ch + 1} #${a}`;
    else note = `cc       ch${ch + 1} #${a} = ${b}`;
    if (cfg.mode === 'server') {
      const msg = kind === 'cc' ? { kind, channel: ch, controller: a, value: b } : { kind, channel: ch, note: a, velocity: b };
      const ok = this.send({ t: 'midi', ...msg });
      if (kind !== 'noteoff') this.addLog('midi', note + (ok ? '' : '  (server offline)'));
    } else {
      const out = this.webMidiOut();
      if (!out) {
        const now = performance.now();
        if (kind !== 'noteoff' && now - (this._noOutAt || 0) > 3000) { this._noOutAt = now; this.addLog('err', `Web MIDI: no output (${this.webMidiError || 'select one in admin'}) — ${note}`, false, true); }
        return;
      }
      const status = kind === 'noteon' ? 0x90 : kind === 'noteoff' ? 0x80 : 0xB0;
      out.send([status | ch, a & 127, b & 127]);
      if (kind !== 'noteoff') this.addLog('midi', `${note}  → ${out.name}`, false, true);
    }
  }
  playNote(number, velocity, channel, duration) {
    this.sendMidi('noteon', channel, number, velocity);
    setTimeout(() => this.sendMidi('noteoff', channel, number, 0), Math.max(20, duration || 150));
  }

  // ------------------------------------------------------------ main entry
  // emit('hit', { value:'net', args:['net', 3, 12], params:{...}, ctx:{...} })
  emit(event, payload = {}) {
    const def = EVENT_MAP[event];
    if (!def) return;
    const value = payload.value != null ? String(payload.value) : '';
    const args = payload.args || [];
    const params = payload.params || {};
    const now = performance.now();

    // throttle streams (trailing edge: the latest value is always delivered, e.g. progress = 1.0)
    if (def.continuous) {
      this.pending = this.pending || {}; this.trail = this.trail || {};
      const minGap = 1000 / Math.max(1, Number(this.config.osc.rateHz) || 30);
      const wait = minGap - (now - (this.lastSent[event] || 0));
      if (wait > 0 && !payload._trail) {
        this.pending[event] = payload;
        if (!this.trail[event]) {
          this.trail[event] = setTimeout(() => {
            this.trail[event] = null;
            const p = this.pending[event]; this.pending[event] = null;
            if (p) this.emit(event, { ...p, _trail: true });
          }, wait);
        }
        return;
      }
      this.pending[event] = null;
      this.lastSent[event] = now;
    }

    this.dispatchEvent(new CustomEvent('event', { detail: { event, value, args } }));

    // OSC
    const oc = this.config.osc;
    if (oc.enabled) {
      for (const r of oc.routes) {
        if (!r.enabled || r.event !== event) continue;
        if (r.match && r.match !== value) continue;
        this.sendOsc(this.expand(r.address, value, params), args);
      }
    }
    // MIDI
    const mc = this.config.midi;
    if (mc.enabled) {
      for (const m of mc.map) {
        if (!m.enabled || m.event !== event) continue;
        if (m.type === 'cc') {
          const key = m.match || (def.params || [])[0];
          if (!key || !(key in params)) continue;
          const v = Math.max(0, Math.min(127, Math.round(Number(params[key]) * 127)));
          const ck = `${m.channel}:${m.number}`;
          if (this.lastCC[ck] === v) continue;
          this.lastCC[ck] = v;
          this.sendMidi('cc', m.channel, m.number, v);
        } else {
          if (m.match && m.match !== value) continue;
          this.playNote(m.number, m.velocity, m.channel, m.duration);
        }
      }
    }
  }

  // address placeholders: {value} {name} {character} {color} {emote} {score} {x} ...
  expand(address, value, params) {
    return String(address).replace(/\{(\w+)\}/g, (_, k) => {
      if (k === 'value') return value;
      if (k in params) return String(params[k]);
      if (k in this.ctx) return String(this.ctx[k]);
      return '';
    }).replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
  }

  // relay=true: forward this line to the admin page (used for Web MIDI, which never touches the server)
  addLog(kind, text, fromServer = false, relay = false) {
    if (relay && this.role !== 'admin') this.send({ t: 'clog', kind, text });
    const t = new Date();
    this.log.push({ kind, text, time: `${t.toTimeString().slice(0, 8)}.${String(t.getMilliseconds()).padStart(3, '0')}` });
    if (this.log.length > 300) this.log.splice(0, this.log.length - 300);
    this.fire('log');
  }
}

function replaceInPlace(target, src) {
  if (!src || typeof src !== 'object') return;
  for (const k of Object.keys(src)) {
    if (target[k] && typeof target[k] === 'object' && !Array.isArray(target[k]) && typeof src[k] === 'object' && !Array.isArray(src[k])) replaceInPlace(target[k], src[k]);
    else target[k] = src[k];
  }
}

function fmtArg(a) {
  if (a && typeof a === 'object' && 'value' in a) a = a.value;
  if (typeof a === 'string') return JSON.stringify(a);
  if (typeof a === 'number') return Number.isInteger(a) ? String(a) : a.toFixed(3);
  return String(a);
}

// helpers for typed OSC args
export const f = (v) => ({ type: 'f', value: Number(v) });
export const i = (v) => ({ type: 'i', value: Math.round(Number(v)) });
export const s = (v) => ({ type: 's', value: String(v) });
