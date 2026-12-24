(() => {
  const REACH_MM = 408;
  const JOINTS = [
    { id: "j1", name: "J1 base yaw", min: -160, max: 160, home: 0 },
    { id: "j2", name: "J2 shoulder", min: -30, max: 120, home: 35 },
    { id: "j3", name: "J3 elbow", min: -150, max: 20, home: -70 },
    { id: "j4", name: "J4 forearm roll", min: -170, max: 170, home: 0 },
    { id: "j5", name: "J5 wrist pitch", min: -120, max: 120, home: 40 },
    { id: "j6", name: "J6 tool roll", min: -180, max: 180, home: 0 },
  ];

  // Original simplified link lengths (mm). Fully stretched TCP is ~430 mm
  // from the J1 axis so the 408 mm envelope can be crossed on purpose.
  const LINK = {
    baseH: 72,
    pedestalR: 46,
    L2: 188,
    L3: 162,
    Lw: 80,
  };

  const PRESETS = {
    home: { q: [0, 95, -130, 18, 20, -24], grip: 1 },
    reach: { q: [0, 31, -48, -12, -2, 30], grip: 1 },
    pick: { q: [28, 62, -120, 22, -15, 40], grip: 1 },
  };

  const BLOCK = { x: 175, z: 95, s: 28 };
  const PLACE = { x: 175, z: -110, s: 28 };

  const canvas = document.getElementById("arm-canvas");
  const ctx = canvas.getContext("2d");
  const sliderRoot = document.getElementById("joint-sliders");
  const gripSlider = document.getElementById("grip-slider");

  const state = {
    q: PRESETS.home.q.slice(),
    grip: 1,
    view: "iso",
    yaw: -0.72,
    pitch: 0.42,
    dragging: false,
    lastX: 0,
    lastY: 0,
    playing: false,
    cycleName: "idle",
    held: false,
    block: { x: BLOCK.x, y: BLOCK.s / 2, z: BLOCK.z, visible: true },
  };

  const jointInputs = [];
  const jointVals = [];

  function deg2rad(d) {
    return (d * Math.PI) / 180;
  }

  function ident() {
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }

  function mul(a, b) {
    const o = new Array(16);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        o[r * 4 + c] =
          a[r * 4] * b[c] +
          a[r * 4 + 1] * b[4 + c] +
          a[r * 4 + 2] * b[8 + c] +
          a[r * 4 + 3] * b[12 + c];
      }
    }
    return o;
  }

  function trans(x, y, z) {
    return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
  }

  function rotX(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
  }

  function rotY(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    // Positive J1 yaws the arm toward +Z.
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  }

  function rotZ(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }

  function apply(m, p) {
    return {
      x: m[0] * p.x + m[1] * p.y + m[2] * p.z + m[3],
      y: m[4] * p.x + m[5] * p.y + m[6] * p.z + m[7],
      z: m[8] * p.x + m[9] * p.y + m[10] * p.z + m[11],
    };
  }

  function origin(m) {
    return { x: m[3], y: m[7], z: m[11] };
  }

  function axis(m, i) {
    return { x: m[i], y: m[4 + i], z: m[8 + i] };
  }

  function fk(q) {
    const r = q.map(deg2rad);
    let m = ident();
    const base = { x: 0, y: 0, z: 0 };
    m = mul(m, rotY(r[0]));
    const j1 = { x: 0, y: LINK.baseH * 0.42, z: 0 };
    m = mul(m, trans(0, LINK.baseH, 0));
    m = mul(m, rotZ(r[1]));
    const j2 = origin(m);
    m = mul(m, trans(LINK.L2, 0, 0));
    m = mul(m, rotZ(r[2]));
    const j3 = origin(m);
    m = mul(m, trans(LINK.L3, 0, 0));
    m = mul(m, rotX(r[3]));
    const j4 = origin(m);
    m = mul(m, rotZ(r[4]));
    const j5 = origin(m);
    m = mul(m, trans(LINK.Lw, 0, 0));
    m = mul(m, rotX(r[5]));
    const j6 = origin(m);
    const tcp = origin(m);
    const toolX = axis(m, 0);
    const toolY = axis(m, 1);
    const toolZ = axis(m, 2);
    return { base, j1, j2, j3, j4, j5, j6, tcp, toolX, toolY, toolZ, frame: m };
  }

  function dist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.hypot(dx, dy, dz);
  }

  function reachOf(pose) {
    return dist(pose.tcp, pose.base);
  }

  function horizReach(pose) {
    return Math.hypot(pose.tcp.x, pose.tcp.z);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function ease(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(280, Math.round(rect.width));
    const h = Math.max(200, Math.round(rect.height || w * 0.66));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvas._cssW = w;
    canvas._cssH = h;
  }

  function project(p) {
    const w = canvas._cssW;
    const h = canvas._cssH;
    let x = p.x;
    let y = p.y;
    let z = p.z;
    if (state.view === "side") {
      const sx = w * 0.5 + x * scale();
      const sy = h * 0.82 - y * scale();
      return { x: sx, y: sy, d: z };
    }
    const cy = Math.cos(state.yaw);
    const syaw = Math.sin(state.yaw);
    const cp = Math.cos(state.pitch);
    const sp = Math.sin(state.pitch);
    const x1 = x * cy - z * syaw;
    const z1 = x * syaw + z * cy;
    const y1 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return {
      x: w * 0.5 + x1 * scale(),
      y: h * 0.7 - y1 * scale(),
      d: z2,
    };
  }

  function scale() {
    const w = canvas._cssW;
    const h = canvas._cssH;
    return Math.min(w, h) / 620;
  }

  function drawLine(a, b, color, width) {
    const pa = project(a);
    const pb = project(b);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  function drawDot(p, r, fill, stroke) {
    const q = project(p);
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawTable() {
    const s = 280;
    const corners = [
      { x: -s, y: 0, z: -s },
      { x: s, y: 0, z: -s },
      { x: s, y: 0, z: s },
      { x: -s, y: 0, z: s },
    ].map(project);
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fillStyle = "#151b26";
    ctx.fill();
    ctx.strokeStyle = "#2a3648";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.strokeStyle = "#223044";
    ctx.lineWidth = 1;
    for (let g = -240; g <= 240; g += 40) {
      drawLine({ x: g, y: 0, z: -240 }, { x: g, y: 0, z: 240 }, "#223044", 1);
      drawLine({ x: -240, y: 0, z: g }, { x: 240, y: 0, z: g }, "#223044", 1);
    }
  }

  function drawEnvelope(over) {
    const steps = 72;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const p = project({
        x: Math.cos(a) * REACH_MM,
        y: 0.6,
        z: Math.sin(a) * REACH_MM,
      });
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = over ? "#ff6b6b" : "#3ecfbf";
    ctx.lineWidth = over ? 2.4 : 1.8;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    const labelAt = project({ x: 0, y: 0, z: -REACH_MM });
    ctx.fillStyle = over ? "#ff6b6b" : "#3ecfbf";
    ctx.font = "600 12px Segoe UI, sans-serif";
    const label = "408 mm envelope";
    const tw = ctx.measureText(label).width;
    const lx = Math.max(8, Math.min(canvas._cssW - tw - 8, labelAt.x - tw / 2));
    const ly = Math.max(16, Math.min(canvas._cssH - 8, labelAt.y - 10));
    ctx.fillText(label, lx, ly);

    if (state.view === "side") {
      ctx.beginPath();
      const c = project({ x: 0, y: 0, z: 0 });
      ctx.arc(c.x, c.y, REACH_MM * scale(), Math.PI, 0, false);
      ctx.strokeStyle = over ? "rgba(255,107,107,0.7)" : "rgba(62,207,191,0.55)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawBlock(pos, color) {
    const s = BLOCK.s;
    const hx = s / 2;
    const pts = [
      { x: pos.x - hx, y: pos.y - hx, z: pos.z - hx },
      { x: pos.x + hx, y: pos.y - hx, z: pos.z - hx },
      { x: pos.x + hx, y: pos.y - hx, z: pos.z + hx },
      { x: pos.x - hx, y: pos.y - hx, z: pos.z + hx },
      { x: pos.x - hx, y: pos.y + hx, z: pos.z - hx },
      { x: pos.x + hx, y: pos.y + hx, z: pos.z - hx },
      { x: pos.x + hx, y: pos.y + hx, z: pos.z + hx },
      { x: pos.x - hx, y: pos.y + hx, z: pos.z + hx },
    ].map(project);
    const faces = [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ];
    faces
      .map((f) => ({
        f,
        d: f.reduce((acc, i) => acc + pts[i].d, 0) / 4,
      }))
      .sort((a, b) => a.d - b.d)
      .forEach(({ f }) => {
        ctx.beginPath();
        ctx.moveTo(pts[f[0]].x, pts[f[0]].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(pts[f[i]].x, pts[f[i]].y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.92;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#1a1408";
        ctx.lineWidth = 1;
        ctx.stroke();
      });
  }

  function add(a, b, k) {
    return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
  }

  function drawGripper(pose) {
    const open = 8 + state.grip * 16;
    const tip = 26;
    const leftA = add(pose.tcp, pose.toolZ, open);
    const rightA = add(pose.tcp, pose.toolZ, -open);
    const leftB = add(leftA, pose.toolX, tip);
    const rightB = add(rightA, pose.toolX, tip);
    drawLine(pose.j6, pose.tcp, "#d7dee9", 7);
    drawLine(leftA, rightA, "#c5d0e0", 5);
    drawLine(leftA, leftB, "#e2a23a", 5);
    drawLine(rightA, rightB, "#e2a23a", 5);
  }

  function drawArm(pose, over) {
    drawLine(pose.base, pose.j2, "#8ea0b8", 16);
    drawDot(pose.base, 16, "#2b3648", "#8ea0b8");
    drawLine(pose.j2, pose.j3, over ? "#ff8d8d" : "#d5deea", 13);
    drawLine(pose.j3, pose.j4, over ? "#ff8d8d" : "#c5d0e0", 11);
    drawLine(pose.j4, pose.j5, "#b7c4d6", 9);
    drawLine(pose.j5, pose.j6, "#aebcd0", 8);

    const joints = [pose.j1, pose.j2, pose.j3, pose.j4, pose.j5, pose.j6];
    const colors = ["#e2a23a", "#f0c36a", "#3ecfbf", "#7aa2ff", "#d28bff", "#ff9f7a"];
    const labelOff = [
      [-28, -2],
      [14, 16],
      [12, -14],
      [-20, 16],
      [12, -16],
      [16, 14],
    ];
    joints.forEach((p, i) => {
      drawDot(p, 8, colors[i], "#10141c");
      const sp = project(p);
      ctx.fillStyle = colors[i];
      ctx.font = "700 12px Segoe UI, sans-serif";
      ctx.fillText("J" + (i + 1), sp.x + labelOff[i][0], sp.y + labelOff[i][1]);
    });

    // Roll ticks so J4 and J6 motion is visible.
    const j4tick = add(pose.j4, pose.toolZ, 16);
    const j6tick = add(pose.j6, pose.toolY, 14);
    drawLine(pose.j4, j4tick, "#7aa2ff", 3);
    drawLine(pose.j6, j6tick, "#ff9f7a", 3);

    drawGripper(pose);
    drawDot(pose.tcp, 4, over ? "#ff6b6b" : "#ffffff");
  }

  function draw() {
    const w = canvas._cssW;
    const h = canvas._cssH;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#0c1017";
    ctx.fillRect(0, 0, w, h);

    const pose = fk(state.q);
    const reach = reachOf(pose);
    const over = reach > REACH_MM + 0.05 || horizReach(pose) > REACH_MM + 0.05;

    drawTable();
    drawEnvelope(over);

    if (state.held) {
      state.block.x = pose.tcp.x;
      state.block.y = pose.tcp.y;
      state.block.z = pose.tcp.z;
    }
    if (state.block.visible) {
      drawBlock(state.block, state.held ? "#f0c36a" : "#e2a23a");
    }
    drawBlock(
      { x: PLACE.x, y: 1.2, z: PLACE.z },
      "rgba(62,207,191,0.18)"
    );

    drawArm(pose, over);

    ctx.fillStyle = "#93a0b5";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText(state.view === "side" ? "Side view · X forward, Y up" : "3D view · drag to orbit", 12, 20);

    if (over) {
      ctx.fillStyle = "#ff6b6b";
      ctx.font = "700 14px Segoe UI, sans-serif";
      ctx.fillText("OUTSIDE 408 mm REACH", 12, 40);
    }

    updateReadouts(pose, reach, over);
  }

  function updateReadouts(pose, reach, over) {
    const reachEl = document.getElementById("reach-mm");
    const statusEl = document.getElementById("reach-status");
    const card = document.getElementById("reach-card");
    reachEl.textContent = reach.toFixed(1) + " mm";
    statusEl.textContent = over
      ? "past the 408 mm envelope"
      : "inside 408 mm envelope";
    card.classList.toggle("is-over", over);
    document.getElementById("tcp-xyz").textContent =
      pose.tcp.x.toFixed(0) +
      " / " +
      pose.tcp.y.toFixed(0) +
      " / " +
      pose.tcp.z.toFixed(0);
    document.getElementById("grip-state").textContent =
      state.grip > 0.55 ? "open" : "closed";
    document.getElementById("cycle-state").textContent = state.cycleName;
    document.getElementById("grip-val").textContent =
      state.grip > 0.55 ? "open" : state.grip < 0.2 ? "closed" : "partial";
    JOINTS.forEach((j, i) => {
      jointVals[i].textContent = state.q[i].toFixed(1) + "°";
    });
  }

  function setPose(q, grip) {
    state.q = q.map((v, i) => clamp(v, JOINTS[i].min, JOINTS[i].max));
    if (typeof grip === "number") state.grip = grip;
    syncControls();
    draw();
  }

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function syncControls() {
    JOINTS.forEach((j, i) => {
      jointInputs[i].value = String(state.q[i]);
      jointVals[i].textContent = state.q[i].toFixed(1) + "°";
    });
    gripSlider.value = String(Math.round(state.grip * 100));
  }

  function buildSliders() {
    JOINTS.forEach((j, i) => {
      const label = document.createElement("label");
      label.className = "joint";
      label.innerHTML =
        '<span class="joint-head"><span>' +
        j.name +
        '</span><strong>0°</strong></span>';
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(j.min);
      input.max = String(j.max);
      input.step = "0.5";
      input.value = String(state.q[i]);
      input.setAttribute("aria-label", j.name);
      input.addEventListener("input", () => {
        if (state.playing) stopCycle("Stopped by joint slider.");
        state.q[i] = Number(input.value);
        draw();
      });
      label.appendChild(input);
      sliderRoot.appendChild(label);
      jointInputs.push(input);
      jointVals.push(label.querySelector("strong"));
    });
  }

  gripSlider.addEventListener("input", () => {
    if (state.playing) stopCycle("Stopped by gripper slider.");
    state.grip = Number(gripSlider.value) / 100;
    if (state.grip > 0.55) state.held = false;
    draw();
  });

  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.playing) stopCycle("Stopped by preset.");
      const p = PRESETS[btn.getAttribute("data-preset")];
      state.held = false;
      state.block = { x: BLOCK.x, y: BLOCK.s / 2, z: BLOCK.z, visible: true };
      setPose(p.q, p.grip);
    });
  });

  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.view = btn.getAttribute("data-view");
      document.querySelectorAll("[data-view]").forEach((b) => {
        b.classList.toggle("is-on", b === btn);
      });
      draw();
    });
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (state.view !== "iso") return;
    state.dragging = true;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!state.dragging) return;
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.yaw += dx * 0.008;
    state.pitch = clamp(state.pitch + dy * 0.008, -0.2, 1.1);
    draw();
  });
  canvas.addEventListener("pointerup", () => {
    state.dragging = false;
  });
  canvas.addEventListener("pointercancel", () => {
    state.dragging = false;
  });

  const CYCLE = [
    { name: "open gripper", q: PRESETS.home.q, grip: 1, hold: false, ms: 700 },
    { name: "move to block", q: PRESETS.pick.q, grip: 1, hold: false, ms: 1600 },
    { name: "close gripper", q: PRESETS.pick.q, grip: 0, hold: true, ms: 700 },
    { name: "lift", q: [28, 80, -130, 22, 38, 40], grip: 0, hold: true, ms: 1200 },
    { name: "place", q: [-33, 60, -122, -18, 0, -20], grip: 0, hold: true, ms: 1600 },
    { name: "open", q: [-33, 60, -122, -18, 0, -20], grip: 1, hold: false, ms: 700 },
    { name: "return home", q: PRESETS.home.q, grip: 1, hold: false, ms: 1400 },
  ];

  let raf = 0;
  let stepIndex = 0;
  let stepStart = 0;
  let fromQ = PRESETS.home.q.slice();
  let fromGrip = 1;

  function playCycle() {
    state.playing = true;
    state.held = false;
    state.block = { x: BLOCK.x, y: BLOCK.s / 2, z: BLOCK.z, visible: true };
    document.getElementById("btn-play").disabled = true;
    document.getElementById("btn-stop").disabled = false;
    stepIndex = 0;
    fromQ = state.q.slice();
    fromGrip = state.grip;
    stepStart = performance.now();
    state.cycleName = CYCLE[0].name;
    document.getElementById("cycle-step").textContent = "1/6 · open gripper";
    raf = requestAnimationFrame(tick);
  }

  function stopCycle(msg) {
    state.playing = false;
    cancelAnimationFrame(raf);
    document.getElementById("btn-play").disabled = false;
    document.getElementById("btn-stop").disabled = true;
    state.cycleName = "idle";
    document.getElementById("cycle-step").textContent = msg || "Stopped.";
    draw();
  }

  function tick(now) {
    if (!state.playing) return;
    const step = CYCLE[stepIndex];
    const t = clamp((now - stepStart) / step.ms, 0, 1);
    const e = ease(t);
    state.q = fromQ.map((v, i) => lerp(v, step.q[i], e));
    state.grip = lerp(fromGrip, step.grip, e);
    if (step.hold && t > 0.85) state.held = true;
    if (!step.hold && step.grip > 0.5 && t > 0.2) {
      if (state.held) {
        state.block.y = BLOCK.s / 2;
        state.held = false;
      }
    }
    syncControls();
    const labels = [
      "1/6 · open gripper",
      "2/6 · move to block",
      "3/6 · close gripper",
      "4/6 · lift",
      "5/6 · place",
      "6/6 · open",
      "cycle complete · returning home",
    ];
    document.getElementById("cycle-step").textContent = labels[stepIndex];
    state.cycleName = step.name;
    draw();
    if (t >= 1) {
      if (step.hold) state.held = true;
      if (!step.hold && stepIndex === 5) {
        state.block = { x: PLACE.x, y: BLOCK.s / 2, z: PLACE.z, visible: true };
        state.held = false;
      }
      stepIndex += 1;
      if (stepIndex >= CYCLE.length) {
        state.playing = false;
        document.getElementById("btn-play").disabled = false;
        document.getElementById("btn-stop").disabled = true;
        state.cycleName = "idle";
        document.getElementById("cycle-step").textContent = "Pick cycle finished.";
        draw();
        return;
      }
      fromQ = state.q.slice();
      fromGrip = state.grip;
      stepStart = now;
    }
    raf = requestAnimationFrame(tick);
  }

  document.getElementById("btn-play").addEventListener("click", playCycle);
  document.getElementById("btn-stop").addEventListener("click", () => {
    stopCycle("Stopped.");
  });

  window.addEventListener("resize", () => {
    resizeCanvas();
    draw();
  });

  buildSliders();
  resizeCanvas();
  setPose(PRESETS.home.q, PRESETS.home.grip);
})();
