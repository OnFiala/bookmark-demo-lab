/* Plánovač špiček. Všechna čísla jsou vymyšlený vzor, nic se nikam neposílá. */
(function () {
  "use strict";

  var DAYS = [
    { short: "Po", title: "Pondělí" },
    { short: "Út", title: "Úterý" },
    { short: "St", title: "Středa" },
    { short: "Čt", title: "Čtvrtek" },
    { short: "Pá", title: "Pátek" },
    { short: "So", title: "Sobota" },
    { short: "Ne", title: "Neděle" }
  ];

  var BANDS = [
    { id: "rano", from: 0, to: 9 },
    { id: "dopoledne", from: 9, to: 12 },
    { id: "poledne", from: 12, to: 14 },
    { id: "odpoledne", from: 14, to: 17 },
    { id: "spicka", from: 17, to: 20 },
    { id: "vecer", from: 20, to: 24 }
  ];

  var PRESETS = {
    centrum: {
      label: "Posilovna centrum",
      open: 6,
      close: 22,
      capacity: 110,
      bands: {
        rano: 70,
        dopoledne: 32,
        poledne: 44,
        odpoledne: 36,
        spicka: 94,
        vecer: 50
      },
      days: [100, 96, 106, 101, 88, 76, 64]
    },
    studio: {
      label: "Studio",
      open: 8,
      close: 21,
      capacity: 24,
      bands: {
        rano: 62,
        dopoledne: 84,
        poledne: 48,
        odpoledne: 30,
        spicka: 90,
        vecer: 40
      },
      days: [96, 102, 98, 104, 86, 112, 58]
    }
  };

  var QUIET_WHY = [
    "Skupinová lekce se sem vejde a plocha zůstane průchozí.",
    "Technická hodina pro menší skupinu.",
    "Vhodné na zkoušku nového slotu v rozvrhu."
  ];

  var PEAK_WHY = [
    "Nával. Přidejte člověka na plochu i na recepci.",
    "Druhá špička. Stačí jedna posila na ploše."
  ];

  var presetId = "centrum";
  var applying = false;

  var el = {
    open: document.getElementById("open-hour"),
    close: document.getElementById("close-hour"),
    capacity: document.getElementById("capacity"),
    capacityOut: document.getElementById("capacity-out"),
    hoursHint: document.getElementById("hours-hint"),
    heatBody: document.getElementById("heat-body"),
    heat: document.getElementById("heat"),
    heatSpan: document.getElementById("heat-span"),
    quiet: document.getElementById("quiet-list"),
    peak: document.getElementById("peak-list"),
    statAvg: document.getElementById("stat-avg"),
    statQuiet: document.getElementById("stat-quiet"),
    statPeak: document.getElementById("stat-peak"),
    status: document.getElementById("preset-status"),
    centrum: document.getElementById("preset-centrum"),
    studio: document.getElementById("preset-studio")
  };

  function czechForm(n, one, few, many) {
    var abs = Math.abs(Math.round(n));
    var mod100 = abs % 100;
    var mod10 = abs % 10;
    if (mod100 < 10 || mod100 >= 20) {
      if (mod10 === 1) return one;
      if (mod10 >= 2 && mod10 <= 4) return few;
    }
    return many;
  }

  function mist(n) {
    return n + " " + czechForm(n, "místo", "místa", "míst");
  }

  function hodiny(n) {
    return n + " " + czechForm(n, "hodina", "hodiny", "hodin");
  }

  function hh(hour) {
    var text = String(hour);
    if (text.length < 2) text = "0" + text;
    return text + ":00";
  }

  function slotLabel(hour) {
    return hh(hour) + "\u2013" + hh(hour + 1);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function fillHourSelect(select, from, to, selected) {
    select.replaceChildren();
    var hour;
    for (hour = from; hour <= to; hour += 1) {
      var option = document.createElement("option");
      option.value = String(hour);
      option.textContent = hh(hour);
      if (hour === selected) option.selected = true;
      select.appendChild(option);
    }
  }

  function bandForHour(hour) {
    var i;
    for (i = 0; i < BANDS.length; i += 1) {
      if (hour >= BANDS[i].from && hour < BANDS[i].to) return BANDS[i].id;
    }
    return "vecer";
  }

  function ripple(day, hour) {
    return Math.round(Math.sin(day * 2.13 + hour * 0.71) * 4);
  }

  function readBands() {
    var bands = {};
    var i;
    for (i = 0; i < BANDS.length; i += 1) {
      var id = BANDS[i].id;
      var input = document.getElementById("band-" + id);
      bands[id] = Number(input.value);
    }
    return bands;
  }

  function readDays() {
    var days = [];
    var i;
    for (i = 0; i < 7; i += 1) {
      days.push(Number(document.getElementById("day-" + i).value));
    }
    return days;
  }

  function readState() {
    return {
      open: Number(el.open.value),
      close: Number(el.close.value),
      capacity: Number(el.capacity.value),
      bands: readBands(),
      days: readDays()
    };
  }

  function buildCells(state) {
    var cells = [];
    var hour;
    var day;
    for (hour = state.open; hour < state.close; hour += 1) {
      var band = bandForHour(hour);
      for (day = 0; day < 7; day += 1) {
        var pct = clamp(
          Math.round((state.bands[band] * state.days[day]) / 100 + ripple(day, hour)),
          0,
          100
        );
        cells.push({
          day: day,
          hour: hour,
          pct: pct,
          people: Math.round((pct / 100) * state.capacity)
        });
      }
    }
    return cells;
  }

  function pickSpread(pool, count, mode) {
    var picked = [];
    var usedDay = {};
    var usedHour = {};
    var remaining = pool.slice();
    while (picked.length < count && remaining.length) {
      var bestIndex = 0;
      var bestScore = Infinity;
      var i;
      for (i = 0; i < remaining.length; i += 1) {
        var cell = remaining[i];
        var base = mode === "peak" ? 100 - cell.pct : cell.pct;
        var score =
          base + (usedDay[cell.day] ? 1000 : 0) + (usedHour[cell.hour] ? 8 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestIndex = i;
        }
      }
      var chosen = remaining.splice(bestIndex, 1)[0];
      picked.push(chosen);
      usedDay[chosen.day] = true;
      usedHour[chosen.hour] = true;
    }
    return picked;
  }

  function plan(cells) {
    var quiet = pickSpread(cells, 3, "quiet");
    var used = {};
    quiet.forEach(function (cell) {
      used[cell.day + "-" + cell.hour] = true;
    });
    var peakPool = cells.filter(function (cell) {
      return !used[cell.day + "-" + cell.hour];
    });
    return {
      quiet: quiet,
      peak: pickSpread(peakPool, 2, "peak")
    };
  }

  function tone(pct) {
    if (pct < 25) return "t0";
    if (pct < 45) return "t1";
    if (pct < 65) return "t2";
    if (pct < 85) return "t3";
    return "t4";
  }

  function quietWhy(slot, index) {
    if (slot.pct >= 55) {
      return "Relativně nejvíc místa. Držte lekci s limitem kapacity.";
    }
    return QUIET_WHY[index] || QUIET_WHY[0];
  }

  function peakWhy(slot, index) {
    if (slot.pct < 75) {
      return "Strop týdne, ne extrém. Mějte zálohu na telefonu.";
    }
    return PEAK_WHY[index] || PEAK_WHY[0];
  }

  function keyOf(cell) {
    return cell.day + "-" + cell.hour;
  }

  function renderSlots(list, slots, kind, capacity) {
    list.replaceChildren();
    slots.forEach(function (slot, index) {
      var item = document.createElement("li");
      item.className = "slot " + kind;
      item.dataset.slot = kind + "-" + index;

      var when = document.createElement("p");
      when.className = "when";
      when.textContent = DAYS[slot.day].title + " " + slotLabel(slot.hour);

      var load = document.createElement("p");
      load.className = "load";
      load.textContent = slot.people + " z " + capacity + " \u00b7 " + slot.pct + " %";

      var why = document.createElement("p");
      why.className = "why";
      why.textContent = kind === "peak" ? peakWhy(slot, index) : quietWhy(slot, index);

      item.append(when, load, why);
      list.appendChild(item);
    });
  }

  function renderHeat(cells, state, chosen) {
    var quietKeys = {};
    var peakKeys = {};
    chosen.quiet.forEach(function (cell) {
      quietKeys[keyOf(cell)] = true;
    });
    chosen.peak.forEach(function (cell) {
      peakKeys[keyOf(cell)] = true;
    });

    var body = document.createDocumentFragment();
    var hour = state.open;
    while (hour < state.close) {
      var row = document.createElement("tr");
      var label = document.createElement("th");
      label.scope = "row";
      label.className = "hour";
      label.textContent = hh(hour);
      row.appendChild(label);

      var day;
      for (day = 0; day < 7; day += 1) {
        var cell = cells[(hour - state.open) * 7 + day];
        var td = document.createElement("td");
        var mark = "";
        if (peakKeys[keyOf(cell)]) mark = " is-peak";
        else if (quietKeys[keyOf(cell)]) mark = " is-quiet";
        td.className = "cell " + tone(cell.pct) + mark;
        td.title =
          DAYS[day].title +
          " " +
          slotLabel(hour) +
          ", " +
          cell.people +
          " z " +
          state.capacity +
          ", " +
          cell.pct +
          " % kapacity";
        var value = document.createElement("span");
        value.textContent = String(cell.people);
        td.appendChild(value);
        row.appendChild(td);
      }
      body.appendChild(row);
      hour += 1;
    }
    el.heatBody.replaceChildren(body);
    el.heat.style.setProperty("--rows", String(state.close - state.open));
  }

  function extremes(cells) {
    var quiet = cells[0];
    var peak = cells[0];
    var sum = 0;
    cells.forEach(function (cell) {
      sum += cell.pct;
      if (cell.pct < quiet.pct) quiet = cell;
      if (cell.pct > peak.pct) peak = cell;
    });
    return {
      avg: Math.round(sum / cells.length),
      quiet: quiet,
      peak: peak
    };
  }

  function setText(node, text) {
    node.textContent = text;
  }

  function syncOutputs(state) {
    setText(el.capacityOut, mist(state.capacity));
    el.capacity.setAttribute("aria-valuetext", mist(state.capacity));

    BANDS.forEach(function (band) {
      var input = document.getElementById("band-" + band.id);
      var output = document.getElementById("band-" + band.id + "-out");
      var active = band.from < state.close && band.to > state.open;
      input.disabled = !active;
      input.closest(".slider-row").classList.toggle("is-off", !active);
      output.textContent = active ? state.bands[band.id] + " %" : "mimo";
      input.setAttribute(
        "aria-valuetext",
        active ? state.bands[band.id] + " procent" : "mimo otevírací dobu"
      );
    });

    state.days.forEach(function (value, index) {
      var input = document.getElementById("day-" + index);
      var output = document.getElementById("day-" + index + "-out");
      output.textContent = String(value);
      input.setAttribute("aria-valuetext", value + " procent");
    });
  }

  function render() {
    var state = readState();
    if (!(state.close > state.open) || !state.capacity) return;

    var cells = buildCells(state);
    var chosen = plan(cells);
    var ends = extremes(cells);
    var openHours = state.close - state.open;

    syncOutputs(state);
    renderHeat(cells, state, chosen);
    renderSlots(el.quiet, chosen.quiet, "quiet", state.capacity);
    renderSlots(el.peak, chosen.peak, "peak", state.capacity);

    setText(el.hoursHint, "Otevřeno " + hodiny(openHours) + " denně.");
    setText(el.heatSpan, hodiny(openHours) + " \u00d7 7 dní");
    el.statAvg.innerHTML = "";
    el.statAvg.append("Průměr týdne ", strong(ends.avg + " %"));
    el.statQuiet.innerHTML = "";
    el.statQuiet.append(
      "Nejvolnější ",
      strong(DAYS[ends.quiet.day].title + " " + slotLabel(ends.quiet.hour))
    );
    el.statPeak.innerHTML = "";
    el.statPeak.append(
      "Nejplnější ",
      strong(DAYS[ends.peak.day].title + " " + slotLabel(ends.peak.hour))
    );

    var presetLabel =
      presetId === "centrum"
        ? PRESETS.centrum.label
        : presetId === "studio"
          ? PRESETS.studio.label
          : "";
    setText(
      el.status,
      presetLabel ? "Předvolba: " + presetLabel : "Vlastní úprava profilu"
    );
    el.centrum.setAttribute("aria-pressed", presetId === "centrum" ? "true" : "false");
    el.studio.setAttribute("aria-pressed", presetId === "studio" ? "true" : "false");
  }

  function strong(text) {
    var node = document.createElement("strong");
    node.textContent = text;
    return node;
  }

  function applyPreset(id) {
    var preset = PRESETS[id];
    if (!preset) return;
    applying = true;
    presetId = id;
    el.open.value = String(preset.open);
    el.close.value = String(preset.close);
    el.capacity.value = String(preset.capacity);
    BANDS.forEach(function (band) {
      document.getElementById("band-" + band.id).value = String(preset.bands[band.id]);
    });
    preset.days.forEach(function (value, index) {
      document.getElementById("day-" + index).value = String(value);
    });
    applying = false;
    render();
  }

  function keepWindow(changed) {
    var open = Number(el.open.value);
    var close = Number(el.close.value);
    if (close <= open) {
      if (changed === "open") el.close.value = String(Math.min(24, open + 1));
      else el.open.value = String(Math.max(0, close - 1));
    }
  }

  function onControl(event) {
    if (applying) return;
    if (event.target === el.open) keepWindow("open");
    if (event.target === el.close) keepWindow("close");
    presetId = "custom";
    render();
  }

  fillHourSelect(el.open, 0, 23, PRESETS.centrum.open);
  fillHourSelect(el.close, 1, 24, PRESETS.centrum.close);

  el.centrum.addEventListener("click", function () {
    applyPreset("centrum");
  });
  el.studio.addEventListener("click", function () {
    applyPreset("studio");
  });

  document.getElementById("band-list").addEventListener("input", onControl);
  document.getElementById("day-list").addEventListener("input", onControl);
  el.capacity.addEventListener("input", onControl);
  el.open.addEventListener("change", onControl);
  el.close.addEventListener("change", onControl);

  applyPreset("centrum");
})();
