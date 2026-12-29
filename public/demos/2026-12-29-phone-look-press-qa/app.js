(() => {
  const W = 360;
  const H = 740;

  const START_BTN = { x: 36, y: 560, w: 288, h: 52 };
  const DONE_BTN = { x: 36, y: 620, w: 288, h: 52 };

  const phoneCanvas = document.getElementById("phone-screen");
  const captureCanvas = document.getElementById("capture-view");
  const phoneCtx = phoneCanvas.getContext("2d");
  const captureCtx = captureCanvas.getContext("2d");

  const hidList = document.getElementById("hid-list");
  const stepLog = document.getElementById("step-log");
  const lastHit = document.getElementById("last-hit");
  const captureCaption = document.getElementById("capture-caption");
  const captureFps = document.getElementById("capture-fps");
  const runBtn = document.getElementById("btn-run");
  const resetBtn = document.getElementById("btn-reset");

  const state = {
    screen: "home",
    highlight: null,
    pointer: null,
    busy: false,
    frame: 0,
    notes: ["Standup notes", "Ship checklist", "QA pass 12"],
  };

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function inRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  function nowStamp() {
    const d = new Date();
    return d.toISOString().slice(11, 23);
  }

  function addHid(line) {
    const li = document.createElement("li");
    li.textContent = `${nowStamp()}  ${line}`;
    hidList.prepend(li);
  }

  function addStep(kind, text) {
    const li = document.createElement("li");
    li.className = kind;
    li.textContent = `${nowStamp()}  ${kind.toUpperCase()}  ${text}`;
    stepLog.prepend(li);
  }

  function screenSummary() {
    if (state.screen === "home") {
      return state.highlight === "start"
        ? "home screen, Start check is highlighted"
        : "home screen, Start check button visible";
    }
    if (state.screen === "checklist") {
      return "release checklist screen, swipe hint visible";
    }
    return state.highlight === "done"
      ? "result screen, Done is highlighted"
      : "result screen, Check passed";
  }

  function see(reason) {
    const summary = screenSummary();
    captureCaption.textContent = `Frame ${state.frame}: ${summary}.`;
    addStep("see", `${reason} → ${summary}`);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawButton(ctx, rect, label, active) {
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 14);
    ctx.fillStyle = active ? "#f0c36a" : "#2f6f62";
    ctx.fill();
    ctx.fillStyle = active ? "#2a2114" : "#e9fff7";
    ctx.font = "600 20px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
  }

  function drawPhone() {
    const ctx = phoneCtx;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#121722";
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#9aa6bb";
    ctx.font = "12px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("9:41", 18, 28);
    ctx.textAlign = "right";
    ctx.fillText("QA  ·  100%", W - 18, 28);

    if (state.screen === "home") {
      ctx.textAlign = "left";
      ctx.fillStyle = "#7ec8b0";
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.fillText("FIELD NOTES  ·  QA BUILD", 24, 72);
      ctx.fillStyle = "#e8edf5";
      ctx.font = "700 32px Segoe UI, sans-serif";
      ctx.fillText("Today", 24, 112);
      ctx.fillStyle = "#9aa6bb";
      ctx.font = "15px Segoe UI, sans-serif";
      ctx.fillText("Three notes on this device.", 24, 138);

      state.notes.forEach((note, i) => {
        const y = 168 + i * 78;
        roundRect(ctx, 24, y, 312, 66, 12);
        ctx.fillStyle = "#1c2433";
        ctx.fill();
        ctx.fillStyle = "#e8edf5";
        ctx.font = "600 18px Segoe UI, sans-serif";
        ctx.fillText(note, 40, y + 30);
        ctx.fillStyle = "#9aa6bb";
        ctx.font = "13px Segoe UI, sans-serif";
        ctx.fillText("Local draft", 40, y + 50);
      });

      drawButton(ctx, START_BTN, "Start check", state.highlight === "start");
    } else if (state.screen === "checklist") {
      ctx.textAlign = "left";
      ctx.fillStyle = "#7ec8b0";
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.fillText("RELEASE CHECKLIST", 24, 72);
      ctx.fillStyle = "#e8edf5";
      ctx.font = "700 28px Segoe UI, sans-serif";
      ctx.fillText("Before ship", 24, 112);

      ["Open the sample app", "Tap Start check", "Swipe to the result"].forEach(
        (item, i) => {
          const y = 150 + i * 78;
          roundRect(ctx, 24, y, 312, 66, 12);
          ctx.fillStyle = "#1c2433";
          ctx.fill();
          ctx.fillStyle = "#7ec8b0";
          ctx.font = "700 18px Segoe UI, sans-serif";
          ctx.fillText("✓", 42, y + 40);
          ctx.fillStyle = "#e8edf5";
          ctx.font = "600 17px Segoe UI, sans-serif";
          ctx.fillText(item, 70, y + 40);
        }
      );

      ctx.fillStyle = "#d7a15a";
      ctx.font = "600 16px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Swipe up for the result", W / 2, 620);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = "#7ec8b0";
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.fillText("QA RESULT", W / 2, 160);
      ctx.fillStyle = "#e8edf5";
      ctx.font = "700 36px Segoe UI, sans-serif";
      ctx.fillText("Check passed", W / 2, 220);
      ctx.fillStyle = "#9aa6bb";
      ctx.font = "16px Segoe UI, sans-serif";
      ctx.fillText("Sample app reached the result screen.", W / 2, 258);
      drawButton(ctx, DONE_BTN, "Done", state.highlight === "done");
    }

    if (state.pointer) {
      ctx.beginPath();
      ctx.arc(state.pointer.x, state.pointer.y, 11, 0, Math.PI * 2);
      ctx.strokeStyle = "#f0c36a";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(state.pointer.x, state.pointer.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = "#f0c36a";
      ctx.fill();
    }
  }

  function drawCapture() {
    const ctx = captureCtx;
    const cw = captureCanvas.width;
    const ch = captureCanvas.height;
    state.frame += 1;

    ctx.fillStyle = "#0a0c10";
    ctx.fillRect(0, 0, cw, ch);

    const scale = 0.48;
    const dw = W * scale;
    const dh = H * scale;
    const dx = (cw - dw) / 2 + Math.sin(state.frame / 40) * 1.2;
    const dy = (ch - dh) / 2 + 6;

    ctx.save();
    ctx.filter = "contrast(1.05) saturate(0.92)";
    ctx.drawImage(phoneCanvas, dx, dy, dw, dh);
    ctx.restore();

    const img = ctx.getImageData(0, 0, cw, ch);
    const data = img.data;
    for (let i = 0; i < data.length; i += 16) {
      const n = ((state.frame * 13 + i) % 17) - 8;
      data[i] = clamp(data[i] + n, 0, 255);
      data[i + 1] = clamp(data[i + 1] + n, 0, 255);
      data[i + 2] = clamp(data[i + 2] + n, 0, 255);
    }
    ctx.putImageData(img, 0, 0);

    ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
    for (let y = 0; y < ch; y += 3) {
      ctx.fillRect(0, y, cw, 1);
    }

    captureFps.textContent = `${29 + (state.frame % 3)} fps`;
  }

  function paint() {
    drawPhone();
    drawCapture();
  }

  function applyTap(x, y) {
    x = clamp(Math.round(x), 0, W - 1);
    y = clamp(Math.round(y), 0, H - 1);
    state.pointer = { x, y };
    lastHit.textContent = `${x},${y}`;

    if (state.screen === "home" && inRect(x, y, START_BTN)) {
      state.highlight = "start";
      paint();
      return "Start check highlighted";
    }
    if (state.screen === "result" && inRect(x, y, DONE_BTN)) {
      state.highlight = "done";
      paint();
      return "Done highlighted";
    }
    paint();
    return "no control at that point";
  }

  function settleTap() {
    if (state.screen === "home" && state.highlight === "start") {
      state.screen = "checklist";
      state.highlight = null;
    } else if (state.screen === "result" && state.highlight === "done") {
      state.screen = "home";
      state.highlight = null;
    }
    paint();
  }

  function applySwipe(x1, y1, x2, y2) {
    const dy = y2 - y1;
    state.pointer = { x: x2, y: y2 };
    lastHit.textContent = `${Math.round(x2)},${Math.round(y2)}`;
    if (state.screen === "checklist" && dy < -80) {
      state.screen = "result";
      state.highlight = null;
      paint();
      return "checklist advanced to result";
    }
    if (state.screen === "result" && dy > 80) {
      state.screen = "checklist";
      paint();
      return "returned to checklist";
    }
    paint();
    return "swipe did not change the screen";
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function sendTap(x, y, source) {
    x = clamp(Number(x), 0, W - 1);
    y = clamp(Number(y), 0, H - 1);
    addHid(`BLE HID  report 0x01  btn=1  x=${Math.round(x)}  y=${Math.round(y)}`);
    const result = applyTap(x, y);
    addStep("press", `${source} tap ${Math.round(x)},${Math.round(y)} → ${result}`);
    await wait(280);
    addHid(`BLE HID  report 0x01  btn=0  x=${Math.round(x)}  y=${Math.round(y)}`);
    settleTap();
  }

  async function sendSwipe(x1, y1, x2, y2, source) {
    x1 = clamp(Number(x1), 0, W - 1);
    y1 = clamp(Number(y1), 0, H - 1);
    x2 = clamp(Number(x2), 0, W - 1);
    y2 = clamp(Number(y2), 0, H - 1);
    const steps = 6;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = Math.round(x1 + (x2 - x1) * t);
      const y = Math.round(y1 + (y2 - y1) * t);
      addHid(`BLE HID  report 0x01  btn=1  x=${x}  y=${y}`);
      state.pointer = { x, y };
      paint();
      await wait(40);
    }
    addHid(`BLE HID  report 0x01  btn=0  x=${Math.round(x2)}  y=${Math.round(y2)}`);
    const result = applySwipe(x1, y1, x2, y2);
    addStep(
      "press",
      `${source} swipe ${Math.round(x1)},${Math.round(y1)} → ${Math.round(x2)},${Math.round(y2)} → ${result}`
    );
  }

  function setBusy(busy) {
    state.busy = busy;
    runBtn.disabled = busy;
    resetBtn.disabled = busy;
  }

  async function runScript() {
    if (state.busy) return;
    setBusy(true);
    addStep("note", "QA script started for Field Notes");
    see("script look");
    await wait(450);
    await sendTap(180, 586, "script");
    await wait(220);
    see("script look");
    await wait(400);
    await sendSwipe(180, 620, 180, 280, "script");
    await wait(220);
    see("script look");
    await wait(400);
    await sendTap(180, 646, "script");
    await wait(220);
    see("script look");
    addStep("note", "QA script finished");
    setBusy(false);
  }

  function resetPhone() {
    if (state.busy) return;
    state.screen = "home";
    state.highlight = null;
    state.pointer = null;
    lastHit.textContent = "—";
    hidList.replaceChildren();
    stepLog.replaceChildren();
    addStep("note", "Phone reset to the home screen");
    paint();
    see("reset look");
  }

  document.getElementById("tap-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.busy) return;
    setBusy(true);
    see("manual look");
    await sendTap(
      document.getElementById("tap-x").value,
      document.getElementById("tap-y").value,
      "console"
    );
    see("after tap");
    setBusy(false);
  });

  document.getElementById("swipe-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.busy) return;
    setBusy(true);
    see("manual look");
    await sendSwipe(
      document.getElementById("swipe-x1").value,
      document.getElementById("swipe-y1").value,
      document.getElementById("swipe-x2").value,
      document.getElementById("swipe-y2").value,
      "console"
    );
    see("after swipe");
    setBusy(false);
  });

  runBtn.addEventListener("click", () => {
    runScript();
  });
  resetBtn.addEventListener("click", resetPhone);

  phoneCanvas.addEventListener("click", async (event) => {
    if (state.busy) return;
    const rect = phoneCanvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * W;
    const y = ((event.clientY - rect.top) / rect.height) * H;
    document.getElementById("tap-x").value = String(Math.round(x));
    document.getElementById("tap-y").value = String(Math.round(y));
    setBusy(true);
    see("manual look");
    await sendTap(x, y, "console");
    see("after tap");
    setBusy(false);
  });

  addStep("note", "Rig idle. Values are synthetic.");
  paint();
  see("boot look");

  setInterval(() => {
    if (!document.hidden) drawCapture();
  }, 80);
})();
