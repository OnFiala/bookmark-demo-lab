const SEED = [
  {
    id: "wt-1",
    name: "feat/auth-refresh",
    branch: "feat/auth-refresh",
    path: "~/wt/auth-refresh",
    status: "running",
    agent: "Bruce",
    task: "Rewiring session cookies",
  },
  {
    id: "wt-2",
    name: "fix/login-race",
    branch: "fix/login-race",
    path: "~/wt/login-race",
    status: "dirty",
    agent: "Codex",
    task: "3 uncommitted files",
  },
  {
    id: "wt-3",
    name: "demo/lock-screen",
    branch: "cursor/dynamic-island",
    path: "~/wt/lock-screen",
    status: "waiting",
    agent: "Bruce",
    task: "Waiting on screenshot QA",
  },
  {
    id: "wt-4",
    name: "chore/vite-mpa",
    branch: "chore/vite-mpa",
    path: "~/wt/vite-mpa",
    status: "idle",
    agent: null,
    task: "Clean. Last commit 14m ago",
  },
  {
    id: "wt-5",
    name: "spike/yeet-api",
    branch: "spike/yeet-api",
    path: "~/wt/yeet-api",
    status: "conflict",
    agent: "Codex",
    task: "Merge conflict in wrangler.toml",
  },
  {
    id: "wt-6",
    name: "docs/readme-polish",
    branch: "docs/readme-polish",
    path: "~/wt/readme-polish",
    status: "idle",
    agent: null,
    task: "Ready to merge",
  },
];

const treesEl = document.querySelector("#trees");
const emptyEl = document.querySelector("#empty");
const countEl = document.querySelector("#chrome-count");
const undoBtn = document.querySelector("#btn-undo");
const yeetAllBtn = document.querySelector("#btn-yeet-all");
const reseedBtn = document.querySelector("#btn-reseed");
const toastEl = document.querySelector("#toast");
const toastText = document.querySelector("#toast-text");
const toastUndo = document.querySelector("#toast-undo");
const poofLayer = document.querySelector("#poof-layer");

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let trees = structuredClone(SEED);
let selectedId = trees[0]?.id ?? null;
const undoStack = [];
const inflight = new Set();
let toastTimer = 0;
let yeetingAll = false;

function render() {
  treesEl.replaceChildren();
  trees.forEach((tree) => treesEl.append(rowEl(tree)));
  syncChrome();
}

function rowEl(tree) {
  const li = document.createElement("li");
  li.className = "row";
  li.dataset.id = tree.id;
  if (tree.id === selectedId) li.classList.add("is-selected");

  const swipe = document.createElement("div");
  swipe.className = "row-swipe";
  swipe.textContent = "YEET";

  const card = document.createElement("article");
  card.className = "card";
  card.tabIndex = 0;
  card.setAttribute("aria-label", `${tree.name}, ${tree.status}`);

  const pip = document.createElement("span");
  pip.className = `pip ${tree.status}`;
  pip.title = tree.status;

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.innerHTML = `
    <p class="name">${escapeHtml(tree.name)}</p>
    <p class="sub">${escapeHtml(tree.branch)} · ${escapeHtml(tree.path)}</p>
    <p class="task">${tree.agent ? escapeHtml(tree.agent) + " · " : ""}${escapeHtml(tree.task)}</p>
  `;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "yeet";
  btn.textContent = "YEET";
  btn.setAttribute("aria-label", `Yeet ${tree.name}`);
  btn.addEventListener("click", (event) => {
    event.stopPropagation();
    yeet(tree.id);
  });

  card.append(pip, meta, btn);
  card.addEventListener("click", () => select(tree.id));
  card.addEventListener("focus", () => select(tree.id));

  li.append(swipe, card);
  bindSwipe(li, tree.id);
  return li;
}

function syncChrome() {
  const n = trees.length;
  const animating = Boolean(treesEl.querySelector(".is-yeeting, .is-collapsing"));
  countEl.textContent = n === 0 ? "quiet" : `${n} live`;
  emptyEl.hidden = !(n === 0 && !animating);
  treesEl.hidden = n === 0 && !animating;
  undoBtn.disabled = undoStack.length === 0;
  yeetAllBtn.disabled = n === 0 || yeetingAll;
}

function select(id) {
  selectedId = id;
  for (const row of treesEl.querySelectorAll(".row")) {
    row.classList.toggle("is-selected", row.dataset.id === id);
  }
}

function yeet(id, { fromAll = false } = {}) {
  if (inflight.has(id)) return;
  const index = trees.findIndex((t) => t.id === id);
  if (index === -1) return;
  const row = treesEl.querySelector(`[data-id="${id}"]`);
  const tree = trees[index];

  inflight.add(id);
  undoStack.push({ tree, index });
  trees.splice(index, 1);

  if (selectedId === id) {
    selectedId = trees[Math.min(index, trees.length - 1)]?.id ?? null;
  }

  if (!fromAll) showToast(`Yeeted ${tree.name}`);
  burst(row);

  const finish = () => {
    inflight.delete(id);
    row?.remove();
    if (trees.length === 0 && inflight.size === 0) {
      treesEl.replaceChildren();
    } else {
      for (const el of treesEl.querySelectorAll(".row")) {
        el.classList.toggle("is-selected", el.dataset.id === selectedId);
      }
    }
    syncChrome();
  };

  if (!row || reduceMotion) {
    finish();
    return;
  }

  row.classList.add("is-yeeting");
  window.setTimeout(() => {
    row.classList.add("is-collapsing");
    window.setTimeout(finish, 300);
  }, 280);
}

function undo() {
  const last = undoStack.pop();
  if (!last) return;
  const { tree, index } = last;
  const at = Math.min(index, trees.length);
  trees.splice(at, 0, tree);
  selectedId = tree.id;
  render();
  const row = treesEl.querySelector(`[data-id="${tree.id}"]`);
  row?.classList.add("is-entering");
  showToast(`Restored ${tree.name}`, { undo: false });
  syncChrome();
}

function reseed() {
  trees = structuredClone(SEED);
  selectedId = trees[0].id;
  undoStack.length = 0;
  inflight.clear();
  yeetingAll = false;
  hideToast();
  render();
}

async function yeetAll() {
  if (yeetingAll || trees.length === 0) return;
  yeetingAll = true;
  syncChrome();
  const ids = trees.map((t) => t.id);
  for (const id of ids) {
    yeet(id, { fromAll: true });
    await wait(reduceMotion ? 40 : 120);
  }
  yeetingAll = false;
  showToast("Yeeted every worktree");
  syncChrome();
}

function showToast(text, { undo: canUndo = true } = {}) {
  toastText.textContent = text;
  toastUndo.hidden = !canUndo;
  toastEl.hidden = false;
  toastEl.classList.remove("is-in");
  void toastEl.offsetWidth;
  toastEl.classList.add("is-in");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, 4200);
}

function hideToast() {
  toastEl.hidden = true;
  toastEl.classList.remove("is-in");
}

function burst(row) {
  if (!row || reduceMotion) return;
  const btn = row.querySelector(".yeet");
  const rect = (btn || row).getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  for (let i = 0; i < 12; i += 1) {
    const speck = document.createElement("span");
    speck.className = "speck";
    const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
    const dist = 28 + Math.random() * 42;
    speck.style.left = `${x}px`;
    speck.style.top = `${y}px`;
    speck.style.background = i % 3 === 0 ? "#5eead4" : i % 3 === 1 ? "#ff6b4a" : "#fbbf24";
    speck.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    speck.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
    poofLayer.append(speck);
    speck.addEventListener("animationend", () => speck.remove());
  }
}

function bindSwipe(row, id) {
  const card = row.querySelector(".card");
  let startX = 0;
  let dx = 0;
  let tracking = false;
  let pointerId = null;

  row.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".yeet")) return;
    tracking = true;
    pointerId = event.pointerId;
    startX = event.clientX;
    dx = 0;
    card.style.transition = "none";
    row.setPointerCapture(event.pointerId);
  });

  row.addEventListener("pointermove", (event) => {
    if (!tracking || event.pointerId !== pointerId) return;
    dx = Math.max(0, event.clientX - startX);
    card.style.transform = `translateX(${dx}px)`;
  });

  const end = (event) => {
    if (!tracking || event.pointerId !== pointerId) return;
    tracking = false;
    pointerId = null;
    card.style.transition = "transform 0.28s cubic-bezier(0.2, 0.85, 0.2, 1)";
    if (dx > 88) {
      yeet(id);
    } else {
      card.style.transform = "translateX(0)";
    }
  };

  row.addEventListener("pointerup", end);
  row.addEventListener("pointercancel", end);
}

function selectedIndex() {
  return trees.findIndex((t) => t.id === selectedId);
}

function moveSelection(delta) {
  if (trees.length === 0) return;
  const next = Math.min(trees.length - 1, Math.max(0, selectedIndex() + delta));
  select(trees[next].id);
  treesEl.querySelector(`[data-id="${selectedId}"] .card`)?.focus();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

undoBtn.addEventListener("click", undo);
toastUndo.addEventListener("click", undo);
yeetAllBtn.addEventListener("click", yeetAll);
reseedBtn.addEventListener("click", reseed);

window.addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const tag = event.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return;

  if (event.key === "ArrowDown" || event.key === "j") {
    event.preventDefault();
    moveSelection(1);
  } else if (event.key === "ArrowUp" || event.key === "k") {
    event.preventDefault();
    moveSelection(-1);
  } else if (event.key === "y" || event.key === "Y" || event.key === "Backspace" || event.key === "Delete") {
    event.preventDefault();
    if (selectedId) yeet(selectedId);
  } else if (event.key === "u" || event.key === "U") {
    event.preventDefault();
    undo();
  } else if (event.key === "r" || event.key === "R") {
    event.preventDefault();
    reseed();
  }
});

render();
