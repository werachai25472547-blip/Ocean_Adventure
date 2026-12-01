// Fish rendering: colour tinting + building the fish element (body, emote, name tag)
import { CHARACTERS, COLORS, EMOTES } from './data.js';

const imgCache = new Map();
const tintCache = new Map();

export function loadImage(src) {
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
  imgCache.set(src, p);
  return p;
}

export const charById = (id) => CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
export const colorById = (id) => COLORS.find((c) => c.id === id) || null;
export const emoteById = (id) => EMOTES.find((e) => e.id === id) || null;

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Recolour a fish while keeping its shading:
// the median brightness of the fish maps to the exact target colour,
// darker pixels go towards black, lighter ones towards white.
export async function tintedSrc(charId, colorId) {
  const ch = charById(charId);
  const col = colorById(colorId);
  if (!col) return ch.src;
  const key = `${ch.id}:${col.id}`;
  if (tintCache.has(key)) return tintCache.get(key);
  const p = (async () => {
    const img = await loadImage(ch.src);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    // histogram of luminance for opaque pixels
    const hist = new Uint32Array(256); let count = 0;
    for (let k = 0; k < d.length; k += 4) {
      if (d[k + 3] < 200) continue;
      hist[Math.round(0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2])]++; count++;
    }
    let acc = 0, med = 128;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= count / 2) { med = Math.max(30, Math.min(225, v)); break; } }
    const [tr, tg, tb] = hexToRgb(col.hex);
    for (let k = 0; k < d.length; k += 4) {
      if (d[k + 3] === 0) continue;
      const r = d[k], gg = d[k + 1], b = d[k + 2];
      const L = 0.299 * r + 0.587 * gg + 0.114 * b;
      let nr, ng, nb;
      if (L <= med) { const t = L / med; nr = tr * t; ng = tg * t; nb = tb * t; }
      else { const t = (L - med) / (255 - med); nr = tr + (255 - tr) * t; ng = tg + (255 - tg) * t; nb = tb + (255 - tb) * t; }
      // keep a little of the original for texture (eyes, highlights)
      const keep = 0.12;
      d[k] = nr * (1 - keep) + r * keep;
      d[k + 1] = ng * (1 - keep) + gg * keep;
      d[k + 2] = nb * (1 - keep) + b * keep;
    }
    g.putImageData(data, 0, 0);
    return c.toDataURL('image/png');
  })();
  tintCache.set(key, p);
  return p;
}

export function preloadAll() {
  CHARACTERS.forEach((c) => loadImage(c.src));
  EMOTES.forEach((e) => loadImage(e.src));
}

// Build a fish element. look = { char, color, emote, emoteOffset:{x,y}, name }
// The fish art faces left; `.face-right` flips it so it looks to the right.
export function createFish(look, opts = {}) {
  const el = document.createElement('div');
  el.className = 'fish' + (opts.className ? ' ' + opts.className : '');
  el.style.width = (opts.width || 400) + 'px';
  el.innerHTML = `
    <div class="fish-name"></div>
    <div class="fish-body face-right">
      <img class="fish-img" alt="" draggable="false">
      <img class="fish-emote" alt="" draggable="false">
    </div>`;
  updateFish(el, look);
  return el;
}

export async function updateFish(el, look) {
  const ch = charById(look.char);
  const img = el.querySelector('.fish-img');
  const body = el.querySelector('.fish-body');
  const nameEl = el.querySelector('.fish-name');
  nameEl.textContent = look.name || '';
  nameEl.style.display = look.name ? '' : 'none';
  // reserve correct aspect ratio before the image loads
  const base = await loadImage(ch.src);
  body.style.aspectRatio = `${base.naturalWidth} / ${base.naturalHeight}`;
  el.dataset.ar = base.naturalWidth / base.naturalHeight;
  const src = await tintedSrc(ch.id, look.color);
  if (img.getAttribute('src') !== src) img.src = src;
  placeEmote(el, look);
}

export function placeEmote(el, look) {
  const ch = charById(look.char);
  const em = emoteById(look.emote);
  const e = el.querySelector('.fish-emote');
  const nameEl = el.querySelector('.fish-name');
  nameEl.style.bottom = '';
  if (!em) { e.style.display = 'none'; e.removeAttribute('src'); return; }
  const a = ch[em.type];
  const off = look.emoteOffset || { x: 0, y: 0 };
  e.style.display = 'block';
  if (e.getAttribute('src') !== em.src) e.src = em.src;
  e.style.left = ((a[0] + off.x) * 100) + '%';
  e.style.top = ((a[1] + off.y) * 100) + '%';
  e.style.width = (a[2] * em.scale * 100) + '%';
  e.style.transform = `translate(-50%, ${em.type === 'hat' ? '-88%' : '-50%'}) rotate(${a[3]}deg)`;
  // lift the name tag above a hat so they don't overlap
  if (em.type === 'hat') {
    const imgAr = Number(el.dataset.ar) || 1.2;              // width / height of fish art
    const hatTop = a[1] + off.y - 0.88 * a[2] * em.scale * (em.ar || 0.8) * imgAr;
    if (hatTop < 0.06) nameEl.style.bottom = `${(1 - hatTop + 0.01) * 100}%`;
  }
}
