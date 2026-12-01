"use strict";

var TRIALS = 1000;

var FIELDS = [
  { key: "seats", range: "seats-range", num: "seats-num" },
  { key: "regs", range: "regs-range", num: "regs-num" },
  { key: "noshow", range: "noshow-range", num: "noshow-num" },
  { key: "wait", range: "wait-range", num: "wait-num" },
];

var state = { seats: 20, regs: 18, noshow: 20, wait: 10 };
var lastRun = null;
var histObserver = null;

function must(id) {
  var node = document.getElementById(id);
  if (!node) throw new Error("Chybí #" + id);
  return node;
}

function formatNum(n, digits) {
  var sign = n < 0 ? "−" : "";
  var fixed = Math.abs(n).toFixed(digits);
  var parts = fixed.split(".");
  var grouped = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  if (!digits) return sign + grouped;
  return sign + grouped + "," + parts[1];
}

function formatPct(p) {
  return formatNum(p * 100, 1) + "\u00a0%";
}

function pluralForm(n) {
  var i = Math.abs(Math.round(n));
  if (i === 1) return "one";
  if (i % 10 >= 2 && i % 10 <= 4 && (i % 100 < 10 || i % 100 >= 20)) return "few";
  return "other";
}

function peopleAcc(n) {
  var i = Math.round(n);
  var form = pluralForm(i);
  if (form === "one") return "1\u00a0člověka";
  if (form === "few") return formatNum(i, 0) + "\u00a0lidi";
  return formatNum(i, 0) + "\u00a0lidí";
}

function peopleNom(n) {
  var i = Math.round(n);
  var form = pluralForm(i);
  if (form === "one") return "1\u00a0člověk";
  if (form === "few") return formatNum(i, 0) + "\u00a0lidé";
  return formatNum(i, 0) + "\u00a0lidí";
}

function seatsPhrase(n) {
  var i = Math.round(n);
  var form = pluralForm(i);
  if (form === "one") return "1\u00a0místo";
  if (form === "few") return formatNum(i, 0) + "\u00a0místa";
  return formatNum(i, 0) + "\u00a0míst";
}

function rosterLine(people, seats) {
  var where = seatsPhrase(seats);
  if (people === 0) return "Na listině nebude nikdo potvrzený. Kapacita je " + where + ".";
  if (people === 1) return "Na listině bude 1\u00a0potvrzený člověk na " + where + ".";
  if (pluralForm(people) === "few") {
    return "Na listině budou " + formatNum(people, 0) + "\u00a0potvrzení lidé na " + where + ".";
  }
  return "Na listině bude " + formatNum(people, 0) + "\u00a0potvrzených lidí na " + where + ".";
}

function analyze(n, q, seats) {
  n = Math.max(0, n | 0);
  seats = Math.max(0, seats);
  if (n === 0 || q <= 0) {
    return { mean: 0, filled: 0, empty: seats, overflow: 0, pFull: 0, pOver: 0 };
  }
  if (q >= 1) {
    var filledSure = Math.min(seats, n);
    return {
      mean: n,
      filled: filledSure,
      empty: seats - filledSure,
      overflow: n - filledSure,
      pFull: n >= seats ? 1 : 0,
      pOver: n > seats ? 1 : 0,
    };
  }

  var logP = new Array(n + 1);
  logP[0] = n * Math.log(1 - q);
  var logOdds = Math.log(q) - Math.log(1 - q);
  var k;
  for (k = 0; k < n; k++) {
    logP[k + 1] = logP[k] + Math.log(n - k) - Math.log(k + 1) + logOdds;
  }
  var maxLog = -Infinity;
  for (k = 0; k <= n; k++) if (logP[k] > maxLog) maxLog = logP[k];
  var weights = new Array(n + 1);
  var sum = 0;
  for (k = 0; k <= n; k++) {
    weights[k] = Math.exp(logP[k] - maxLog);
    sum += weights[k];
  }
  var mean = 0;
  var filled = 0;
  var pFull = 0;
  var pOver = 0;
  for (k = 0; k <= n; k++) {
    var pk = weights[k] / sum;
    mean += k * pk;
    filled += Math.min(k, seats) * pk;
    if (k >= seats) pFull += pk;
    if (k > seats) pOver += pk;
  }
  return {
    mean: mean,
    filled: filled,
    empty: seats - filled,
    overflow: mean - filled,
    pFull: pFull,
    pOver: pOver,
  };
}

function neededConfirmations(seats, regs, q) {
  if (!(q > 0)) return Infinity;
  if (regs * q >= seats - 1e-9) return 0;
  var c = Math.max(0, Math.ceil((seats - regs * q) / q - 1e-9));
  var guard = 0;
  while (c > 0 && (regs + c - 1) * q >= seats - 1e-6 && guard < 8) {
    c -= 1;
    guard += 1;
  }
  guard = 0;
  while ((regs + c) * q < seats - 1e-6 && guard < 8) {
    c += 1;
    guard += 1;
  }
  return c;
}

function modelFrom(state) {
  var q = 1 - state.noshow / 100;
  var needed = neededConfirmations(state.seats, state.regs, q);
  var impossible = !isFinite(needed);
  var confirm = impossible ? 0 : Math.min(state.wait, needed);
  var withWait = analyze(state.regs + confirm, q, state.seats);
  var base = analyze(state.regs, q, state.seats);
  return {
    q: q,
    needed: needed,
    confirm: confirm,
    impossible: impossible,
    withWait: withWait,
    base: base,
  };
}

function recommendation(state, model) {
  if (model.impossible) {
    return "Při 100 % nedostavení se místa nenaplní. Potvrzení z waitlistu na tom nic nemění.";
  }
  if (model.needed === 0) {
    return "Nikoho z waitlistu nepotvrzujte. Průměrná účast přihlášených už dosahuje kapacity. Simulace ukáže, jak často přesto zůstanou prázdná místa.";
  }
  if (state.wait === 0) {
    return "Waitlist je prázdný, takže není koho potvrdit. V průměru zůstanou prázdná místa.";
  }
  if (model.confirm < model.needed) {
    if (state.wait === 1) {
      return "Potvrďte jediného člověka na waitlistu. Průměrná účast ani pak kapacitu nedosáhne.";
    }
    return (
      "Potvrďte celý waitlist (" +
      peopleNom(state.wait) +
      "). Průměrná účast ani pak kapacitu nedosáhne."
    );
  }
  return (
    "Potvrďte " +
    peopleAcc(model.confirm) +
    " z waitlistu. Průměrná účast pak dosáhne kapacity. Kolik míst ve skutečnosti zbude, ukáže rozložení níže."
  );
}

function setBar(id, value, scale) {
  var width = scale > 0 ? Math.max(0, Math.min(100, (value / scale) * 100)) : 0;
  must(id).setAttribute("width", width.toFixed(3));
}

function renderLive() {
  var model = modelFrom(state);
  var view = model.withWait;
  setBar("bar-filled", view.filled, state.seats);
  setBar("bar-empty", view.empty, state.seats);
  setBar("bar-confirm", model.confirm, Math.max(state.wait, 1));

  must("val-filled").textContent = formatNum(view.filled, 1) + " z " + formatNum(state.seats, 0);
  must("val-empty").textContent = formatNum(view.empty, 1);
  must("val-confirm").textContent =
    state.wait > 0
      ? formatNum(model.confirm, 0) + " z " + formatNum(state.wait, 0)
      : "0";

  var sentence = recommendation(state, model);
  must("reco").textContent = sentence;
  must("expect-caption").textContent =
    "Obsazená místa " +
    formatNum(view.filled, 1) +
    ", prázdná místa " +
    formatNum(view.empty, 1) +
    ", potvrdit z waitlistu " +
    formatNum(model.confirm, 0) +
    ". " +
    sentence;

  must("roster").textContent = rosterLine(state.regs + model.confirm, state.seats);
  must("st-mean").textContent = formatNum(view.mean, 1);
  must("st-full").textContent = formatPct(view.pFull);
  must("st-over").textContent = formatNum(view.overflow, 1);

  var without = must("without");
  if (model.confirm > 0) {
    without.hidden = false;
    without.textContent =
      "Bez potvrzení z waitlistu: obsazeno " +
      formatNum(model.base.filled, 1) +
      ", prázdno " +
      formatNum(model.base.empty, 1) +
      ".";
  } else {
    without.hidden = true;
    without.textContent = "";
  }

  if (lastRun) {
    var stale = must("stale");
    var changed = lastRun.key !== snapshotKey();
    stale.hidden = !changed;
  }
  return model;
}

function snapshotKey() {
  return [state.seats, state.regs, state.noshow, state.wait].join(":");
}

function sampleBinomial(n, q) {
  if (n <= 0 || q <= 0) return 0;
  if (q >= 1) return n;
  var shows = 0;
  var i;
  for (i = 0; i < n; i++) if (Math.random() < q) shows += 1;
  return shows;
}

function simulate(seats, n, q, trials) {
  var counts = new Array(seats + 1);
  var i;
  for (i = 0; i <= seats; i++) counts[i] = 0;
  var emptySum = 0;
  var overSum = 0;
  var full = 0;
  var overEvents = 0;
  var empties = new Array(trials);
  for (i = 0; i < trials; i++) {
    var shows = sampleBinomial(n, q);
    var empty = shows >= seats ? 0 : seats - shows;
    var over = shows > seats ? shows - seats : 0;
    counts[empty] += 1;
    emptySum += empty;
    overSum += over;
    if (empty === 0) full += 1;
    if (over > 0) overEvents += 1;
    empties[i] = empty;
  }
  empties.sort(function (a, b) { return a - b; });
  var mid = Math.floor((trials - 1) / 2);
  var median = trials % 2 === 1 ? empties[mid] : (empties[mid] + empties[mid + 1]) / 2;
  var mode = 0;
  for (i = 1; i <= seats; i++) if (counts[i] > counts[mode]) mode = i;
  return {
    counts: counts,
    meanEmpty: emptySum / trials,
    meanOver: overSum / trials,
    pFull: full / trials,
    pOver: overEvents / trials,
    median: median,
    mode: mode,
    modeN: counts[mode],
    trials: trials,
  };
}

function drawHistogram() {
  var canvas = must("hist");
  var cssW = canvas.clientWidth;
  var cssH = canvas.clientHeight;
  if (cssW < 8 || cssH < 8) return;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var bitmapW = Math.max(1, Math.round(cssW * dpr));
  var bitmapH = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== bitmapW || canvas.height !== bitmapH) {
    canvas.width = bitmapW;
    canvas.height = bitmapH;
  }
  var ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = "#fffaf3";
  ctx.fillRect(0, 0, cssW, cssH);

  var padL = 46;
  var padR = 8;
  var padT = 12;
  var padB = 26;
  var plotW = Math.max(1, cssW - padL - padR);
  var plotH = Math.max(1, cssH - padT - padB);
  ctx.font = "12px " + getComputedStyle(document.body).fontFamily;
  ctx.fillStyle = "#5c5146";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  if (!lastRun) {
    ctx.fillText("Čeká na tlačítko Spustit simulaci.", padL, padT + 16);
    canvas.setAttribute(
      "aria-label",
      "Histogram prázdných míst se zobrazí po spuštění simulace"
    );
    return;
  }

  var sim = lastRun.sim;
  var seats = lastRun.seats;
  var bins = seats + 1;
  var maxC = 1;
  var i;
  for (i = 0; i < bins; i++) if (sim.counts[i] > maxC) maxC = sim.counts[i];
  var slot = plotW / bins;
  var barW = Math.max(1, slot * 0.72);

  ctx.strokeStyle = "#eadfce";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, padT + plotH);
  ctx.lineTo(padL + plotW, padT + plotH);
  ctx.stroke();

  for (i = 0; i < bins; i++) {
    var h = (sim.counts[i] / maxC) * plotH;
    var x = padL + i * slot + (slot - barW) / 2;
    var y = padT + plotH - h;
    ctx.fillStyle = i === 0 ? "#1f6b4a" : "#c6531a";
    ctx.fillRect(x, y, barW, h);
  }

  var meanX = padL + (lastRun.sim.meanEmpty + 0.5) * slot;
  ctx.strokeStyle = "#1c1612";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(meanX, padT);
  ctx.lineTo(meanX, padT + plotH);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#5c5146";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  var labelEvery = bins > 24 ? 10 : bins > 14 ? 5 : 1;
  for (i = 0; i < bins; i++) {
    if (i !== 0 && i !== seats && i % labelEvery !== 0) continue;
    ctx.fillText(String(i), padL + (i + 0.5) * slot, padT + plotH + 6);
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(formatNum((maxC / TRIALS) * 100, 0) + " %", padL - 4, padT + 2);
  ctx.fillText("0", padL - 4, padT + plotH);

  var label = "průměr " + formatNum(sim.meanEmpty, 1);
  ctx.textAlign = meanX > padL + plotW * 0.62 ? "right" : "left";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "#1c1612";
  ctx.fillText(label, meanX > padL + plotW * 0.62 ? meanX - 4 : meanX + 4, padT + 12);

  canvas.setAttribute(
    "aria-label",
    "Rozložení prázdných míst z " +
      formatNum(TRIALS, 0) +
      " běhů. Průměr " +
      formatNum(sim.meanEmpty, 1) +
      ", nejčastěji " +
      sim.mode +
      "."
  );
}

function renderSummary() {
  var summary = must("hist-summary");
  if (!lastRun) return;
  var sim = lastRun.sim;
  summary.textContent =
    "Z " +
    formatNum(sim.trials, 0) +
    " běhů: průměrně " +
    formatNum(sim.meanEmpty, 1) +
    " prázdných míst, medián " +
    formatNum(sim.median, sim.median % 1 ? 1 : 0) +
    ", nejčastěji " +
    formatNum(sim.mode, 0) +
    " (" +
    formatNum(sim.modeN, 0) +
    "×). Plno v " +
    formatPct(sim.pFull) +
    " běhů, aspoň jeden člověk nad kapacitou v " +
    formatPct(sim.pOver) +
    ".";
}

function runSimulation() {
  var model = modelFrom(state);
  var n = state.regs + model.confirm;
  var sim = simulate(state.seats, n, model.q, TRIALS);
  lastRun = { key: snapshotKey(), seats: state.seats, sim: sim };
  must("stale").hidden = true;
  renderSummary();
  drawHistogram();
}

function readField(field) {
  var range = must(field.range);
  var min = Number(range.min);
  var max = Number(range.max);
  var value = Number(range.value);
  if (!Number.isFinite(value)) value = min;
  value = Math.min(max, Math.max(min, Math.round(value)));
  state[field.key] = value;
  range.value = String(value);
  must(field.num).value = String(value);
}

function bindField(field) {
  var range = must(field.range);
  var number = must(field.num);
  var min = Number(range.min);
  var max = Number(range.max);

  range.addEventListener("input", function () {
    var value = Math.min(max, Math.max(min, Math.round(Number(range.value))));
    state[field.key] = value;
    number.value = String(value);
    renderLive();
  });

  number.addEventListener("input", function () {
    if (number.value.trim() === "") return;
    var value = Number(number.value);
    if (!Number.isInteger(value) || value < min || value > max) return;
    state[field.key] = value;
    range.value = String(value);
    renderLive();
  });

  number.addEventListener("change", function () {
    var value = Number(number.value);
    if (!Number.isFinite(value)) value = state[field.key];
    value = Math.min(max, Math.max(min, Math.round(value)));
    state[field.key] = value;
    number.value = String(value);
    range.value = String(value);
    renderLive();
  });
}

function init() {
  var i;
  for (i = 0; i < FIELDS.length; i++) {
    readField(FIELDS[i]);
    bindField(FIELDS[i]);
  }
  renderLive();
  drawHistogram();
  must("run").addEventListener("click", runSimulation);
  if (typeof ResizeObserver === "function") {
    histObserver = new ResizeObserver(function () {
      drawHistogram();
    });
    histObserver.observe(must("hist-wrap"));
  } else {
    window.addEventListener("resize", drawHistogram);
  }
}

init();
