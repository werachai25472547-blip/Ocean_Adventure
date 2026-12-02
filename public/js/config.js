// Event catalogue + default OSC/MIDI mappings + persistence
import { CHARACTERS, COLORS, EMOTES, SCREENS } from './data.js';

// Every event the app can emit.
//   args   : description of OSC arguments sent (in order)
//   values : possible "value" strings (used by the Match column)
//   params : normalised 0..1 parameters (usable as MIDI CC sources)
export const EVENTS = [
  { id: 'screen',            label: 'Screen changed',          osc: '/beam/screen',              args: 's screen',                           values: SCREENS },
  { id: 'ui_start',          label: 'Title · Start pressed',   osc: '/beam/ui/start',            args: '(none)' },
  { id: 'ui_back',           label: 'Back button',             osc: '/beam/ui/back',             args: 's fromScreen',                       values: SCREENS },
  { id: 'character',         label: 'Character selected',      osc: '/beam/character',           args: 's id, i index',                      values: CHARACTERS.map((c) => c.id) },
  { id: 'character_confirm', label: 'Character confirmed',     osc: '/beam/character/confirm',   args: 's id',                               values: CHARACTERS.map((c) => c.id) },
  { id: 'color',             label: 'Colour selected',         osc: '/beam/color',               args: 's id, s hex, i index',               values: [...COLORS.map((c) => c.id), 'original'] },
  { id: 'color_confirm',     label: 'Colour confirmed',        osc: '/beam/color/confirm',       args: 's id, s hex',                        values: [...COLORS.map((c) => c.id), 'original'] },
  { id: 'emote',             label: 'Emoticon selected',       osc: '/beam/emote',               args: 's id',                               values: [...EMOTES.map((e) => e.id), 'none'] },
  { id: 'emote_confirm',     label: 'Emoticon confirmed',      osc: '/beam/emote/confirm',       args: 's id',                               values: [...EMOTES.map((e) => e.id), 'none'] },
  { id: 'name_typing',       label: 'Name typing (each key)',  osc: '/beam/name/typing',         args: 's text' },
  { id: 'name_confirm',      label: 'Name confirmed',          osc: '/beam/name',                args: 's name' },
  { id: 'game_start',        label: 'Game start',              osc: '/beam/game/start',          args: 's name, s character, s color, s emote' },
  { id: 'item_spawn',        label: 'Trash item spawned',      osc: '/beam/item/spawn',          args: 's type, f y',                        values: ['net', 'wheel'] },
  { id: 'hit',               label: 'Hit trash (bubble pop)',  osc: '/beam/hit',                 args: 's type, i points, i score',          values: ['net', 'wheel'] },
  { id: 'score',             label: 'Score changed',           osc: '/beam/score',               args: 'i score',                            params: ['score'] },
  { id: 'timer',             label: 'Timer tick (1/s)',        osc: '/beam/timer',               args: 'i secondsLeft',                      params: ['seconds'] },
  { id: 'pause',             label: 'Pause / resume',          osc: '/beam/game/pause',          args: 'i paused (1/0)',                     values: ['pause', 'resume'] },
  { id: 'fish_pos',          label: 'Fish position (stream)',  osc: '/beam/fish/pos',            args: 'f x, f y (0..1)',                    params: ['x', 'y'], continuous: true },
  { id: 'time_up',           label: 'Time up',                 osc: '/beam/game/timeup',         args: 'i score' },
  { id: 'stage_clear',       label: 'Ocean Clear! screen',     osc: '/beam/clear',               args: 'i score' },
  { id: 'finish',            label: 'Finish / score count',    osc: '/beam/finish',              args: 'i score' },
  { id: 'release_open',      label: 'Release! pressed',        osc: '/beam/release/open',        args: '(none)' },
  { id: 'release_grab',      label: 'Release · fish grabbed',  osc: '/beam/release/grab',        args: '(none)' },
  { id: 'release_drag',      label: 'Release · drag (stream)', osc: '/beam/release/progress',    args: 'f progress (0..1)',                  params: ['progress'], continuous: true },
  { id: 'release_done',      label: 'Fish released',           osc: '/beam/release/done',        args: 's name, s character, s color, s emote, i score' },
  { id: 'reset',             label: 'Back to title / reset',   osc: '/beam/reset',               args: '(none)' },
];
export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

let _uid = 0;
export const uid = () => `r${Date.now().toString(36)}${(_uid++).toString(36)}`;

export function defaultConfig() {
  return {
    version: 1,
    osc: {
      enabled: true,
      targets: '127.0.0.1:9000',
      rateHz: 30,        // max send rate for streaming events
      inPort: 0,         // optional: server listens for /beam/control/* (0 = off)
      routes: EVENTS.map((e) => ({ id: uid(), enabled: true, event: e.id, match: '', address: e.osc })),
    },
    midi: {
      enabled: true,
      mode: 'server',    // 'server' = Node: this server or the venue relay · 'webmidi' = the game screen's browser
      output: '',        // output port name ('' = first available / '__virtual__' on server)
      map: [
        { id: uid(), enabled: true, event: 'game_start',   match: '',      type: 'note', number: 48, velocity: 110, channel: 1, duration: 300 },
        { id: uid(), enabled: true, event: 'hit',          match: 'net',   type: 'note', number: 60, velocity: 100, channel: 1, duration: 200 },
        { id: uid(), enabled: true, event: 'hit',          match: 'wheel', type: 'note', number: 64, velocity: 115, channel: 1, duration: 200 },
        { id: uid(), enabled: true, event: 'time_up',      match: '',      type: 'note', number: 36, velocity: 120, channel: 1, duration: 500 },
        { id: uid(), enabled: true, event: 'release_done', match: '',      type: 'note', number: 72, velocity: 110, channel: 1, duration: 600 },
        ...CHARACTERS.map((c, i) => ({ id: uid(), enabled: true, event: 'character', match: c.id, type: 'note', number: 60 + i, velocity: 90, channel: 2, duration: 150 })),
        { id: uid(), enabled: true, event: 'fish_pos',     match: 'x',        type: 'cc', number: 1, velocity: 0, channel: 1, duration: 0 },
        { id: uid(), enabled: true, event: 'fish_pos',     match: 'y',        type: 'cc', number: 2, velocity: 0, channel: 1, duration: 0 },
        { id: uid(), enabled: true, event: 'release_drag', match: 'progress', type: 'cc', number: 3, velocity: 0, channel: 1, duration: 0 },
      ],
    },
    game: {
      duration: 45,
      pointsNet: 3,
      pointsWheel: 5,
      spawnMs: 1050,
      speedMin: 220,
      speedMax: 380,
      clearMs: 3500,
      idleReset: 120,      // seconds of no input before returning to title (0 = off)
      keyboard: 'auto',    // on-screen keyboard on name screen: auto | on | off
      maxName: 12,
    },
    mapping: {
      maxFish: 20,         // fish swimming at once on /mapping (newest kept)
      fishSize: 190,       // fish width in px (1920x1080 stage)
      speed: 1,            // swim speed multiplier
      showScore: true,
      newSeconds: 6,       // how long a newly released fish glows
      bubbles: true,       // extra rising bubbles
    },
  };
}

// ---------------------------------------------------------------- persistence
const LS_KEY = 'beam-ocean-config';

function merge(def, saved) {
  if (!saved || typeof saved !== 'object') return def;
  const out = { ...def };
  for (const k of Object.keys(saved)) {
    if (def[k] && typeof def[k] === 'object' && !Array.isArray(def[k])) out[k] = merge(def[k], saved[k]);
    else out[k] = saved[k];
  }
  return out;
}

export async function loadConfig() {
  let saved = null;
  try {
    const r = await fetch('/api/config', { cache: 'no-store' });
    if (r.ok) saved = await r.json();
  } catch (e) { /* offline / file:// */ }
  if (!saved) { try { saved = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) {} }
  try { if (saved) localStorage.setItem(LS_KEY, JSON.stringify(saved)); } catch (e) {}
  return merge(defaultConfig(), saved);
}

// admin key (from /admin?key=...) is needed to save
export const ADMIN_KEY_LS = 'beam-admin-key';
export function adminKey() { try { return sessionStorage.getItem(ADMIN_KEY_LS) || localStorage.getItem(ADMIN_KEY_LS) || ''; } catch (e) { return ''; } }

let saveTimer = null;
export function saveConfig(cfg, immediate = false) {
  clearTimeout(saveTimer);
  return new Promise((resolve) => {
    const run = () => {
      const json = JSON.stringify(cfg);
      fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey() }, body: json })
        .then((r) => resolve(r.ok ? 'ok' : r.status === 403 ? 'forbidden' : 'error'))
        .catch(() => resolve('offline'));
    };
    if (immediate) run(); else saveTimer = setTimeout(run, 350);
  });
}

// parse an EVENT's "args" description into OSC type letters, e.g. 's id, i index' -> ['s','i']
export function argTypes(ev) {
  return String(ev.args || '').split(',').map((x) => x.trim()[0]).filter((t) => t === 's' || t === 'i' || t === 'f');
}

// "C4" / "F#3" / "60" -> 60   (C4 = 60)
export function parseNote(v) {
  if (typeof v === 'number') return Math.max(0, Math.min(127, v | 0));
  const s = String(v).trim();
  if (/^\d+$/.test(s)) return Math.max(0, Math.min(127, parseInt(s, 10)));
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(s);
  if (!m) return null;
  const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const n = (parseInt(m[3], 10) + 1) * 12 + base + acc;
  return n >= 0 && n <= 127 ? n : null;
}
export function noteName(n) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[n % 12]}${Math.floor(n / 12) - 1}`;
}
