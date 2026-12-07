(function () {
  "use strict";

  var ROOMS = [
    { id: "sal-a", name: "Sál A", capacity: 16 },
    { id: "sal-b", name: "Sál B", capacity: 20 },
    { id: "studio", name: "Studio", capacity: 8 },
    { id: "posilovna", name: "Posilovna", capacity: 12 }
  ];

  var DAYS = [
    { id: "po", short: "Po", long: "pondělí", when: "v pondělí" },
    { id: "ut", short: "Út", long: "úterý", when: "v úterý" },
    { id: "st", short: "St", long: "středa", when: "ve středu" },
    { id: "ct", short: "Čt", long: "čtvrtek", when: "ve čtvrtek" },
    { id: "pa", short: "Pá", long: "pátek", when: "v pátek" },
    { id: "so", short: "So", long: "sobota", when: "v sobotu" },
    { id: "ne", short: "Ne", long: "neděle", when: "v neděli" }
  ];

  var DAY_ALIASES = {
    po: "po", pondeli: "po", pondělí: "po", mon: "po", monday: "po",
    ut: "ut", utery: "ut", úterý: "ut", tue: "ut", tuesday: "ut",
    st: "st", streda: "st", středa: "st", wed: "st", wednesday: "st",
    ct: "ct", ctvrtek: "ct", čt: "ct", čtvrtek: "ct", thu: "ct", thursday: "ct",
    pa: "pa", pá: "pa", patek: "pa", pátek: "pa", fri: "pa", friday: "pa",
    so: "so", sobota: "so", sat: "so", saturday: "so",
    ne: "ne", nedele: "ne", neděle: "ne", sun: "ne", sunday: "ne"
  };

  var classes = [];
  var selectedId = null;

  var gridEl = document.getElementById("grid");
  var clashListEl = document.getElementById("clash-list");
  var capListEl = document.getElementById("cap-list");
  var countNumEl = document.getElementById("count-num");
  var counterEl = document.getElementById("counter");
  var capCountEl = document.getElementById("cap-count");
  var formEl = document.getElementById("form");
  var formTitleEl = document.getElementById("form-title");
  var formErrorEl = document.getElementById("form-error");
  var statusEl = document.getElementById("status");
  var saveBtn = document.getElementById("btn-save");
  var deleteBtn = document.getElementById("btn-delete");
  var trainersList = document.getElementById("trainers");

  function lesson(id, name, trainer, roomId, day, hhmm, duration, attendees) {
    return {
      id: id,
      name: name,
      trainer: trainer,
      roomId: roomId,
      day: day,
      startMin: parseTime(hhmm),
      durationMin: duration,
      attendees: attendees
    };
  }

  function sampleWeek() {
    return [
      lesson("s1", "Ranní kruh", "Petra Nováková", "sal-a", "po", "07:00", 60, 12),
      lesson("s2", "Mobilita", "Eva Dvořáková", "sal-b", "po", "08:15", 60, 10),
      lesson("s3", "Pilates", "Lucie Králová", "studio", "po", "09:30", 60, 6),
      lesson("s4", "Silový základ", "Tomáš Beneš", "posilovna", "po", "16:00", 60, 8),
      lesson("s5", "Kruhový trénink", "Petra Nováková", "sal-a", "po", "17:00", 60, 14),
      lesson("s6", "Funkční silový", "Martin Svoboda", "sal-a", "po", "17:30", 45, 10),
      lesson("s7", "HIIT", "Martin Svoboda", "sal-b", "ut", "07:30", 60, 16),
      lesson("s8", "Jóga", "Lucie Králová", "studio", "ut", "09:00", 60, 11),
      lesson("s9", "Tabata", "Petra Nováková", "sal-a", "ut", "17:00", 60, 12),
      lesson("s10", "Spinning", "Tomáš Beneš", "sal-b", "ut", "18:15", 60, 18),
      lesson("s11", "Core", "Eva Dvořáková", "studio", "ut", "19:30", 60, 6),
      lesson("s12", "Kondiční kruh", "Petra Nováková", "sal-a", "st", "08:00", 60, 11),
      lesson("s13", "Jóga pro záda", "Lucie Králová", "sal-b", "st", "09:00", 60, 12),
      lesson("s14", "Pilates pro začátečníky", "Lucie Králová", "studio", "st", "09:30", 45, 6),
      lesson("s15", "Hypertrofie", "Martin Svoboda", "posilovna", "st", "17:30", 60, 8),
      lesson("s16", "Funkční", "Tomáš Beneš", "sal-a", "st", "18:45", 60, 10),
      lesson("s17", "Kondiční start", "Eva Dvořáková", "sal-a", "ct", "06:30", 60, 10),
      lesson("s18", "Barre", "Lucie Králová", "studio", "ct", "10:00", 60, 7),
      lesson("s19", "Box", "Martin Svoboda", "sal-b", "ct", "16:30", 60, 14),
      lesson("s20", "Technika dřepu", "Tomáš Beneš", "posilovna", "ct", "18:00", 60, 6),
      lesson("s21", "Stretching", "Petra Nováková", "sal-a", "ct", "19:15", 60, 12),
      lesson("s22", "Ranní HIIT", "Petra Nováková", "sal-b", "pa", "07:00", 60, 15),
      lesson("s23", "Obědové pilates", "Lucie Králová", "studio", "pa", "12:00", 60, 5),
      lesson("s24", "Intervaly", "Tomáš Beneš", "sal-a", "pa", "17:00", 55, 12),
      lesson("s25", "Břicho a core", "Tomáš Beneš", "studio", "pa", "18:00", 45, 6),
      lesson("s26", "Taneční hodina", "Eva Dvořáková", "sal-b", "pa", "19:00", 60, 14),
      lesson("s27", "Rodinný kruh", "Petra Nováková", "sal-a", "so", "09:00", 60, 14),
      lesson("s28", "Jóga vstoje", "Lucie Králová", "sal-b", "so", "10:15", 60, 12),
      lesson("s29", "Mobilita zad", "Eva Dvořáková", "studio", "so", "11:30", 60, 6),
      lesson("s30", "Regenerace", "Lucie Králová", "sal-a", "ne", "10:00", 60, 8),
      lesson("s31", "Volná technika", "Martin Svoboda", "posilovna", "ne", "16:00", 60, 4)
    ];
  }

  function roomById(id) {
    for (var i = 0; i < ROOMS.length; i++) if (ROOMS[i].id === id) return ROOMS[i];
    return null;
  }

  function dayById(id) {
    for (var i = 0; i < DAYS.length; i++) if (DAYS[i].id === id) return DAYS[i];
    return null;
  }

  function endMin(item) {
    return item.startMin + item.durationMin;
  }

  function occupiedWord(roomId) {
    if (roomId === "studio") return "obsazené";
    if (roomId === "posilovna") return "obsazená";
    return "obsazený";
  }

  function peoplePhrase(n) {
    if (n === 1) return "1 člověkem";
    return n + " lidmi";
  }

  function minutesPhrase(n) {
    if (n === 1) return "1 minutu";
    if (n >= 2 && n <= 4) return n + " minuty";
    return n + " minut";
  }

  function formatTime(mins) {
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }

  function formatTimeSpoken(mins) {
    var m = mins % 60;
    return Math.floor(mins / 60) + ":" + String(m).padStart(2, "0");
  }

  function whenDay(dayId) {
    var day = dayById(dayId);
    return day ? day.when : "ten den";
  }

  function parseTime(value) {
    var match = String(value).trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (!match) return null;
    var h = Number(match[1]);
    var m = Number(match[2]);
    if (h > 23 || m > 59) return null;
    return h * 60 + m;
  }

  function fold(value) {
    return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function stripDiacritics(value) {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function sameTrainer(a, b) {
    return fold(a.trainer) === fold(b.trainer);
  }

  function analyze(list) {
    var clashes = [];
    var caps = [];
    for (var i = 0; i < list.length; i++) {
      var room = roomById(list[i].roomId);
      if (room && list[i].attendees > room.capacity) {
        caps.push({
          id: "cap:" + list[i].id,
          classIds: [list[i].id],
          text:
            list[i].name +
            " " +
            whenDay(list[i].day) +
            " počítá s " +
              peoplePhrase(list[i].attendees) +
              ", ale " +
              room.name +
              " pojme jen " +
              room.capacity +
              "."
        });
      }
      for (var j = i + 1; j < list.length; j++) {
        var a = list[i];
        var b = list[j];
        if (a.day !== b.day) continue;
        var a0 = a.startMin;
        var a1 = endMin(a);
        var b0 = b.startMin;
        var b1 = endMin(b);
        var overlap = a0 < b1 && b0 < a1;
        var dayWhen = whenDay(a.day);
        if (overlap && a.roomId === b.roomId) {
          var roomName = roomById(a.roomId);
          var from = Math.max(a0, b0);
          var to = Math.min(a1, b1);
          clashes.push({
            id: "room:" + a.id + ":" + b.id,
            classIds: [a.id, b.id],
            day: a.day,
            start: from,
            text:
              (roomName ? roomName.name : "Místnost") +
              " je " +
              dayWhen +
              " od " +
              formatTimeSpoken(from) +
              " do " +
              formatTimeSpoken(to) +
              " " +
              occupiedWord(a.roomId) +
              " dvěma lekcemi: " +
              a.name +
              " a " +
              b.name +
              "."
          });
        }
        if (overlap && sameTrainer(a, b)) {
          var tFrom = Math.max(a0, b0);
          var tTo = Math.min(a1, b1);
          var roomA = roomById(a.roomId);
          var roomB = roomById(b.roomId);
          clashes.push({
            id: "trainer:" + a.id + ":" + b.id,
            classIds: [a.id, b.id],
            day: a.day,
            start: tFrom,
            text:
              a.trainer.trim() +
              " má " +
              dayWhen +
              " od " +
              formatTimeSpoken(tFrom) +
              " do " +
              formatTimeSpoken(tTo) +
              " dvě lekce přes sebe: " +
              a.name +
              " (" +
              (roomA ? roomA.name : "?") +
              ") a " +
              b.name +
              " (" +
              (roomB ? roomB.name : "?") +
              ")."
          });
        }
        if (!overlap && sameTrainer(a, b) && a.roomId !== b.roomId) {
          var earlier = a0 <= b0 ? a : b;
          var later = earlier === a ? b : a;
          var gap = later.startMin - endMin(earlier);
          if (gap >= 0 && gap < 10) {
            var fromRoom = roomById(earlier.roomId);
            var toRoom = roomById(later.roomId);
            clashes.push({
              id: "gap:" + earlier.id + ":" + later.id,
              classIds: [earlier.id, later.id],
              day: a.day,
              start: earlier.startMin,
              text:
                earlier.trainer.trim() +
                " má " +
                dayWhen +
                " jen " +
                minutesPhrase(gap) +
                " na přesun z místnosti " +
                (fromRoom ? fromRoom.name : "?") +
                " do místnosti " +
                (toRoom ? toRoom.name : "?") +
                ". " +
                earlier.name +
                " končí v " +
                formatTimeSpoken(endMin(earlier)) +
                ", " +
                later.name +
                " začíná v " +
                formatTimeSpoken(later.startMin) +
                ". Mezi místnostmi je potřeba aspoň 10 minut."
            });
          }
        }
      }
    }
    clashes.sort(function (x, y) {
      var dx = DAYS.findIndex(function (d) { return d.id === x.day; });
      var dy = DAYS.findIndex(function (d) { return d.id === y.day; });
      if (dx !== dy) return dx - dy;
      return x.start - y.start;
    });
    return { clashes: clashes, caps: caps };
  }

  function gridBounds(list) {
    var start = 6 * 60;
    var end = 21 * 60;
    for (var i = 0; i < list.length; i++) {
      start = Math.min(start, Math.floor(list[i].startMin / 60) * 60);
      end = Math.max(end, Math.ceil(endMin(list[i]) / 60) * 60);
    }
    if (end <= start) end = start + 60;
    if (end > 24 * 60) end = 24 * 60;
    return { start: start, end: end };
  }

  function layoutDay(dayClasses) {
    var items = dayClasses
      .map(function (c) {
        return { c: c, start: c.startMin, end: endMin(c), lane: 0, lanes: 1 };
      })
      .sort(function (a, b) {
        return a.start - b.start || a.end - b.end;
      });
    var clusters = [];
    var current = null;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!current || item.start >= current.end) {
        current = { end: item.end, items: [item] };
        clusters.push(current);
      } else {
        current.items.push(item);
        current.end = Math.max(current.end, item.end);
      }
    }
    clusters.forEach(function (cluster) {
      var laneEnds = [];
      cluster.items.forEach(function (item) {
        var lane = -1;
        for (var n = 0; n < laneEnds.length; n++) {
          if (laneEnds[n] <= item.start) {
            lane = n;
            break;
          }
        }
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(item.end);
        } else {
          laneEnds[lane] = item.end;
        }
        item.lane = lane;
      });
      cluster.items.forEach(function (item) {
        item.lanes = laneEnds.length;
      });
    });
    return items;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function showError(message) {
    formErrorEl.hidden = !message;
    formErrorEl.textContent = message || "";
  }

  function setStatus(message) {
    statusEl.textContent = message || "";
  }

  function readForm() {
    var name = document.getElementById("f-name").value.trim().replace(/\s+/g, " ");
    var trainer = document.getElementById("f-trainer").value.trim().replace(/\s+/g, " ");
    var roomId = document.getElementById("f-room").value;
    var day = document.getElementById("f-day").value;
    var start = parseTime(document.getElementById("f-start").value);
    var duration = Number(document.getElementById("f-duration").value);
    var attendees = Number(document.getElementById("f-attendees").value);
    if (!name) return { error: "Doplňte název lekce." };
    if (!trainer) return { error: "Doplňte trenéra." };
    if (!roomById(roomId)) return { error: "Vyberte místnost." };
    if (!dayById(day)) return { error: "Vyberte den." };
    if (start == null) return { error: "Začátek zadejte jako čas, třeba 17:30." };
    if (!Number.isInteger(duration) || duration < 15 || duration > 180) {
      return { error: "Délka musí být celé číslo od 15 do 180 minut." };
    }
    if (start + duration > 24 * 60) return { error: "Lekce nesmí přesáhnout půlnoc." };
    if (!Number.isInteger(attendees) || attendees < 0 || attendees > 80) {
      return { error: "Účast zadejte jako celé číslo od 0 do 80." };
    }
    return {
      value: {
        name: name,
        trainer: trainer,
        roomId: roomId,
        day: day,
        startMin: start,
        durationMin: duration,
        attendees: attendees
      }
    };
  }

  function fillForm(item) {
    document.getElementById("f-name").value = item ? item.name : "";
    document.getElementById("f-trainer").value = item ? item.trainer : "";
    document.getElementById("f-room").value = item ? item.roomId : "sal-a";
    document.getElementById("f-day").value = item ? item.day : "po";
    document.getElementById("f-start").value = item ? formatTime(item.startMin) : "18:00";
    document.getElementById("f-duration").value = item ? String(item.durationMin) : "60";
    document.getElementById("f-attendees").value = item ? String(item.attendees) : "10";
    showError("");
  }

  function renderChrome(report) {
    countNumEl.textContent = String(report.clashes.length);
    counterEl.classList.toggle("has-clash", report.clashes.length > 0);
    counterEl.classList.toggle("is-clear", report.clashes.length === 0);
    if (report.caps.length === 0) {
      capCountEl.textContent = "";
    } else if (report.caps.length === 1) {
      capCountEl.textContent = "1 upozornění na kapacitu";
    } else {
      capCountEl.textContent = report.caps.length + " upozornění na kapacitu";
    }
    formTitleEl.textContent = selectedId ? "Upravit lekci" : "Nová lekce";
    saveBtn.textContent = selectedId ? "Uložit změny" : "Přidat lekci";
    deleteBtn.hidden = !selectedId;

    clear(trainersList);
    var seen = {};
    classes.forEach(function (item) {
      var key = fold(item.trainer);
      if (!key || seen[key]) return;
      seen[key] = true;
      trainersList.appendChild(el("option", "", item.trainer.trim()));
    });
  }

  function renderIssues(report) {
    clear(clashListEl);
    clear(capListEl);
    if (report.clashes.length === 0) {
      clashListEl.appendChild(
        el("p", "card ok", "V tomhle týdnu se lekce nebijí. Stejný trenér, stejná místnost ani krátký přesun mezi sály.")
      );
    } else {
      report.clashes.forEach(function (clash) {
        var button = el("button", "card", "");
        button.type = "button";
        button.appendChild(el("em", "", "Kolize. "));
        button.appendChild(document.createTextNode(clash.text));
        button.addEventListener("click", function () {
          selectClass(clash.classIds[0]);
        });
        clashListEl.appendChild(button);
      });
    }
    report.caps.forEach(function (cap) {
      var button = el("button", "card cap", "");
      button.type = "button";
      button.appendChild(el("em", "", "Kapacita. "));
      button.appendChild(document.createTextNode(cap.text));
      button.addEventListener("click", function () {
        selectClass(cap.classIds[0]);
      });
      capListEl.appendChild(button);
    });
  }

  function renderGrid(report) {
    var bounds = gridBounds(classes);
    var hours = (bounds.end - bounds.start) / 60;
    gridEl.style.setProperty("--grid-start", String(bounds.start));
    gridEl.style.setProperty("--hours", String(hours));
    clear(gridEl);

    var clashIds = {};
    report.clashes.forEach(function (clash) {
      clash.classIds.forEach(function (id) { clashIds[id] = true; });
    });
    var capIds = {};
    report.caps.forEach(function (cap) {
      cap.classIds.forEach(function (id) { capIds[id] = true; });
    });
    var clashDays = {};
    report.clashes.forEach(function (clash) { clashDays[clash.day] = true; });

    gridEl.appendChild(el("div", "g-corner", ""));
    DAYS.forEach(function (day) {
      var head = el("div", "g-head" + (clashDays[day.id] ? " has-clash" : ""));
      head.appendChild(el("strong", "", day.short));
      head.appendChild(el("span", "", day.long));
      gridEl.appendChild(head);
    });

    var times = el("div", "g-times");
    for (var h = 0; h < hours; h++) {
      var tick = el("div", "tick", formatTime(bounds.start + h * 60));
      tick.style.setProperty("--i", String(h));
      times.appendChild(tick);
    }
    gridEl.appendChild(times);

    DAYS.forEach(function (day) {
      var col = el("div", "g-day");
      var track = el("div", "track");
      var dayClasses = classes.filter(function (item) { return item.day === day.id; });
      layoutDay(dayClasses).forEach(function (placed) {
        var item = placed.c;
        var room = roomById(item.roomId);
        var button = el("button", "block");
        button.type = "button";
        button.dataset.id = item.id;
        button.dataset.room = item.roomId;
        button.style.setProperty("--lane", String(placed.lane));
        button.style.setProperty("--lanes", String(placed.lanes));
        button.style.setProperty("--start", String(item.startMin));
        button.style.setProperty("--dur", String(item.durationMin));
        if (item.durationMin < 50) button.classList.add("is-compact");
        if (placed.lanes > 1) button.classList.add("is-narrow");
        if (clashIds[item.id]) button.classList.add("is-clash");
        if (capIds[item.id]) button.classList.add("is-over");
        if (item.id === selectedId) button.classList.add("is-selected");
        button.appendChild(el("span", "b-time", formatTime(item.startMin) + "–" + formatTime(endMin(item))));
        button.appendChild(el("strong", "b-name", item.name));
        button.appendChild(
          el("span", "b-meta", item.trainer + " · " + (room ? room.name : ""))
        );
        var label = item.name + ", " + item.trainer + ", " + (room ? room.name : "") + ", " + day.long;
        if (clashIds[item.id]) label += ", kolize";
        if (capIds[item.id]) label += ", překročená kapacita";
        button.setAttribute("aria-label", label);
        button.title = formatTime(item.startMin) + "–" + formatTime(endMin(item)) + " " + item.name;
        button.addEventListener("click", function () {
          selectClass(item.id);
        });
        track.appendChild(button);
      });
      col.appendChild(track);
      gridEl.appendChild(col);
    });
  }

  function render() {
    var report = analyze(classes);
    renderChrome(report);
    renderIssues(report);
    renderGrid(report);
  }

  function selectClass(id) {
    var item = null;
    for (var i = 0; i < classes.length; i++) if (classes[i].id === id) item = classes[i];
    if (!item) return;
    selectedId = id;
    fillForm(item);
    render();
    var node = gridEl.querySelector('[data-id="' + id + '"]');
    if (node && node.scrollIntoView) node.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function nextId() {
    return "c" + Math.random().toString(36).slice(2, 10);
  }

  function applySelected(parsed) {
    for (var i = 0; i < classes.length; i++) {
      if (classes[i].id === selectedId) {
        classes[i] = Object.assign({ id: selectedId }, parsed.value);
        return;
      }
    }
  }

  function onEditInput() {
    if (!selectedId) return;
    var parsed = readForm();
    if (parsed.error) {
      showError(parsed.error);
      return;
    }
    showError("");
    applySelected(parsed);
    render();
  }

  function onSubmit(event) {
    event.preventDefault();
    var parsed = readForm();
    if (parsed.error) {
      showError(parsed.error);
      return;
    }
    if (selectedId) {
      applySelected(parsed);
      setStatus("Změna je v rozvrhu. Kolize se přepočítaly.");
    } else {
      var created = Object.assign({ id: nextId() }, parsed.value);
      classes.push(created);
      selectedId = created.id;
      fillForm(created);
      setStatus("Lekce je v rozvrhu. Kolize se přepočítaly.");
    }
    showError("");
    render();
  }

  function onDelete() {
    if (!selectedId) return;
    classes = classes.filter(function (item) { return item.id !== selectedId; });
    selectedId = null;
    fillForm(null);
    setStatus("Lekce je smazaná. Kolize se přepočítaly.");
    render();
  }

  function onNew() {
    selectedId = null;
    fillForm(null);
    setStatus("");
    render();
    document.getElementById("f-name").focus();
  }

  function csvCell(value) {
    var text = String(value);
    if (/[;"\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function exportCsv() {
    var header = "název;trenér;místnost;den;začátek;délka_min;účast";
    var lines = classes
      .slice()
      .sort(function (a, b) {
        var dx = DAYS.findIndex(function (d) { return d.id === a.day; }) - DAYS.findIndex(function (d) { return d.id === b.day; });
        if (dx) return dx;
        return a.startMin - b.startMin;
      })
      .map(function (item) {
        var room = roomById(item.roomId);
        return [
          item.name,
          item.trainer,
          room ? room.name : item.roomId,
          item.day,
          formatTime(item.startMin),
          item.durationMin,
          item.attendees
        ].map(csvCell).join(";");
      });
    var blob = new Blob(["\uFEFF" + [header].concat(lines).join("\r\n")], {
      type: "text/csv;charset=utf-8"
    });
    var link = document.createElement("a");
    var url = URL.createObjectURL(blob);
    link.href = url;
    link.download = "rozvrh-lekci.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatus("CSV je stažené v tomto prohlížeči. Soubor nikam neodešel.");
  }

  function splitCsvLine(line, delim) {
    var out = [];
    var cur = "";
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (line.charAt(i + 1) === '"') {
            cur += '"';
            i++;
          } else {
            quoted = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === delim) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function findRoom(value) {
    var key = fold(value);
    var plain = stripDiacritics(key);
    for (var i = 0; i < ROOMS.length; i++) {
      if (fold(ROOMS[i].id) === key || fold(ROOMS[i].name) === key) return ROOMS[i];
      if (stripDiacritics(fold(ROOMS[i].name)) === plain) return ROOMS[i];
    }
    return null;
  }

  function findDay(value) {
    var key = fold(value);
    if (DAY_ALIASES[key]) return DAY_ALIASES[key];
    var plain = stripDiacritics(key);
    if (DAY_ALIASES[plain]) return DAY_ALIASES[plain];
    return null;
  }

  function headerIndex(cells) {
    var map = {};
    var aliases = {
      name: ["název", "nazev", "name", "lekce"],
      trainer: ["trenér", "trener", "trainer"],
      room: ["místnost", "mistnost", "room", "sal", "sál"],
      day: ["den", "day"],
      start: ["začátek", "zacatek", "start", "od"],
      duration: ["délka_min", "delka_min", "délka", "delka", "duration", "min"],
      attendees: ["účast", "ucast", "attendees", "lidi"]
    };
    var known = false;
    cells.forEach(function (cell, index) {
      var key = stripDiacritics(fold(cell)).replace(/\s+/g, "");
      Object.keys(aliases).forEach(function (field) {
        aliases[field].forEach(function (alias) {
          var folded = stripDiacritics(fold(alias)).replace(/\s+/g, "");
          if (key === folded) {
            map[field] = index;
            known = true;
          }
        });
      });
    });
    if (!known) return null;
    return map;
  }

  function parseWholeNumber(value) {
    var text = String(value == null ? "" : value).trim().replace(/\s+/g, "");
    if (!text) return null;
    text = text.replace(/,/g, ".");
    text = text.replace(/(minuty|minutu|minut|min|lidi|osob)$/i, "");
    if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
    var n = Number(text);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
    return n;
  }

  function importCsv(text) {
    var cleaned = String(text || "").replace(/^\uFEFF/, "").trim();
    if (!cleaned) return { error: "Vložený text je prázdný." };
    var lines = cleaned.split(/\r?\n/).filter(function (line) { return line.trim() !== ""; });
    var delim = (lines[0].split(";").length > lines[0].split(",").length) ? ";" : ",";
    var rows = lines.map(function (line) { return splitCsvLine(line, delim); });
    var map = headerIndex(rows[0]);
    var startRow = map ? 1 : 0;
    if (!map) {
      map = { name: 0, trainer: 1, room: 2, day: 3, start: 4, duration: 5, attendees: 6 };
    }
    var required = ["name", "trainer", "room", "day", "start", "duration", "attendees"];
    for (var r = 0; r < required.length; r++) {
      if (map[required[r]] == null) return { error: "V hlavičce chybí sloupec pro " + required[r] + "." };
    }
    if (startRow >= rows.length) return { error: "V textu není žádná lekce." };
    var next = [];
    var errors = [];
    for (var i = startRow; i < rows.length; i++) {
      var row = rows[i];
      var lineNo = i + 1;
      function cell(field) {
        var index = map[field];
        return index < row.length ? row[index] : "";
      }
      var name = cell("name").replace(/\s+/g, " ").trim();
      var trainer = cell("trainer").replace(/\s+/g, " ").trim();
      var room = findRoom(cell("room"));
      var day = findDay(cell("day"));
      var start = parseTime(cell("start"));
      var duration = parseWholeNumber(cell("duration"));
      var attendees = parseWholeNumber(cell("attendees"));
      if (!name || !trainer || !room || !day || start == null || !Number.isInteger(duration) || duration < 15 || duration > 180 || !Number.isInteger(attendees) || attendees < 0 || attendees > 80 || start + duration > 24 * 60) {
        errors.push("Řádek " + lineNo + " nejde přečíst. Zkontrolujte místnost, den, čas, délku a účast.");
        continue;
      }
      next.push({
        id: "i" + i + nextId().slice(1),
        name: name,
        trainer: trainer,
        roomId: room.id,
        day: day,
        startMin: start,
        durationMin: duration,
        attendees: attendees
      });
    }
    if (errors.length) return { error: errors.slice(0, 3).join(" ") };
    return { value: next };
  }

  function onImport() {
    var parsed = importCsv(document.getElementById("import-text").value);
    if (parsed.error) {
      setStatus(parsed.error);
      return;
    }
    classes = parsed.value;
    selectedId = null;
    fillForm(null);
    render();
    var report = analyze(classes);
    setStatus("Načteno " + classes.length + " lekcí. Kolizí: " + report.clashes.length + ".");
  }

  function onReset() {
    classes = sampleWeek();
    selectedId = null;
    fillForm(null);
    document.getElementById("import-text").value = "";
    render();
    setStatus("Ukázkový týden je zpátky, včetně tří schválně přidaných kolizí.");
  }

  function fillSelect(select, options, getValue, getLabel) {
    clear(select);
    options.forEach(function (option) {
      var node = el("option", "", getLabel(option));
      node.value = getValue(option);
      select.appendChild(node);
    });
  }

  function init() {
    fillSelect(document.getElementById("f-room"), ROOMS, function (room) {
      return room.id;
    }, function (room) {
      return room.name + " (" + room.capacity + " míst)";
    });
    fillSelect(document.getElementById("f-day"), DAYS, function (day) {
      return day.id;
    }, function (day) {
      return day.short + " · " + day.long;
    });
    var legend = document.getElementById("legend");
    ROOMS.forEach(function (room) {
      var item = el("li");
      var swatch = el("i", "swatch " + room.id);
      swatch.setAttribute("aria-hidden", "true");
      item.appendChild(swatch);
      item.appendChild(document.createTextNode(room.name + " · " + room.capacity + " míst"));
      legend.appendChild(item);
    });
    classes = sampleWeek();
    fillForm(null);
    formEl.addEventListener("submit", onSubmit);
    formEl.addEventListener("input", onEditInput);
    deleteBtn.addEventListener("click", onDelete);
    document.getElementById("btn-new").addEventListener("click", onNew);
    document.getElementById("btn-export").addEventListener("click", exportCsv);
    document.getElementById("btn-import").addEventListener("click", onImport);
    document.getElementById("btn-reset").addEventListener("click", onReset);
    render();
  }

  init();
})();
