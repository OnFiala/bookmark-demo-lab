"use strict";

const LIM = 60;
const SHAKE_DUR = 0.9;
const MAX_POINTS = 180;

const $ = (id) => document.getElementById(id);

const els = {
  stage: $("stage"),
  gimbal: $("gimbal"),
  horizon: $("horizon-ball"),
  led: $("led"),
  accelCard: $("accel-card"),
  ax: $("ax"),
  ay: $("ay"),
  az: $("az"),
  gx: $("gx"),
  gy: $("gy"),
  gz: $("gz"),
  boardPitch: $("board-pitch"),
  boardRoll: $("board-roll"),
  rawPitch: $("raw-pitch"),
  rawRoll: $("raw-roll"),
  filtPitch: $("filt-pitch"),
  filtRoll: $("filt-roll"),
  pitch: $("pitch"),
  roll: $("roll"),
  noise: $("noise"),
  drift: $("drift"),
  alpha: $("alpha"),
  pitchVal: $("pitch-val"),
  rollVal: $("roll-val"),
  noiseVal: $("noise-val"),
  driftVal: $("drift-val"),
  alphaVal: $("alpha-val"),
  formula: $("formula"),
  shakeBtn: $("btn-shake"),
  levelBtn: $("btn-level"),
  coach: $("coach"),
  chart: $("chart"),
};

let pitchCmd = 0;
let rollCmd = 0;
let lastPitch = 0;
let lastRoll = 0;
let smPitchRate = 0;
let smRollRate = 0;
let filtPitch = 0;
let filtRoll = 0;
let shake = 0;
let lastTs = 0;
let histAcc = 0;
let coachText = "";
const hist = [];

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function gauss() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function fmt(n, digits) {
  const v = Number.isFinite(n) ? n : 0;
  const body = Math.abs(v).toFixed(digits);
  return (v < 0 ? "-" : "+") + body;
}

function wrap180(deg) {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

function settings() {
  return {
    noise: Number(els.noise.value) || 0,
    drift: Number(els.drift.value) || 0,
    alpha: clamp(Number(els.alpha.value) || 0, 0, 1),
  };
}

function syncSliderLabels() {
  els.pitchVal.textContent = Math.round(pitchCmd) + "°";
  els.rollVal.textContent = Math.round(rollCmd) + "°";
  els.noiseVal.textContent = Math.round(Number(els.noise.value)) + "%";
  const drift = Number(els.drift.value) || 0;
  els.driftVal.textContent = fmt(drift, drift % 1 === 0 ? 0 : 1) + " deg/s";
  const alpha = Number(els.alpha.value);
  els.alphaVal.textContent = alpha.toFixed(2);
  const a = alpha.toFixed(2);
  const b = (1 - alpha).toFixed(2);
  els.formula.textContent =
    "angle = " + a + "·(angle + gyro·dt) + " + b + "·accelAngle";
  if (document.activeElement !== els.pitch) els.pitch.value = String(pitchCmd);
  if (document.activeElement !== els.roll) els.roll.value = String(rollCmd);
}

function coachFor(s) {
  if (shake > 0) {
    return "Shake burst: raw accel is jumping. A high α keeps the filtered estimate steady.";
  }
  if (s.alpha >= 0.999 && Math.abs(s.drift) > 0.4) {
    return "α is 1, so the gyro is integrated alone. Bias walks the estimate while the board sits still.";
  }
  if (Math.abs(s.drift) > 3 && s.alpha > 0.9) {
    return "Gyro bias is in the reading. Lower α to lean on gravity, or bring drift back to 0.";
  }
  if (s.noise > 45 && s.alpha < 0.45) {
    return "Noise is high and α is low, so the filter mostly follows the rattling accelerometer.";
  }
  if (Math.abs(pitchCmd) < 1.5 && Math.abs(rollCmd) < 1.5) {
    return "Board is level. Gravity sits on Z (about +1 g). Tilt it and X or Y picks up the load.";
  }
  return "Accel tilt comes from gravity. The gyro tracks how fast you moved. α blends the two.";
}

function step(dt, holdRates) {
  const s = settings();
  const noiseU = clamp(s.noise / 100, 0, 1);
  const accelSigma = noiseU * 0.4;
  const gyroSigma = noiseU * 28;
  const pitchRad = (pitchCmd * Math.PI) / 180;
  const rollRad = (rollCmd * Math.PI) / 180;

  let ax = -Math.sin(pitchRad);
  let ay = Math.sin(rollRad) * Math.cos(pitchRad);
  let az = Math.cos(rollRad) * Math.cos(pitchRad);

  if (shake > 0) {
    const env = Math.sin((shake / SHAKE_DUR) * Math.PI);
    const t = performance.now() / 1000;
    ax += env * 1.8 * Math.sin(t * 70);
    ay += env * 1.4 * Math.sin(t * 53 + 1.1);
    az += env * 0.7 * Math.sin(t * 61 + 2.2);
    shake = Math.max(0, shake - dt);
  }

  ax += gauss() * accelSigma;
  ay += gauss() * accelSigma;
  az += gauss() * accelSigma;

  let pitchRate = smPitchRate;
  let rollRate = smRollRate;
  if (!holdRates && dt > 0) {
    const instPitch = (pitchCmd - lastPitch) / dt;
    const instRoll = (rollCmd - lastRoll) / dt;
    const k = 1 - Math.exp(-dt / 0.05);
    smPitchRate += (instPitch - smPitchRate) * k;
    smRollRate += (instRoll - smRollRate) * k;
    pitchRate = smPitchRate;
    rollRate = smRollRate;
  } else {
    smPitchRate = 0;
    smRollRate = 0;
    pitchRate = 0;
    rollRate = 0;
  }
  lastPitch = pitchCmd;
  lastRoll = rollCmd;

  const gx = rollRate + s.drift + gauss() * gyroSigma;
  const gy = pitchRate + s.drift * 0.65 + gauss() * gyroSigma;
  const gz = gauss() * gyroSigma * 0.45 + s.drift * 0.2;

  const rawRoll = (Math.atan2(ay, az) * 180) / Math.PI;
  const rawPitch = (Math.atan2(-ax, Math.hypot(ay, az)) * 180) / Math.PI;
  const a = s.alpha;
  filtPitch = wrap180(a * (filtPitch + gy * dt) + (1 - a) * rawPitch);
  filtRoll = wrap180(a * (filtRoll + gx * dt) + (1 - a) * rawRoll);

  return { ax, ay, az, gx, gy, gz, rawPitch, rawRoll, s };
}

function render(sample) {
  const { ax, ay, az, gx, gy, gz, rawPitch, rawRoll } = sample;
  const tiltX = -42 + pitchCmd * 0.48;
  els.gimbal.style.transform =
    "rotateX(" + tiltX.toFixed(2) + "deg) rotateY(" + (-rollCmd).toFixed(2) + "deg)";

  const pitchPx = clamp(filtPitch, -70, 70) * 0.72;
  els.horizon.style.transform =
    "rotate(" + (-filtRoll).toFixed(2) + "deg) translateY(" + pitchPx.toFixed(2) + "px)";

  els.ax.textContent = fmt(ax, 2);
  els.ay.textContent = fmt(ay, 2);
  els.az.textContent = fmt(az, 2);
  els.gx.textContent = fmt(gx, 1);
  els.gy.textContent = fmt(gy, 1);
  els.gz.textContent = fmt(gz, 1);
  els.boardPitch.textContent = fmt(pitchCmd, 1);
  els.boardRoll.textContent = fmt(rollCmd, 1);
  els.rawPitch.textContent = fmt(rawPitch, 1);
  els.rawRoll.textContent = fmt(rawRoll, 1);
  els.filtPitch.textContent = fmt(filtPitch, 1);
  els.filtRoll.textContent = fmt(filtRoll, 1);

  const moving = Math.hypot(gx, gy) > 25 || shake > 0;
  els.led.classList.toggle("on", moving);
  els.accelCard.classList.toggle("is-hot", shake > 0);
  els.shakeBtn.classList.toggle("is-hot", shake > 0);
  els.shakeBtn.textContent = shake > 0 ? "Shaking…" : "Shake";

  syncSliderLabels();
  const nextCoach = coachFor(sample.s);
  if (nextCoach !== coachText) {
    coachText = nextCoach;
    els.coach.textContent = nextCoach;
  }
}

function pushHist(rawPitch, rawRoll) {
  hist.push({
    rp: rawPitch,
    fp: filtPitch,
    rr: rawRoll,
    fr: filtRoll,
  });
  if (hist.length > MAX_POINTS) hist.shift();
}

function drawChart() {
  const canvas = els.chart;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 2 || h < 2) return;
  const pw = Math.floor(w * dpr);
  const ph = Math.floor(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0c100b";
  ctx.fillRect(0, 0, w, h);

  const padL = 34;
  const padR = 8;
  const padT = 16;
  const gap = 14;
  const panelH = (h - padT - 8 - gap) / 2;
  drawPanel(ctx, "rp", "fp", "Pitch", padL, padT, w - padL - padR, panelH);
  drawPanel(ctx, "rr", "fr", "Roll", padL, padT + panelH + gap, w - padL - padR, panelH);
}

function yOf(v, top, height) {
  const c = clamp(v, -90, 90);
  return top + ((90 - c) / 180) * height;
}

function drawPanel(ctx, rawKey, filtKey, label, x, y, width, height) {
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  ctx.font = "11px ui-monospace, Menlo, Consolas, monospace";
  ctx.fillStyle = "#9aa592";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(label, x + 4, y - 13);

  for (const tick of [-45, 0, 45]) {
    const py = yOf(tick, y, height);
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.lineTo(x + width, py);
    ctx.stroke();
    if (tick === 0) {
      ctx.fillStyle = "#6d7766";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("0", x - 4, py);
    }
  }

  strokeSeries(ctx, rawKey, "#e2a23a", x, y, width, height);
  strokeSeries(ctx, filtKey, "#8fd0a8", x, y, width, height);
}

function strokeSeries(ctx, key, color, x, y, width, height) {
  if (hist.length < 2) return;
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = key.startsWith("f") ? 2 : 1.4;
  const n = hist.length - 1;
  for (let i = 0; i < hist.length; i++) {
    const px = x + (i / n) * width;
    const py = yOf(hist[i][key], y, height);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function frame(ts) {
  const dtRaw = lastTs ? (ts - lastTs) / 1000 : 0.016;
  lastTs = ts;
  const gap = !(dtRaw > 0 && dtRaw <= 0.1);
  const dt = gap ? 0.016 : dtRaw;
  const sample = step(dt, gap);
  histAcc += dt;
  if (histAcc >= 1 / 30) {
    histAcc = 0;
    pushHist(sample.rawPitch, sample.rawRoll);
    drawChart();
  }
  render(sample);
  requestAnimationFrame(frame);
}

let drag = null;

els.stage.addEventListener("pointerdown", (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  els.stage.classList.add("is-grabbing");
  try {
    els.stage.setPointerCapture(e.pointerId);
  } catch (err) {
    // Capture can fail for a pointer the browser already released. Moves still count.
  }
});

els.stage.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  pitchCmd = clamp(pitchCmd - dy * 0.32, -LIM, LIM);
  rollCmd = clamp(rollCmd + dx * 0.32, -LIM, LIM);
});

function endDrag(e) {
  if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
  drag = null;
  els.stage.classList.remove("is-grabbing");
}

els.stage.addEventListener("pointerup", endDrag);
els.stage.addEventListener("pointercancel", endDrag);

els.pitch.addEventListener("input", () => {
  pitchCmd = clamp(Number(els.pitch.value), -LIM, LIM);
});
els.roll.addEventListener("input", () => {
  rollCmd = clamp(Number(els.roll.value), -LIM, LIM);
});

["noise", "drift", "alpha"].forEach((id) => {
  els[id].addEventListener("input", syncSliderLabels);
});

els.shakeBtn.addEventListener("click", () => {
  shake = SHAKE_DUR;
});

els.levelBtn.addEventListener("click", () => {
  pitchCmd = 0;
  rollCmd = 0;
});

window.addEventListener("keydown", (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SUMMARY") return;
  const stepN = e.shiftKey ? 5 : 2;
  let used = true;
  if (e.key === "ArrowUp") pitchCmd = clamp(pitchCmd + stepN, -LIM, LIM);
  else if (e.key === "ArrowDown") pitchCmd = clamp(pitchCmd - stepN, -LIM, LIM);
  else if (e.key === "ArrowLeft") rollCmd = clamp(rollCmd - stepN, -LIM, LIM);
  else if (e.key === "ArrowRight") rollCmd = clamp(rollCmd + stepN, -LIM, LIM);
  else used = false;
  if (used) e.preventDefault();
});

window.addEventListener("resize", drawChart);

syncSliderLabels();
drawChart();
requestAnimationFrame(frame);
