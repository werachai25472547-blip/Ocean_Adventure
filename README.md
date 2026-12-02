# Ocean Adventure · BEAM

เกม Interactive ตาม PDF (BEAM-3) — HTML5 + CSS + JavaScript (frontend) + Node.js (server)
ส่ง **OSC** (กำหนด path เองได้) และ **MIDI** (เพิ่ม map ของ note / CC ได้) ทุก event ในเกม

## วิธีรัน

```bash
npm install        # ws (+ easymidi แบบ optional สำหรับ MIDI ผ่าน Node)
npm start          # http://localhost:8080
```

เปิดด้วย Chrome / Edge (แนะนำ fullscreen: F11) · หน้าจอออกแบบที่ 1920×1080 และ scale อัตโนมัติทุกขนาดจอ

- เปลี่ยน port เว็บ: `PORT=3000 npm start`

## หน้าแอดมิน (Admin)

ตอน `npm start` terminal จะพิมพ์ลิงก์แอดมินให้ เช่น

```
  Game:    http://localhost:8080
  Admin:   http://localhost:8080/admin?key=Xy3k9_aB2qLm
```

- **key** สุ่มให้ครั้งแรกแล้วเก็บไว้ในไฟล์ `.admin-key` (ลิงก์เดิมใช้ได้ตลอด) · ตั้งเองได้ด้วย `ADMIN_KEY=รหัสของคุณ npm start`
- เปิดผ่าน tunnel / public link: `https://<ลิงก์ของคุณ>/admin?key=...` — **อย่าแชร์ลิงก์นี้**
- หน้าเกมของผู้เล่นไม่มีปุ่มตั้งค่าแล้ว และ server ไม่ยอมให้บันทึกค่าถ้าไม่มี key
- เปิด /admin แล้วจะจำ key ไว้ในเครื่องนั้น และลบ key ออกจากแถบที่อยู่ให้อัตโนมัติ

แท็บในหน้าแอดมิน: **Connection** · **OSC Routes** · **MIDI Map** · **Test OSC / MIDI** · **Game & Screens** (สั่งทุกจอ reset / pause / reload / กระโดดไปหน้าใดก็ได้) · **Live Log** (เห็น OSC/MIDI ที่ทุกจอส่งออก)
ทุกครั้งที่กดบันทึก ค่าใหม่จะถูกส่งไปทุกจอเกมทันที ไม่ต้อง reload

## ทดสอบ OSC / MIDI

ในหน้าแอดมิน → **Test OSC / MIDI**
1. **OSC self-test** — server เข้ารหัสทุก route ส่งหาตัวเองแล้วถอดกลับมาเทียบ (✓/✗ ทีละ path)
2. **ส่งไปปลายทางจริง** — `/beam/test 1` หรือส่งทุก route 1 รอบ ดูใน TouchDesigner (OSC In DAT) หรือ `npm run osc-monitor`
3. **MIDI** — ทดสอบ Node MIDI (server), Web MIDI (เบราว์เซอร์นี้) หรือเล่นทุก mapping ตามลำดับ · เปิด MIDI Monitor (macOS) / MIDI-OX (Windows) / DAW เพื่อดูโน้ต

## Flow (ตาม PDF หน้า 1–10, ตัดหน้าสุดท้ายออก)

| # | หน้าจอ | การทำงาน |
|---|---|---|
| 1 | Title | กด **Start** |
| 2 | Select Character | เลือกปลา 6 ตัว (จากไฟล์ PNG ที่ส่งมา) → **Confirm** |
| 3 | Customize · สี | เลือก 8 สีตาม PDF (มีปุ่ม Original colours) → **Confirm** |
| 4 | Customize · Emoticon | มงกุฎ, หมวกกะลาสี, แว่นดำ, โบว์, ดาว, ดอกไม้ — ลากบนตัวปลาเพื่อปรับตำแหน่ง |
| 5 | Name Your Fish | พิมพ์ชื่อ (มีคีย์บอร์ดบนจอสำหรับ touch screen) → **Confirm** |
| 6 | Ready? | กด **Start** |
| 7 | Game 45 วินาที | ปุ่ม Pause (circled-play), Score, Timer · ชน **10_0.png (ตาข่าย) = +3**, **Wheel.png (ยาง) = +5** → ของถูกห่อในฟองแล้วแตกหายไป |
| 8 | Ocean Clear! | คะแนนด้านบน + เวลา 00:00 มุมขวาบน (ไปหน้าถัดไปอัตโนมัติ หรือแตะ) |
| 9 | Finish | คะแนนนับขึ้น (count-up) → กด **Release!** |
| 10 | Release | กดค้างแล้วลากปลาจากซ้ายไปขวาเพื่อปล่อยลงทะเล → Bye-bye → กลับหน้า Title |

ควบคุมปลาในเกม: เมาส์ / นิ้ว (ปลาว่ายตามจุดที่แตะ) หรือปุ่มลูกศร / WASD · <kbd>P</kbd> หรือ <kbd>Esc</kbd> = Pause

## OSC

ตั้งค่าในหน้าแอดมิน → **Connection** (targets หลายปลายทางได้ เช่น `127.0.0.1:9000, 192.168.1.20:7000`)
และ **OSC Routes** — ทุกแถวแก้ path ได้, เพิ่ม/ลบแถวได้, กรองด้วย Match ได้, ปุ่ม ▶ ส่งทดสอบ

Path รองรับ placeholder: `{value}` `{name}` `{character}` `{color}` `{emote}` `{score}`
เช่น `/fish/{character}/hit/{value}` → `/fish/koi/hit/wheel`

| Event | Default path | Args |
|---|---|---|
| screen | `/beam/screen` | s screen |
| ui_start / ui_back | `/beam/ui/start` · `/beam/ui/back` | – · s fromScreen |
| character / character_confirm | `/beam/character` · `/beam/character/confirm` | s id, i index · s id |
| color / color_confirm | `/beam/color` · `/beam/color/confirm` | s id, s hex, i index · s id, s hex |
| emote / emote_confirm | `/beam/emote` · `/beam/emote/confirm` | s id |
| name_typing / name_confirm | `/beam/name/typing` · `/beam/name` | s text · s name |
| game_start | `/beam/game/start` | s name, s character, s color, s emote |
| item_spawn | `/beam/item/spawn` | s type, f y |
| **hit** | `/beam/hit` | s type (net/wheel), i points, i score |
| score | `/beam/score` | i score |
| timer | `/beam/timer` | i secondsLeft (ทุก 1 วินาที) |
| pause | `/beam/game/pause` | i 1/0 |
| fish_pos (stream) | `/beam/fish/pos` | f x, f y (0..1) |
| time_up / stage_clear / finish | `/beam/game/timeup` · `/beam/clear` · `/beam/finish` | i score |
| release_open / release_grab | `/beam/release/open` · `/beam/release/grab` | – |
| release_drag (stream) | `/beam/release/progress` | f 0..1 |
| release_done | `/beam/release/done` | s name, s character, s color, s emote, i score |
| reset | `/beam/reset` | – |

Event แบบ stream ส่งไม่เกิน *Stream rate* Hz (ค่าเริ่มต้น 30)

**OSC Input (รีโมท)**: ใส่ port ในหน้าแอดมิน แล้วส่ง `/beam/control/goto <screen>`, `/beam/control/reset`, `/beam/control/pause`

## MIDI

หน้าแอดมิน → **MIDI Map** — กด **+ Add MIDI mapping** เพื่อเพิ่มแถว

- **Note**: event → note (รับเลขหรือชื่อโน้ต เช่น `60` หรือ `C4`), velocity, channel 1–16, duration (ms)
  ใช้ **Match** แยกโน้ตตามค่า เช่น `hit` + `net` → C4, `hit` + `wheel` → E4, หรือปลาแต่ละตัว → คนละโน้ต
- **CC**: ค่า stream (`x`, `y`, `progress`, `seconds`, `score`) → CC 0–127

Engine:
- **Node (this server or venue relay)** (ค่าเริ่มต้น) — ส่งจากเครื่องที่รัน server หรือจาก relay ที่เครื่อง venue (ดูหัวข้อ Render) · บน macOS/Linux มี virtual port ชื่อ "BEAM Ocean" ให้เลย
- **Web MIDI** — ส่งจากเบราว์เซอร์ของจอเกมเอง (Chrome/Edge) ใช้ได้เฉพาะจอเกมที่อยู่เครื่องเดียวกับซอฟต์แวร์เสียง
- macOS: เปิด *IAC Driver* ใน Audio MIDI Setup · Windows: ใช้ *loopMIDI* เพื่อสร้าง virtual port

การตั้งค่าทั้งหมดบันทึกลง `config.json` ฝั่ง server · Export / Import JSON ได้
ปลายทาง OSC และพอร์ต MIDI ใช้ค่าจาก server เท่านั้น (ผู้เล่นเปลี่ยนไม่ได้)

## โครงสร้างไฟล์

```
server.js            HTTP static + WebSocket bridge + OSC (UDP) + MIDI (easymidi, optional)
lib/osc.js           OSC encoder/decoder (ไม่มี dependency)
tools/osc-monitor.js ตัวทดสอบรับ OSC
public/
  index.html         ทุกหน้าจอ
  css/style.css      UI เกม · css/settings.css หน้า Settings
  js/app.js          flow หน้าจอ 1–10
  js/game.js         gameplay (45s, ชน/ฟอง/คะแนน)
  js/fish.js         ย้อมสีปลา + emoticon + ชื่อ
  js/bridge.js       ส่ง OSC / MIDI ตาม mapping
  js/config.js       รายการ event + ค่าเริ่มต้น mapping
  admin.html         หน้าแอดมิน (/admin?key=...)
  js/admin.js        login + เปิดหน้าตั้งค่า
  js/settings.js     OSC routes / MIDI map / test / game & screens / live log
  js/data.js         ปลา, 8 สี, emoticon, ไอเทม (แก้ตำแหน่ง emoticon ต่อปลาได้ที่นี่)
  assets/            ภาพจาก PDF (พื้นหลัง, ปะการัง, ไอคอน) + PNG ที่ตัดพื้นขาวแล้ว
```

ปรับเวลาเกม / คะแนน / ความเร็ว / idle reset / คีย์บอร์ดบนจอ ได้ในหน้าแอดมิน → **Game & Screens**


## หน้า Mapping: ปลาที่ปล่อยแล้วว่ายพร้อมชื่อและแต้ม

`/mapping` = พื้นหลังโปรเจกชัน (`public/assets/mapping/background.jpg`, 1920×1080 มี QR "Scan to play" อยู่แล้ว) + ปลาทุกตัวที่ผู้เล่นกด Release

- ผู้เล่นลากปล่อยปลาในเกม → ปลาตัวนั้นว่ายเข้ามาทางซ้ายพร้อม **NEW!** ชื่อ และ **⭐ แต้ม** (เรืองแสงสีทอง 6 วินาที)
- ปลาว่ายเฉพาะในน้ำ ไม่ทับกรอบ QR และพื้นทราย · ชื่อทุกตัวอยู่ชั้นบนสุด ไม่โดนปลาตัวอื่นบัง
- โชว์ปลาใหม่ล่าสุดไม่เกิน 20 ตัว (ปรับได้) · reload หน้าแล้วปลายังอยู่ (server จำไว้)
- เปลี่ยนพื้นหลัง: วางไฟล์ใหม่ทับ `public/assets/mapping/background.jpg` (ขนาด 1920×1080) แล้ว push · ถ้าตำแหน่ง QR เปลี่ยน ให้แก้ตัวเลข `QR_X`, `QR_Y` ใน `public/js/mapping.js`

| ลิงก์ | ใช้ตอนไหน |
|---|---|
| `/mapping` | เปิดเต็มจอบนเครื่องที่ต่อโปรเจกเตอร์ (Chrome → F11) |
| `/mapping?bg=0` | พื้นหลังโปร่งใส เฉพาะปลา สำหรับซ้อนใน TouchDesigner |
| `/mapping?fit=cover` | ขยายเต็มจอแบบครอป (ถ้าจอไม่ใช่ 16:9) |
| `/mapping?debug=1` | แสดงสถานะการเชื่อมต่อ |

**TouchDesigner:** Web Render TOP → Address = `https://<ชื่อแอป>.onrender.com/mapping` · Resolution 1920×1080 → ต่อเข้า Kantan Mapper / Stoner ได้เลย

**หน้าแอดมิน → Game & Screens → Mapping page:** จำนวนปลาที่ปล่อย, จำนวนปลาบนจอ, ขนาด, ความเร็ว, เปิด/ปิดแต้ม, ปุ่ม **+ Add a test fish** (ไว้ซ้อมแมพปิ้ง) และ **Clear the ocean** (ล้างก่อนเริ่มงาน)

> บน Render แพลน Free รายชื่อปลา (`fish.json`) จะหายเมื่อเซอร์วิส restart / หลับ — ถ้าต้องเก็บตลอดงาน ใช้ Starter + disk (`CONFIG_DIR=/var/data`)

---

# Deploy บน Render (เก็บโค้ดใน GitHub)

## ภาพรวม: ทำไมต้องมี "relay"

```
มือถือ / จอเกม ──► Render (เว็บเกม + แอดมิน) ──wss──► relay (เครื่อง venue) ──OSC/MIDI──► TouchDesigner / DAW
```

Render อยู่บน cloud ส่วน TouchDesigner อยู่ในเครื่องที่ venue (หลัง router) → OSC (UDP) จาก cloud **ส่งตรงเข้าเครื่องเราไม่ได้**
จึงมี `tools/relay.js` รันที่เครื่อง venue: ต่อออกไปหา Render (เหมือนเปิดเว็บ) แล้วรับ event มาส่งเป็น OSC / MIDI ภายในเครื่อง

## ขั้นที่ 1 · เอาโค้ดขึ้น GitHub

ใน zip มี git repo พร้อม commit แรกแล้ว

1. ที่ github.com → **New repository** → ตั้งชื่อ เช่น `beam-ocean` → **ไม่ต้อง**ติ๊ก README / .gitignore → Create
2. ในโฟลเดอร์ `beam-ocean`:
   ```bash
   git remote add origin https://github.com/<ชื่อคุณ>/beam-ocean.git
   git push -u origin main
   ```
   (หรือใช้ GitHub Desktop → *Add existing repository* → Publish)

`.gitignore` กันไฟล์ลับไว้แล้ว: `config.json`, `.admin-key`, `node_modules/`

## ขั้นที่ 2 · สร้างเซอร์วิสบน Render

1. render.com → **New → Blueprint** → เชื่อม GitHub → เลือก repo `beam-ocean`
2. Render อ่าน `render.yaml` และถาม **ADMIN_KEY** → ตั้งรหัสแอดมินเอง (ยาวๆ เดาไม่ได้)
3. **Apply** → รอ build เสร็จ → ได้ลิงก์ เช่น `https://beam-ocean.onrender.com`
   - ผู้เล่น: `https://beam-ocean.onrender.com`
   - แอดมิน: `https://beam-ocean.onrender.com/admin?key=<ADMIN_KEY>`
   - ตรวจสุขภาพ: `/healthz`

ค่าใน `render.yaml`: build `npm ci --omit=optional` · start `node server.js` · `DIRECT_OUTPUT=0` (cloud ไม่ส่ง OSC/MIDI เอง ให้ relay ส่ง)

## ขั้นที่ 3 · รัน relay ที่เครื่อง TouchDesigner

ติดตั้ง Node.js (20 ขึ้นไป) แล้ว:
```bash
git clone https://github.com/<ชื่อคุณ>/beam-ocean.git
cd beam-ocean
npm install
npm run relay -- --server https://beam-ocean.onrender.com --key <ADMIN_KEY> --in 9100
```
- เห็น `Connected ✓` = พร้อม · หน้าแอดมินจะขึ้น `relay: <ชื่อเครื่อง>`
- OSC ไปที่ปลายทางในหน้าแอดมิน (เช่น `127.0.0.1:9000` = เครื่อง relay เอง) → TouchDesigner: OSC In DAT port 9000
- MIDI ไปที่พอร์ตที่เลือกในแอดมิน (ไม่เลือก = virtual port "BEAM Ocean" บน macOS/Linux; Windows ใช้ loopMIDI)
- `--in 9100` (ไม่บังคับ): TD ส่ง `/beam/control/reset` ฯลฯ มาที่ 9100 เพื่อสั่งเกม
- ทางเลือกอื่น: `--osc 127.0.0.1:9000,127.0.0.1:7000` `--midi "IAC Driver Bus 1"` `--name venue-pc`
- relay ต่อใหม่อัตโนมัติถ้า Render restart / เน็ตหลุด
- ทดสอบ: แอดมิน → **Test OSC / MIDI** → **Test through relay**

## ขั้นที่ 4 · เก็บค่าที่ตั้งในแอดมินให้ถาวร

Render ลบไฟล์ในเครื่องทุกครั้งที่ deploy / restart / หลับ (แพลน Free ต่อ disk ไม่ได้) ค่าที่ตั้งในแอดมินจึงหายได้ เลือกวิธีใดวิธีหนึ่ง:

- **ฟรี:** ตั้งค่าให้เสร็จ → แอดมิน → **Export JSON** → เปลี่ยนชื่อเป็น `config.default.json` วางที่โฟลเดอร์หลักของ repo → `git add config.default.json && git commit -m "settings" && git push` → Render deploy ใหม่และใช้ค่านี้ทุกครั้งที่เริ่ม
- **เสียเงิน (Starter):** เปลี่ยน `plan: starter` แล้วเปิดส่วน `disk:` และ `CONFIG_DIR=/var/data` ใน `render.yaml` → ค่าที่แก้ในแอดมินอยู่ถาวร

## ข้อควรรู้เรื่องแพลน Free

- ไม่มี traffic 15 นาที → เซอร์วิสหลับ เปิดครั้งแรกรอ ~1 นาที · **ระหว่างที่ relay เปิดอยู่ จะส่ง heartbeat ทุก 60 วินาที ช่วยไม่ให้หลับ**
- Render อาจ restart แพลน Free ได้ทุกเมื่อ → ใช้ `config.default.json` (ขั้นที่ 4)
- งานอีเวนต์จริง แนะนำ **Starter** (ไม่หลับ + ต่อ disk ได้)

## อัปเดตโค้ด

แก้ไฟล์ → `git commit -am "..."` → `git push` → Render deploy ให้อัตโนมัติ (`autoDeploy: true`)

## ตัวแปรสภาพแวดล้อม (Environment)

| ตัวแปร | ความหมาย |
|---|---|
| `ADMIN_KEY` | รหัสแอดมิน (ใช้กับ /admin และ relay) |
| `DIRECT_OUTPUT` | `0` = ไม่ส่ง OSC/MIDI จาก server เอง (cloud) · ค่าอื่น/ไม่ตั้ง = ส่งเอง (ติดตั้งในเครื่อง) |
| `CONFIG_DIR` | โฟลเดอร์เก็บ `config.json` (เช่น disk ของ Render `/var/data`) |
| `PORT` | Render ตั้งให้เอง |
