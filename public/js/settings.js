// Admin settings: OSC routes (custom paths) + MIDI note/CC map + game options + tests + live log
import { EVENTS, EVENT_MAP, defaultConfig, saveConfig, uid, parseNote, noteName, argTypes } from './config.js';
import { SCREENS } from './data.js';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const eventOptions = (sel) => EVENTS.map((e) => `<option value="${e.id}"${e.id === sel ? ' selected' : ''}>${esc(e.label)}</option>`).join('');

export class Settings {
  constructor({ root, bridge, config, page = false }) {
    this.root = root; this.bridge = bridge; this.config = config; this.page = page;
    // "jump to screen" controls every connected game screen through the server
    this.jump = (screen) => bridge.send({ t: 'control', action: 'goto', screen });
    this.tab = 'connection';
    this.open = false;
    this.logPaused = false;
    this.render();
    bridge.addEventListener('status', () => {
      this.renderStatus();
      const n = (bridge.clients.relays || []).length;
      if (n !== this._relayN) { this._relayN = n; if (this.tab === 'test') this.renderBody(); }
      const oc = this.root.querySelector('#st-ocean'); if (oc) oc.textContent = bridge.clients.oceanCount ?? 0;
    });
    bridge.addEventListener('midi-outputs', () => { if (this.tab === 'connection') this.renderMidiOutputs(); });
    bridge.addEventListener('log', () => { if (this.open && this.tab === 'log' && !this.logPaused) this.renderLog(); });
  }

  toggle(force) {
    this.open = force !== undefined ? force : !this.open;
    this.root.classList.toggle('open', this.open);
    this.root.setAttribute('aria-hidden', String(!this.open));
    if (this.open) { this.bridge.refreshMidi(); this.renderBody(); }
  }

  async save(immediate = false) {
    const r = await saveConfig(this.config, immediate);
    this.flash(r === 'ok' ? 'Saved · applied to all screens' : r === 'forbidden' ? '⚠ Not saved: admin key rejected' : '⚠ Not saved: server offline', r !== 'ok');
  }
  flash(msg, bad = false) {
    const el = this.root.querySelector('.st-saved');
    if (!el) return;
    el.textContent = msg; el.classList.add('show'); el.classList.toggle('bad', bad);
    clearTimeout(this._ft); this._ft = setTimeout(() => el.classList.remove('show'), bad ? 4000 : 1600);
  }

  render() {
    this.root.innerHTML = `
      <header class="st-head">
        <div><b>Ocean Adventure · Admin</b><span class="st-status" id="st-status"></span></div>
        <div class="st-head-r"><span class="st-saved"></span><a class="st-open" href="/" target="_blank">Open game ↗</a></div>
      </header>
      <nav class="st-tabs">
        ${[['connection', 'Connection'], ['osc', 'OSC Routes'], ['midi', 'MIDI Map'], ['test', 'Test OSC / MIDI'], ['game', 'Game & Screens'], ['log', 'Live Log']]
          .map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join('')}
      </nav>
      <div class="st-body"></div>
      <footer class="st-foot">
        <button data-act="export">Export JSON</button>
        <label class="st-file">Import JSON<input type="file" accept="application/json,.json"></label>
        <button data-act="defaults" class="danger">Reset all to defaults</button>
      </footer>`;
    this.root.querySelectorAll('.st-tabs button').forEach((b) => (b.onclick = () => { this.tab = b.dataset.tab; this.renderBody(); }));
    this.root.querySelector('[data-act=export]').onclick = () => this.exportJson();
    this.root.querySelector('.st-file input').onchange = (e) => this.importJson(e.target.files[0]);
    this.root.querySelector('[data-act=defaults]').onclick = () => {
      if (!confirm('Reset all OSC routes, MIDI map and game settings to defaults?')) return;
      this.replaceConfig(defaultConfig());
    };
    // keep game keyboard shortcuts from firing while typing here
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    this.renderStatus();
    this.renderBody();
  }

  replaceConfig(next) {
    for (const k of Object.keys(this.config)) delete this.config[k];
    Object.assign(this.config, next);
    this.save(true);
    this.renderBody();
  }

  renderStatus() {
    const el = this.root.querySelector('#st-status');
    if (!el) return;
    if (!this.bridge.connected) { el.innerHTML = '<i></i>server offline'; return; }
    const n = this.bridge.clients.players || 0;
    const relays = this.bridge.clients.relays || [];
    const cloud = this.bridge.clients.direct === false;
    const relayTxt = relays.length ? `<i class="ok"></i>relay: ${relays.map((r) => esc(r.name)).join(', ')}`
      : cloud ? '<i></i><b>no relay connected — OSC/MIDI not delivered</b>' : 'no relay (direct output)';
    el.innerHTML = `<i class="ok"></i>server connected · ${n} game screen${n === 1 ? '' : 's'} online &nbsp;·&nbsp; ${relayTxt}`;
  }

  renderBody() {
    this.root.querySelectorAll('.st-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === this.tab));
    const body = this.root.querySelector('.st-body');
    body.innerHTML = '';
    ({ connection: () => this.renderConnection(body), osc: () => this.renderOsc(body), midi: () => this.renderMidi(body), test: () => this.renderTest(body), game: () => this.renderGame(body), log: () => this.renderLogTab(body) })[this.tab]();
  }

  // ------------------------------------------------------------ connection
  renderConnection(body) {
    const o = this.config.osc, m = this.config.midi;
    body.innerHTML = `
      <section class="st-card">
        <h3>OSC output <label class="sw"><input type="checkbox" data-k="osc.enabled" ${o.enabled ? 'checked' : ''}><span></span></label></h3>
        <label class="st-field"><span>Targets (host:port, comma separated)</span><input data-k="osc.targets" value="${esc(o.targets)}" placeholder="127.0.0.1:9000, 192.168.1.20:7000"></label>
        <div class="st-row">
          <label class="st-field"><span>Stream rate (Hz) for fish position / drag</span><input type="number" min="1" max="120" data-k="osc.rateHz" value="${o.rateHz}"></label>
          <label class="st-field"><span>OSC input port (remote control, 0 = off)</span><input type="number" min="0" max="65535" data-k="osc.inPort" value="${o.inPort}"></label>
        </div>
        <p class="st-note">Input accepts <code>/beam/control/goto &lt;screen&gt;</code>, <code>/beam/control/reset</code>, <code>/beam/control/pause</code>.</p>
        <button class="st-btn" data-test="osc">Send test  /beam/test 1</button>
      </section>
      <section class="st-card">
        <h3>MIDI output <label class="sw"><input type="checkbox" data-k="midi.enabled" ${m.enabled ? 'checked' : ''}><span></span></label></h3>
        <div class="st-row">
          <label class="st-field"><span>Engine</span>
            <select data-k="midi.mode">
              <option value="webmidi" ${m.mode === 'webmidi' ? 'selected' : ''}>Web MIDI (browser · Chrome/Edge)</option>
              <option value="server" ${m.mode === 'server' ? 'selected' : ''}>Node (this server or venue relay)</option>
            </select></label>
          <label class="st-field"><span>Output port</span><select data-k="midi.output" id="st-midi-out"></select></label>
        </div>
        <p class="st-note" id="st-midi-note"></p>
        <div class="st-row">
          <button class="st-btn" data-act="midi-refresh">Refresh ports</button>
          <button class="st-btn" data-test="midi">Test note C4 (60)</button>
        </div>
      </section>`;
    this.bindFields(body);
    this.renderMidiOutputs();
    body.querySelector('[data-test=osc]').onclick = () => this.bridge.sendOsc('/beam/test', [{ type: 'i', value: 1 }]);
    body.querySelector('[data-test=midi]').onclick = () => this.bridge.playNote(60, 100, 1, 300);
    body.querySelector('[data-act=midi-refresh]').onclick = () => this.bridge.refreshMidi();
    body.querySelector('[data-k="midi.mode"]').addEventListener('change', () => this.renderMidiOutputs());
    body.querySelector('[data-k="osc.inPort"]').addEventListener('change', (e) => this.bridge.send({ t: 'osc-in-port', port: Number(e.target.value) }));
  }

  renderMidiOutputs() {
    const sel = this.root.querySelector('#st-midi-out');
    const note = this.root.querySelector('#st-midi-note');
    if (!sel) return;
    const m = this.config.midi;
    const names = this.bridge.midiOutputNames();
    let opts = '';
    if (m.mode === 'server') {
      opts += `<option value="__virtual__">Virtual port “${esc(this.bridge.serverMidi.virtualName || 'BEAM Ocean')}” (macOS / Linux)</option>`;
    } else {
      opts += '<option value="">First available</option>';
    }
    opts += names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    if (m.output && !names.includes(m.output) && m.output !== '__virtual__') opts += `<option value="${esc(m.output)}">${esc(m.output)} (not found)</option>`;
    sel.innerHTML = opts;
    sel.value = m.output || (m.mode === 'server' ? '__virtual__' : '');
    if (m.mode === 'server') {
      note.textContent = this.bridge.serverMidi.available
        ? `Node MIDI ready · ${names.length} output(s). On Windows use loopMIDI to create a virtual port.`
        : 'easymidi is not installed on the server — run “npm install easymidi”, or switch to Web MIDI.';
    } else {
      note.textContent = (this.bridge.webMidiError ? this.bridge.webMidiError + ' · ' : '') +
        `Web MIDI is sent by each game screen's own browser, so pick a port name that exists on the game computer (listed here: this browser's ${names.length} port(s)). For screens on other devices / public link, use the Node server engine.`;
    }
  }

  // ------------------------------------------------------------ OSC routes
  renderOsc(body) {
    const routes = this.config.osc.routes;
    body.innerHTML = `
      <p class="st-note">Each row sends one OSC message when its event fires. Edit the <b>address</b> freely.
      Placeholders: <code>{value}</code> <code>{name}</code> <code>{character}</code> <code>{color}</code> <code>{emote}</code> <code>{score}</code> — e.g. <code>/fish/{character}/hit/{value}</code>.
      <b>Match</b> limits a row to one value (e.g. only <code>wheel</code> hits).</p>
      <div class="st-table osc">
        <div class="st-tr st-th"><span></span><span>Event</span><span>Match</span><span>OSC address</span><span>Args</span><span></span></div>
        ${routes.map((r, idx) => this.oscRow(r, idx)).join('')}
      </div>
      <div class="st-row"><button class="st-btn primary" data-act="add-osc">+ Add OSC route</button></div>`;
    body.querySelector('[data-act=add-osc]').onclick = () => {
      routes.push({ id: uid(), enabled: true, event: 'hit', match: '', address: '/beam/custom' });
      this.save(); this.renderBody();
      body.querySelector('.st-table').lastElementChild?.scrollIntoView({ block: 'nearest' });
    };
    body.querySelectorAll('.st-tr[data-id]').forEach((row) => {
      const r = routes.find((x) => x.id === row.dataset.id);
      row.querySelector('.en').onchange = (e) => { r.enabled = e.target.checked; this.save(); };
      row.querySelector('.ev').onchange = (e) => { r.event = e.target.value; r.match = ''; if (!r.address || r.address === '/beam/custom') r.address = EVENT_MAP[r.event].osc; this.save(); this.renderBody(); };
      row.querySelector('.ma').onchange = (e) => { r.match = e.target.value.trim(); this.save(); };
      const ad = row.querySelector('.ad');
      ad.oninput = () => { ad.classList.toggle('bad', !ad.value.startsWith('/')); };
      ad.onchange = () => { r.address = ad.value.trim(); this.save(); };
      row.querySelector('.test').onclick = () => {
        const ev = EVENT_MAP[r.event];
        const v = r.match || (ev.values || [''])[0] || '';
        this.bridge.sendOsc(this.bridge.expand(r.address, v, {}), sampleArgs(ev, v));
      };
      row.querySelector('.del').onclick = () => { routes.splice(routes.indexOf(r), 1); this.save(); this.renderBody(); };
    });
  }
  oscRow(r) {
    const ev = EVENT_MAP[r.event] || EVENTS[0];
    return `<div class="st-tr" data-id="${r.id}">
      <span><input type="checkbox" class="en" ${r.enabled ? 'checked' : ''}></span>
      <span><select class="ev">${eventOptions(r.event)}</select></span>
      <span>${matchInput(ev, r.match, 'any')}</span>
      <span><input class="ad mono" value="${esc(r.address)}" spellcheck="false"></span>
      <span class="args">${esc(ev.args)}</span>
      <span class="acts"><button class="test" title="Send test">▶</button><button class="del" title="Delete">✕</button></span>
    </div>`;
  }

  // ------------------------------------------------------------ MIDI map
  renderMidi(body) {
    const map = this.config.midi.map;
    body.innerHTML = `
      <p class="st-note"><b>Note</b> rows play a note (with duration) when the event fires — use <b>Match</b> to map different values to different notes (e.g. each character → its own note).
      <b>CC</b> rows send a controller from a streaming value (Match = <code>x</code>, <code>y</code>, <code>progress</code>, <code>seconds</code>, <code>score</code>) scaled 0–127.
      Notes accept numbers or names (C4 = 60).</p>
      <div class="st-table midi">
        <div class="st-tr st-th"><span></span><span>Event</span><span>Match / Param</span><span>Type</span><span>Note / CC#</span><span>Vel</span><span>Ch</span><span>ms</span><span></span></div>
        ${map.map((m) => this.midiRow(m)).join('')}
      </div>
      <div class="st-row"><button class="st-btn primary" data-act="add-midi">+ Add MIDI mapping</button>
      <button class="st-btn" data-act="add-chars">+ Map every character to a note</button></div>`;
    body.querySelector('[data-act=add-midi]').onclick = () => {
      const last = map[map.length - 1];
      map.push({ id: uid(), enabled: true, event: 'hit', match: '', type: 'note', number: last && last.type === 'note' ? Math.min(127, last.number + 1) : 60, velocity: 100, channel: 1, duration: 200 });
      this.save(); this.renderBody();
    };
    body.querySelector('[data-act=add-chars]').onclick = () => {
      (EVENT_MAP.character.values || []).forEach((v, k) => map.push({ id: uid(), enabled: true, event: 'character', match: v, type: 'note', number: 72 + k, velocity: 100, channel: 3, duration: 200 }));
      this.save(); this.renderBody();
    };
    body.querySelectorAll('.st-tr[data-id]').forEach((row) => {
      const m = map.find((x) => x.id === row.dataset.id);
      row.querySelector('.en').onchange = (e) => { m.enabled = e.target.checked; this.save(); };
      row.querySelector('.ev').onchange = (e) => {
        m.event = e.target.value; m.match = '';
        if (EVENT_MAP[m.event].continuous) { m.type = 'cc'; m.match = EVENT_MAP[m.event].params[0]; }
        this.save(); this.renderBody();
      };
      row.querySelector('.ma').onchange = (e) => { m.match = e.target.value.trim(); this.save(); };
      row.querySelector('.ty').onchange = (e) => { m.type = e.target.value; if (m.type === 'cc' && !m.match) m.match = (EVENT_MAP[m.event].params || [''])[0]; this.save(); this.renderBody(); };
      const num = row.querySelector('.nu');
      num.onchange = () => {
        const n = m.type === 'note' ? parseNote(num.value) : Math.max(0, Math.min(127, parseInt(num.value, 10) || 0));
        if (n == null) { num.classList.add('bad'); return; }
        num.classList.remove('bad'); m.number = n; this.save(); this.renderBody();
      };
      row.querySelector('.ve').onchange = (e) => { m.velocity = clamp(e.target.value, 1, 127); this.save(); };
      row.querySelector('.ch').onchange = (e) => { m.channel = clamp(e.target.value, 1, 16); this.save(); };
      row.querySelector('.du').onchange = (e) => { m.duration = clamp(e.target.value, 10, 10000); this.save(); };
      row.querySelector('.test').onclick = () => {
        if (m.type === 'cc') this.bridge.sendMidi('cc', m.channel, m.number, 100);
        else this.bridge.playNote(m.number, m.velocity, m.channel, m.duration);
      };
      row.querySelector('.del').onclick = () => { map.splice(map.indexOf(m), 1); this.save(); this.renderBody(); };
    });
  }
  midiRow(m) {
    const ev = EVENT_MAP[m.event] || EVENTS[0];
    const cc = m.type === 'cc';
    const matchHtml = cc
      ? `<select class="ma">${(ev.params || ['—']).map((p) => `<option ${p === m.match ? 'selected' : ''}>${p}</option>`).join('')}</select>`
      : matchInput(ev, m.match, 'any');
    return `<div class="st-tr" data-id="${m.id}">
      <span><input type="checkbox" class="en" ${m.enabled ? 'checked' : ''}></span>
      <span><select class="ev">${eventOptions(m.event)}</select></span>
      <span>${matchHtml}</span>
      <span><select class="ty"><option value="note" ${!cc ? 'selected' : ''}>Note</option><option value="cc" ${cc ? 'selected' : ''} ${ev.params ? '' : 'disabled'}>CC</option></select></span>
      <span><input class="nu mono" value="${cc ? m.number : `${m.number} (${noteName(m.number)})`}" title="${cc ? 'CC number 0-127' : 'Note number or name, e.g. 60 or C4'}"></span>
      <span><input class="ve" type="number" min="1" max="127" value="${m.velocity}" ${cc ? 'disabled' : ''}></span>
      <span><input class="ch" type="number" min="1" max="16" value="${m.channel}"></span>
      <span><input class="du" type="number" min="10" step="10" value="${m.duration}" ${cc ? 'disabled' : ''}></span>
      <span class="acts"><button class="test" title="Test">▶</button><button class="del" title="Delete">✕</button></span>
    </div>`;
  }

  // ------------------------------------------------------------ game
  renderGame(body) {
    const g = this.config.game;
    const mp = this.config.mapping;
    const c = this.bridge.clients || {};
    body.innerHTML = `
      <section class="st-card">
        <h3>Mapping page · released fish <a class="st-link" href="/mapping" target="_blank">Open /mapping ↗</a></h3>
        <p class="st-note"><b id="st-ocean">${c.oceanCount ?? 0}</b> fish released · <b>${c.mappings ?? 0}</b> mapping screen(s) open.
        TouchDesigner: Web Render TOP → <code>${esc(location.origin)}/mapping</code> (add <code>?bg=0</code> for a transparent background).</p>
        <div class="st-row">
          <label class="st-field"><span>Fish on screen (newest kept)</span><input type="number" min="1" max="200" data-k="mapping.maxFish" value="${mp.maxFish}"></label>
          <label class="st-field"><span>Fish size (px)</span><input type="number" min="80" max="500" step="10" data-k="mapping.fishSize" value="${mp.fishSize}"></label>
          <label class="st-field"><span>Swim speed (×)</span><input type="number" min="0.2" max="4" step="0.1" data-k="mapping.speed" value="${mp.speed}"></label>
          <label class="st-field"><span>“NEW!” glow (s)</span><input type="number" min="0" max="60" data-k="mapping.newSeconds" value="${mp.newSeconds}"></label>
        </div>
        <div class="st-row">
          <label class="st-inline"><input type="checkbox" data-k="mapping.showScore" ${mp.showScore ? 'checked' : ''}> show score</label>
          <label class="st-inline"><input type="checkbox" data-k="mapping.bubbles" ${mp.bubbles ? 'checked' : ''}> extra bubbles</label>
        </div>
        <div class="st-row">
          <button class="st-btn" data-ocean="test">+ Add a test fish</button>
          <button class="st-btn danger-btn" data-ocean="clear">Clear the ocean</button>
        </div>
      </section>
      <section class="st-card">
        <h3>Gameplay</h3>
        <div class="st-row">
          <label class="st-field"><span>Timer (seconds)</span><input type="number" min="5" max="600" data-k="game.duration" value="${g.duration}"></label>
          <label class="st-field"><span>Points · net (10_0.png)</span><input type="number" data-k="game.pointsNet" value="${g.pointsNet}"></label>
          <label class="st-field"><span>Points · wheel</span><input type="number" data-k="game.pointsWheel" value="${g.pointsWheel}"></label>
        </div>
        <div class="st-row">
          <label class="st-field"><span>Spawn every (ms)</span><input type="number" min="250" step="50" data-k="game.spawnMs" value="${g.spawnMs}"></label>
          <label class="st-field"><span>Item speed min</span><input type="number" data-k="game.speedMin" value="${g.speedMin}"></label>
          <label class="st-field"><span>Item speed max</span><input type="number" data-k="game.speedMax" value="${g.speedMax}"></label>
        </div>
      </section>
      <section class="st-card">
        <h3>Kiosk</h3>
        <div class="st-row">
          <label class="st-field"><span>“Ocean Clear!” shows for (ms)</span><input type="number" step="100" data-k="game.clearMs" value="${g.clearMs}"></label>
          <label class="st-field"><span>Idle → title after (s, 0 = off)</span><input type="number" data-k="game.idleReset" value="${g.idleReset}"></label>
        </div>
        <div class="st-row">
          <label class="st-field"><span>On-screen keyboard (name)</span>
            <select data-k="game.keyboard">${['auto', 'on', 'off'].map((v) => `<option ${g.keyboard === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label class="st-field"><span>Max name length</span><input type="number" min="1" max="20" data-k="game.maxName" value="${g.maxName}"></label>
        </div>
      </section>
      <section class="st-card">
        <h3>Remote control · all game screens</h3>
        <div class="st-row">
          <button class="st-btn" data-ctl="reset">Reset to title</button>
          <button class="st-btn" data-ctl="pause">Pause / resume game</button>
          <button class="st-btn" data-ctl="reload">Reload screens</button>
        </div>
        <p class="st-note">Jump every screen to:</p>
        <div class="st-chips">${SCREENS.filter((x) => x !== 'bye').map((x) => `<button class="st-chip" data-go="${x}">${x}</button>`).join('')}</div>
      </section>`;
    this.bindFields(body);
    body.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { this.jump(b.dataset.go); }));
    body.querySelectorAll('[data-ctl]').forEach((b) => (b.onclick = () => this.bridge.send({ t: 'control', action: b.dataset.ctl })));
    body.querySelector('[data-ocean=test]').onclick = () => this.bridge.send({ t: 'ocean-test' });
    body.querySelector('[data-ocean=clear]').onclick = () => { if (confirm('Remove every released fish from the mapping page?')) this.bridge.send({ t: 'ocean-clear' }); };
  }


  // ------------------------------------------------------------ tests
  renderTest(body) {
    const o = this.config.osc, m = this.config.midi;
    const relays = this.bridge.clients.relays || [];
    const cloud = this.bridge.clients.direct === false;
    body.innerHTML = `
      <section class="st-card">
        <h3>0 · Venue relay ${cloud ? '<span class="st-tag">required (cloud mode)</span>' : '<span class="st-tag soft">optional</span>'}</h3>
        <p class="st-note">When the game runs on Render (or any cloud), OSC/MIDI is delivered by the relay running on the computer next to TouchDesigner:
        <code>npm run relay -- --server ${esc(location.origin)} --key YOUR_ADMIN_KEY</code></p>
        <div class="t-list">${relays.length ? relays.map((r) => `<div class="ok"><b>✓</b><code>${esc(r.name)}</code><span>OSC → ${esc(((r.osc && r.osc.targets) || []).join(', ') || 'admin targets')} · MIDI ports: ${esc(((r.midi && r.midi.outputs) || []).join(', ') || (r.midi && r.midi.available ? 'none' : 'easymidi not installed'))}</span></div>`).join('')
          : `<div class="${cloud ? 'bad' : ''}"><b>${cloud ? '✗' : '–'}</b><code>no relay connected</code><span>${cloud ? 'events reach this server but are not delivered anywhere' : 'this server sends OSC/MIDI directly'}</span></div>`}</div>
        <div class="st-row"><button class="st-btn primary" data-t="relay" ${relays.length ? '' : 'disabled'}>Test through relay (OSC + MIDI)</button></div>
        <div id="t-relay"></div>
      </section>
      <section class="st-card">
        <h3>1 · OSC self-test (loopback)</h3>
        <p class="st-note">The server encodes every OSC route, sends it to itself over UDP, decodes it and compares. Checks that each address is valid and the arguments survive the trip.</p>
        <div class="st-row"><button class="st-btn primary" data-t="loop">Run OSC self-test</button></div>
        <div id="t-loop"></div>
      </section>
      <section class="st-card">
        <h3>2 · OSC to your real targets</h3>
        <p class="st-note">Sends one sample message for every enabled route to <code>${esc(o.targets)}</code>. Watch them arrive in TouchDesigner (OSC In DAT/CHOP), Resolume, Max, or <code>npm run osc-monitor</code>.</p>
        <div class="st-row">
          <button class="st-btn" data-t="ping">Send /beam/test 1</button>
          <button class="st-btn" data-t="sweep">Send every route (sweep)</button>
        </div>
        <div id="t-sweep" class="st-note"></div>
      </section>
      <section class="st-card">
        <h3>3 · MIDI</h3>
        <p class="st-note">Current engine: <b>${m.mode === 'server' ? 'Node server (easymidi)' : 'Web MIDI (browser)'}</b> · output: <b>${esc(m.output || (m.mode === 'server' ? 'virtual “BEAM Ocean”' : 'first available'))}</b>. Open a MIDI monitor (MIDI Monitor on macOS, MIDI-OX on Windows) or your DAW to see the notes.</p>
        <div class="st-row">
          <button class="st-btn" data-t="midi-node">Test Node MIDI (server)</button>
          <button class="st-btn" data-t="midi-web">Test Web MIDI (this browser)</button>
          <button class="st-btn" data-t="midi-sweep">Play every MIDI mapping</button>
        </div>
        <div id="t-midi"></div>
      </section>`;
    const loopOut = body.querySelector('#t-loop'), midiOut = body.querySelector('#t-midi'), sweepOut = body.querySelector('#t-sweep');
    const routesForTest = () => o.routes.map((r) => {
      const ev = EVENT_MAP[r.event] || {};
      const v = r.match || (ev.values || ['test'])[0];
      return { id: r.id, event: r.event, address: this.bridge.expand(r.address, v, {}), argTypes: argTypes(ev) };
    });
    const onResult = (e) => {
      const d = e.detail;
      if (d.osc && d.osc.length) {
        const pass = d.osc.filter((x) => x.ok).length;
        loopOut.innerHTML = `<div class="t-sum ${pass === d.osc.length ? 'ok' : 'bad'}">${pass} / ${d.osc.length} routes passed · server sends to ${d.targets.map((t) => esc(t.host + ':' + t.port)).join(', ') || '(no valid target!)'}</div>
          <div class="t-list">${d.osc.map((x) => `<div class="${x.ok ? 'ok' : 'bad'}"><b>${x.ok ? '✓' : '✗'}</b><code>${esc(x.address)}</code><span>${esc(x.detail)}</span></div>`).join('')}</div>`;
      }
      if (d.midi) midiOut.innerHTML = `<div class="t-sum ${d.midi.ok ? 'ok' : 'bad'}">${d.midi.ok ? '✓' : '✗'} Node MIDI: ${esc(d.midi.detail)}</div>
        <div class="st-note">Ports seen by the server: ${esc(d.midi.outputs.join(', ') || 'none')}</div>`;
    };
    this.bridge.removeEventListener('selftest', this._onSelf || (() => {}));
    this._onSelf = onResult;
    this.bridge.addEventListener('selftest', onResult);

    const relayOut = body.querySelector('#t-relay');
    this.bridge.removeEventListener('relaytest', this._onRelay || (() => {}));
    this._onRelay = (e) => { const d = e.detail; relayOut.innerHTML += `<div class="t-sum ${d.ok && !/MIDI:/.test(d.detail) ? 'ok' : 'bad'}">${d.relay ? esc(d.relay) + ': ' : ''}${esc(d.detail)}</div>`; };
    this.bridge.addEventListener('relaytest', this._onRelay);
    body.querySelector('[data-t=relay]').onclick = () => { relayOut.innerHTML = ''; this.bridge.send({ t: 'relay-test' }); };
    body.querySelector('[data-t=loop]').onclick = () => { loopOut.textContent = 'Running…'; this.bridge.send({ t: 'selftest', routes: routesForTest(), midi: false }); };
    body.querySelector('[data-t=ping]').onclick = () => { this.bridge.sendOsc('/beam/test', [{ type: 'i', value: 1 }]); sweepOut.textContent = 'Sent /beam/test 1'; };
    body.querySelector('[data-t=sweep]').onclick = () => {
      const list = o.routes.filter((r) => r.enabled);
      list.forEach((r, k) => setTimeout(() => {
        const ev = EVENT_MAP[r.event] || {};
        const v = r.match || (ev.values || ['test'])[0];
        this.bridge.sendOsc(this.bridge.expand(r.address, v, {}), sampleArgs(ev, v));
        sweepOut.textContent = `Sent ${k + 1} / ${list.length}`;
      }, k * 80));
    };
    body.querySelector('[data-t=midi-node]').onclick = () => { midiOut.textContent = 'Testing…'; this.bridge.send({ t: 'selftest', routes: [], midi: true }); };
    body.querySelector('[data-t=midi-web]').onclick = async () => {
      await this.bridge.initWebMidi();
      const out = this.bridge.webMidiOut();
      if (!out) { midiOut.innerHTML = `<div class="t-sum bad">✗ Web MIDI: ${esc(this.bridge.webMidiError || 'no MIDI output ports in this browser')}</div>`; return; }
      out.send([0x90, 60, 100]); setTimeout(() => out.send([0x80, 60, 0]), 300);
      midiOut.innerHTML = `<div class="t-sum ok">✓ Web MIDI: note C4 (60) sent to “${esc(out.name)}”</div>`;
    };
    body.querySelector('[data-t=midi-sweep]').onclick = () => {
      const list = m.map.filter((x) => x.enabled);
      list.forEach((x, k) => setTimeout(() => {
        if (x.type === 'cc') this.bridge.sendMidi('cc', x.channel, x.number, 100);
        else this.bridge.playNote(x.number, x.velocity, x.channel, Math.min(x.duration, 250));
        midiOut.innerHTML = `<div class="st-note">Playing ${k + 1} / ${list.length}: ${esc(x.event)}${x.match ? ' · ' + esc(x.match) : ''} → ${x.type === 'cc' ? 'CC ' + x.number : noteName(x.number)} ch${x.channel}</div>`;
      }, k * 320));
    };
  }

  // ------------------------------------------------------------ log
  renderLogTab(body) {
    body.innerHTML = `
      <div class="st-row"><button class="st-btn" data-act="pause-log">${this.logPaused ? 'Resume' : 'Pause'} log</button><button class="st-btn" data-act="clear-log">Clear</button>
      <label class="st-inline"><input type="checkbox" id="st-hide-stream" ${this.hideStream ? 'checked' : ''}> hide streaming (pos / progress / CC)</label></div>
      <div class="st-log" id="st-log"></div>`;
    body.querySelector('[data-act=pause-log]').onclick = () => { this.logPaused = !this.logPaused; this.renderBody(); };
    body.querySelector('[data-act=clear-log]').onclick = () => { this.bridge.log.length = 0; this.renderLog(); };
    body.querySelector('#st-hide-stream').onchange = (e) => { this.hideStream = e.target.checked; this.renderLog(); };
    this.renderLog();
  }
  renderLog() {
    const el = this.root.querySelector('#st-log');
    if (!el) return;
    let rows = this.bridge.log;
    if (this.hideStream) rows = rows.filter((r) => !/\/pos|\/progress|^cc /.test(r.text));
    el.innerHTML = rows.slice(-160).map((r) => `<div class="lg ${r.kind}"><span>${r.time}</span><b>${r.kind.toUpperCase()}</b>${esc(r.text)}</div>`).join('');
    el.scrollTop = el.scrollHeight;
  }

  // ------------------------------------------------------------ helpers
  bindFields(body) {
    body.querySelectorAll('[data-k]').forEach((inp) => {
      const [sect, key] = inp.dataset.k.split('.');
      inp.addEventListener('change', () => {
        let v = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (inp.type === 'number') v = Number(v);
        this.config[sect][key] = v;
        this.save();
      });
    });
  }

  exportJson() {
    const blob = new Blob([JSON.stringify(this.config, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'beam-ocean-config.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async importJson(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const def = defaultConfig();
      this.replaceConfig({ ...def, ...data, osc: { ...def.osc, ...data.osc }, midi: { ...def.midi, ...data.midi }, game: { ...def.game, ...data.game } });
    } catch (e) { alert('Could not read JSON: ' + e.message); }
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, parseInt(v, 10) || lo)); }

function matchInput(ev, val, placeholder) {
  if (ev.values && ev.values.length) {
    return `<select class="ma"><option value="">${placeholder}</option>${ev.values.map((v) => `<option ${v === val ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  }
  return `<input class="ma" value="${esc(val)}" placeholder="${placeholder}">`;
}

function sampleArgs(ev, v) {
  const out = [];
  for (const part of String(ev.args).split(',')) {
    const t = part.trim()[0];
    if (t === 's') out.push({ type: 's', value: v || 'test' });
    else if (t === 'i') out.push({ type: 'i', value: 1 });
    else if (t === 'f') out.push({ type: 'f', value: 0.5 });
  }
  return out;
}
