(() => {
  const LEFT_PINS = [
    { id: "3V3", label: "3V3" },
    { id: "RST", label: "RST" },
    { id: "4", label: "IO4" },
    { id: "5", label: "IO5" },
    { id: "6", label: "IO6" },
    { id: "7", label: "IO7" },
    { id: "15", label: "IO15" },
    { id: "16", label: "IO16" },
    { id: "17", label: "IO17" },
    { id: "18", label: "IO18" },
    { id: "8", label: "IO8" },
    { id: "3", label: "IO3" },
    { id: "46", label: "IO46" },
    { id: "9", label: "IO9" },
    { id: "10", label: "IO10" },
    { id: "11", label: "IO11" },
    { id: "12", label: "IO12" },
    { id: "13", label: "IO13" },
    { id: "14", label: "IO14" },
    { id: "5V", label: "5V" },
    { id: "GNDL", label: "GND" },
  ];

  const RIGHT_PINS = [
    { id: "GNDR", label: "GND" },
    { id: "TX", label: "TX" },
    { id: "RX", label: "RX" },
    { id: "1", label: "IO1" },
    { id: "2", label: "IO2" },
    { id: "42", label: "IO42" },
    { id: "41", label: "IO41" },
    { id: "40", label: "IO40" },
    { id: "39", label: "IO39" },
    { id: "38", label: "IO38" },
    { id: "37", label: "IO37" },
    { id: "36", label: "IO36" },
    { id: "35", label: "IO35" },
    { id: "0", label: "IO0" },
    { id: "45", label: "IO45" },
    { id: "48", label: "IO48" },
    { id: "47", label: "IO47" },
    { id: "21", label: "IO21" },
    { id: "20", label: "IO20" },
    { id: "19", label: "IO19" },
    { id: "GNDB", label: "GND" },
  ];

  const TARGETS = [
    {
      id: "keyboard",
      name: "USB HID keyboard",
      peripheral: "Native USB",
      pins: ["19", "20"],
      pinNotes: { 19: "D−", 20: "D+" },
      host: "A computer enumerates a HID keyboard and receives key reports.",
      use: "Macro pads, accessibility keys, lab fixtures that type.",
      explain:
        "The ESP32-S3 USB OTG controller speaks USB device mode. Firmware fills HID reports; the host never needs a custom driver.",
    },
    {
      id: "mouse",
      name: "USB HID mouse / pad",
      peripheral: "Native USB",
      pins: ["19", "20"],
      pinNotes: { 19: "D−", 20: "D+" },
      host: "The OS sees a pointer device: relative X/Y, buttons, and a wheel.",
      use: "Jigs, kiosk pointers, simple game controllers.",
      explain:
        "Same native USB block as the keyboard. Only the HID report descriptor changes, so the host loads a mouse or gamepad driver.",
    },
    {
      id: "cdc",
      name: "USB serial (CDC)",
      peripheral: "Native USB",
      pins: ["19", "20"],
      pinNotes: { 19: "D−", 20: "D+" },
      host: "A COM / ttyACM port appears. Bytes flow both ways as a console.",
      use: "Debug logs, AT-style benches, flashing helpers.",
      explain:
        "USB CDC is still native USB on GPIO19/20. The host binds a serial driver instead of HID.",
    },
    {
      id: "uart",
      name: "UART console",
      peripheral: "UART",
      pins: ["TX", "RX"],
      pinNotes: { TX: "TX0", RX: "RX0" },
      host: "A USB-UART adapter or another MCU sees 3.3 V serial on TX/RX.",
      use: "Board-to-board logs when native USB is busy or unavailable.",
      explain:
        "UART0 is the classic serial block. GPIO43/44 (silkscreen TX/RX) shift bytes at a chosen baud; a separate adapter turns that into USB.",
    },
    {
      id: "i2c",
      name: "I2C temperature",
      peripheral: "I2C",
      pins: ["8", "9", "GNDL", "3V3"],
      pinNotes: { 8: "SDA", 9: "SCL" },
      host: "A controller reads registers at address 0x48 and gets a fake °C.",
      use: "Bring-up without the real sensor, classroom bus traces.",
      explain:
        "The I2C peripheral can run as a slave. The ESP32-S3 ACKs its address and returns register bytes the master asked for.",
    },
    {
      id: "spi",
      name: "SPI display",
      peripheral: "SPI",
      pins: ["10", "11", "12", "13"],
      pinNotes: { 10: "CS", 11: "MOSI", 12: "SCK", 13: "DC" },
      host: "A display controller (or logic analyzer) sees command/data frames.",
      use: "Panel bring-up, pixel pipelines, teaching SPI modes.",
      explain:
        "SPI master hardware clocks MOSI/SCK and toggles CS. DC tells a display whether the next byte is a command or pixel data.",
    },
    {
      id: "ir",
      name: "IR remote",
      peripheral: "RMT",
      pins: ["4"],
      pinNotes: { 4: "IR LED" },
      host: "A TV or IR receiver sees timed mark/space bursts, not USB.",
      use: "Universal remotes, IR blasters, protocol teaching.",
      explain:
        "RMT (remote control) plays precise pulse trains. A 38 kHz carrier is gated on GPIO4; the receiver only cares about the envelope.",
    },
  ];

  const state = {
    targetId: "keyboard",
    typed: "hello bench",
    keys: [],
    mouse: { x: 80, y: 70, trail: [{ x: 80, y: 70 }], buttons: 0, wheel: 0 },
    serial: ["[sim] CDC port ready", "[sim] type help"],
    uart: ["[sim] UART0 115200 8N1", "[sim] waiting for host bytes"],
    tempC: 23.4,
    i2cLog: [],
    spiLog: [],
    pixels: Array.from({ length: 48 }, () => "#16324a"),
    irLog: [],
    irWave: [],
  };

  const els = {
    board: document.getElementById("board-wrap"),
    caption: document.getElementById("board-caption"),
    legend: document.getElementById("pin-legend"),
    targets: document.getElementById("targets"),
    explain: document.getElementById("explain"),
    controls: document.getElementById("controls"),
    hostSees: document.getElementById("host-sees"),
    host: document.getElementById("host-view"),
    compare: document.getElementById("compare-body"),
  };

  function target() {
    return TARGETS.find((t) => t.id === state.targetId);
  }

  function pinY(index, count) {
    const top = 78;
    const bottom = 430;
    return top + ((bottom - top) * index) / (count - 1);
  }

  function drawBoard() {
    const t = target();
    const active = new Set(t.pins);
    const notes = t.pinNotes || {};

    const pinMarkup = (pins, side) =>
      pins
        .map((pin, i) => {
          const y = pinY(i, pins.length);
          const xDot = side === "left" ? 28 : 332;
          const xLabel = side === "left" ? 40 : 320;
          const anchor = side === "left" ? "start" : "end";
          const note = notes[pin.id] ? ` ${notes[pin.id]}` : "";
          const cls = active.has(pin.id) ? "pin active" : "pin";
          return `<g class="${cls}" data-pin="${pin.id}">
            <circle class="pin-dot" cx="${xDot}" cy="${y}" r="4.2" />
            <text class="pin-label" x="${xLabel}" y="${y + 3}" text-anchor="${anchor}">${pin.label}${note}</text>
          </g>`;
        })
        .join("");

    const tagLabel =
      t.peripheral === "Native USB"
        ? "USB D±"
        : t.id === "uart"
          ? "UART0"
          : t.id === "i2c"
            ? "I2C"
            : t.id === "spi"
              ? "SPI"
              : "RMT";
    const tags = [
      `<rect x="132" y="154" width="96" height="18" rx="4" fill="#7dffb3"/><text class="iface-tag" x="180" y="167" text-anchor="middle">${tagLabel}</text>`,
    ];

    els.board.innerHTML = `
      <svg viewBox="0 0 360 460" role="img" aria-label="Drawn ESP32-S3 development board">
        <rect x="8" y="8" width="344" height="444" rx="16" fill="#1a5c32" stroke="#0e3a1e" stroke-width="3"/>
        <rect x="18" y="18" width="324" height="424" rx="12" fill="#176b38"/>
        <rect x="150" y="8" width="60" height="22" rx="4" fill="#c0c6c8" stroke="#8b9294"/>
        <rect x="162" y="12" width="36" height="10" rx="2" fill="#2a2e30"/>
        <rect x="118" y="86" width="124" height="150" rx="8" fill="#cfd5d8" stroke="#8e9699"/>
        <rect x="128" y="98" width="104" height="126" rx="4" fill="#b7bec2"/>
        <text x="180" y="122" text-anchor="middle" fill="#2b3336" font-size="13" font-family="IBM Plex Sans, sans-serif" font-weight="700">ESP32-S3</text>
        <text x="180" y="140" text-anchor="middle" fill="#3d474b" font-size="10" font-family="IBM Plex Sans, sans-serif">WROOM-1</text>
        <circle cx="180" cy="206" r="7" fill="#dfe6ea" stroke="#8e9699"/>
        <rect x="78" y="300" width="28" height="16" rx="3" fill="#2b2f31"/>
        <text x="92" y="311" text-anchor="middle" fill="#d7ddd8" font-size="8">RST</text>
        <rect x="254" y="300" width="28" height="16" rx="3" fill="#2b2f31"/>
        <text x="268" y="311" text-anchor="middle" fill="#d7ddd8" font-size="8">BOOT</text>
        <circle cx="180" cy="268" r="6" fill="#f2d36b" stroke="#8a7020"/>
        <text x="180" y="286" text-anchor="middle" fill="#d7efd4" font-size="9">RGB</text>
        <rect x="70" y="360" width="220" height="54" rx="6" fill="#124826" stroke="#0e3a1e"/>
        <text x="180" y="382" text-anchor="middle" fill="#d7efd4" font-size="11">ESP32-S3 DevKit · drawing</text>
        <text x="180" y="400" text-anchor="middle" fill="#b7d8b4" font-size="10">${t.peripheral} · ${t.name}</text>
        ${pinMarkup(LEFT_PINS, "left")}
        ${pinMarkup(RIGHT_PINS, "right")}
        ${tags.join("")}
      </svg>`;

    els.caption.textContent = `${t.peripheral} is doing the emulation. Highlighted pins are the ones this sketch uses.`;
    els.legend.innerHTML = t.pins
      .map((id) => {
        const pin = [...LEFT_PINS, ...RIGHT_PINS].find((p) => p.id === id);
        const note = notes[id] ? ` · ${notes[id]}` : "";
        return `<li class="active">${pin ? pin.label : id}${note}</li>`;
      })
      .join("");
  }

  function renderTargets() {
    els.targets.innerHTML = TARGETS.map(
      (t) =>
        `<button type="button" role="tab" data-id="${t.id}" aria-selected="${t.id === state.targetId}">${t.name}</button>`
    ).join("");
  }

  function renderExplain() {
    const t = target();
    els.explain.innerHTML = `<h3>${t.name}</h3><p>${t.explain}</p>`;
    els.hostSees.textContent = t.host + " Values below are simulated.";
  }

  function renderCompare() {
    els.compare.innerHTML = TARGETS.map(
      (t) => `<tr data-id="${t.id}" class="${t.id === state.targetId ? "is-active" : ""}">
        <td>${t.name}</td>
        <td>${t.peripheral}</td>
        <td>${t.pins
          .map((id) => {
            const pin = [...LEFT_PINS, ...RIGHT_PINS].find((p) => p.id === id);
            return pin ? pin.label : id;
          })
          .join(", ")}</td>
        <td>${t.use}</td>
      </tr>`
    ).join("");
  }

  function pushLimited(list, item, max = 12) {
    list.push(item);
    while (list.length > max) list.shift();
  }

  function renderKeyboardControls() {
    const letters = "QWERTYUIASDFGHJKZXCVBNM".split("");
    els.controls.innerHTML = `
      <div class="stack">
        <label>Type as the keyboard
          <input id="type-in" type="text" maxlength="48" value="${escapeAttr(state.typed)}" />
        </label>
        <div class="keys">${letters
          .map((ch) => `<button type="button" class="key" data-key="${ch}">${ch}</button>`)
          .join("")}</div>
        <div class="row">
          <button type="button" class="act" data-key=" ">Space</button>
          <button type="button" class="act" data-key="Enter">Enter</button>
          <button type="button" class="act" id="clear-keys">Clear host</button>
        </div>
      </div>`;
    const input = document.getElementById("type-in");
    input.addEventListener("input", () => {
      const next = input.value;
      const added = next.slice(state.typed.length);
      state.typed = next;
      for (const ch of added) sendKey(ch);
      if (next.length < state.keys.join("").length) {
        state.keys = next.split("");
      }
      renderHost();
    });
    els.controls.querySelectorAll("[data-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-key");
        sendKey(key === "Enter" ? "↵" : key);
        if (key !== "Enter") {
          state.typed += key;
          input.value = state.typed;
        }
        renderHost();
      });
    });
    document.getElementById("clear-keys").addEventListener("click", () => {
      state.typed = "";
      state.keys = [];
      input.value = "";
      renderHost();
    });
  }

  function sendKey(ch) {
    pushLimited(state.keys, ch, 40);
  }

  function renderMouseControls() {
    els.controls.innerHTML = `
      <div class="stack">
        <p class="host-sees">Drag the pad to move. Buttons send HID clicks.</p>
        <div class="pad" id="mouse-pad" aria-label="Mouse pad"></div>
        <div class="row">
          <button type="button" class="act" id="btn-left">Left click</button>
          <button type="button" class="act" id="btn-right">Right click</button>
          <button type="button" class="act" id="btn-wheel">Wheel +1</button>
        </div>
        <label>Gamepad hat (same USB HID idea)
          <select id="hat">
            <option value="center">Center</option>
            <option value="up">Up</option>
            <option value="down">Down</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>`;
    const pad = document.getElementById("mouse-pad");
    const move = (ev) => {
      const r = pad.getBoundingClientRect();
      const x = Math.max(0, Math.min(r.width, ev.clientX - r.left));
      const y = Math.max(0, Math.min(r.height, ev.clientY - r.top));
      state.mouse.x = Math.round((x / r.width) * 240);
      state.mouse.y = Math.round((y / r.height) * 140);
      state.mouse.trail.push({ x: state.mouse.x, y: state.mouse.y });
      if (state.mouse.trail.length > 80) state.mouse.trail.shift();
      renderHost();
    };
    pad.addEventListener("pointerdown", (ev) => {
      pad.setPointerCapture(ev.pointerId);
      move(ev);
    });
    pad.addEventListener("pointermove", (ev) => {
      if (ev.buttons) move(ev);
    });
    document.getElementById("btn-left").addEventListener("click", () => {
      state.mouse.buttons = 1;
      renderHost();
    });
    document.getElementById("btn-right").addEventListener("click", () => {
      state.mouse.buttons = 2;
      renderHost();
    });
    document.getElementById("btn-wheel").addEventListener("click", () => {
      state.mouse.wheel += 1;
      renderHost();
    });
    document.getElementById("hat").addEventListener("change", (ev) => {
      const map = { up: [0, -12], down: [0, 12], left: [-12, 0], right: [12, 0], center: [0, 0] };
      const [dx, dy] = map[ev.target.value];
      state.mouse.x = Math.max(0, Math.min(240, state.mouse.x + dx));
      state.mouse.y = Math.max(0, Math.min(140, state.mouse.y + dy));
      state.mouse.trail.push({ x: state.mouse.x, y: state.mouse.y });
      renderHost();
    });
  }

  function renderSerialControls(kind) {
    const bag = kind === "uart" ? state.uart : state.serial;
    els.controls.innerHTML = `
      <div class="stack">
        <label>Send a console line
          <input id="serial-in" type="text" maxlength="60" placeholder="help" />
        </label>
        <div class="row">
          <button type="button" class="act primary" id="serial-send">Send</button>
          <button type="button" class="act" data-cmd="help">help</button>
          <button type="button" class="act" data-cmd="id">id</button>
          <button type="button" class="act" data-cmd="uptime">uptime</button>
        </div>
      </div>`;
    const send = (text) => {
      const cmd = text.trim();
      if (!cmd) return;
      pushLimited(bag, `> ${cmd}`);
      if (cmd === "help") pushLimited(bag, "[sim] commands: help, id, uptime");
      else if (cmd === "id") pushLimited(bag, "[sim] esp32-s3-bench cdc/uart demo");
      else if (cmd === "uptime") pushLimited(bag, `[sim] uptime ${Math.floor(performance.now() / 1000)}s`);
      else pushLimited(bag, `[sim] echo: ${cmd}`);
      renderHost();
    };
    document.getElementById("serial-send").addEventListener("click", () => {
      const input = document.getElementById("serial-in");
      send(input.value);
      input.value = "";
    });
    document.getElementById("serial-in").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        send(ev.target.value);
        ev.target.value = "";
      }
    });
    els.controls.querySelectorAll("[data-cmd]").forEach((btn) => {
      btn.addEventListener("click", () => send(btn.getAttribute("data-cmd")));
    });
  }

  function i2cRead() {
    const raw = Math.round(state.tempC * 16);
    const msb = (raw >> 4) & 0xff;
    const lsb = (raw & 0x0f) << 4;
    state.i2cLog = [
      "START  addr=0x48 W  ACK   (sim)",
      "WRITE  reg=0x00     ACK   temp MSB/LSB",
      "RESTART addr=0x48 R ACK",
      `READ   ${hex(msb)} ${hex(lsb)}  → ${state.tempC.toFixed(2)} °C`,
      "STOP",
    ];
  }

  function renderI2cControls() {
    els.controls.innerHTML = `
      <div class="stack">
        <label>Synthetic die temperature
          <input id="temp" type="range" min="10" max="40" step="0.1" value="${state.tempC}" />
        </label>
        <div class="meter"><span>Sensor model</span><strong id="temp-val">${state.tempC.toFixed(1)} °C</strong></div>
        <button type="button" class="act primary" id="i2c-read">Host: read registers</button>
      </div>`;
    document.getElementById("temp").addEventListener("input", (ev) => {
      state.tempC = Number(ev.target.value);
      document.getElementById("temp-val").textContent = `${state.tempC.toFixed(1)} °C`;
      i2cRead();
      renderHost();
    });
    document.getElementById("i2c-read").addEventListener("click", () => {
      i2cRead();
      renderHost();
    });
  }

  function spiFlush() {
    const painted = state.pixels.filter((c) => c !== "#16324a").length;
    const colors = [...new Set(state.pixels.filter((c) => c !== "#16324a"))];
    state.spiLog = [
      "CS low  (sim)",
      "CMD  0x2A  CASET  DC=0",
      "CMD  0x2B  RASET  DC=0",
      "CMD  0x2C  RAMWR  DC=0",
      `DATA 48 px  painted=${painted}  colors=${colors.join(" ") || "none"}  DC=1`,
      "CS high",
    ];
  }

  function renderSpiControls() {
    els.controls.innerHTML = `
      <div class="stack">
        <p class="host-sees">Paint a 8×6 tile, then flush a fake SPI frame.</p>
        <canvas class="screen" id="paint" width="240" height="180"></canvas>
        <div class="row">
          <button type="button" class="act" data-color="#e6c36a">Amber</button>
          <button type="button" class="act" data-color="#7dffb3">Mint</button>
          <button type="button" class="act" data-color="#7aa2ff">Blue</button>
          <button type="button" class="act primary" id="spi-flush">Flush frame</button>
        </div>
      </div>`;
    let color = "#e6c36a";
    const canvas = document.getElementById("paint");
    const ctx = canvas.getContext("2d");
    const paint = () => {
      for (let i = 0; i < 48; i++) {
        const x = (i % 8) * 30;
        const y = Math.floor(i / 8) * 30;
        ctx.fillStyle = state.pixels[i];
        ctx.fillRect(x, y, 29, 29);
      }
    };
    paint();
    canvas.addEventListener("pointerdown", (ev) => {
      const r = canvas.getBoundingClientRect();
      const x = Math.floor(((ev.clientX - r.left) / r.width) * 8);
      const y = Math.floor(((ev.clientY - r.top) / r.height) * 6);
      const i = y * 8 + x;
      if (i >= 0 && i < 48) {
        state.pixels[i] = color;
        paint();
      }
    });
    els.controls.querySelectorAll("[data-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        color = btn.getAttribute("data-color");
      });
    });
    document.getElementById("spi-flush").addEventListener("click", () => {
      spiFlush();
      renderHost();
    });
  }

  function necWave(code) {
    const bits = [];
    for (let i = 0; i < 8; i++) bits.push((code >> i) & 1);
    const wave = [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0];
    bits.forEach((bit) => {
      wave.push(1, 0);
      if (bit) wave.push(0, 0);
    });
    wave.push(1, 0, 0);
    return wave;
  }

  function renderIrControls() {
    const keys = [
      ["Power", 0x12],
      ["Vol+", 0x10],
      ["Vol−", 0x11],
      ["Mute", 0x0d],
      ["OK", 0x15],
    ];
    els.controls.innerHTML = `
      <div class="stack">
        <p class="host-sees">Each key plays a short synthetic NEC-like burst.</p>
        <div class="row">${keys
          .map(([name, code]) => `<button type="button" class="act" data-ir="${code}" data-name="${name}">${name}</button>`)
          .join("")}</div>
      </div>`;
    els.controls.querySelectorAll("[data-ir]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = Number(btn.getAttribute("data-ir"));
        const name = btn.getAttribute("data-name");
        state.irWave = necWave(code);
        if (state.irLog[0] && state.irLog[0].includes("idle")) state.irLog = [];
        pushLimited(state.irLog, `[sim] ${name}  addr=0x00 cmd=${hex(code)}  carrier=38 kHz`);
        renderHost();
      });
    });
  }

  function hex(n) {
    return "0x" + n.toString(16).toUpperCase().padStart(2, "0");
  }

  function escapeAttr(s) {
    return String(s).replace(/[&"]/g, (c) => (c === "&" ? "&amp;" : "&quot;"));
  }

  function drawTrace(canvas, trail, x, y) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#7aa2ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    trail.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.fillStyle = "#7dffb3";
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWave(canvas, wave) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#f0b45a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    const w = canvas.width;
    const h = canvas.height;
    const n = Math.max(wave.length, 1);
    wave.forEach((bit, i) => {
      const x = (i / n) * w;
      const y = bit ? 12 : h - 12;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      ctx.lineTo(((i + 1) / n) * w, y);
    });
    ctx.stroke();
  }

  function renderHost() {
    const id = state.targetId;
    if (id === "keyboard") {
      els.host.innerHTML = `
        <div class="typed">${state.keys.join("") || "—"}</div>
        <ul class="log">${state.keys
          .slice(-8)
          .map((k) => `<li>HID report  key=${k === " " ? "SPACE" : k}  (sim)</li>`)
          .join("")}</ul>`;
      return;
    }
    if (id === "mouse") {
      els.host.innerHTML = `
        <canvas class="trace" id="trace" width="240" height="140"></canvas>
        <ul class="log">
          <li>X=${state.mouse.x} Y=${state.mouse.y} buttons=${state.mouse.buttons} wheel=${state.mouse.wheel}</li>
          <li>Relative HID reports, synthetic path</li>
        </ul>`;
      drawTrace(document.getElementById("trace"), state.mouse.trail, state.mouse.x, state.mouse.y);
      return;
    }
    if (id === "cdc" || id === "uart") {
      const bag = id === "uart" ? state.uart : state.serial;
      const port = id === "uart" ? "UART0 TX/RX" : "ttyACM0 / COM (CDC)";
      els.host.innerHTML = `<p>${port}</p><ul class="log">${bag.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`;
      return;
    }
    if (id === "i2c") {
      if (!state.i2cLog.length) i2cRead();
      els.host.innerHTML = `<ul class="regs">${state.i2cLog.map((l) => `<li>${l}</li>`).join("")}</ul>`;
      return;
    }
    if (id === "spi") {
      if (!state.spiLog.length) spiFlush();
      els.host.innerHTML = `<ul class="frames">${state.spiLog.map((l) => `<li>${l}</li>`).join("")}</ul>`;
      return;
    }
    if (id === "ir") {
      if (!state.irWave.length) {
        state.irWave = necWave(0x12);
        state.irLog = ["[sim] idle — press a remote key"];
      }
      els.host.innerHTML = `
        <canvas class="wave" id="wave" width="320" height="80"></canvas>
        <ul class="log">${state.irLog.map((l) => `<li>${l}</li>`).join("")}</ul>`;
      drawWave(document.getElementById("wave"), state.irWave);
    }
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function renderControls() {
    const id = state.targetId;
    if (id === "keyboard") renderKeyboardControls();
    else if (id === "mouse") renderMouseControls();
    else if (id === "cdc") renderSerialControls("cdc");
    else if (id === "uart") renderSerialControls("uart");
    else if (id === "i2c") renderI2cControls();
    else if (id === "spi") renderSpiControls();
    else if (id === "ir") renderIrControls();
  }

  function renderAll() {
    renderTargets();
    drawBoard();
    renderExplain();
    renderControls();
    renderHost();
    renderCompare();
  }

  function selectTarget(id) {
    if (!TARGETS.some((t) => t.id === id)) return;
    state.targetId = id;
    renderAll();
  }

  els.targets.addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-id]");
    if (btn) selectTarget(btn.getAttribute("data-id"));
  });

  els.compare.addEventListener("click", (ev) => {
    const row = ev.target.closest("tr[data-id]");
    if (row) selectTarget(row.getAttribute("data-id"));
  });

  // Seed a little host traffic so the first screen is not empty.
  "hello bench".split("").forEach(sendKey);
  i2cRead();
  spiFlush();

  renderAll();
})();
