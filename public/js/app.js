// App controller: screen flow 1 → 10
import { CHARACTERS, COLORS, EMOTES, SCREENS } from './data.js';
import { loadConfig } from './config.js';
import { Bridge, f, i, s } from './bridge.js';
import { createFish, updateFish, placeEmote, preloadAll, charById, colorById } from './fish.js';
import { Game } from './game.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const config = await loadConfig();
const bridge = new Bridge(config);
if (config.midi.enabled && config.midi.mode === 'webmidi') bridge.initWebMidi();
preloadAll();

// ---------------------------------------------------------------- state
const freshLook = () => ({ char: CHARACTERS[0].id, color: null, emote: null, emoteOffset: { x: 0, y: 0 }, name: '' });
const state = { screen: null, look: freshLook(), reached: 'select', score: 0 };
const syncCtx = () => Object.assign(bridge.ctx, {
  name: state.look.name, character: state.look.char, color: state.look.color || 'original',
  emote: state.look.emote || 'none', score: state.score,
});

// ---------------------------------------------------------------- scaling
const stage = $('#stage');
function fit() {
  const w = innerWidth, h = innerHeight;
  document.documentElement.style.setProperty('--s', Math.min(w / 1920, h / 1080));
  document.documentElement.style.setProperty('--sc', Math.max(w / 1920, h / 1080));
}
addEventListener('resize', fit); fit();
function toStage(cx, cy) {
  const r = stage.getBoundingClientRect();
  return { x: (cx - r.left) * (1920 / r.width), y: (cy - r.top) * (1080 / r.height) };
}

// ---------------------------------------------------------------- ambient bubbles + silhouettes
(function ambient() {
  const amb = $('#ambient');
  for (let k = 0; k < 16; k++) {
    const b = document.createElement('div');
    b.className = 'amb-bubble';
    const size = 26 + Math.random() * 70;
    b.style.width = size + 'px';
    b.style.left = Math.random() * 1920 + 'px';
    b.style.animationDuration = 9 + Math.random() * 12 + 's';
    b.style.animationDelay = -Math.random() * 20 + 's';
    b.innerHTML = '<img src="assets/decor/bubble.png" alt="">';
    amb.appendChild(b);
  }
  const sils = ['sil1', 'sil2', 'sil3', 'sil1', 'sil3'];
  sils.forEach((n, k) => {
    const im = document.createElement('img');
    im.className = 'amb-sil'; im.src = `assets/decor/${n}.png`;
    im.style.top = 330 + k * 85 + Math.random() * 40 + 'px';
    im.style.width = 70 + Math.random() * 50 + 'px';
    im.style.animationDuration = 30 + Math.random() * 25 + 's';
    im.style.animationDelay = -Math.random() * 40 + 's';
    amb.appendChild(im);
  });
})();

// ---------------------------------------------------------------- navigation
const screenEl = { title: '#s-title', select: '#s-custom', color: '#s-custom', emote: '#s-custom', name: '#s-name', ready: '#s-ready', game: '#s-game', clear: '#s-game', finish: '#s-finish', release: '#s-release', bye: '#s-release' };
const back = { select: 'title', color: 'select', emote: 'color', name: 'emote', ready: 'name' };

function go(screen) {
  if (!SCREENS.includes(screen)) return;
  const prev = state.screen;
  state.screen = screen;
  $$('.screen').forEach((el) => el.classList.toggle('active', el.matches(screenEl[screen])));
  enter[screen]?.(prev);
  syncCtx();
  bridge.emit('screen', { value: screen, args: [s(screen)] });
  kickIdle();
}

const enter = {
  title() { game.stop(); renderTitle(); },
  select() { showStep('select'); },
  color() { showStep('color'); },
  emote() { showStep('emote'); },
  name() { renderName(); },
  ready() {},
  game() {
    syncCtx();
    bridge.emit('game_start', { args: [s(state.look.name), s(state.look.char), s(state.look.color || 'original'), s(state.look.emote || 'none')] });
    game.start(state.look);
  },
  clear() { showClear(); },
  finish() { showFinish(); },
  release() { setupRelease(); },
};

$$('[data-back]').forEach((b) => b.addEventListener('click', () => {
  const to = back[state.screen];
  if (!to) return;
  bridge.emit('ui_back', { value: state.screen, args: [s(state.screen)] });
  go(to);
}));

// ---------------------------------------------------------------- 1 · title
function renderTitle() {
  const a = $('.title-fish-a'), b = $('.title-fish-b');
  if (!a.firstChild) {
    a.appendChild(createFish({ char: 'goldfish' }, { width: 300 }));
    b.appendChild(createFish({ char: 'puffer' }, { width: 330 }));
    b.firstChild.querySelector('.fish-body').classList.remove('face-right');
  }
}
$('#btn-start').addEventListener('click', () => {
  state.look = freshLook();
  state.reached = 'select';
  bridge.emit('ui_start');
  go('select');
});

// ---------------------------------------------------------------- 2-4 · customise
const previewWrap = $('#preview-wrap');
const previewFish = createFish(state.look, { width: 620 });
previewWrap.prepend(previewFish);
const grid = $('#grid-panel');
const ORDER = ['select', 'color', 'emote'];
let step = 'select';

function refreshPreview() { updateFish(previewFish, { ...state.look, name: '' }); }

function showStep(st) {
  step = st;
  if (ORDER.indexOf(st) > ORDER.indexOf(state.reached)) state.reached = st;
  $('#custom-title').textContent = st === 'select' ? 'Select Character' : 'Customize';
  $$('.tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.step === st);
    t.classList.toggle('locked', ORDER.indexOf(t.dataset.step) > ORDER.indexOf(state.reached));
  });
  $('#emote-hint').classList.toggle('show', st === 'emote' && !!state.look.emote);
  refreshPreview();
  renderGrid();
}

function renderGrid() {
  grid.className = 'glass grid-panel enter';
  grid.innerHTML = '';
  const check = '<img class="check" src="assets/ui/check.png" alt="">';
  if (step === 'select') {
    grid.classList.add('chars');
    CHARACTERS.forEach((c, idx) => {
      const b = document.createElement('button');
      b.className = 'cell' + (state.look.char === c.id ? ' selected' : '');
      b.innerHTML = `<img class="thumb" src="${c.src}" alt="${c.name}">${check}`;
      b.onclick = () => {
        state.look.char = c.id; state.look.emoteOffset = { x: 0, y: 0 };
        bridge.emit('character', { value: c.id, args: [s(c.id), i(idx)] });
        renderGrid(); refreshPreview();
      };
      grid.appendChild(b);
    });
  } else if (step === 'color') {
    grid.classList.add('colors');
    COLORS.forEach((c, idx) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (state.look.color === c.id ? ' selected' : '');
      b.style.background = `radial-gradient(circle at 35% 30%, ${c.hex}cc, ${c.hex} 60%)`;
      b.setAttribute('aria-label', c.id);
      b.innerHTML = check;
      b.onclick = () => {
        state.look.color = c.id;
        bridge.emit('color', { value: c.id, args: [s(c.id), s(c.hex), i(idx)] });
        renderGrid(); refreshPreview();
      };
      grid.appendChild(b);
    });
    const r = document.createElement('button');
    r.className = 'reset-chip' + (!state.look.color ? ' selected' : '');
    r.textContent = 'Original colours';
    r.onclick = () => { state.look.color = null; bridge.emit('color', { value: 'original', args: [s('original'), s(''), i(-1)] }); renderGrid(); refreshPreview(); };
    grid.appendChild(r);
  } else {
    grid.classList.add('emotes');
    EMOTES.forEach((em) => {
      const b = document.createElement('button');
      b.className = 'cell emote' + (state.look.emote === em.id ? ' selected' : '');
      b.innerHTML = `<img class="thumb" src="${em.src}" alt="${em.id}">${check}`;
      b.onclick = () => {
        state.look.emote = state.look.emote === em.id ? null : em.id;   // tap again to remove
        state.look.emoteOffset = { x: 0, y: 0 };
        bridge.emit('emote', { value: state.look.emote || 'none', args: [s(state.look.emote || 'none')] });
        $('#emote-hint').classList.toggle('show', !!state.look.emote);
        renderGrid(); refreshPreview();
      };
      grid.appendChild(b);
    });
  }
}

$$('.tab').forEach((t) => t.addEventListener('click', () => go(t.dataset.step)));
$('#btn-custom-confirm').addEventListener('click', () => {
  const L = state.look;
  if (step === 'select') { bridge.emit('character_confirm', { value: L.char, args: [s(L.char)] }); go('color'); }
  else if (step === 'color') { const c = colorById(L.color); bridge.emit('color_confirm', { value: L.color || 'original', args: [s(L.color || 'original'), s(c ? c.hex : '')] }); go('emote'); }
  else { bridge.emit('emote_confirm', { value: L.emote || 'none', args: [s(L.emote || 'none')] }); go('name'); }
});

// drag the emote on the preview to fine-tune its position
(function emoteDrag() {
  let drag = null;
  previewWrap.addEventListener('pointerdown', (e) => {
    if (step !== 'emote' || !e.target.classList.contains('fish-emote')) return;
    const body = previewFish.querySelector('.fish-body').getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, w: body.width, h: body.height, ox: state.look.emoteOffset.x, oy: state.look.emoteOffset.y };
    previewWrap.classList.add('dragging');
    previewWrap.setPointerCapture(e.pointerId);
  });
  previewWrap.addEventListener('pointermove', (e) => {
    if (!drag) return;
    // body is mirrored (faces right) so invert x
    state.look.emoteOffset = {
      x: Math.max(-0.4, Math.min(0.6, drag.ox - (e.clientX - drag.x) / drag.w)),
      y: Math.max(-0.4, Math.min(0.6, drag.oy + (e.clientY - drag.y) / drag.h)),
    };
    placeEmote(previewFish, state.look);
  });
  const end = () => { if (drag) { drag = null; previewWrap.classList.remove('dragging'); } };
  previewWrap.addEventListener('pointerup', end);
  previewWrap.addEventListener('pointercancel', end);
})();

// ---------------------------------------------------------------- 5 · name
const nameInput = $('#name-input');
const nameConfirm = $('#btn-name-confirm');
const nameFishWrap = $('#name-fish');
let nameFish = null;

function renderName() {
  nameInput.maxLength = Number(config.game.maxName) || 12;
  nameInput.value = state.look.name || '';
  nameConfirm.disabled = !nameInput.value.trim();
  if (!nameFish) { nameFish = createFish(state.look, { width: 400 }); nameFishWrap.appendChild(nameFish); }
  updateFish(nameFish, { ...state.look, name: '' });
  const mode = config.game.keyboard;
  const showOsk = mode === 'on' || (mode === 'auto' && matchMedia('(pointer: coarse)').matches);
  $('#osk').classList.toggle('show', showOsk);
  if (!showOsk) setTimeout(() => nameInput.focus(), 350);
}
function nameChanged() {
  nameConfirm.disabled = !nameInput.value.trim();
  bridge.emit('name_typing', { args: [s(nameInput.value)] });
}
nameInput.addEventListener('input', nameChanged);
nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !nameConfirm.disabled) nameConfirm.click(); });
nameConfirm.addEventListener('click', () => {
  state.look.name = nameInput.value.trim().slice(0, nameInput.maxLength);
  syncCtx();
  bridge.emit('name_confirm', { args: [s(state.look.name)] });
  nameInput.blur();
  go('ready');
});

(function buildOsk() {
  const rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  const osk = $('#osk');
  rows.forEach((r, ri) => {
    const row = document.createElement('div'); row.className = 'osk-row';
    [...r].forEach((ch) => { const b = document.createElement('button'); b.textContent = ch; b.dataset.k = ch; row.appendChild(b); });
    if (ri === 3) { const bs = document.createElement('button'); bs.textContent = '⌫'; bs.dataset.k = 'BS'; bs.className = 'mid'; row.appendChild(bs); }
    osk.appendChild(row);
  });
  const last = document.createElement('div'); last.className = 'osk-row';
  last.innerHTML = '<button data-k="SP" class="wide">space</button><button data-k="CLR" class="mid">clear</button>';
  osk.appendChild(last);
  osk.addEventListener('click', (e) => {
    const k = e.target.dataset?.k; if (!k) return;
    let v = nameInput.value;
    if (k === 'BS') v = v.slice(0, -1);
    else if (k === 'CLR') v = '';
    else if (k === 'SP') v += ' ';
    else v += k;
    nameInput.value = v.slice(0, nameInput.maxLength);
    nameChanged();
  });
})();

// ---------------------------------------------------------------- 6 · ready
$('#btn-ready-start').addEventListener('click', () => go('game'));

// ---------------------------------------------------------------- 7 · game
const game = new Game({
  root: $('#s-game'), playfield: $('#playfield'), bridge, config, toStage,
  onTimeUp: (score) => { state.score = score; syncCtx(); go('clear'); },
});
$('#btn-pause').addEventListener('click', () => game.togglePause());
$('#btn-resume').addEventListener('click', () => game.togglePause(false));
$('#btn-quit').addEventListener('click', () => { game.togglePause(false); game.stop(); resetToTitle(); });

// ---------------------------------------------------------------- 8 · ocean clear
let clearTimer = null;
const clearFishWrap = $('#clear-fish');
function showClear() {
  $('#s-game').classList.add('is-clear');
  $('#hud-timer').textContent = '00:00';
  clearFishWrap.innerHTML = '';
  clearFishWrap.appendChild(createFish({ ...state.look, name: '' }, { width: 470 }));
  bridge.emit('stage_clear', { args: [i(state.score)] });
  clearTimeout(clearTimer);
  clearTimer = setTimeout(() => { if (state.screen === 'clear') go('finish'); }, Number(config.game.clearMs) || 3500);
}
$('#clear-layer').addEventListener('click', () => { if (state.screen === 'clear') { clearTimeout(clearTimer); go('finish'); } });
$('#s-game').addEventListener('click', (e) => { if (state.screen === 'clear' && !e.target.closest('.hud')) { clearTimeout(clearTimer); go('finish'); } });

// ---------------------------------------------------------------- 9 · finish
let countRaf = 0;
function showFinish() {
  const out = $('#finish-score');
  const wrap = $('#finish-fish');
  wrap.innerHTML = '';
  wrap.appendChild(createFish({ ...state.look, name: '' }, { width: 360 }));
  out.classList.remove('done');
  bridge.emit('finish', { args: [i(state.score)] });
  const target = state.score, t0 = performance.now(), dur = Math.min(2200, 700 + target * 30);
  cancelAnimationFrame(countRaf);
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    out.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));
    if (k < 1) countRaf = requestAnimationFrame(tick);
    else out.classList.add('done');
  };
  out.textContent = '0';
  countRaf = requestAnimationFrame(tick);
}
$('#btn-release').addEventListener('click', () => { bridge.emit('release_open'); go('release'); });

// ---------------------------------------------------------------- 10 · release
const dragFish = $('#drag-fish');
const START = { x: 470, y: 600 }, GOAL_X = 1330;
let rel = null;

function setupRelease() {
  const sec = $('#s-release');
  sec.classList.remove('done');
  $('#bye').classList.remove('show');
  $('#school').classList.remove('away');
  $('#hand').classList.remove('hide');
  dragFish.className = 'drag-fish';
  dragFish.style.transition = 'none';
  dragFish.style.opacity = '1';
  dragFish.querySelector('.fish')?.remove();
  dragFish.appendChild(createFish(state.look, { width: 270 }));
  rel = { x: START.x, y: START.y, grabbing: false, done: false };
  placeDrag();
}
function placeDrag() { dragFish.style.transform = `translate(${rel.x - 165}px, ${rel.y - 165}px)`; }

dragFish.addEventListener('pointerdown', (e) => {
  if (!rel || rel.done) return;
  const p = toStage(e.clientX, e.clientY);
  rel.grabbing = true; rel.dx = p.x - rel.x; rel.dy = p.y - rel.y;
  dragFish.setPointerCapture(e.pointerId);
  dragFish.classList.add('grabbed');
  dragFish.style.transition = 'none';
  $('#hand').classList.add('hide');
  bridge.emit('release_grab');
  kickIdle();
});
dragFish.addEventListener('pointermove', (e) => {
  if (!rel || !rel.grabbing || rel.done) return;
  const p = toStage(e.clientX, e.clientY);
  rel.x = Math.max(START.x - 80, Math.min(1800, p.x - rel.dx));
  rel.y = Math.max(330, Math.min(860, p.y - rel.dy));
  placeDrag();
  const prog = Math.max(0, Math.min(1, (rel.x - START.x) / (GOAL_X - START.x)));
  bridge.emit('release_drag', { args: [f(prog)], params: { progress: prog } });
  if (prog >= 1) releaseFish();
});
const letGo = () => {
  if (!rel || !rel.grabbing || rel.done) return;
  rel.grabbing = false;
  dragFish.classList.remove('grabbed');
  // spring back
  dragFish.style.transition = 'transform .5s cubic-bezier(.3,1.4,.5,1)';
  rel.x = START.x; rel.y = START.y; placeDrag();
  $('#hand').classList.remove('hide');
  bridge.emit('release_drag', { args: [f(0)], params: { progress: 0 } });
};
dragFish.addEventListener('pointerup', letGo);
dragFish.addEventListener('pointercancel', letGo);

function releaseFish() {
  rel.done = true; rel.grabbing = false;
  dragFish.classList.remove('grabbed');
  dragFish.classList.add('released');
  bridge.emit('release_drag', { args: [f(1)], params: { progress: 1 } });
  syncCtx();
  bridge.emit('release_done', { args: [s(state.look.name), s(state.look.char), s(state.look.color || 'original'), s(state.look.emote || 'none'), i(state.score)] });
  // put this fish into the shared ocean on /mapping
  bridge.send({ t: 'release', fish: { name: state.look.name, char: state.look.char, color: state.look.color, emote: state.look.emote, emoteOffset: state.look.emoteOffset, score: state.score } });
  requestAnimationFrame(() => { dragFish.style.transform = `translate(${2300}px, ${rel.y - 260}px)`; dragFish.style.opacity = '0'; });
  $('#school').classList.add('away');
  $('#s-release').classList.add('done');
  $('#bye-title').textContent = `Bye-bye, ${state.look.name || 'fish'}!`;
  $('#bye-title').dataset.text = $('#bye-title').textContent;
  setTimeout(() => { $('#bye').classList.add('show'); state.screen = 'bye'; bridge.emit('screen', { value: 'bye', args: [s('bye')] }); }, 900);
  setTimeout(() => { if (state.screen === 'bye') resetToTitle(); }, 6000);
}

// ---------------------------------------------------------------- reset / idle
function resetToTitle() {
  bridge.emit('reset');
  state.look = freshLook(); state.score = 0; state.reached = 'select';
  $('#s-game').classList.remove('is-clear');
  go('title');
}
let idleTimer = null;
function kickIdle() {
  clearTimeout(idleTimer);
  const sec = Number(config.game.idleReset) || 0;
  if (!sec || state.screen === 'title' || state.screen === 'game') return;
  idleTimer = setTimeout(() => resetToTitle(), sec * 1000);
}
addEventListener('pointerdown', kickIdle, true);
addEventListener('keydown', kickIdle, true);

// ---------------------------------------------------------------- remote control via OSC input
// /beam/control/goto <screen>   /beam/control/reset   /beam/control/pause
bridge.addEventListener('osc-in', (e) => {
  const { address, args } = e.detail;
  bridge.addLog('in', `${address} ${args.join(' ')}`);
  if (address.endsWith('/control/reset')) resetToTitle();
  else if (address.endsWith('/control/goto') && args[0]) jump(String(args[0]));
  else if (address.endsWith('/control/pause')) game.togglePause();
});
// same commands from the admin page
bridge.addEventListener('control', (e) => {
  const { action, screen } = e.detail;
  if (action === 'reset') resetToTitle();
  else if (action === 'goto' && screen) jump(screen);
  else if (action === 'pause') game.togglePause();
  else if (action === 'reload') location.reload();
});
// admin saved new settings → apply live
bridge.addEventListener('config', () => {
  if (config.midi.enabled && config.midi.mode === 'webmidi') bridge.initWebMidi();
});

function jump(screen) {
  if (screen === 'clear' || screen === 'finish' || screen === 'release') {
    if (!state.look.name) state.look.name = 'BEAM';
    if (screen !== 'clear') game.stop();
  }
  if (screen === 'clear') { game.stop(); $('#s-game').classList.add('is-clear'); }
  if (screen !== 'clear' && screen !== 'game') $('#s-game').classList.remove('is-clear');
  go(screen);
}

// Settings live on the admin page: /admin?key=...  (key is printed by the server at start-up)

// expose for debugging
window.BEAM = { state, config, bridge, go: jump, game };

renderTitle();
go('title');
