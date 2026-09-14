import { loadBest, saveBest, joinWaitlist } from "./storage.js";
import { unlockAudio, playGo, playHit, playMiss, playTick } from "./audio.js";

const ROUNDS = 12;
const LIVES = 3;

const $ = (id) => document.getElementById(id);

const screens = {
  start: $("screen-start"),
  play: $("screen-play"),
  over: $("screen-over"),
};

const arena = $("arena");
const prompt = $("prompt");
const feedback = $("feedback");

let session = null;
let timers = [];

function show(name) {
  for (const [key, el] of Object.entries(screens)) {
    const active = key === name;
    el.classList.toggle("is-active", active);
    el.hidden = !active;
  }
}

function setArena(state, text) {
  arena.classList.remove("is-wait", "is-go", "is-miss", "is-hit", "is-countdown");
  if (state) arena.classList.add(`is-${state}`);
  if (text !== undefined) prompt.textContent = text;
}

function later(fn, ms) {
  const id = window.setTimeout(fn, ms);
  timers.push(id);
  return id;
}

function clearTimers() {
  for (const id of timers) window.clearTimeout(id);
  timers = [];
}

function waveFor(round) {
  if (round <= 4) return { windowMs: 980, waitMin: 900, waitMax: 2100 };
  if (round <= 8) return { windowMs: 760, waitMin: 700, waitMax: 2400 };
  return { windowMs: 560, waitMin: 480, waitMax: 2600 };
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function rankFor(score, avgMs) {
  if (avgMs && avgMs < 190 && score >= 9000) return "Lab legend";
  if (score >= 12000) return "Lab legend";
  if (score >= 7000) return "Flow state";
  if (score >= 3000) return "Operator";
  return "Warming up";
}

function formatScore(n) {
  return Math.round(n).toLocaleString("en-US");
}

function vibrate(ms) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

function renderHud() {
  $("hud-score").textContent = formatScore(session.score);
  $("hud-streak").textContent = String(session.streak);
  $("hud-round").textContent = `${Math.min(session.round, ROUNDS)}/${ROUNDS}`;
  $("hud-lives").textContent = "●".repeat(session.lives) + "○".repeat(LIVES - session.lives);
}

function paintBestChip() {
  const best = loadBest();
  const chip = $("best-chip");
  if (!best) {
    chip.hidden = true;
    return;
  }
  chip.hidden = false;
  $("best-score").textContent = formatScore(best.score);
}

function startGame() {
  clearTimers();
  session = {
    score: 0,
    streak: 0,
    bestStreak: 0,
    lives: LIVES,
    round: 0,
    hits: 0,
    reactions: [],
    phase: "countdown",
    flashAt: 0,
    windowMs: 0,
  };
  feedback.textContent = "";
  renderHud();
  show("play");
  countdown(3);
}

function countdown(n) {
  session.phase = "countdown";
  if (n <= 0) {
    nextRound();
    return;
  }
  setArena("countdown", String(n));
  playTick();
  later(() => countdown(n - 1), 700);
}

function nextRound() {
  if (session.lives <= 0 || session.round >= ROUNDS) {
    endGame();
    return;
  }
  session.round += 1;
  session.phase = "wait";
  renderHud();
  feedback.textContent = "";
  setArena("wait", "Hold…");
  const wave = waveFor(session.round);
  session.windowMs = wave.windowMs;
  const wait = rand(wave.waitMin, wave.waitMax);
  later(flash, wait);
}

function flash() {
  if (session.phase !== "wait") return;
  session.phase = "go";
  session.flashAt = performance.now();
  setArena("go", "Now");
  playGo();
  vibrate(12);
  later(() => {
    if (session.phase === "go") fail("Too slow");
  }, session.windowMs);
}

function succeed() {
  clearTimers();
  const reaction = Math.max(1, performance.now() - session.flashAt);
  session.phase = "resolve";
  session.hits += 1;
  session.streak += 1;
  session.bestStreak = Math.max(session.bestStreak, session.streak);
  session.reactions.push(reaction);

  const wave = session.windowMs;
  let points = Math.round((Math.max(0, wave - reaction + 180) / wave) * 1000);
  if (reaction < 180) points += 250;
  const multiplier = 1 + Math.max(0, session.streak - 1) * 0.15;
  points = Math.round(points * multiplier);
  session.score += points;

  setArena("hit", `${Math.round(reaction)} ms`);
  feedback.textContent = `+${formatScore(points)}  ·  streak ${session.streak}`;
  playHit();
  vibrate(8);
  renderHud();
  later(nextRound, 520);
}

function fail(reason) {
  clearTimers();
  session.phase = "resolve";
  session.streak = 0;
  session.lives -= 1;
  setArena("miss", reason);
  feedback.textContent = session.lives > 0 ? "Shake it off." : "Drill over.";
  playMiss();
  vibrate([20, 40, 30]);
  renderHud();
  later(nextRound, 720);
}

function onArenaPointer(event) {
  event.preventDefault();
  if (!session) return;
  if (session.phase === "wait") {
    fail("Too early");
    return;
  }
  if (session.phase === "go") {
    succeed();
  }
}

function avgReaction() {
  if (!session.reactions.length) return null;
  const sum = session.reactions.reduce((a, b) => a + b, 0);
  return Math.round(sum / session.reactions.length);
}

function endGame() {
  clearTimers();
  session.phase = "over";
  const avg = avgReaction();
  const rank = rankFor(session.score, avg);
  const record = {
    score: session.score,
    streak: session.bestStreak,
    avgMs: avg,
    hits: session.hits,
    at: Date.now(),
  };
  saveBest(record);

  $("card-rank").textContent = rank;
  $("card-score").textContent = formatScore(session.score);
  $("card-streak").textContent = String(session.bestStreak);
  $("card-avg").textContent = avg ? `${avg} ms` : "—";
  $("card-hits").textContent = `${session.hits}/${ROUNDS}`;
  $("share-status").textContent = "";
  $("form-hint").textContent = "Client-side only. Saved on this device. No backend.";
  $("form-hint").classList.remove("is-error");
  $("waitlist-form").hidden = false;
  $("waitlist-confirm").hidden = true;
  $("email").value = "";
  show("over");
}

function shareLine() {
  const avg = avgReaction();
  const rank = $("card-rank").textContent;
  return `I scored ${formatScore(session.score)} in Flash Focus (Focus Lab)\nBest streak ${session.bestStreak} · ${avg ? avg + " ms avg" : "no hits"} · ${rank}`;
}

async function copyShare() {
  const text = shareLine();
  try {
    await navigator.clipboard.writeText(text);
    $("share-status").textContent = "Copied. Paste it anywhere.";
  } catch {
    $("share-status").textContent = text;
  }
}

function onWaitlistSubmit(event) {
  event.preventDefault();
  const email = $("email").value.trim();
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!ok) {
    $("form-hint").textContent = "Enter a real email so we can pretend this is a waitlist.";
    $("form-hint").classList.add("is-error");
    return;
  }
  joinWaitlist({
    email,
    score: session.score,
    streak: session.bestStreak,
    at: Date.now(),
  });
  $("waitlist-form").hidden = true;
  $("waitlist-confirm").hidden = false;
}

function init() {
  paintBestChip();
  show("start");
  $("btn-start").addEventListener("click", async () => {
    await unlockAudio();
    startGame();
  });
  $("btn-again").addEventListener("click", async () => {
    await unlockAudio();
    startGame();
  });
  $("btn-share").addEventListener("click", copyShare);
  $("waitlist-form").addEventListener("submit", onWaitlistSubmit);
  arena.addEventListener("pointerdown", onArenaPointer);
}

init();
