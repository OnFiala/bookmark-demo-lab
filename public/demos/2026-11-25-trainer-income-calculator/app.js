"use strict";

(function () {
  var SVG_NS = "http://www.w3.org/2000/svg";
  var FIELDS = ["rate", "clients", "sessions", "cancel", "weeks", "rent", "insurance"];
  var DEFAULTS = {
    rate: 850,
    clients: 8,
    sessions: 2,
    cancel: 10,
    weeks: 4,
    rent: 12000,
    insurance: 400,
  };

  var money = new Intl.NumberFormat("cs-CZ", {
    style: "currency",
    currency: "CZK",
    maximumFractionDigits: 0,
  });
  var plain = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 0 });

  var form = document.getElementById("calc");
  var chart = document.getElementById("chart");
  var grossMonthEl = document.getElementById("gross-month");
  var grossYearEl = document.getElementById("gross-year");
  var netMonthEl = document.getElementById("net-month");
  var netYearEl = document.getElementById("net-year");
  var beCountEl = document.getElementById("be-count");
  var beUnitEl = document.getElementById("be-unit");
  var beNoteEl = document.getElementById("be-note");
  var assumptionEl = document.getElementById("assumption");

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function fieldEls(id) {
    return {
      number: document.getElementById(id),
      range: document.getElementById(id + "-range"),
    };
  }

  function read(id) {
    var els = fieldEls(id);
    var min = Number(els.number.min);
    var max = Number(els.number.max);
    var raw = els.number.valueAsNumber;
    if (!Number.isFinite(raw)) raw = Number(els.range.value);
    if (!Number.isFinite(raw)) raw = DEFAULTS[id];
    return clamp(raw, min, max);
  }

  function paintRange(range) {
    var min = Number(range.min);
    var max = Number(range.max);
    var value = Number(range.value);
    var pct = max === min ? 0 : ((value - min) / (max - min)) * 100;
    var track =
      "linear-gradient(90deg, #0d6a4c " + pct + "%, #d7e3db " + pct + "%)";
    range.style.background = "transparent";
    range.style.setProperty("--track", track);
  }

  function clientNoun(n) {
    var abs = Math.abs(Math.trunc(n));
    if (abs === 1) return "klient";
    var mod100 = abs % 100;
    var mod10 = abs % 10;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "klienti";
    return "klientů";
  }

  function compute(input) {
    var workingWeeks = Math.max(0, 52 - input.weeks);
    var attendance = 1 - input.cancel / 100;
    var perClientMonth =
      (input.rate * input.sessions * attendance * workingWeeks) / 12;
    var grossMonth = perClientMonth * input.clients;
    var monthlyCosts = input.rent + input.insurance;
    var breakEven = null;
    if (perClientMonth > 0) {
      breakEven =
        monthlyCosts <= 0
          ? 0
          : Math.ceil(monthlyCosts / perClientMonth - 1e-9);
    }
    return {
      workingWeeks: workingWeeks,
      attendance: attendance,
      perClientMonth: perClientMonth,
      grossMonth: grossMonth,
      grossYear: grossMonth * 12,
      monthlyCosts: monthlyCosts,
      netMonth: grossMonth - monthlyCosts,
      netYear: grossMonth * 12 - monthlyCosts * 12,
      breakEven: breakEven,
    };
  }

  function grossForClients(input, count) {
    var workingWeeks = Math.max(0, 52 - input.weeks);
    var attendance = 1 - input.cancel / 100;
    return (input.rate * count * input.sessions * attendance * workingWeeks) / 12;
  }

  function setMoney(el, value) {
    el.textContent = money.format(value);
    el.classList.toggle("is-neg", value < 0);
  }

  function niceMax(peak) {
    var padded = Math.max(peak, 1) * 1.08;
    var step = 500;
    if (padded >= 100000) step = 50000;
    else if (padded >= 40000) step = 10000;
    else if (padded >= 10000) step = 5000;
    else if (padded >= 2000) step = 1000;
    return Math.ceil((padded - 1e-6) / step) * step;
  }

  function axisLabel(value) {
    var abs = Math.abs(value);
    if (abs >= 10000) return plain.format(Math.round(value / 1000)) + " tis.";
    return plain.format(Math.round(value));
  }

  function el(name, attrs) {
    var node = document.createElementNS(SVG_NS, name);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function renderChart(input, model) {
    var width = 640;
    var height = 228;
    var pad = { l: 58, r: 8, t: 12, b: 28 };
    var innerW = width - pad.l - pad.r;
    var innerH = height - pad.t - pad.b;
    var counts = [];
    var i;
    for (i = 1; i <= 20; i += 1) counts.push(i);
    var values = counts.map(function (n) {
      return grossForClients(input, n);
    });
    var peak = Math.max(model.monthlyCosts, 1);
    values.forEach(function (v) {
      if (v > peak) peak = v;
    });
    var yMax = niceMax(peak);

    function y(v) {
      return pad.t + innerH - (v / yMax) * innerH;
    }

    chart.replaceChildren();
    chart.setAttribute(
      "aria-label",
      "Sloupcový graf měsíčního hrubého příjmu pro 1 až 20 klientů. Při " +
        input.clients +
        " " +
        clientNoun(input.clients) +
        " je to " +
        money.format(model.grossMonth) +
        " měsíčně. Náklady " +
        money.format(model.monthlyCosts) +
        "."
    );

    [0, 0.5, 1].forEach(function (step) {
      var value = yMax * step;
      var yy = y(value);
      chart.appendChild(
        el("line", {
          class: "grid",
          x1: pad.l,
          x2: width - pad.r,
          y1: yy.toFixed(2),
          y2: yy.toFixed(2),
        })
      );
      var label = el("text", {
        class: "axis",
        x: pad.l - 8,
        y: (yy + 4).toFixed(2),
        "text-anchor": "end",
      });
      label.textContent = axisLabel(step === 1 ? yMax : value);
      chart.appendChild(label);
    });

    var gap = 5;
    var barW = (innerW - gap * 19) / 20;
    var baseline = y(0);

    counts.forEach(function (n, index) {
      var value = values[index];
      var x = pad.l + index * (barW + gap);
      var top = y(Math.max(0, value));
      var barH = Math.max(0, baseline - top);
      var isCurrent = n === input.clients;
      var above = value + 1e-6 >= model.monthlyCosts;
      var bar = el("rect", {
        class: "bar " + (isCurrent ? "is-current" : above ? "is-above" : "is-below"),
        x: x.toFixed(2),
        y: top.toFixed(2),
        width: barW.toFixed(2),
        height: Math.max(barH, value > 0 ? 1.5 : 0).toFixed(2),
        rx: "3",
      });
      var title = el("title");
      title.textContent =
        n +
        " " +
        clientNoun(n) +
        ": " +
        money.format(value) +
        " hrubého měsíčně";
      bar.appendChild(title);
      chart.appendChild(bar);

      var hit = el("rect", {
        class: "hit",
        x: x.toFixed(2),
        y: pad.t,
        width: barW.toFixed(2),
        height: innerH,
        fill: "transparent",
      });
      hit.addEventListener("click", function () {
        setValue("clients", n);
      });
      var hitTitle = el("title");
      hitTitle.textContent = title.textContent;
      hit.appendChild(hitTitle);
      chart.appendChild(hit);

      if (n === 1 || n % 5 === 0 || isCurrent) {
        var tick = el("text", {
          class: "axis",
          x: (x + barW / 2).toFixed(2),
          y: height - 8,
          "text-anchor": "middle",
        });
        tick.textContent = String(n);
        chart.appendChild(tick);
      }
    });

    if (model.monthlyCosts > 0) {
      var cy = y(model.monthlyCosts);
      chart.appendChild(
        el("line", {
          class: "cost-line",
          x1: pad.l,
          x2: width - pad.r,
          y1: cy.toFixed(2),
          y2: cy.toFixed(2),
        })
      );
    }
  }

  function renderBreakEven(model) {
    if (model.breakEven == null) {
      beCountEl.textContent = "—";
      beUnitEl.textContent = "";
      beNoteEl.textContent =
        "Při nulovém příjmu na klienta bod zvratu nelze spočítat.";
      return;
    }
    if (model.monthlyCosts <= 0) {
      beCountEl.textContent = "0";
      beUnitEl.textContent = "klientů";
      beNoteEl.textContent =
        "Měsíční náklady jsou nulové, bod zvratu je hned na začátku.";
      return;
    }
    var n = model.breakEven;
    beCountEl.textContent = plain.format(n);
    beUnitEl.textContent = clientNoun(n);
    beNoteEl.textContent =
      n > 20
        ? "Na pokrytí nájmu a pojištění stačí " +
          plain.format(n) +
          " " +
          clientNoun(n) +
          " týdně. Graf ukazuje 1–20."
        : "Na pokrytí nájmu a pojištění stačí " +
          plain.format(n) +
          " " +
          clientNoun(n) +
          " týdně.";
  }

  function update() {
    var input = {
      rate: read("rate"),
      clients: Math.round(read("clients")),
      sessions: Math.round(read("sessions")),
      cancel: read("cancel"),
      weeks: Math.round(read("weeks")),
      rent: read("rent"),
      insurance: read("insurance"),
    };
    var model = compute(input);
    setMoney(grossMonthEl, model.grossMonth);
    setMoney(grossYearEl, model.grossYear);
    setMoney(netMonthEl, model.netMonth);
    setMoney(netYearEl, model.netYear);
    renderBreakEven(model);
    var attendancePct = Math.round(model.attendance * 100);
    assumptionEl.textContent =
      "Odpracované týdny: " +
      plain.format(model.workingWeeks) +
      " z 52. Docházka po zrušeních: " +
      plain.format(attendancePct) +
      " %. Na jednoho klienta vychází " +
      money.format(model.perClientMonth) +
      " hrubého měsíčně. Odhad po nákladech jen odečítá nájem a pojištění.";
    renderChart(input, model);
    FIELDS.forEach(function (id) {
      paintRange(fieldEls(id).range);
    });
  }

  function setValue(id, value) {
    var els = fieldEls(id);
    var min = Number(els.number.min);
    var max = Number(els.number.max);
    var next = clamp(value, min, max);
    els.number.value = String(next);
    els.range.value = String(next);
    update();
  }

  FIELDS.forEach(function (id) {
    var els = fieldEls(id);
    els.range.addEventListener("input", function () {
      els.number.value = els.range.value;
      update();
    });
    els.number.addEventListener("input", function () {
      if (!Number.isFinite(els.number.valueAsNumber)) return;
      var min = Number(els.number.min);
      var max = Number(els.number.max);
      els.range.value = String(clamp(els.number.valueAsNumber, min, max));
      update();
    });
    els.number.addEventListener("change", function () {
      if (!Number.isFinite(els.number.valueAsNumber)) {
        els.number.value = els.range.value;
      } else {
        var min = Number(els.number.min);
        var max = Number(els.number.max);
        var next = clamp(els.number.valueAsNumber, min, max);
        els.number.value = String(next);
        els.range.value = String(next);
      }
      update();
    });
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
  });

  document.getElementById("reset").addEventListener("click", function () {
    FIELDS.forEach(function (id) {
      var els = fieldEls(id);
      els.number.value = String(DEFAULTS[id]);
      els.range.value = String(DEFAULTS[id]);
    });
    update();
  });

  update();
})();
