/**
 * Pack tasks onto N parallel agent lanes.
 * A wave is one beat of wall-clock time. Tasks in the same wave run together,
 * and two tasks that share a file are never placed in the same wave.
 * Each task is assumed to take one step. Speedup = tasks / waves.
 */

const MAX_TASKS = 80;
const EXACT_LIMIT = 12;

export function parseList(text) {
  const tasks = [];
  const errors = [];
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) {
      errors.push({
        line: i + 1,
        message: "Missing colon. Use name: file1, file2.",
      });
      continue;
    }
    const name = line.slice(0, colon).trim();
    if (!name) {
      errors.push({ line: i + 1, message: "Task name is empty." });
      continue;
    }
    if (tasks.length >= MAX_TASKS) {
      errors.push({
        line: i + 1,
        message: `Stopped after ${MAX_TASKS} tasks so the plan stays instant.`,
      });
      break;
    }
    const files = dedupe(
      line
        .slice(colon + 1)
        .split(",")
        .map(cleanFile)
        .filter(Boolean),
    );
    tasks.push({ name, files });
  }
  return { tasks, errors };
}

export function plan(tasks, laneCount) {
  const lanes = clamp(laneCount, 2, 8);
  const groups = fileGroups(tasks);
  const fileBound = groups.reduce((max, group) => Math.max(max, group.taskIds.length), 1);
  const laneBound = tasks.length === 0 ? 0 : Math.ceil(tasks.length / lanes);
  const lowerBound = tasks.length === 0 ? 0 : Math.max(fileBound, laneBound);
  if (tasks.length === 0) {
    return {
      waves: [],
      laneCount: lanes,
      groups,
      fileBound: 0,
      laneBound: 0,
      lowerBound: 0,
      optimal: true,
    };
  }

  const exact = tasks.length <= EXACT_LIMIT ? exactSchedule(tasks, lanes) : null;
  const waves = exact || heuristicSchedule(tasks, lanes);
  return {
    waves,
    laneCount: lanes,
    groups,
    fileBound,
    laneBound,
    lowerBound,
    optimal: exact !== null,
  };
}

export function formatSpeed(taskCount, waves) {
  if (!taskCount || !waves) return "—";
  const rounded = Math.round((taskCount / waves) * 100) / 100;
  const text = rounded
    .toFixed(2)
    .replace(/0$/, "")
    .replace(/\.0$/, "");
  return `${text}×`;
}

function cleanFile(token) {
  let file = token.trim();
  if (file.length >= 2) {
    const quote = file[0];
    if ((quote === '"' || quote === "'") && file.endsWith(quote)) {
      file = file.slice(1, -1).trim();
    }
  }
  if (file.startsWith("./")) file = file.slice(2);
  return file;
}

function dedupe(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function fileGroups(tasks) {
  const owners = new Map();
  tasks.forEach((task, index) => {
    for (const file of task.files) {
      if (!owners.has(file)) owners.set(file, []);
      owners.get(file).push(index);
    }
  });
  const groups = [];
  for (const [file, taskIds] of owners) {
    if (taskIds.length > 1) groups.push({ file, taskIds });
  }
  groups.sort((a, b) => b.taskIds.length - a.taskIds.length || a.file.localeCompare(b.file));
  return groups;
}

function conflictSets(tasks) {
  const sets = tasks.map(() => new Set());
  for (const group of fileGroups(tasks)) {
    for (const left of group.taskIds) {
      for (const right of group.taskIds) {
        if (left !== right) sets[left].add(right);
      }
    }
  }
  return sets;
}

function exactSchedule(tasks, laneCount) {
  const n = tasks.length;
  const sets = conflictSets(tasks);
  const conf = sets.map((set) => {
    let mask = 0;
    for (const other of set) mask |= 1 << other;
    return mask;
  });
  const total = 1 << n;
  const valid = [];
  for (let mask = 1; mask < total; mask++) {
    let count = 0;
    let ok = true;
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) === 0) continue;
      count++;
      if (count > laneCount || (conf[i] & mask) !== 0) {
        ok = false;
        break;
      }
    }
    if (ok) valid.push(mask);
  }

  const dp = new Uint8Array(total);
  const prev = new Int32Array(total);
  const choice = new Int32Array(total);
  prev.fill(-1);
  for (let mask = 0; mask < total; mask++) {
    if (mask !== 0 && dp[mask] === 0) continue;
    const base = mask === 0 ? 0 : dp[mask];
    for (const wave of valid) {
      if ((mask & wave) !== 0) continue;
      const next = mask | wave;
      const score = base + 1;
      if (prev[next] === -1 || score < dp[next]) {
        dp[next] = score;
        prev[next] = mask;
        choice[next] = wave;
      }
    }
  }

  const full = total - 1;
  if (prev[full] === -1) return null;
  const masks = [];
  let cursor = full;
  while (cursor > 0) {
    masks.push(choice[cursor]);
    cursor = prev[cursor];
  }
  masks.reverse();
  const waves = masks.map((mask) => {
    const ids = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) ids.push(i);
    return ids;
  });
  return assignLanes(waves, tasks, laneCount);
}

function heuristicSchedule(tasks, laneCount) {
  const sets = conflictSets(tasks);
  const degree = sets.map((set) => set.size);
  const indexes = tasks.map((_, index) => index);
  const by = (cmp) => indexes.slice().sort(cmp);
  const orders = [
    by((a, b) => degree[b] - degree[a] || tasks[b].files.length - tasks[a].files.length || a - b),
    by((a, b) => tasks[b].files.length - tasks[a].files.length || degree[b] - degree[a] || a - b),
    indexes,
    indexes.slice().reverse(),
  ];
  let best = null;
  for (const order of orders) {
    const grid = pack(tasks, laneCount, order);
    if (!best || grid.length < best.length) best = grid;
  }
  return best;
}

function pack(tasks, laneCount, order) {
  const waves = [];
  const filesInWave = [];
  for (const id of order) {
    const files = tasks[id].files;
    let placed = false;
    for (let wave = 0; wave < waves.length; wave++) {
      if (waves[wave].length >= laneCount) continue;
      if (files.some((file) => filesInWave[wave].has(file))) continue;
      waves[wave].push(id);
      for (const file of files) filesInWave[wave].add(file);
      placed = true;
      break;
    }
    if (!placed) {
      waves.push([id]);
      filesInWave.push(new Set(files));
    }
  }
  return assignLanes(waves, tasks, laneCount);
}

function assignLanes(waves, tasks, laneCount) {
  const grid = waves.map(() => Array(laneCount).fill(null));
  const load = Array(laneCount).fill(0);
  waves.forEach((ids, wave) => {
    const sorted = ids.slice().sort((a, b) => tasks[a].name.localeCompare(tasks[b].name) || a - b);
    const lanes = Array.from({ length: laneCount }, (_, index) => index).sort(
      (a, b) => load[a] - load[b] || a - b,
    );
    sorted.forEach((id, index) => {
      const lane = lanes[index];
      grid[wave][lane] = id;
      load[lane] += 1;
    });
  });
  return grid;
}

function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function h(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    }
    else node.setAttribute(key, value);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function explain(result, taskCount, curve) {
  if (taskCount === 0) return "Add a task line to estimate a speedup versus one agent.";
  const waves = result.waves.length;
  const speed = formatSpeed(taskCount, waves);
  const sentences = [
    `Estimated ${speed} versus one agent: ${plural(taskCount, "step")} alone, ${plural(waves, "wave")} with ${plural(result.laneCount, "lane")}.`,
  ];
  if (result.fileBound > 1) {
    const hottest = result.groups[0];
    sentences.push(
      `${hottest.file} is shared by ${plural(hottest.taskIds.length, "task")}, so those writes stay serialized.`,
    );
  } else {
    sentences.push("No shared files, so only the lane count limits the plan.");
  }
  const best = curve.reduce((min, item) => Math.min(min, item.waves.length), Infinity);
  if (waves === best && result.laneCount < 8 && curve[curve.length - 1].waves.length === waves) {
    sentences.push("More lanes will not make this plan shorter.");
  } else if (waves > best) {
    const bestLanes = curve.findIndex((item) => item.waves.length === best) + 2;
    sentences.push(`${bestLanes} lanes would finish in ${plural(best, "wave")}.`);
  }
  return sentences.join(" ");
}

function render(curve, laneCount, errors, onPick) {
  const result = curve[laneCount - 2];
  const tasks = curve.tasks;
  const summary = document.querySelector("#summary");
  const scale = document.querySelector("#scale");
  const board = document.querySelector("#board");
  const conflicts = document.querySelector("#conflicts");
  const warnings = document.querySelector("#warnings");
  summary.replaceChildren();
  scale.replaceChildren();
  board.replaceChildren();
  conflicts.replaceChildren();
  warnings.replaceChildren();

  if (errors.length) {
    warnings.append(
      h(
        "div",
        { class: "warning", role: "status" },
        ...errors.map((error) => h("p", null, `Line ${error.line}: ${error.message}`)),
      ),
    );
  }

  const waves = result.waves.length;
  summary.append(
    h(
      "div",
      { class: "stats" },
      stat("Tasks", String(tasks.length)),
      stat("Waves", String(waves), null, "makespan"),
      stat("One agent", String(tasks.length), tasks.length === 1 ? "step" : "steps"),
      stat("Est. speedup", formatSpeed(tasks.length, waves), "vs one agent", "speedup", true),
    ),
    h("p", { class: "why" }, explain(result, tasks.length, curve)),
  );

  curve.forEach((item, index) => {
    const count = index + 2;
    const plateau = item.waves.length === curve[curve.length - 1].waves.length && count > 2 && curve[index - 1].waves.length === item.waves.length;
    scale.append(
      h(
        "button",
        {
          type: "button",
          class: plateau ? "is-plateau" : "",
          "aria-pressed": count === laneCount ? "true" : "false",
          onclick: () => onPick(count),
        },
        h("strong", null, `${count} lanes`),
        h("em", null, formatSpeed(tasks.length, item.waves.length)),
      ),
    );
  });

  if (tasks.length === 0) {
    board.append(h("p", { class: "empty" }, "Add a task line — name, colon, then the files it touches."));
  } else {
    for (let lane = 0; lane < result.laneCount; lane++) {
      board.append(renderLane(tasks, result.waves, lane));
    }
  }

  const conflictBlock = renderConflicts(tasks, result);
  if (conflictBlock) conflicts.append(conflictBlock);
}

function stat(label, value, note, field, speed) {
  return h(
    "article",
    { class: speed ? "stat stat-speed" : "stat" },
    h("span", null, label),
    h("strong", field ? { "data-field": field } : null, value),
    note ? h("small", null, note) : null,
  );
}

function renderLane(tasks, waves, lane) {
  const used = waves.some((wave) => wave[lane] != null);
  const count = waves.reduce((sum, wave) => sum + (wave[lane] != null ? 1 : 0), 0);
  const body = used
    ? waves.map((wave, index) => {
        const id = wave[lane];
        if (id == null) {
          return h(
            "div",
            { class: "slot is-idle" },
            h("div", { class: "slot-top" }, h("span", { class: "wave" }, `W${index + 1}`), "Idle"),
          );
        }
        const task = tasks[id];
        return h(
          "div",
          { class: "slot" },
          h(
            "div",
            { class: "slot-top" },
            h("span", { class: "wave" }, `W${index + 1}`),
            h("span", { class: "task-name" }, task.name),
          ),
          h(
            "div",
            { class: "files" },
            task.files.length
              ? task.files.map((file) => h("span", { class: "file" }, file))
              : h("span", { class: "nofile" }, "no files"),
          ),
        );
      })
    : [h("p", { class: "unused" }, "Unused in this plan.")];

  return h(
    "article",
    { class: "lane", "data-lane": String(lane) },
    h(
      "header",
      { class: "lane-head" },
      h("h2", null, `Lane ${lane + 1}`),
      h("span", null, count === 1 ? "1 task" : `${count} tasks`),
    ),
    ...body,
  );
}

function renderConflicts(tasks, result) {
  if (tasks.length === 0) return null;
  const placed = new Map();
  result.waves.forEach((wave, waveIndex) => {
    wave.forEach((id, lane) => {
      if (id != null) placed.set(id, { wave: waveIndex, lane });
    });
  });

  if (result.groups.length === 0) {
    return h(
      "div",
      { class: "conflicts" },
      h("h2", null, "Must serialize"),
      h(
        "article",
        { class: "conflict is-clear" },
        h("h3", null, "No shared files"),
        h("p", { class: "meta" }, "Every task can sit beside the others. Extra waiting only comes from running out of lanes."),
      ),
    );
  }

  const cards = result.groups.map((group) => {
    const ordered = group.taskIds.slice().sort((a, b) => placed.get(a).wave - placed.get(b).wave || a - b);
    return h(
      "article",
      { class: "conflict" },
      h("h3", null, group.file),
      h("p", { class: "meta" }, `${plural(group.taskIds.length, "task")} · one at a time`),
      h(
        "ol",
        null,
        ...ordered.map((id) => {
          const label = `Wave ${placed.get(id).wave + 1} · ${tasks[id].name}`;
          return h("li", { title: label }, label);
        }),
      ),
    );
  });

  return h(
    "div",
    { class: "conflicts" },
    h("h2", null, "Must serialize"),
    h("div", { class: "conflict-grid" }, ...cards),
  );
}

function init() {
  const textarea = document.querySelector("#tasks");
  const slider = document.querySelector("#lanes");
  const laneOut = document.querySelector("#lane-out");
  const reset = document.querySelector("#reset");
  let curve = null;
  let timer = 0;

  function paint() {
    const laneCount = clamp(Number(slider.value), 2, 8);
    slider.value = String(laneCount);
    laneOut.textContent = String(laneCount);
    render(curve, laneCount, curve.errors, (count) => {
      slider.value = String(count);
      paint();
    });
  }

  function recompute() {
    const parsed = parseList(textarea.value);
    curve = [];
    for (let lanes = 2; lanes <= 8; lanes++) curve.push(plan(parsed.tasks, lanes));
    curve.tasks = parsed.tasks;
    curve.errors = parsed.errors;
    paint();
  }

  textarea.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(recompute, 40);
  });
  slider.addEventListener("input", paint);
  reset.addEventListener("click", () => {
    textarea.value = textarea.defaultValue;
    recompute();
  });
  recompute();
}

if (typeof document !== "undefined") init();
