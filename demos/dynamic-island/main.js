const island = document.getElementById("island");
const islandTrail = document.getElementById("island-trail");
const islandStatus = document.getElementById("island-status");
const islandClock = document.getElementById("island-clock");
const liveStack = document.getElementById("live-stack");
const lockTime = document.getElementById("lock-time");
const lockDate = document.getElementById("lock-date");
const agentLog = document.getElementById("agent-log");
const screen = document.getElementById("screen");
const flashVeil = document.getElementById("flash-veil");
const shutter = document.getElementById("shutter");

const PLACES = [
  {
    name: "Letná Park",
    city: "Prague",
    detail: "12 m accuracy · mock GPS",
    lat: "50.0967° N",
    lng: "14.4256° E",
  },
  {
    name: "Charles Bridge",
    city: "Prague",
    detail: "8 m accuracy · mock GPS",
    lat: "50.0865° N",
    lng: "14.4114° E",
  },
  {
    name: "Petřín lookout",
    city: "Prague",
    detail: "15 m accuracy · mock GPS",
    lat: "50.0836° N",
    lng: "14.3950° E",
  },
];

let busy = false;
let islandKind = null;
let compactLabel = "";
let compactUntil = 0;
let compactTimer = null;

function pad(n) {
  return String(n).padStart(2, "0");
}

function formatClock(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDate(date) {
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function formatHms(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${m}:${pad(sec)}`;
}

let skipDelays = false;

function wait(ms) {
  if (skipDelays) return Promise.resolve();
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function log(message) {
  agentLog.textContent = message;
}

function tickLockClock() {
  const now = new Date();
  lockTime.textContent = formatClock(now);
  lockDate.textContent = formatDate(now);
}

function setIsland(state, { kind, status, trail, clock } = {}) {
  island.dataset.state = state;
  island.setAttribute("aria-expanded", state === "expanded" ? "true" : "false");
  if (kind) {
    island.dataset.kind = kind;
    islandKind = kind;
  }
  if (status) islandStatus.textContent = status;
  if (trail !== undefined) {
    islandTrail.textContent = trail;
    compactLabel = trail;
  }
  if (clock !== undefined) islandClock.textContent = clock;
  island.setAttribute(
    "aria-label",
    state === "idle"
      ? "Dynamic Island, idle"
      : `Dynamic Island, ${status || compactLabel}`
  );
}

function startCompactTicker(until, formatter) {
  window.clearInterval(compactTimer);
  compactUntil = until;
  const tick = () => {
    const left = (compactUntil - Date.now()) / 1000;
    const label = formatter(left);
    islandTrail.textContent = label;
    islandClock.textContent = label;
    compactLabel = label;
    document.querySelectorAll("[data-countdown]").forEach((el) => {
      const end = Number(el.dataset.countdown);
      const remain = (end - Date.now()) / 1000;
      el.textContent = formatHms(remain);
      const bar = el.closest(".card")?.querySelector(".progress > span");
      if (bar && el.dataset.total) {
        const total = Number(el.dataset.total);
        const pct = Math.min(100, Math.max(6, ((total - remain) / total) * 100));
        bar.style.width = `${pct}%`;
      }
    });
  };
  tick();
  compactTimer = window.setInterval(tick, 1000);
}

function cardTemplate({ kind, app, title, sub, metric, extra, until, total }) {
  const article = document.createElement("article");
  article.className = `card ${kind}`;
  article.innerHTML = `
    <div class="card-top">
      <span class="app-ico" aria-hidden="true"></span>
      <span>${app}</span>
    </div>
    <h3>${title}</h3>
    <p class="sub">${sub}</p>
    <div class="metric-row">
      <p class="big-metric" ${until ? `data-countdown="${until}" data-total="${total}"` : ""}>${metric}</p>
      <div class="progress" aria-hidden="true"><span></span></div>
    </div>
    ${extra || ""}
  `;
  return article;
}

function prependCard(node) {
  liveStack.prepend(node);
  while (liveStack.children.length > 2) {
    liveStack.lastElementChild.remove();
  }
}

async function runLocation() {
  if (busy) return;
  busy = true;
  log("Bruce is checking location…");
  setIsland("expanded", {
    kind: "location",
    status: "Checking location…",
    clock: "",
  });
  await wait(1300);
  const place = PLACES[Math.floor(Math.random() * PLACES.length)];
  log(`Bruce pinned a mock location: ${place.name}, ${place.city}.`);
  prependCard(
    cardTemplate({
      kind: "location",
      app: "Bruce · Location",
      title: `Near ${place.name}`,
      sub: `${place.lat} · ${place.lng}<br>${place.detail}`,
      metric: "Live",
    })
  );
  setIsland("compact", {
    kind: "location",
    status: `Near ${place.name}`,
    trail: "Live",
    clock: "Live",
  });
  await wait(420);
  setIsland("expanded", {
    kind: "location",
    status: `Near ${place.name}`,
    clock: "Live",
  });
  await wait(1600);
  setIsland("compact", { trail: "Live", clock: "Live" });
  busy = false;
}

async function runAlarm() {
  if (busy) return;
  busy = true;
  log("Bruce is setting an alarm…");
  setIsland("expanded", {
    kind: "alarm",
    status: "Setting an alarm…",
    clock: "",
  });
  await wait(900);
  const when = new Date();
  when.setHours(when.getHours() + 8, 15, 0, 0);
  const until = when.getTime();
  const total = (until - Date.now()) / 1000;
  log(`Alarm set for ${formatClock(when)} — standup reminder.`);
  prependCard(
    cardTemplate({
      kind: "alarm",
      app: "Bruce · Alarm",
      title: `Standup at ${formatClock(when)}`,
      sub: "Lock screen reminder. No system permission used.",
      metric: formatHms(total),
      until,
      total,
    })
  );
  startCompactTicker(until, formatHms);
  setIsland("expanded", {
    kind: "alarm",
    status: `Alarm · ${formatClock(when)}`,
    clock: formatHms(total),
  });
  await wait(1500);
  setIsland("compact", {
    trail: formatHms((until - Date.now()) / 1000),
  });
  busy = false;
}

async function runLive() {
  if (busy) return;
  busy = true;
  log("Bruce is starting a Live Activity…");
  setIsland("expanded", {
    kind: "live",
    status: "Starting Live Activity…",
    clock: "",
  });
  await wait(850);
  const leave = new Date(Date.now() + 48 * 60 * 1000);
  const home = new Date(leave.getTime() + 10 * 60 * 1000);
  const until = leave.getTime();
  const total = 48 * 60;
  log(`Live Activity: leave by ${formatClock(leave)}. 10 min walk home.`);
  prependCard(
    cardTemplate({
      kind: "live",
      app: "Bruce · Chief of Staff",
      title: `Leave by ${formatClock(leave)}`,
      sub: `10 min walk · home at ${formatClock(home)}`,
      metric: formatHms((until - Date.now()) / 1000),
      until,
      total,
      extra: `<ul class="checks"><li>Calendar is clear until then</li><li>Mock commute · no Maps API</li></ul>`,
    })
  );
  startCompactTicker(until, formatHms);
  setIsland("expanded", {
    kind: "live",
    status: `Leave by ${formatClock(leave)}`,
    clock: formatHms((until - Date.now()) / 1000),
  });
  await wait(1600);
  setIsland("compact");
  busy = false;
}

function clearScreen() {
  window.clearInterval(compactTimer);
  liveStack.innerHTML = "";
  islandKind = null;
  compactLabel = "";
  delete island.dataset.kind;
  setIsland("idle", { status: "Ready when you are", trail: "", clock: "" });
  log("Bruce is idle. Tap an action, or tap the island.");
  busy = false;
}

function toggleIsland() {
  const state = island.dataset.state;
  if (state === "idle") {
    setIsland("expanded", {
      kind: islandKind || "live",
      status: "Bruce is standing by",
      clock: "",
    });
    log("Island expanded. Drive it with an agent action.");
    window.setTimeout(() => {
      if (!busy && island.dataset.state === "expanded" && !liveStack.children.length) {
        setIsland("idle");
      }
    }, 2200);
    return;
  }
  if (state === "expanded") {
    setIsland(liveStack.children.length ? "compact" : "idle");
    return;
  }
  setIsland("expanded", {
    status: islandStatus.textContent || compactLabel || "Live",
  });
}

document.getElementById("act-location").addEventListener("click", runLocation);
document.getElementById("act-alarm").addEventListener("click", runAlarm);
document.getElementById("act-live").addEventListener("click", runLive);
document.getElementById("act-clear").addEventListener("click", clearScreen);
island.addEventListener("click", toggleIsland);

document.getElementById("btn-flashlight").addEventListener("click", (event) => {
  const on = event.currentTarget.getAttribute("aria-pressed") === "true";
  event.currentTarget.setAttribute("aria-pressed", on ? "false" : "true");
  screen.classList.toggle("is-lit", !on);
});

document.getElementById("btn-camera").addEventListener("click", () => {
  shutter.classList.remove("is-pop");
  void shutter.offsetWidth;
  shutter.classList.add("is-pop");
});

tickLockClock();
window.setInterval(tickLockClock, 1000);
setIsland("idle");

async function applyShot() {
  const shot = new URLSearchParams(window.location.search).get("shot");
  if (!shot) return;
  document.documentElement.dataset.shot = shot;
  if (shot === "expanded") {
    setIsland("expanded", {
      kind: "location",
      status: "Checking location…",
      clock: "",
    });
    log("Bruce is checking location…");
    return;
  }
  if (shot === "live") {
    skipDelays = true;
    busy = false;
    await runLive();
    const title = islandStatus.textContent;
    setIsland("expanded", {
      kind: "live",
      status: title,
    });
    skipDelays = false;
  }
}

applyShot();
