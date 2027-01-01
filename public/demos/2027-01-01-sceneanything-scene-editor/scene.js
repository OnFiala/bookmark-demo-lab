(() => {
  const canvas = document.getElementById("scene-canvas");
  const wrap = document.getElementById("canvas-wrap");
  const labelLayer = document.getElementById("label-layer");
  const selectedName = document.getElementById("selected-name");
  const selectedMeta = document.getElementById("selected-meta");
  const objectList = document.getElementById("object-list");
  const labelsToggle = document.getElementById("labels-toggle");
  const lightDir = document.getElementById("light-dir");
  const lightInt = document.getElementById("light-int");
  const lightWarm = document.getElementById("light-warm");
  const lightDirVal = document.getElementById("light-dir-val");
  const lightIntVal = document.getElementById("light-int-val");
  const lightWarmVal = document.getElementById("light-warm-val");

  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl) {
    selectedMeta.textContent = "WebGL is required for this demo.";
    return;
  }

  const VERT = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    uniform mat4 uMVP;
    uniform mat4 uModel;
    varying vec3 vNormal;
    void main() {
      vNormal = mat3(uModel) * aNormal;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;

  const FRAG = `
    precision mediump float;
    varying vec3 vNormal;
    uniform vec3 uColor;
    uniform vec3 uLightDir;
    uniform vec3 uLightColor;
    uniform float uIntensity;
    uniform float uSelected;
    void main() {
      vec3 n = normalize(vNormal);
      float ndotl = max(dot(n, normalize(uLightDir)), 0.0);
      float wrap = ndotl * 0.85 + 0.15;
      vec3 lit = uColor * (0.28 + wrap * uIntensity) * mix(vec3(1.0), uLightColor, 0.55);
      if (uSelected > 0.5) {
        lit = mix(lit, vec3(1.0, 0.86, 0.42), 0.22);
      }
      gl_FragColor = vec4(lit, 1.0);
    }
  `;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh) || "shader compile failed");
    }
    return sh;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) || "program link failed");
  }
  gl.useProgram(prog);

  const loc = {
    aPos: gl.getAttribLocation(prog, "aPos"),
    aNormal: gl.getAttribLocation(prog, "aNormal"),
    uMVP: gl.getUniformLocation(prog, "uMVP"),
    uModel: gl.getUniformLocation(prog, "uModel"),
    uColor: gl.getUniformLocation(prog, "uColor"),
    uLightDir: gl.getUniformLocation(prog, "uLightDir"),
    uLightColor: gl.getUniformLocation(prog, "uLightColor"),
    uIntensity: gl.getUniformLocation(prog, "uIntensity"),
    uSelected: gl.getUniformLocation(prog, "uSelected"),
  };

  function ident() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    const o = new Float32Array(16);
    o[0] = f / aspect;
    o[5] = f;
    o[10] = (far + near) * nf;
    o[11] = -1;
    o[14] = 2 * far * near * nf;
    return o;
  }

  function lookAt(eye, target, up) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len;
    zy /= len;
    zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len;
    xy /= len;
    xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    const o = ident();
    o[0] = xx;
    o[1] = yx;
    o[2] = zx;
    o[4] = xy;
    o[5] = yy;
    o[6] = zy;
    o[8] = xz;
    o[9] = yz;
    o[10] = zz;
    o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    return o;
  }

  function translate(x, y, z) {
    const o = ident();
    o[12] = x;
    o[13] = y;
    o[14] = z;
    return o;
  }

  function scale(x, y, z) {
    const o = ident();
    o[0] = x;
    o[5] = y;
    o[10] = z;
    return o;
  }

  function invert(m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return ident();
    det = 1 / det;
    const o = new Float32Array(16);
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  }

  function transformPoint(m, x, y, z, w) {
    const X = m[0] * x + m[4] * y + m[8] * z + m[12] * w;
    const Y = m[1] * x + m[5] * y + m[9] * z + m[13] * w;
    const Z = m[2] * x + m[6] * y + m[10] * z + m[14] * w;
    const W = m[3] * x + m[7] * y + m[11] * z + m[15] * w;
    const iw = W || 1;
    return [X / iw, Y / iw, Z / iw];
  }

  function makeMesh(positions, normals, indices) {
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const interleaved = [];
    for (let i = 0; i < positions.length / 3; i++) {
      interleaved.push(
        positions[i * 3],
        positions[i * 3 + 1],
        positions[i * 3 + 2],
        normals[i * 3],
        normals[i * 3 + 1],
        normals[i * 3 + 2]
      );
    }
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(interleaved), gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    return { vbo, ibo, count: indices.length };
  }

  function boxMesh() {
    const p = [];
    const n = [];
    const idx = [];
    const faces = [
      { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
      { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
      { n: [0, 1, 0], v: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
      { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
      { n: [1, 0, 0], v: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
      { n: [-1, 0, 0], v: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    ];
    faces.forEach((f, fi) => {
      f.v.forEach((vert) => {
        p.push(...vert);
        n.push(...f.n);
      });
      const b = fi * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    return makeMesh(p, n, idx);
  }

  function cylinderMesh(segments) {
    const p = [];
    const n = [];
    const idx = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a);
      const z = Math.sin(a);
      p.push(x, -0.5, z, x, 0.5, z);
      n.push(x, 0, z, x, 0, z);
    }
    for (let i = 0; i < segments; i++) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    const topCenter = p.length / 3;
    p.push(0, 0.5, 0);
    n.push(0, 1, 0);
    const botCenter = p.length / 3;
    p.push(0, -0.5, 0);
    n.push(0, -1, 0);
    const topStart = p.length / 3;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      p.push(Math.cos(a), 0.5, Math.sin(a));
      n.push(0, 1, 0);
    }
    const botStart = p.length / 3;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      p.push(Math.cos(a), -0.5, Math.sin(a));
      n.push(0, -1, 0);
    }
    for (let i = 0; i < segments; i++) {
      idx.push(topCenter, topStart + i, topStart + i + 1);
      idx.push(botCenter, botStart + i + 1, botStart + i);
    }
    return makeMesh(p, n, idx);
  }

  function sphereMesh(lat, lon) {
    const p = [];
    const n = [];
    const idx = [];
    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const phi = v * Math.PI;
      for (let x = 0; x <= lon; x++) {
        const u = x / lon;
        const th = u * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(th);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(th);
        p.push(nx, ny, nz);
        n.push(nx, ny, nz);
      }
    }
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const a = y * (lon + 1) + x;
        const b = a + lon + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return makeMesh(p, n, idx);
  }

  const meshes = {
    box: boxMesh(),
    cyl: cylinderMesh(18),
    sph: sphereMesh(10, 14),
  };

  function part(mesh, color, t, s) {
    return { mesh, color, t, s };
  }

  const HOME = {
    table: [0, 0, 0.1],
    chair: [0.05, 0, 1.35],
    lamp: [-0.55, 0.78, -0.15],
    plant: [1.55, 0, -1.15],
    window: [0.15, 1.55, -2.92],
    mug: [0.42, 0.78, 0.28],
  };

  const objects = [
    {
      id: "table",
      label: "table",
      pos: HOME.table.slice(),
      bounds: { min: [-1.15, 0, -0.7], max: [1.15, 0.82, 0.7] },
      labelY: 1.18,
      parts: [
        part("box", [0.55, 0.36, 0.22], [0, 0.72, 0], [2.2, 0.1, 1.3]),
        part("box", [0.42, 0.27, 0.16], [-0.95, 0.34, -0.5], [0.1, 0.68, 0.1]),
        part("box", [0.42, 0.27, 0.16], [0.95, 0.34, -0.5], [0.1, 0.68, 0.1]),
        part("box", [0.42, 0.27, 0.16], [-0.95, 0.34, 0.5], [0.1, 0.68, 0.1]),
        part("box", [0.42, 0.27, 0.16], [0.95, 0.34, 0.5], [0.1, 0.68, 0.1]),
      ],
    },
    {
      id: "chair",
      label: "chair",
      pos: HOME.chair.slice(),
      bounds: { min: [-0.38, 0, -0.38], max: [0.38, 1.15, 0.38] },
      labelY: 1.28,
      parts: [
        part("box", [0.28, 0.42, 0.48], [0, 0.46, 0], [0.7, 0.08, 0.7]),
        part("box", [0.22, 0.34, 0.4], [0, 0.86, -0.3], [0.7, 0.72, 0.08]),
        part("box", [0.2, 0.3, 0.36], [-0.28, 0.22, -0.28], [0.08, 0.44, 0.08]),
        part("box", [0.2, 0.3, 0.36], [0.28, 0.22, -0.28], [0.08, 0.44, 0.08]),
        part("box", [0.2, 0.3, 0.36], [-0.28, 0.22, 0.28], [0.08, 0.44, 0.08]),
        part("box", [0.2, 0.3, 0.36], [0.28, 0.22, 0.28], [0.08, 0.44, 0.08]),
      ],
    },
    {
      id: "lamp",
      label: "lamp",
      pos: HOME.lamp.slice(),
      bounds: { min: [-0.28, 0, -0.28], max: [0.28, 1.12, 0.28] },
      labelY: 1.22,
      parts: [
        part("cyl", [0.35, 0.32, 0.28], [0, 0.04, 0], [0.22, 0.08, 0.22]),
        part("cyl", [0.55, 0.5, 0.42], [0, 0.42, 0], [0.05, 0.7, 0.05]),
        part("cyl", [0.86, 0.72, 0.38], [0, 0.88, 0], [0.42, 0.28, 0.42]),
      ],
    },
    {
      id: "plant",
      label: "plant",
      pos: HOME.plant.slice(),
      bounds: { min: [-0.38, 0, -0.38], max: [0.38, 1.35, 0.38] },
      labelY: 1.5,
      parts: [
        part("cyl", [0.55, 0.32, 0.22], [0, 0.22, 0], [0.42, 0.44, 0.42]),
        part("sph", [0.22, 0.48, 0.28], [0, 0.78, 0], [0.55, 0.5, 0.55]),
        part("sph", [0.18, 0.42, 0.24], [0.18, 0.98, 0.08], [0.38, 0.36, 0.38]),
        part("sph", [0.2, 0.5, 0.26], [-0.16, 1.02, -0.1], [0.34, 0.32, 0.34]),
      ],
    },
    {
      id: "window",
      label: "window",
      pos: HOME.window.slice(),
      bounds: { min: [-0.85, -0.7, -0.12], max: [0.85, 0.7, 0.12] },
      labelY: 0.9,
      parts: [
        part("box", [0.62, 0.5, 0.34], [0, 0, 0], [1.6, 1.3, 0.1]),
        part("box", [0.45, 0.7, 0.82], [0, 0, 0.04], [1.35, 1.05, 0.04]),
        part("box", [0.62, 0.5, 0.34], [0, 0, 0.06], [0.06, 1.05, 0.05]),
        part("box", [0.62, 0.5, 0.34], [0, 0, 0.06], [1.35, 0.06, 0.05]),
      ],
    },
    {
      id: "mug",
      label: "mug",
      pos: HOME.mug.slice(),
      bounds: { min: [-0.16, 0, -0.16], max: [0.22, 0.28, 0.16] },
      labelY: 0.5,
      parts: [
        part("cyl", [0.78, 0.28, 0.24], [0, 0.12, 0], [0.22, 0.24, 0.22]),
        part("box", [0.78, 0.28, 0.24], [0.16, 0.12, 0], [0.08, 0.12, 0.06]),
      ],
    },
  ];

  const env = [
    { mesh: "box", color: [0.28, 0.24, 0.2], t: [0, -0.04, 0], s: [6.4, 0.08, 6.4] },
    { mesh: "box", color: [0.34, 0.32, 0.3], t: [0, 1.7, -3.15], s: [6.4, 3.5, 0.12] },
    { mesh: "box", color: [0.3, 0.29, 0.28], t: [-3.15, 1.7, 0], s: [0.12, 3.5, 6.4] },
    { mesh: "box", color: [0.22, 0.2, 0.18], t: [0, 0.08, 0], s: [3.4, 0.02, 2.4] },
  ];

  const CAMS = {
    studio: { yaw: 0.72, pitch: 0.42, dist: 6.4, target: [0.1, 0.7, 0] },
    front: { yaw: 0.02, pitch: 0.22, dist: 6.1, target: [0.1, 0.75, 0] },
    window: { yaw: 1.05, pitch: 0.28, dist: 5.3, target: [0.05, 1.05, -0.7] },
    high: { yaw: 0.55, pitch: 0.8, dist: 6.6, target: [0.1, 0.62, 0] },
  };

  const state = {
    selected: null,
    labels: true,
    camName: "studio",
    yaw: CAMS.studio.yaw,
    pitch: CAMS.studio.pitch,
    dist: CAMS.studio.dist,
    target: CAMS.studio.target.slice(),
    lightAz: (42 * Math.PI) / 180,
    intensity: 1.05,
    warmth: 0.45,
    dragging: null,
    lastX: 0,
    lastY: 0,
    grabDX: 0,
    grabDZ: 0,
  };

  const labelEls = {};
  objects.forEach((obj) => {
    const el = document.createElement("span");
    el.className = "obj-label";
    el.textContent = obj.label;
    labelLayer.appendChild(el);
    labelEls[obj.id] = el;

    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.id = obj.id;
    btn.textContent = obj.label;
    btn.addEventListener("click", () => select(obj.id));
    li.appendChild(btn);
    objectList.appendChild(li);
  });

  function select(id) {
    state.selected = id;
    const obj = objects.find((o) => o.id === id);
    if (!obj) {
      selectedName.textContent = "None";
      selectedMeta.textContent = "Click a labeled piece in the scene.";
    } else {
      selectedName.textContent = obj.label;
      selectedMeta.textContent =
        "Label: " + obj.label + ". Drag it on the floor or use the nudge pad.";
    }
    objectList.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("is-on", btn.dataset.id === id);
    });
    draw();
  }

  function cameraEye() {
    const cp = Math.cos(state.pitch);
    return [
      state.target[0] + state.dist * Math.sin(state.yaw) * cp,
      state.target[1] + state.dist * Math.sin(state.pitch),
      state.target[2] + state.dist * Math.cos(state.yaw) * cp,
    ];
  }

  function matrices() {
    const aspect = canvas.width / canvas.height;
    const proj = perspective((50 * Math.PI) / 180, aspect, 0.1, 40);
    const eye = cameraEye();
    const view = lookAt(eye, state.target, [0, 1, 0]);
    return { proj, view, eye, vp: mul(proj, view) };
  }

  function resize() {
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(280, Math.floor(rect.width));
    const cssH = Math.max(220, Math.floor(cssW * (window.innerWidth < 860 ? 0.75 : 2 / 3)));
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    draw();
  }

  function drawMesh(mesh, model, vp, color, selected) {
    const mvp = mul(vp, model);
    gl.uniformMatrix4fv(loc.uMVP, false, mvp);
    gl.uniformMatrix4fv(loc.uModel, false, model);
    gl.uniform3fv(loc.uColor, color);
    gl.uniform1f(loc.uSelected, selected ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 24, 12);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function lightColor() {
    const w = state.warmth;
    return [0.72 + 0.28 * w, 0.82 + 0.05 * w, 1.0 - 0.45 * w];
  }

  function lightVector() {
    const az = state.lightAz;
    const el = 0.72;
    return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
  }

  function draw() {
    const { vp } = matrices();
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.07, 0.09, 0.12, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog);
    gl.enableVertexAttribArray(loc.aPos);
    gl.enableVertexAttribArray(loc.aNormal);
    gl.uniform3fv(loc.uLightDir, lightVector());
    gl.uniform3fv(loc.uLightColor, lightColor());
    gl.uniform1f(loc.uIntensity, state.intensity);

    env.forEach((item) => {
      const model = mul(translate(item.t[0], item.t[1], item.t[2]), scale(item.s[0], item.s[1], item.s[2]));
      drawMesh(meshes[item.mesh], model, vp, item.color, false);
    });

    objects.forEach((obj) => {
      const selected = state.selected === obj.id;
      obj.parts.forEach((p) => {
        const model = mul(
          translate(obj.pos[0] + p.t[0], obj.pos[1] + p.t[1], obj.pos[2] + p.t[2]),
          scale(p.s[0], p.s[1], p.s[2])
        );
        drawMesh(meshes[p.mesh], model, vp, p.color, selected);
      });
    });

    updateLabels(vp);
  }

  function updateLabels(vp) {
    const rect = canvas.getBoundingClientRect();
    const placed = [];
    objects.forEach((obj) => {
      const el = labelEls[obj.id];
      if (!state.labels) {
        el.hidden = true;
        return;
      }
      const clip = transformPoint(
        vp,
        obj.pos[0],
        obj.pos[1] + obj.labelY,
        obj.pos[2],
        1
      );
      let x = (clip[0] * 0.5 + 0.5) * rect.width;
      let y = (1 - (clip[1] * 0.5 + 0.5)) * rect.height;
      const visible = clip[2] > -1 && clip[2] < 1;
      el.hidden = !visible;
      if (!visible) return;
      placed.push({ el, x, y, w: Math.max(46, obj.label.length * 8 + 18), h: 20 });
    });
    placed.sort((a, b) => a.y - b.y);
    for (let i = 0; i < placed.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = placed[i];
        const b = placed[j];
        const overlapX = Math.abs(a.x - b.x) < (a.w + b.w) * 0.5;
        const overlapY = Math.abs(a.y - b.y) < (a.h + b.h) * 0.55;
        if (overlapX && overlapY) {
          a.y = b.y + 22;
        }
      }
      const item = placed[i];
      item.x = Math.max(32, Math.min(rect.width - 32, item.x));
      item.y = Math.max(34, Math.min(rect.height - 10, item.y));
      item.el.style.left = item.x + "px";
      item.el.style.top = item.y + "px";
      item.el.classList.toggle("is-on", item.el.textContent === state.selected);
    }
  }

  function pointerPos(ev) {
    const rect = canvas.getBoundingClientRect();
    const src = ev.touches ? ev.touches[0] : ev;
    return {
      x: src.clientX - rect.left,
      y: src.clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
  }

  function rayFromPointer(px, py, w, h) {
    const { proj, view, eye } = matrices();
    const inv = invert(mul(proj, view));
    const ndcX = (px / w) * 2 - 1;
    const ndcY = 1 - (py / h) * 2;
    const near = transformPoint(inv, ndcX, ndcY, -1, 1);
    const far = transformPoint(inv, ndcX, ndcY, 1, 1);
    const dir = [far[0] - near[0], far[1] - near[1], far[2] - near[2]];
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    return {
      origin: eye,
      dir: [dir[0] / len, dir[1] / len, dir[2] / len],
    };
  }

  function hitAABB(ray, obj) {
    const min = [
      obj.pos[0] + obj.bounds.min[0],
      obj.pos[1] + obj.bounds.min[1],
      obj.pos[2] + obj.bounds.min[2],
    ];
    const max = [
      obj.pos[0] + obj.bounds.max[0],
      obj.pos[1] + obj.bounds.max[1],
      obj.pos[2] + obj.bounds.max[2],
    ];
    let tmin = 0;
    let tmax = 40;
    for (let i = 0; i < 3; i++) {
      const o = ray.origin[i];
      const d = ray.dir[i];
      if (Math.abs(d) < 1e-8) {
        if (o < min[i] || o > max[i]) return null;
      } else {
        let t1 = (min[i] - o) / d;
        let t2 = (max[i] - o) / d;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmin;
  }

  function pick(px, py, w, h) {
    const ray = rayFromPointer(px, py, w, h);
    let best = null;
    let bestT = Infinity;
    objects.forEach((obj) => {
      const t = hitAABB(ray, obj);
      if (t != null && t < bestT) {
        bestT = t;
        best = obj;
      }
    });
    return { obj: best, ray };
  }

  function groundHit(ray) {
    if (Math.abs(ray.dir[1]) < 1e-6) return null;
    const t = -ray.origin[1] / ray.dir[1];
    if (t < 0) return null;
    return [ray.origin[0] + ray.dir[0] * t, 0, ray.origin[2] + ray.dir[2] * t];
  }

  function clampPos(obj) {
    obj.pos[0] = Math.max(-2.4, Math.min(2.4, obj.pos[0]));
    obj.pos[2] = Math.max(-2.4, Math.min(2.4, obj.pos[2]));
  }

  function onDown(ev) {
    ev.preventDefault();
    const p = pointerPos(ev);
    const hit = pick(p.x, p.y, p.w, p.h);
    state.lastX = p.x;
    state.lastY = p.y;
    if (hit.obj) {
      select(hit.obj.id);
      const g = groundHit(hit.ray);
      if (g) {
        state.grabDX = hit.obj.pos[0] - g[0];
        state.grabDZ = hit.obj.pos[2] - g[2];
      } else {
        state.grabDX = 0;
        state.grabDZ = 0;
      }
      state.dragging = "object";
      canvas.classList.add("is-drag-object");
    } else {
      state.dragging = "orbit";
      canvas.classList.add("is-orbit");
    }
  }

  function onMove(ev) {
    if (!state.dragging) return;
    ev.preventDefault();
    const p = pointerPos(ev);
    const dx = p.x - state.lastX;
    const dy = p.y - state.lastY;
    state.lastX = p.x;
    state.lastY = p.y;
    if (state.dragging === "orbit") {
      state.yaw -= dx * 0.008;
      state.pitch = Math.max(0.08, Math.min(1.25, state.pitch + dy * 0.008));
      state.camName = "";
      document.querySelectorAll("[data-cam]").forEach((btn) => btn.classList.remove("is-on"));
      draw();
    } else if (state.dragging === "object" && state.selected) {
      const ray = rayFromPointer(p.x, p.y, p.w, p.h);
      const g = groundHit(ray);
      const obj = objects.find((o) => o.id === state.selected);
      if (g && obj) {
        obj.pos[0] = g[0] + state.grabDX;
        obj.pos[2] = g[2] + state.grabDZ;
        clampPos(obj);
        draw();
      }
    }
  }

  function onUp() {
    state.dragging = null;
    canvas.classList.remove("is-drag-object", "is-orbit");
  }

  function applyCam(name) {
    const cam = CAMS[name];
    state.camName = name;
    state.yaw = cam.yaw;
    state.pitch = cam.pitch;
    state.dist = cam.dist;
    state.target = cam.target.slice();
    document.querySelectorAll("[data-cam]").forEach((btn) => {
      btn.classList.toggle("is-on", btn.dataset.cam === name);
    });
    draw();
  }

  function nudge(code) {
    const obj = objects.find((o) => o.id === state.selected);
    if (!obj) return;
    const step = 0.12;
    if (code === "x-") obj.pos[0] -= step;
    if (code === "x+") obj.pos[0] += step;
    if (code === "z-") obj.pos[2] -= step;
    if (code === "z+") obj.pos[2] += step;
    clampPos(obj);
    draw();
  }

  canvas.addEventListener("mousedown", onDown);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  canvas.addEventListener("touchstart", onDown, { passive: false });
  window.addEventListener("touchmove", onMove, { passive: false });
  window.addEventListener("touchend", onUp);

  document.querySelectorAll("[data-cam]").forEach((btn) => {
    btn.addEventListener("click", () => applyCam(btn.dataset.cam));
  });
  document.querySelectorAll("[data-nudge]").forEach((btn) => {
    btn.addEventListener("click", () => nudge(btn.dataset.nudge));
  });
  document.getElementById("btn-reset").addEventListener("click", () => {
    objects.forEach((obj) => {
      obj.pos = HOME[obj.id].slice();
    });
    draw();
  });
  labelsToggle.addEventListener("change", () => {
    state.labels = labelsToggle.checked;
    draw();
  });

  function syncLight() {
    state.lightAz = (Number(lightDir.value) * Math.PI) / 180;
    state.intensity = Number(lightInt.value);
    state.warmth = Number(lightWarm.value);
    lightDirVal.textContent = lightDir.value + "°";
    lightIntVal.textContent = Number(lightInt.value).toFixed(2);
    lightWarmVal.textContent = Number(lightWarm.value).toFixed(2);
    draw();
  }
  lightDir.addEventListener("input", syncLight);
  lightInt.addEventListener("input", syncLight);
  lightWarm.addEventListener("input", syncLight);

  window.addEventListener("keydown", (ev) => {
    if (!state.selected) return;
    if (ev.key === "ArrowLeft") nudge("x-");
    if (ev.key === "ArrowRight") nudge("x+");
    if (ev.key === "ArrowUp") nudge("z-");
    if (ev.key === "ArrowDown") nudge("z+");
  });

  window.addEventListener("resize", resize);
  select(null);
  resize();
})();
