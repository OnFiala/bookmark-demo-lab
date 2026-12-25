(function () {
  const STORAGE_KEY = "codex-devin-review-board-v1";

  const EXAMPLE = {
    isExample: true,
    task: "Example task: add a /health route to a tiny notes API",
    left: {
      label: "Codex",
      notes:
        "Example notes only. Imagined run: added GET /health and a one-line README mention. Tests were not run in this sample.",
      paste: [
        "src/server.js",
        "src/routes/health.js",
        "README.md",
        "+ app.get('/health', healthHandler)",
        "+ return { ok: true }",
      ].join("\n"),
      minutes: "18",
      effort: "3",
    },
    right: {
      label: "Devin",
      notes:
        "Example notes only. Imagined run: added GET /health, a JSON body with uptime, and a short comment in the route file.",
      paste: [
        "src/server.js",
        "src/routes/health.js",
        "src/routes/health.test.js",
        "+ app.get('/health', healthHandler)",
        "+ return { ok: true, uptime: process.uptime() }",
      ].join("\n"),
      minutes: "24",
      effort: "2",
    },
    prefer: "none",
  };

  const EMPTY = {
    isExample: false,
    task: "",
    left: { label: "Codex", notes: "", paste: "", minutes: "", effort: "" },
    right: { label: "Devin", notes: "", paste: "", minutes: "", effort: "" },
    prefer: "none",
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    banner: $("example-banner"),
    task: $("task-name"),
    labelLeft: $("label-left"),
    labelRight: $("label-right"),
    notesLeft: $("notes-left"),
    notesRight: $("notes-right"),
    pasteLeft: $("paste-left"),
    pasteRight: $("paste-right"),
    minutesLeft: $("minutes-left"),
    minutesRight: $("minutes-right"),
    effortLeft: $("effort-left"),
    effortRight: $("effort-right"),
    diffLeft: $("diff-left"),
    diffRight: $("diff-right"),
    diffLeftTitle: $("diff-left-title"),
    diffRightTitle: $("diff-right-title"),
    uniqueLeft: $("unique-left"),
    uniqueRight: $("unique-right"),
    uniqueLeftTitle: $("unique-left-title"),
    uniqueRightTitle: $("unique-right-title"),
    summary: $("summary-grid"),
    preferLeftLabel: $("prefer-left-label"),
    preferRightLabel: $("prefer-right-label"),
    preferStatus: $("prefer-status"),
    reset: $("btn-reset"),
    clear: $("btn-clear"),
  };

  function effortRadios(container, name) {
    container.innerHTML = "";
    for (let n = 1; n <= 5; n += 1) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = name;
      input.value = String(n);
      const span = document.createElement("span");
      span.textContent = String(n);
      label.append(input, span);
      container.append(label);
    }
  }

  function selectedEffort(name) {
    const checked = document.querySelector(`input[name="${name}"]:checked`);
    return checked ? checked.value : "";
  }

  function setEffort(name, value) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((input) => {
      input.checked = input.value === String(value);
    });
  }

  function selectedPrefer() {
    const checked = document.querySelector('input[name="prefer"]:checked');
    return checked ? checked.value : "none";
  }

  function setPrefer(value) {
    const next = value === "left" || value === "right" ? value : "none";
    document.querySelectorAll('input[name="prefer"]').forEach((input) => {
      input.checked = input.value === next;
    });
  }

  function splitLines(text) {
    if (!text) return [];
    const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    return lines;
  }

  function lineDiff(leftText, rightText) {
    const leftLines = splitLines(leftText);
    const rightLines = splitLines(rightText);
    const leftSet = new Set(leftLines);
    const rightSet = new Set(rightLines);
    return {
      leftLines,
      rightLines,
      onlyLeft: leftLines.filter((line) => !rightSet.has(line)),
      onlyRight: rightLines.filter((line) => !leftSet.has(line)),
      leftSet,
      rightSet,
    };
  }

  function uniquePreserve(lines) {
    const seen = new Set();
    const out = [];
    lines.forEach((line) => {
      if (seen.has(line)) return;
      seen.add(line);
      out.push(line);
    });
    return out;
  }

  function fillList(list, lines, emptyText, className) {
    list.innerHTML = "";
    if (!lines.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = emptyText;
      list.append(li);
      return;
    }
    lines.forEach((line) => {
      const li = document.createElement("li");
      if (className) li.className = className;
      li.textContent = line === "" ? "(blank line)" : line;
      list.append(li);
    });
  }

  function fillDiff(list, lines, otherSet, sideClass) {
    list.innerHTML = "";
    if (!lines.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No pasted lines yet.";
      list.append(li);
      return;
    }
    lines.forEach((line) => {
      const li = document.createElement("li");
      if (!otherSet.has(line)) li.className = sideClass;
      li.textContent = line === "" ? "(blank line)" : line;
      list.append(li);
    });
  }

  function displayMinutes(value) {
    return value === "" || value == null ? "—" : String(value);
  }

  function displayEffort(value) {
    return value ? `${value} / 5` : "—";
  }

  function sameAsExample(state) {
    return (
      state.task === EXAMPLE.task &&
      state.left.label === EXAMPLE.left.label &&
      state.right.label === EXAMPLE.right.label &&
      state.left.notes === EXAMPLE.left.notes &&
      state.right.notes === EXAMPLE.right.notes &&
      state.left.paste === EXAMPLE.left.paste &&
      state.right.paste === EXAMPLE.right.paste &&
      String(state.left.minutes) === String(EXAMPLE.left.minutes) &&
      String(state.right.minutes) === String(EXAMPLE.right.minutes) &&
      String(state.left.effort) === String(EXAMPLE.left.effort) &&
      String(state.right.effort) === String(EXAMPLE.right.effort)
    );
  }

  function readState() {
    const state = {
      isExample: false,
      task: els.task.value,
      left: {
        label: els.labelLeft.value.trim() || "Codex",
        notes: els.notesLeft.value,
        paste: els.pasteLeft.value,
        minutes: els.minutesLeft.value,
        effort: selectedEffort("effort-left"),
      },
      right: {
        label: els.labelRight.value.trim() || "Devin",
        notes: els.notesRight.value,
        paste: els.pasteRight.value,
        minutes: els.minutesRight.value,
        effort: selectedEffort("effort-right"),
      },
      prefer: selectedPrefer(),
    };
    state.isExample = sameAsExample(state);
    return state;
  }

  function writeState(state) {
    els.banner.dataset.example = state.isExample ? "true" : "false";
    els.banner.hidden = !state.isExample;
    els.task.value = state.task;
    els.labelLeft.value = state.left.label;
    els.labelRight.value = state.right.label;
    els.notesLeft.value = state.left.notes;
    els.notesRight.value = state.right.notes;
    els.pasteLeft.value = state.left.paste;
    els.pasteRight.value = state.right.paste;
    els.minutesLeft.value = state.left.minutes;
    els.minutesRight.value = state.right.minutes;
    setEffort("effort-left", state.left.effort);
    setEffort("effort-right", state.right.effort);
    setPrefer(state.prefer);
    render();
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(readState()));
    } catch (_err) {
      /* Private mode or blocked storage: the board still works in memory. */
    }
  }

  function loadStored() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.left || !parsed.right) return null;
      return parsed;
    } catch (_err) {
      return null;
    }
  }

  function markDirty() {
    render();
    persist();
  }

  function render() {
    const state = readState();
    els.banner.dataset.example = state.isExample ? "true" : "false";
    els.banner.hidden = !state.isExample;
    const leftName = state.left.label;
    const rightName = state.right.label;
    const diff = lineDiff(state.left.paste, state.right.paste);
    const onlyLeft = uniquePreserve(diff.onlyLeft);
    const onlyRight = uniquePreserve(diff.onlyRight);

    els.diffLeftTitle.textContent = leftName;
    els.diffRightTitle.textContent = rightName;
    els.uniqueLeftTitle.textContent = `Only on ${leftName}`;
    els.uniqueRightTitle.textContent = `Only on ${rightName}`;
    els.preferLeftLabel.textContent = leftName;
    els.preferRightLabel.textContent = rightName;

    fillDiff(els.diffLeft, diff.leftLines, diff.rightSet, "only-left");
    fillDiff(els.diffRight, diff.rightLines, diff.leftSet, "only-right");
    fillList(els.uniqueLeft, onlyLeft, "No unique lines.");
    fillList(els.uniqueRight, onlyRight, "No unique lines.");

    const shared = uniquePreserve(
      diff.leftLines.filter((line) => diff.rightSet.has(line))
    ).length;

    els.summary.innerHTML = "";
    const rows = [
      [`${leftName} minutes`, displayMinutes(state.left.minutes)],
      [`${rightName} minutes`, displayMinutes(state.right.minutes)],
      [`${leftName} review effort`, displayEffort(state.left.effort)],
      [`${rightName} review effort`, displayEffort(state.right.effort)],
      ["Shared pasted lines", String(shared)],
      [
        "Lines that differ",
        `${onlyLeft.length} only on ${leftName}, ${onlyRight.length} only on ${rightName}`,
      ],
    ];
    rows.forEach(([label, value]) => {
      const wrap = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      wrap.append(dt, dd);
      els.summary.append(wrap);
    });

    if (state.prefer === "left") {
      els.preferStatus.textContent = `You marked ${leftName} as the preferred side.`;
    } else if (state.prefer === "right") {
      els.preferStatus.textContent = `You marked ${rightName} as the preferred side.`;
    } else {
      els.preferStatus.textContent = "No preferred side marked.";
    }
  }

  effortRadios(els.effortLeft, "effort-left");
  effortRadios(els.effortRight, "effort-right");

  const stored = loadStored();
  writeState(stored || EXAMPLE);

  [
    els.task,
    els.labelLeft,
    els.labelRight,
    els.notesLeft,
    els.notesRight,
    els.pasteLeft,
    els.pasteRight,
    els.minutesLeft,
    els.minutesRight,
  ].forEach((el) => {
    el.addEventListener("input", markDirty);
  });

  document.querySelectorAll('input[name="effort-left"], input[name="effort-right"], input[name="prefer"]').forEach((el) => {
    el.addEventListener("change", markDirty);
  });

  els.reset.addEventListener("click", () => {
    writeState(EXAMPLE);
    persist();
  });

  els.clear.addEventListener("click", () => {
    writeState(EMPTY);
    persist();
  });
})();
