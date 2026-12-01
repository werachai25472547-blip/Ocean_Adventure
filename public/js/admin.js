// Admin page: /admin?key=XXXX  — OSC / MIDI mapping, game options, tests, live log of all screens
import { loadConfig, ADMIN_KEY_LS } from './config.js';
import { Bridge } from './bridge.js';
import { Settings } from './settings.js';

const params = new URLSearchParams(location.search);
let key = params.get('key') || localStorage.getItem(ADMIN_KEY_LS) || '';

async function check(k) {
  if (!k) return false;
  try { return (await fetch('/api/admin/check?key=' + encodeURIComponent(k), { cache: 'no-store' })).ok; } catch (e) { return false; }
}

async function start() {
  localStorage.setItem(ADMIN_KEY_LS, key);
  history.replaceState(null, '', '/admin');          // hide the key from the address bar
  const config = await loadConfig();
  const bridge = new Bridge(config, { role: 'admin', key });
  const settings = new Settings({ root: document.getElementById('settings'), bridge, config, page: true });
  settings.toggle(true);
  // another admin (or this one) saved → refresh view unless the user is typing
  bridge.addEventListener('config', () => {
    if (!document.activeElement || !document.activeElement.closest('#settings input, #settings select')) settings.renderBody();
  });
  window.ADMIN = { config, bridge, settings };
}

if (await check(key)) start();
else {
  const login = document.getElementById('login');
  login.hidden = false;
  if (key) document.getElementById('bad').textContent = 'That key is not valid.';
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const k = document.getElementById('key').value.trim();
    if (await check(k)) { key = k; login.hidden = true; start(); }
    else document.getElementById('bad').textContent = 'That key is not valid.';
  });
}
