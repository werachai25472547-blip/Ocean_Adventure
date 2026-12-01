// Gameplay: steer the fish, catch trash in bubbles, 45-second timer
import { ITEMS } from './data.js';
import { createFish } from './fish.js';
import { f, i, s } from './bridge.js';

const W = 1920, H = 1080;
const TOP = 210, BOTTOM = 960;

export class Game {
  constructor({ root, playfield, bridge, config, toStage, onTimeUp }) {
    this.root = root;
    this.pf = playfield;
    this.bridge = bridge;
    this.config = config;
    this.toStage = toStage;     // (clientX, clientY) -> {x, y} in stage coords
    this.onTimeUp = onTimeUp;
    this.scoreEl = root.querySelector('#hud-score');
    this.timerEl = root.querySelector('#hud-timer');
    this.timerPill = root.querySelector('#timer-pill');
    this.running = false;
    this.paused = false;
    this.keys = new Set();
    this._loop = this.loop.bind(this);
    this.bindInput();
  }

  bindInput() {
    const pf = this.pf;
    const move = (e) => {
      if (!this.running || this.paused) return;
      const p = this.toStage(e.clientX, e.clientY);
      this.target = { x: p.x, y: p.y };
    };
    pf.addEventListener('pointerdown', (e) => { pf.setPointerCapture?.(e.pointerId); move(e); });
    pf.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) move(e); });
    window.addEventListener('keydown', (e) => {
      if (!this.running) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's', 'A', 'D', 'W', 'S'].includes(e.key)) { this.keys.add(e.key.toLowerCase()); this.target = null; e.preventDefault(); }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') this.togglePause();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
  }

  start(look) {
    this.stop();
    this.pf.innerHTML = '';
    this.items = [];
    this.score = 0;
    this.elapsed = 0;
    this.spawnAcc = 600;
    this.lastSecond = -1;
    this.paused = false;
    this.target = null;
    this.fx = 420; this.fy = 560; this.vx = 0; this.vy = 0; this.facing = 1;
    this.root.classList.remove('is-clear');
    this.root.querySelector('#pause-overlay').classList.remove('show');
    this.timerPill.classList.remove('hurry');

    this.player = document.createElement('div');
    this.player.className = 'player';
    this.fishEl = createFish(look, { width: 280 });
    this.player.appendChild(this.fishEl);
    this.pf.appendChild(this.player);
    this.fishW = 280;

    this.updateHud(true);
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this._loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  togglePause(force) {
    if (!this.running) return;
    this.paused = force !== undefined ? force : !this.paused;
    this.root.querySelector('#pause-overlay').classList.toggle('show', this.paused);
    this.bridge.emit('pause', { value: this.paused ? 'pause' : 'resume', args: [i(this.paused ? 1 : 0)] });
    if (!this.paused) this.last = performance.now();
  }

  get duration() { return Math.max(5, Number(this.config.game.duration) || 45); }

  loop(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._loop);
    let dt = Math.max(0, (now - this.last) / 1000);   // rAF time can be slightly before start()
    this.last = now;
    if (this.paused) return;
    dt = Math.min(dt, 0.05);
    this.elapsed += dt;

    this.updatePlayer(dt, now);
    this.updateItems(dt, now);
    this.updateHud();

    if (this.elapsed >= this.duration) this.timeUp();
  }

  updatePlayer(dt, now) {
    const k = this.keys;
    let ax = 0, ay = 0;
    if (k.has('arrowleft') || k.has('a')) ax -= 1;
    if (k.has('arrowright') || k.has('d')) ax += 1;
    if (k.has('arrowup') || k.has('w')) ay -= 1;
    if (k.has('arrowdown') || k.has('s')) ay += 1;
    if (ax || ay) {
      const sp = 780;
      this.vx += (ax * sp - this.vx) * Math.min(1, dt * 8);
      this.vy += (ay * sp - this.vy) * Math.min(1, dt * 8);
    } else if (this.target) {
      const dx = this.target.x - this.fx, dy = this.target.y - this.fy;
      const dist = Math.hypot(dx, dy);
      const maxV = 1100;
      const want = Math.min(maxV, dist * 6);
      const tx = dist > 1 ? (dx / dist) * want : 0, ty = dist > 1 ? (dy / dist) * want : 0;
      this.vx += (tx - this.vx) * Math.min(1, dt * 10);
      this.vy += (ty - this.vy) * Math.min(1, dt * 10);
    } else {
      this.vx *= Math.pow(0.05, dt); this.vy *= Math.pow(0.05, dt);
    }
    this.fx = Math.max(140, Math.min(W - 140, this.fx + this.vx * dt));
    this.fy = Math.max(TOP, Math.min(BOTTOM, this.fy + this.vy * dt));
    if (this.vx > 40) this.facing = 1; else if (this.vx < -40) this.facing = -1;
    this.player.classList.toggle('face-left', this.facing < 0);
    const bobY = Math.sin(now / 380) * 6;
    const tilt = Math.max(-14, Math.min(14, this.vy * 0.02)) * this.facing;
    this.player.style.transform = `translate(${this.fx - this.fishW / 2}px, ${this.fy - this.fishW * 0.4 + bobY}px) rotate(${tilt}deg)`;
    this.bridge.emit('fish_pos', { args: [f(this.fx / W), f(this.fy / H)], params: { x: this.fx / W, y: this.fy / H } });
  }

  spawn() {
    const g = this.config.game;
    const type = Math.random() < 0.6 ? 'net' : 'wheel';
    const def = ITEMS[type];
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = `<div class="ibubble"></div><img class="item-img" src="${def.src}" alt="" style="width:${def.size}px">`;
    el.style.width = el.style.height = def.size + 'px';
    const y = TOP + 30 + Math.random() * (BOTTOM - TOP - 60);
    const it = {
      el, type, size: def.size, x: W + def.size, y, baseY: y,
      vx: -(Number(g.speedMin) + Math.random() * (Number(g.speedMax) - Number(g.speedMin))),
      phase: Math.random() * Math.PI * 2, rot: (Math.random() - 0.5) * 30, vr: (Math.random() - 0.5) * 30,
      state: 'live',
    };
    this.pf.insertBefore(el, this.player);
    this.items.push(it);
    this.bridge.emit('item_spawn', { value: type, args: [s(type), f(y / H)] });
  }

  updateItems(dt, now) {
    const g = this.config.game;
    this.spawnAcc += dt * 1000;
    const interval = Math.max(250, Number(g.spawnMs) || 1050) * (0.75 + Math.random() * 0.5);
    if (this.spawnAcc >= interval) { this.spawnAcc = 0; this.spawn(); }

    const fr = this.fishW * 0.33;
    for (const it of this.items) {
      if (it.state === 'live') {
        it.x += it.vx * dt;
        it.phase += dt * 2.2;
        it.y = it.baseY + Math.sin(it.phase) * 22;
        it.rot += it.vr * dt;
        const ir = it.size * 0.36;
        if (Math.hypot(it.x - this.fx, it.y - this.fy) < fr + ir) this.catch(it);
        if (it.x < -it.size) it.state = 'gone';
      } else if (it.state === 'caught') {
        // float up and away from the fish so the bubble stays visible
        it.cvx *= Math.pow(0.15, dt); it.cvy *= Math.pow(0.25, dt);
        it.x += it.cvx * dt; it.y += it.cvy * dt;
      }
      it.el.style.transform = `translate(${it.x - it.size / 2}px, ${it.y - it.size / 2}px) rotate(${it.state === 'live' ? it.rot : 0}deg)`;
    }
    this.items = this.items.filter((it) => {
      if (it.state === 'gone') { it.el.remove(); return false; }
      return true;
    });
  }

  catch(it) {
    const g = this.config.game;
    it.state = 'caught';
    it.el.classList.add('caught');
    this.pf.appendChild(it.el);                       // draw above the player
    const dx = it.x - this.fx, dy = it.y - this.fy, d = Math.hypot(dx, dy) || 1;
    it.cvx = (dx / d) * 420 + 60; it.cvy = (dy / d) * 260 - 220;
    const pts = it.type === 'wheel' ? Number(g.pointsWheel) || 5 : Number(g.pointsNet) || 3;
    this.score += pts;
    this.bumpScore();
    this.bridge.ctx.score = this.score;
    this.bridge.emit('hit', { value: it.type, args: [s(it.type), i(pts), i(this.score)], params: { score: Math.min(1, this.score / 100) } });
    this.bridge.emit('score', { args: [i(this.score)], params: { score: Math.min(1, this.score / 100) } });

    const plus = document.createElement('div');
    plus.className = 'plus' + (pts >= 5 ? ' big' : '');
    plus.textContent = `+${pts}`;
    plus.style.left = it.x + 'px'; plus.style.top = (it.y - it.size * 0.55) + 'px';
    this.pf.appendChild(plus);
    setTimeout(() => plus.remove(), 1000);

    setTimeout(() => {
      it.el.classList.add('popped');
      this.droplets(it.x, it.y, it.size);
      setTimeout(() => { it.state = 'gone'; }, 320);
    }, 900);
  }

  droplets(x, y, size) {
    for (let k = 0; k < 10; k++) {
      const d = document.createElement('div');
      d.className = 'drop';
      const a = (k / 10) * Math.PI * 2 + Math.random() * 0.4;
      const r0 = size * 0.5, r1 = size * (0.85 + Math.random() * 0.5);
      const sz = 10 + Math.random() * 18;
      d.style.width = d.style.height = sz + 'px';
      d.style.left = x + 'px'; d.style.top = y + 'px';
      this.pf.appendChild(d);
      d.animate([
        { transform: `translate(${Math.cos(a) * r0 - sz / 2}px, ${Math.sin(a) * r0 - sz / 2}px) scale(1)`, opacity: 1 },
        { transform: `translate(${Math.cos(a) * r1 - sz / 2}px, ${Math.sin(a) * r1 - sz / 2 - 30}px) scale(.3)`, opacity: 0 },
      ], { duration: 520, easing: 'cubic-bezier(.2,.8,.4,1)' }).onfinish = () => d.remove();
    }
  }

  bumpScore() {
    this.scoreEl.textContent = this.score;
    this.scoreEl.classList.remove('bump'); void this.scoreEl.offsetWidth; this.scoreEl.classList.add('bump');
  }

  updateHud(force) {
    const left = Math.max(0, Math.ceil(this.duration - this.elapsed));
    if (left !== this.lastSecond || force) {
      this.lastSecond = left;
      this.timerEl.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
      this.timerPill.classList.toggle('hurry', left <= 10 && left > 0);
      this.bridge.emit('timer', { args: [i(left)], params: { seconds: left / this.duration } });
    }
    if (force) this.scoreEl.textContent = this.score;
  }

  timeUp() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.timerEl.textContent = '00:00';
    this.timerPill.classList.remove('hurry');
    this.bridge.emit('time_up', { args: [i(this.score)] });
    // pop everything still on screen
    for (const it of this.items) if (it.state === 'live') { it.el.classList.add('popped'); }
    this.onTimeUp(this.score);
  }
}
