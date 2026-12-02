// /mapping — shows every released fish swimming over the projection background,
// each with its name and score. New fish arrive live when a player presses Release.
import { defaultConfig } from './config.js';
import { createFish, preloadAll } from './fish.js';

const W = 1920, H = 1080;
const params = new URLSearchParams(location.search);
const layer = document.getElementById('mfish');
const labels = document.getElementById('mlabels');
const statusEl = document.getElementById('mstatus');
const settings = { ...defaultConfig().mapping };

if (params.get('bg') === '0') { document.body.classList.add('transparent'); document.documentElement.style.background = 'transparent'; }
if (params.get('debug')) document.body.classList.add('debug');
preloadAll();

// ---------------------------------------------------------------- scale 1920x1080 to the window
function fit() {
  const cover = params.get('fit') === 'cover';
  const s = cover ? Math.max(innerWidth / W, innerHeight / H) : Math.min(innerWidth / W, innerHeight / H);
  document.documentElement.style.setProperty('--ms', s);
}
addEventListener('resize', fit); fit();

// ---------------------------------------------------------------- where fish may swim
// The background has a QR panel bottom-right and sand at the bottom: keep fish in open water.
const MAIN = { x0: 140, x1: 1330, y0: 240, y1: 760 };   // big open water
const TOP = { x0: 140, x1: 1790, y0: 230, y1: 430 };    // strip above the QR panel
const QR_X = 1350, QR_Y = 450;
const rand = (a, b) => a + Math.random() * (b - a);
function pickTarget() {
  const r = Math.random() < 0.72 ? MAIN : TOP;
  return { x: rand(r.x0, r.x1), y: rand(r.y0, r.y1) };
}

// ---------------------------------------------------------------- fish
const fishes = new Map();   // id -> state
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.5L12 17.2 6.1 20.4l1.3-6.5L2.5 9.3l6.6-.8z" fill="#ffd93b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';

function addFish(f, isNew) {
  if (fishes.has(f.id)) return;
  const depth = rand(0.78, 1.06);
  const size = settings.fishSize * depth;
  const el = document.createElement('div');
  el.className = 'mfish';
  el.style.width = size + 'px';
  el.style.zIndex = Math.round(depth * 100);
  el.innerHTML = `<div class="mbody"></div>`;
  // labels live on their own layer above all fish, so a name is never hidden behind another fish
  const label = document.createElement('div');
  label.className = 'mlabel';
  label.innerHTML = `<div class="mlabel-in">${isNew ? '<span class="mnew">NEW!</span>' : ''}<span class="mname"></span><span class="mscore">${STAR}<b></b></span></div>`;
  label.querySelector('.mname').textContent = f.name;
  label.querySelector('.mscore b').textContent = f.score;
  el.querySelector('.mbody').appendChild(createFish({ char: f.char, color: f.color, emote: f.emote, emoteOffset: f.emoteOffset, name: '' }, { width: size }));
  layer.appendChild(el);
  labels.appendChild(label);

  const start = isNew ? { x: -size, y: rand(320, 700) } : pickTarget();
  const st = {
    f, el, label, body: el.querySelector('.mbody'), size, depth, sx: 0, sy: 0,
    x: start.x, y: start.y, vx: 0, vy: 0,
    speed: rand(55, 105), phase: Math.random() * 6.28, facing: 1,
    target: isNew ? { x: rand(420, 820), y: start.y } : pickTarget(), way: null,
    boostUntil: isNew ? performance.now() + 2600 : 0,
  };
  fishes.set(f.id, st);
  setStatus();
  if (isNew) {
    el.classList.add('is-new'); label.classList.add('is-new');
    setTimeout(() => { el.classList.remove('is-new'); label.classList.remove('is-new'); label.querySelector('.mnew')?.remove(); }, (Number(settings.newSeconds) || 6) * 1000);
    setTimeout(() => splash(st.x + size / 2, st.y + size * 0.4), 900);
  }
  trim();
}

function removeFish(id, fade = true) {
  const st = fishes.get(id);
  if (!st) return;
  fishes.delete(id);
  setStatus();
  if (!fade) { st.el.remove(); st.label.remove(); return; }
  st.el.classList.add('out'); st.label.classList.add('out');
  setTimeout(() => { st.el.remove(); st.label.remove(); }, 1300);
}

function trim() {
  const max = Math.max(1, Number(settings.maxFish) || 30);
  const ids = [...fishes.keys()];
  ids.slice(0, Math.max(0, ids.length - max)).forEach((id) => removeFish(id));
}

function splash(x, y) {
  for (let k = 0; k < 14; k++) {
    const d = document.createElement('div');
    d.className = 'mdrop';
    const sz = rand(10, 30), a = rand(0, Math.PI * 2), r = rand(60, 170);
    d.style.width = d.style.height = sz + 'px';
    d.style.left = x + 'px'; d.style.top = y + 'px';
    document.getElementById('mfish').appendChild(d);
    d.animate([
      { transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * r - sz / 2}px, ${Math.sin(a) * r - sz / 2 - 60}px) scale(1)`, opacity: 0 },
    ], { duration: rand(700, 1200), easing: 'cubic-bezier(.2,.8,.4,1)' }).onfinish = () => d.remove();
  }
}

// ---------------------------------------------------------------- swimming
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const sp = Number(settings.speed) || 1;
  separate();
  for (const st of fishes.values()) {
    // avoid cutting through the QR panel: go up first, then right (or left, then down)
    const goal = st.way || st.target;
    if (!st.way) {
      const intoTopRight = st.target.x > QR_X && st.y > QR_Y - 20;
      const outOfTopRight = st.x > QR_X - 40 && st.target.y > QR_Y;
      if (intoTopRight) st.way = { x: Math.min(st.x, QR_X - 60), y: TOP.y0 + 90 };
      else if (outOfTopRight) st.way = { x: QR_X - 120, y: st.y };
    }
    const g = st.way || goal;
    const dx = g.x - st.x, dy = g.y - st.y, dist = Math.hypot(dx, dy);
    const boost = now < st.boostUntil ? 3 : 1;
    const want = st.speed * sp * boost * Math.min(1, dist / 80 + 0.25);
    let tx = dist > 1 ? (dx / dist) * want : 0, ty = dist > 1 ? (dy / dist) * want : 0;
    if (now >= st.boostUntil) { tx += st.sx * 150; ty += st.sy * 110; }   // keep some space from neighbours
    st.vx += (tx - st.vx) * Math.min(1, dt * 1.4);
    st.vy += (ty - st.vy) * Math.min(1, dt * 1.4);
    st.x += st.vx * dt; st.y += st.vy * dt;
    if (now >= st.boostUntil) walls(st);        // new fish swim in from off-screen first
    if (dist < 30) {
      if (st.way) st.way = null;
      else st.target = pickTarget();
    }
    if (st.vx > 12 && st.facing < 0) { st.facing = 1; st.body.classList.remove('left'); }
    else if (st.vx < -12 && st.facing > 0) { st.facing = -1; st.body.classList.add('left'); }
    st.phase += dt * 2;
    const bob = Math.sin(st.phase) * 7;
    const tilt = Math.max(-10, Math.min(10, st.vy * 0.12)) * st.facing;
    st.el.style.transform = `translate(${st.x - st.size / 2}px, ${st.y - st.size * 0.4 + bob}px) rotate(${tilt}deg)`;
    st.label.style.transform = `translate(${st.x}px, ${st.y - st.size * 0.42 + bob}px) translate(-50%, -100%) scale(${0.85 + st.depth * 0.2})`;
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// hard edges of the open water: never over the QR panel, the sand or off-screen
function walls(st) {
  if (st.y < 210) { st.y = 210; st.vy = Math.max(st.vy, 0); }
  if (st.y > 820) { st.y = 820; st.vy = Math.min(st.vy, 0); }
  if (st.x < 110) { st.x = 110; st.vx = Math.max(st.vx, 0); }
  if (st.x > 1820) { st.x = 1820; st.vx = Math.min(st.vx, 0); }
  if (st.x > 1380 && st.y > 460) {             // inside the QR corner: leave by the nearest side
    if (st.x - 1380 < st.y - 460) { st.x = 1380; st.vx = Math.min(st.vx, 0); }
    else { st.y = 460; st.vy = Math.min(st.vy, 0); }
  }
}

// keep fish (and their name labels) apart: each fish gets a separation vector (sx, sy)
// that is blended into its steering, so crowds spread out smoothly instead of jamming.
function separate() {
  const list = [...fishes.values()];
  for (const st of list) { st.sx = 0; st.sy = 0; }
  for (let a = 0; a < list.length; a++) {
    for (let b = a + 1; b < list.length; b++) {
      const A = list[a], B = list[b];
      const minX = (A.size + B.size) * 0.6, minY = (A.size + B.size) * 0.42 + 110;  // room for the label too
      const dx = (B.x - A.x) / minX, dy = (B.y - A.y) / minY;
      const d = Math.hypot(dx, dy);
      if (d >= 1) continue;
      const w = 1 - d;
      const nx = d > 0.001 ? dx / d : Math.random() - 0.5, ny = d > 0.001 ? dy / d : Math.random() - 0.5;
      A.sx -= nx * w; A.sy -= ny * w; B.sx += nx * w; B.sy += ny * w;
      if (d < 0.45 && Math.random() < 0.02) B.target = pickTarget();   // both heading for the same spot
    }
  }
}

function setStatus() { statusEl.textContent = `connected · ${fishes.size} fish on screen`; }

// ---------------------------------------------------------------- ambient bubbles
function bubbles() {
  const box = document.getElementById('mbubbles');
  box.innerHTML = '';
  if (!settings.bubbles || params.get('bubbles') === '0') return;
  for (let k = 0; k < 10; k++) {
    const b = document.createElement('div');
    b.className = 'mbub';
    b.style.width = rand(22, 60) + 'px';
    b.style.left = rand(60, 1320) + 'px';
    b.style.animationDuration = rand(10, 20) + 's';
    b.style.animationDelay = -rand(0, 20) + 's';
    b.innerHTML = '<img src="assets/decor/bubble.png" alt="">';
    box.appendChild(b);
  }
}

function applySettings(cfg) {
  if (cfg && cfg.mapping) Object.assign(settings, cfg.mapping);
  document.body.classList.toggle('hide-score', !settings.showScore);
  bubbles();
  trim();
}
applySettings(null);

// ---------------------------------------------------------------- live connection
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws?role=mapping`);
  ws.onopen = () => { statusEl.textContent = 'connected'; };
  ws.onclose = () => { statusEl.textContent = 'reconnecting…'; setTimeout(connect, 2000); };
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.t === 'hello' || m.t === 'config') applySettings(m.config);
    else if (m.t === 'fish-list') {
      const max = Math.max(1, Number(settings.maxFish) || 30);
      const keep = new Set(m.fish.slice(-max).map((f) => f.id));
      for (const id of [...fishes.keys()]) if (!keep.has(id)) removeFish(id, false);
      m.fish.slice(-max).forEach((f) => addFish(f, false));
      setStatus();
    }
    else if (m.t === 'fish-add') addFish(m.fish, true);
    else if (m.t === 'fish-remove') removeFish(m.id);
    else if (m.t === 'fish-clear') for (const id of [...fishes.keys()]) removeFish(id);
  };
}
connect();
window.MAPPING = { fishes, settings };
