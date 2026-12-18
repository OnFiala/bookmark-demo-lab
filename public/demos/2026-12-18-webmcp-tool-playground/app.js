"use strict";

var KINDS = ["sofa", "chair", "table", "desk", "shelf", "lamp", "plant", "rug"];
var COLORS = ["blue", "green", "oak", "sand", "ink", "rust", "brass", "white"];
var WALLS = ["cream", "sage", "clay", "stone", "ink"];

var COLOR_HEX = {
  blue: "#2c64e3",
  green: "#2f8a5b",
  oak: "#b07d45",
  sand: "#d9c4a0",
  ink: "#2a3142",
  rust: "#c2583a",
  brass: "#c6a15a",
  white: "#f6f3ec",
};

var DARK_TEXT = { sand: true, brass: true, white: true, oak: true };

var SIZES = {
  sofa: [44, 24],
  chair: [16, 18],
  table: [28, 22],
  desk: [34, 20],
  shelf: [38, 14],
  lamp: [12, 14],
  plant: [12, 14],
  rug: [52, 40],
};

var Z_INDEX = { rug: 1, table: 2, desk: 2, shelf: 2, sofa: 3, chair: 3, plant: 4, lamp: 5 };

var WALL_LABEL = {
  cream: "Cream walls",
  sage: "Sage walls",
  clay: "Clay walls",
  stone: "Stone walls",
  ink: "Ink walls",
};

var state = {
  room: { name: "Untitled room", wall: "cream" },
  pieces: [],
  nextId: 1,
  flashId: null,
};

var runToken = 0;
var logCount = 0;
var copyTimer = 0;

function readProp(obj, key) {
  try {
    if (!obj) return undefined;
    return obj[key];
  } catch (err) {
    return undefined;
  }
}

function detectWebMCP() {
  var docMc = readProp(document, "modelContext");
  if (docMc && typeof docMc.registerTool === "function") {
    return { target: docMc, via: "document.modelContext", shape: "model" };
  }
  var navMc = readProp(navigator, "modelContext");
  if (navMc && typeof navMc.registerTool === "function") {
    return { target: navMc, via: "navigator.modelContext", shape: "model" };
  }
  var manager = readProp(window, "toolManager");
  if (manager && typeof manager.registerTool === "function") {
    return { target: manager, via: "toolManager", shape: "toolManager" };
  }
  return null;
}

function setBadge(available, detail) {
  var badge = document.getElementById("badge");
  var extra = document.getElementById("badge-detail");
  badge.dataset.state = available ? "yes" : "no";
  badge.textContent = available ? "Native WebMCP available" : "Native WebMCP unavailable";
  extra.textContent = detail || "";
}

function pieceCountLabel(count) {
  return count === 1 ? "1 piece" : count + " pieces";
}

function place(x, y, w, h) {
  var maxX = Math.max(0, 100 - w);
  var maxY = Math.max(0, 100 - h);
  return {
    x: Math.round(Math.min(maxX, Math.max(0, x))),
    y: Math.round(Math.min(maxY, Math.max(0, y))),
  };
}

function autoPlace(w, h) {
  var n = state.pieces.length;
  var col = n % 3;
  var row = Math.floor(n / 3) % 3;
  return place(4 + col * 32, 6 + row * 30, w, h);
}

function copyPiece(piece) {
  return {
    id: piece.id,
    name: piece.name,
    kind: piece.kind,
    color: piece.color,
    x: piece.x,
    y: piece.y,
    w: piece.w,
    h: piece.h,
  };
}

function cleanName(value) {
  if (typeof value !== "string") return { error: "Name must be text." };
  var name = value.trim();
  if (!name) return { error: "Name is empty." };
  if (name.length > 40) return { error: "Name must be 40 characters or fewer." };
  return { name: name };
}

function token(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function readNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    var n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function optionalCoord(args, key) {
  if (args[key] === undefined || args[key] === "") return { value: null };
  var n = readNumber(args[key]);
  if (n === null) return { error: key + " must be a number." };
  if (n < 0 || n > 100) return { error: key + " must be between 0 and 100." };
  return { value: n };
}

function requireCoord(args, key) {
  if (args[key] === undefined || args[key] === "") return { error: key + " is required." };
  return optionalCoord(args, key);
}

function findPiece(args) {
  var id = typeof args.id === "string" ? args.id.trim() : "";
  var match = typeof args.match === "string" ? args.match.trim() : "";
  if (!id && !match) return { error: "Pass an id or a match name." };
  var piece = null;
  if (id) {
    piece = state.pieces.find(function (item) { return item.id === id; }) || null;
  } else {
    var needle = match.toLowerCase();
    piece = state.pieces.find(function (item) { return item.name.toLowerCase() === needle; }) || null;
  }
  if (!piece) {
    return { error: id ? "No piece with id " + id + "." : "No piece named \"" + match + "\"." };
  }
  return { piece: piece };
}

var TOOLS = [
  {
    name: "list_furniture",
    title: "List furniture",
    description: "List the room name, wall, and every piece currently on the floor.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: function () {
      return {
        room: { name: state.room.name, wall: state.room.wall },
        pieces: state.pieces.map(copyPiece),
      };
    },
  },
  {
    name: "set_room",
    title: "Set room",
    description: "Rename the room or change its wall color.",
    annotations: { readOnlyHint: false },
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Name shown above the plan." },
        wall: { type: "string", enum: WALLS.slice(), description: "Wall color for the plan." },
      },
      additionalProperties: false,
    },
    run: function (args) {
      var hasName = typeof args.name === "string" && args.name.trim() !== "";
      var wall = token(args.wall);
      var hasWall = wall !== "";
      if (!hasName && !hasWall) return { error: "Pass a name or a wall." };
      if (hasName) {
        var named = cleanName(args.name);
        if (named.error) return named;
        state.room.name = named.name;
      }
      if (hasWall) {
        if (WALLS.indexOf(wall) === -1) return { error: "Unknown wall color." };
        state.room.wall = wall;
      }
      return { room: { name: state.room.name, wall: state.room.wall } };
    },
  },
  {
    name: "add_furniture",
    title: "Add furniture",
    description: "Place a new piece of furniture on the floor.",
    annotations: { readOnlyHint: false },
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Label shown on the piece." },
        kind: { type: "string", enum: KINDS.slice(), description: "Furniture type." },
        color: { type: "string", enum: COLORS.slice(), description: "Fill color." },
        x: { type: "number", minimum: 0, maximum: 100, description: "Left edge, as a percent of the floor." },
        y: { type: "number", minimum: 0, maximum: 100, description: "Top edge, as a percent of the floor." },
      },
      required: ["name", "kind"],
      additionalProperties: false,
    },
    run: function (args) {
      if (state.pieces.length >= 24) return { error: "This plan holds 24 pieces." };
      var named = cleanName(args.name);
      if (named.error) return named;
      var kind = token(args.kind);
      if (KINDS.indexOf(kind) === -1) return { error: "Unknown furniture type." };
      var color = token(args.color) || "sand";
      if (COLORS.indexOf(color) === -1) return { error: "Unknown color." };
      var x = optionalCoord(args, "x");
      if (x.error) return x;
      var y = optionalCoord(args, "y");
      if (y.error) return y;
      var size = SIZES[kind];
      var spot = x.value === null || y.value === null
        ? autoPlace(size[0], size[1])
        : place(x.value, y.value, size[0], size[1]);
      var piece = {
        id: "p" + state.nextId,
        name: named.name,
        kind: kind,
        color: color,
        x: spot.x,
        y: spot.y,
        w: size[0],
        h: size[1],
      };
      state.nextId += 1;
      state.pieces.push(piece);
      return { piece: copyPiece(piece) };
    },
  },
  {
    name: "move_furniture",
    title: "Move furniture",
    description: "Move an existing piece to a new spot on the floor.",
    annotations: { readOnlyHint: false },
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id of the piece, such as p1." },
        match: { type: "string", description: "Current name of the piece to move." },
        x: { type: "number", minimum: 0, maximum: 100, description: "Left edge, as a percent of the floor." },
        y: { type: "number", minimum: 0, maximum: 100, description: "Top edge, as a percent of the floor." },
      },
      required: ["x", "y"],
      additionalProperties: false,
    },
    run: function (args) {
      var found = findPiece(args);
      if (found.error) return found;
      var x = requireCoord(args, "x");
      if (x.error) return x;
      var y = requireCoord(args, "y");
      if (y.error) return y;
      var spot = place(x.value, y.value, found.piece.w, found.piece.h);
      found.piece.x = spot.x;
      found.piece.y = spot.y;
      return { piece: copyPiece(found.piece) };
    },
  },
  {
    name: "rename_furniture",
    title: "Rename furniture",
    description: "Change the label of a piece already in the room.",
    annotations: { readOnlyHint: false },
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id of the piece, such as p1." },
        match: { type: "string", description: "Current name of the piece to rename." },
        name: { type: "string", description: "New label." },
      },
      required: ["name"],
      additionalProperties: false,
    },
    run: function (args) {
      var found = findPiece(args);
      if (found.error) return found;
      var named = cleanName(args.name);
      if (named.error) return named;
      found.piece.name = named.name;
      return { piece: copyPiece(found.piece) };
    },
  },
  {
    name: "remove_furniture",
    title: "Remove furniture",
    description: "Take a piece off the floor.",
    annotations: { readOnlyHint: false },
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id of the piece, such as p1." },
        match: { type: "string", description: "Current name of the piece to remove." },
      },
      additionalProperties: false,
    },
    run: function (args) {
      var found = findPiece(args);
      if (found.error) return found;
      state.pieces = state.pieces.filter(function (item) { return item !== found.piece; });
      return { removed: copyPiece(found.piece) };
    },
  },
];

var PRESETS = [
  {
    id: "blue-sofa",
    label: "Add a blue sofa",
    steps: [
      { tool: "add_furniture", args: { name: "Sofa", kind: "sofa", color: "blue", x: 8, y: 58 } },
    ],
  },
  {
    id: "rename",
    label: "Rename Sofa to Cloud",
    steps: [
      { tool: "rename_furniture", args: { match: "Sofa", name: "Cloud" } },
    ],
  },
  {
    id: "furnish",
    label: "Furnish the living room",
    primary: true,
    steps: [
      { tool: "set_room", args: { name: "Living room", wall: "sage" } },
      { tool: "add_furniture", args: { name: "Rug", kind: "rug", color: "sand", x: 16, y: 30 } },
      { tool: "add_furniture", args: { name: "Sofa", kind: "sofa", color: "blue", x: 18, y: 70 } },
      { tool: "add_furniture", args: { name: "Coffee table", kind: "table", color: "oak", x: 30, y: 38 } },
      { tool: "add_furniture", args: { name: "Lamp", kind: "lamp", color: "brass", x: 78, y: 28 } },
      { tool: "add_furniture", args: { name: "Shelf", kind: "shelf", color: "ink", x: 56, y: 6 } },
    ],
  },
];

function normalizeInput(input) {
  if (input && typeof input === "object") return input;
  return {};
}

function oneLine(value) {
  try {
    return JSON.stringify(value);
  } catch (err) {
    return String(value);
  }
}

function stamp(date) {
  function pad(n, len) {
    var s = String(n);
    while (s.length < len) s = "0" + s;
    return s;
  }
  return pad(date.getHours(), 2) + ":" + pad(date.getMinutes(), 2) + ":" + pad(date.getSeconds(), 2) + "." + pad(date.getMilliseconds(), 3);
}

function renderRoom() {
  document.getElementById("room-name").textContent = state.room.name;
  document.getElementById("piece-count").textContent = pieceCountLabel(state.pieces.length);
  document.getElementById("wall-label").textContent = WALL_LABEL[state.room.wall] || state.room.wall;
  var room = document.getElementById("room");
  room.dataset.wall = state.room.wall;
  document.getElementById("empty").hidden = state.pieces.length > 0;
  var holder = document.getElementById("pieces");
  holder.replaceChildren();
  var ordered = state.pieces.slice().sort(function (a, b) {
    return (Z_INDEX[a.kind] || 1) - (Z_INDEX[b.kind] || 1);
  });
  ordered.forEach(function (piece) {
    var el = document.createElement("div");
    el.className = "piece kind-" + piece.kind + (piece.id === state.flashId ? " is-flash" : "");
    el.style.left = piece.x + "%";
    el.style.top = piece.y + "%";
    el.style.width = piece.w + "%";
    el.style.height = piece.h + "%";
    el.style.zIndex = String(Z_INDEX[piece.kind] || 1);
    el.style.background = COLOR_HEX[piece.color] || COLOR_HEX.sand;
    el.style.color = DARK_TEXT[piece.color] ? "#1b1916" : "#f7f3ea";
    var label = document.createElement("span");
    label.textContent = piece.name;
    el.appendChild(label);
    holder.appendChild(el);
  });
}

function appendLog(entry) {
  document.getElementById("log-empty").hidden = true;
  logCount += 1;
  document.getElementById("log-count").textContent = String(logCount);
  var failed = entry.result && typeof entry.result === "object" && typeof entry.result.error === "string";
  var item = document.createElement("article");
  item.className = "log-entry" + (failed ? " is-error" : "");

  var top = document.createElement("div");
  top.className = "log-top";
  var time = document.createElement("time");
  time.dateTime = entry.time.toISOString();
  time.textContent = stamp(entry.time);
  var source = document.createElement("span");
  source.className = "src";
  source.dataset.source = entry.source === "native WebMCP" ? "native" : "simulated";
  source.textContent = entry.source;
  var tool = document.createElement("code");
  tool.textContent = entry.name;
  var flag = document.createElement("span");
  flag.className = "flag " + (failed ? "err" : "ok");
  flag.textContent = failed ? "error" : "ok";
  top.appendChild(time);
  top.appendChild(source);
  top.appendChild(tool);
  top.appendChild(flag);

  function row(label, value) {
    var line = document.createElement("div");
    line.className = "log-kv";
    var key = document.createElement("span");
    key.textContent = label;
    var code = document.createElement("code");
    code.textContent = oneLine(value);
    code.title = code.textContent;
    line.appendChild(key);
    line.appendChild(code);
    return line;
  }

  item.appendChild(top);
  item.appendChild(row("args", entry.args));
  item.appendChild(row("result", entry.result));
  var log = document.getElementById("log");
  log.appendChild(item);
  function pinLog() { log.scrollTop = log.scrollHeight; }
  pinLog();
  requestAnimationFrame(pinLog);
}

function perform(name, raw, source) {
  var args = normalizeInput(raw);
  var tool = null;
  for (var i = 0; i < TOOLS.length; i += 1) {
    if (TOOLS[i].name === name) tool = TOOLS[i];
  }
  var result;
  if (!tool) result = { error: "Unknown tool." };
  else {
    try {
      result = tool.run(args) || { ok: true };
    } catch (err) {
      result = { error: err && err.message ? err.message : "Tool failed." };
    }
  }
  state.flashId = result && result.piece ? result.piece.id : null;
  appendLog({ time: new Date(), source: source, name: name, args: args, result: result });
  renderRoom();
  return result;
}

function manifestValue() {
  return TOOLS.map(function (tool) {
    return {
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    };
  });
}

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function setBusy(busy) {
  document.querySelectorAll("[data-preset]").forEach(function (button) {
    button.disabled = busy;
  });
  var layout = document.querySelector(".layout");
  if (layout) layout.setAttribute("aria-busy", busy ? "true" : "false");
}

function setStatus(text) {
  document.getElementById("run-status").textContent = text;
}

async function runPreset(preset) {
  var token = ++runToken;
  setBusy(true);
  setStatus("Local simulation · " + preset.label + ". Not a real model.");
  try {
    for (var i = 0; i < preset.steps.length; i += 1) {
      if (token !== runToken) return;
      var step = preset.steps[i];
      setStatus(
        "Step " + (i + 1) + " of " + preset.steps.length +
        " · " + step.tool + ". Local simulation, not a model."
      );
      perform(step.tool, step.args, "simulated");
      if (i < preset.steps.length - 1) await wait(380);
    }
    if (token !== runToken) return;
    setStatus("Local simulation finished · " + preset.label + ". Scripted run, not a model.");
  } finally {
    if (token === runToken) setBusy(false);
  }
}

function resetRoom() {
  runToken += 1;
  state.room = { name: "Untitled room", wall: "cream" };
  state.pieces = [];
  state.nextId = 1;
  state.flashId = null;
  setBusy(false);
  setStatus("");
  renderRoom();
}

function clearLog() {
  logCount = 0;
  document.getElementById("log").replaceChildren();
  document.getElementById("log-count").textContent = "0";
  document.getElementById("log-empty").hidden = false;
}

function renderPresets() {
  var holder = document.getElementById("presets");
  PRESETS.forEach(function (preset) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "preset" + (preset.primary ? " is-primary" : "");
    button.dataset.preset = preset.id;
    button.textContent = preset.label;
    button.addEventListener("click", function () { runPreset(preset); });
    holder.appendChild(button);
  });
}

function schemaText(schema) {
  try {
    return JSON.stringify(schema, null, 2);
  } catch (err) {
    return "{}";
  }
}

function renderTools() {
  var holder = document.getElementById("tools");
  TOOLS.forEach(function (tool) {
    var card = document.createElement("article");
    card.className = "tool";

    var head = document.createElement("div");
    head.className = "tool-head";
    var title = document.createElement("h3");
    var code = document.createElement("code");
    code.textContent = tool.name;
    title.appendChild(code);
    var pill = document.createElement("span");
    var readOnly = tool.annotations && tool.annotations.readOnlyHint;
    pill.className = "pill" + (readOnly ? " read" : "");
    pill.textContent = readOnly ? "read" : "writes";
    head.appendChild(title);
    head.appendChild(pill);

    var desc = document.createElement("p");
    desc.className = "tool-desc";
    desc.textContent = tool.description;

    var pre = document.createElement("pre");
    pre.className = "schema";
    pre.textContent = schemaText(tool.inputSchema);

    var form = document.createElement("form");
    form.className = "tool-form";
    form.dataset.tool = tool.name;
    var props = tool.inputSchema.properties || {};
    var required = {};
    (tool.inputSchema.required || []).forEach(function (key) { required[key] = true; });
    Object.keys(props).forEach(function (key) {
      form.appendChild(fieldControl(key, props[key], !!required[key]));
    });
    var submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Call tool";
    form.appendChild(submit);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      perform(tool.name, readForm(form), "simulated");
    });

    card.appendChild(head);
    card.appendChild(desc);
    card.appendChild(pre);
    card.appendChild(form);
    holder.appendChild(card);
  });
}

function fieldControl(name, schema, required) {
  var wrap = document.createElement("label");
  var half = schema.type === "number" || !!schema.enum;
  if (!half) wrap.className = "wide";
  var caption = document.createElement("span");
  caption.textContent = name + (required ? " *" : "");
  var control;
  if (schema.enum) {
    control = document.createElement("select");
    var blank = document.createElement("option");
    blank.value = "";
    blank.textContent = required ? "Choose…" : "Optional";
    control.appendChild(blank);
    schema.enum.forEach(function (value) {
      var opt = document.createElement("option");
      opt.value = value;
      opt.textContent = value;
      control.appendChild(opt);
    });
  } else if (schema.type === "number") {
    control = document.createElement("input");
    control.type = "number";
    if (schema.minimum != null) control.min = String(schema.minimum);
    if (schema.maximum != null) control.max = String(schema.maximum);
    control.step = "1";
    control.inputMode = "decimal";
  } else {
    control = document.createElement("input");
    control.type = "text";
    control.maxLength = 40;
    control.autocomplete = "off";
  }
  control.dataset.field = name;
  control.dataset.type = schema.type || "string";
  control.required = required;
  wrap.appendChild(caption);
  wrap.appendChild(control);
  return wrap;
}

function readForm(form) {
  var args = {};
  form.querySelectorAll("[data-field]").forEach(function (field) {
    var key = field.getAttribute("data-field");
    var type = field.getAttribute("data-type");
    var raw = field.value;
    if (raw.trim() === "") return;
    args[key] = type === "number" ? Number(raw) : raw.trim();
  });
  return args;
}

function selectTab(name) {
  document.querySelectorAll("[data-tab]").forEach(function (tab) {
    var on = tab.getAttribute("data-tab") === name;
    tab.setAttribute("aria-selected", on ? "true" : "false");
    tab.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll("[data-panel]").forEach(function (panel) {
    panel.hidden = panel.getAttribute("data-panel") !== name;
  });
}

function modelTool(tool) {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
    execute: function (input) {
      return perform(tool.name, input, "native WebMCP");
    },
  };
}

function managerTool(tool) {
  return {
    name: tool.name,
    execute: function (input) {
      return perform(tool.name, input, "native WebMCP");
    },
    naturalLanguageProperties: {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    },
  };
}

function errorText(err) {
  var name = err && err.name ? err.name : "Error";
  var message = err && err.message ? String(err.message) : String(err);
  var text = name + ": " + message;
  return text.length > 140 ? text.slice(0, 137) + "…" : text;
}

async function registerTools(entry) {
  var registered = 0;
  for (var i = 0; i < TOOLS.length; i += 1) {
    var def = entry.shape === "toolManager" ? managerTool(TOOLS[i]) : modelTool(TOOLS[i]);
    try {
      await Promise.resolve(entry.target.registerTool(def));
      registered += 1;
    } catch (err) {
      setBadge(
        true,
        registered + " of " + TOOLS.length + " tools registered on " + entry.via + ". " + errorText(err)
      );
      document.getElementById("manifest-note").textContent =
        "Registration on " + entry.via + " stopped early. The JSON below is the full tool list.";
      return;
    }
  }
  setBadge(true, registered + " tools registered via " + entry.via + ".");
  document.getElementById("manifest-note").textContent =
    "Registered via " + entry.via + ". Execute callbacks are omitted from this JSON.";
}

function fillManifest() {
  document.getElementById("manifest").value = JSON.stringify(manifestValue(), null, 2);
}

async function copyManifest() {
  var text = document.getElementById("manifest").value;
  var button = document.getElementById("copy-manifest");
  var copied = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch (err) {
    copied = false;
  }
  if (!copied) {
    var area = document.getElementById("manifest");
    area.focus();
    area.select();
    try {
      copied = document.execCommand("copy");
    } catch (err) {
      copied = false;
    }
  }
  button.textContent = copied ? "Copied" : "Select the JSON and copy it";
  window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(function () {
    button.textContent = "Copy JSON";
  }, 1600);
}

function init() {
  renderRoom();
  renderPresets();
  renderTools();
  fillManifest();

  document.getElementById("reset-room").addEventListener("click", resetRoom);
  document.getElementById("clear-log").addEventListener("click", clearLog);
  document.getElementById("copy-manifest").addEventListener("click", function () {
    copyManifest();
  });
  document.querySelectorAll("[data-tab]").forEach(function (tab) {
    tab.addEventListener("click", function () {
      selectTab(tab.getAttribute("data-tab"));
    });
  });

  if (location.hash === "#manifest") selectTab("manifest");

  var entry = detectWebMCP();
  if (!entry) {
    setBadge(false, "No modelContext.registerTool in this browser. Simulated calls still run below.");
    document.getElementById("manifest-note").textContent =
      "Native WebMCP is not in this browser. This is the list the page would pass to registerTool.";
  } else {
    setBadge(true, "Registering tools on " + entry.via + "…");
    registerTools(entry).catch(function (err) {
      setBadge(true, "Registration failed. " + errorText(err));
    });
  }

  var requested = "";
  try {
    requested = new URLSearchParams(location.search).get("run") || "";
  } catch (err) {
    requested = "";
  }
  if (requested) {
    var preset = null;
    for (var i = 0; i < PRESETS.length; i += 1) {
      if (PRESETS[i].id === requested) preset = PRESETS[i];
    }
    if (preset) runPreset(preset);
  }
}

init();
