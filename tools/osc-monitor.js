// Tiny OSC monitor for testing: node tools/osc-monitor.js [port]
'use strict';
const dgram = require('dgram');
const { decode } = require('../lib/osc');
const port = Number(process.argv[2] || 9000);
const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
sock.on('message', (buf, r) => {
  for (const m of decode(buf)) {
    const t = new Date().toISOString().slice(11, 23);
    console.log(`${t}  ${m.address}  ${m.args.map((a) => JSON.stringify(a)).join(' ')}`);
  }
});
sock.bind(port, () => console.log(`Listening for OSC on udp ${port} …`));
