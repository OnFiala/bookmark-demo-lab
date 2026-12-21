(function () {
  "use strict";

  var BANDS = {
    1: { start: 2110.0, end: 2200.0, label: "1" },
    3: { start: 1840.0, end: 1880.0, label: "3" },
    7: { start: 2620.0, end: 2690.0, label: "7" },
  };

  var CELLS = [
    {
      mhz: 1862.5,
      band: 3,
      pci: 214,
      type: "FDD",
      width: "20 MHz",
      ports: 4,
      signal: -41.3,
      snr: 14.2,
      details: "details: 10 MHz cells only for now",
    },
    {
      mhz: 2140.0,
      band: 1,
      pci: 37,
      type: "FDD",
      width: "10 MHz",
      ports: 2,
      signal: -47.8,
      snr: 9.6,
      details: "PLMN 001/01 TAC 4321 cell 26113",
    },
    {
      mhz: 2145.0,
      band: 1,
      pci: 211,
      type: "FDD",
      width: "10 MHz",
      ports: 2,
      signal: -55.2,
      snr: 4.1,
      details: "no SIB1 (weak?)",
    },
    {
      mhz: 2655.0,
      band: 7,
      pci: 402,
      type: "FDD",
      width: "20 MHz",
      ports: 2,
      signal: -50.9,
      snr: 7.7,
      details: "details: 10 MHz cells only for now",
    },
  ];

  var term = document.getElementById("term");
  var form = document.getElementById("cmd-form");
  var input = document.getElementById("cmd");
  var meter = document.getElementById("meter");
  var meterDb = document.getElementById("meter-db");
  var meterBar = document.getElementById("meter-bar");
  var meterMeta = document.getElementById("meter-meta");
  var spark = document.getElementById("spark");
  var sparkCtx = spark.getContext("2d");

  var storedXtal = null;
  var mode = "idle";
  var scanTimer = null;
  var lockTimer = null;
  var selftestTimer = null;
  var scanState = null;
  var sparkValues = [];

  function pad(value, width, right) {
    var s = String(value);
    while (s.length < width) s = right ? s + " " : " " + s;
    return s;
  }

  function println(text, cls) {
    var line = document.createElement("div");
    line.className = "line" + (cls ? " " + cls : "");
    line.textContent = text;
    term.appendChild(line);
    term.scrollTop = term.scrollHeight;
  }

  function boot() {
    println("NoModem cell scanner  ·  SIMULATION", "dim");
    println("receive-only  ·  synthetic example values  ·  no radio, nothing transmitted", "dim");
    println("type help, or use the buttons below", "dim");
    println("");
  }

  function helpText() {
    println("commands:");
    println("  help              this list");
    println("  selftest          built-in test signals (SIMULATION)");
    println("  scan              scan bands 1, 3 and 7");
    println("  scan <band>       scan one band, e.g. scan 1");
    println("  lock <MHz>        live signal meter until a key or command");
    println("  xtal              stored crystal value");
    println("  clear             clear this console");
    println("any key stops a scan early and keeps cells found so far");
  }

  function stopScanTimer() {
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }
  }

  function stopLock() {
    if (lockTimer) {
      clearInterval(lockTimer);
      lockTimer = null;
    }
    meter.hidden = true;
    sparkValues = [];
    if (mode === "lock") {
      println("lock: stopped");
      mode = "idle";
    }
  }

  function stopSelftest() {
    if (selftestTimer) {
      clearTimeout(selftestTimer);
      selftestTimer = null;
    }
    if (mode === "selftest") mode = "idle";
  }

  function interruptBusy(reason) {
    if (mode === "scan") finishScan(true, reason);
    else if (mode === "lock") stopLock();
    else if (mode === "selftest") {
      stopSelftest();
      println("selftest: stopped");
    }
  }

  function formatRow(cell) {
    return (
      pad(cell.mhz.toFixed(1), 6, false) +
      "  " +
      pad(cell.band, 2, false) +
      "  " +
      pad(cell.pci, 3, false) +
      "  " +
      pad(cell.type, 4, true) +
      "  " +
      pad(cell.width, 6, true) +
      "  " +
      pad(cell.ports, 1, false) +
      "  " +
      pad(cell.signal.toFixed(1), 6, false) +
      "  " +
      pad(cell.snr.toFixed(1), 4, false) +
      "  " +
      cell.details
    );
  }

  function printTable(cells) {
    println("");
    println(" MHz band PCI type width ports signal (dB, relative) SNR (dB) details", "table");
    if (!cells.length) {
      println(" (no cells in this pass)");
    } else {
      cells.forEach(function (cell) {
        println(formatRow(cell), "table" + (cell.details.indexOf("weak") !== -1 ? " warn" : ""));
      });
    }
  }

  function storeCrystal(cells) {
    var pick = null;
    cells.forEach(function (cell) {
      if (cell.details.indexOf("PLMN") !== -1) pick = cell;
    });
    if (!pick && cells.length) pick = cells[0];
    if (!pick) {
      println("crystal: unchanged (no cell decoded)");
      return;
    }
    storedXtal = {
      ppb: 9617,
      mhz: pick.mhz,
      pci: pick.pci,
    };
    println(
      "crystal: " +
        storedXtal.ppb +
        " ppb (cell at " +
        storedXtal.mhz.toFixed(1) +
        " MHz, PCI " +
        storedXtal.pci +
        "), stored"
    );
  }

  function cellsForBand(band) {
    if (!band) return CELLS.slice();
    return CELLS.filter(function (cell) {
      return cell.band === band;
    });
  }

  function finishScan(early, reason) {
    if (mode !== "scan" || !scanState) return;
    stopScanTimer();
    var found = scanState.found.slice();
    var band = scanState.band;
    scanState = null;
    mode = "idle";
    if (early) {
      println("scan: stopped" + (reason ? " (" + reason + ")" : "") + "; cells so far: " + found.length);
    } else {
      println(
        "scan: " +
          scanPoints(band) +
          " points (0 not tunable), " +
          found.length +
          " cells, " +
          (band ? "9" : "22") +
          " s  [SIMULATION, sped up]"
      );
    }
    printTable(found);
    storeCrystal(found);
    println("");
  }

  function scanPoints(band) {
    if (band === 1) return 901;
    if (band === 3) return 401;
    if (band === 7) return 701;
    return 2003;
  }

  function startScan(band) {
    interruptBusy("new command");
    var bands = band ? [band] : [3, 1, 7];
    var queue = [];
    bands.forEach(function (b) {
      var info = BANDS[b];
      queue.push({ kind: "range", band: b, text: "scan: " + info.start.toFixed(1) + " - " + info.end.toFixed(1) + " MHz" });
      queue.push({ kind: "progress", text: "scan: searching band " + b + " …" });
      cellsForBand(b).forEach(function (cell) {
        queue.push({ kind: "cell", cell: cell, text: "scan: cell at " + cell.mhz.toFixed(1) + " MHz PCI " + cell.pci });
      });
    });

    mode = "scan";
    scanState = { band: band || 0, found: [], queue: queue, index: 0 };
    println("scan: SIMULATION starting" + (band ? " band " + band : " all bands") + "; any key stops");
    stepScan();
  }

  function stepScan() {
    if (mode !== "scan" || !scanState) return;
    if (scanState.index >= scanState.queue.length) {
      finishScan(false);
      return;
    }
    var step = scanState.queue[scanState.index++];
    println(step.text, step.kind === "progress" ? "dim" : "");
    if (step.kind === "cell") scanState.found.push(step.cell);
    var delay = step.kind === "cell" ? 520 : 380;
    scanTimer = setTimeout(stepScan, delay);
  }

  function jitter(base, spread) {
    return base + (Math.random() * 2 - 1) * spread;
  }

  function barFor(signal) {
    var filled = Math.max(0, Math.min(20, Math.round((signal + 70) / 2)));
    var s = "";
    for (var i = 0; i < 20; i++) s += i < filled ? "#" : ".";
    return s;
  }

  function drawSpark() {
    var w = spark.width;
    var h = spark.height;
    sparkCtx.clearRect(0, 0, w, h);
    sparkCtx.strokeStyle = "#7dff9a";
    sparkCtx.lineWidth = 1.5;
    if (sparkValues.length < 2) return;
    sparkCtx.beginPath();
    sparkValues.forEach(function (v, i) {
      var x = (i / (sparkValues.length - 1)) * (w - 2) + 1;
      var y = h - 4 - ((v + 70) / 40) * (h - 8);
      if (i === 0) sparkCtx.moveTo(x, y);
      else sparkCtx.lineTo(x, y);
    });
    sparkCtx.stroke();
  }

  function lockTick(cell, mhz) {
    var signal = jitter(cell ? cell.signal : -62.0, 1.4);
    var snr = jitter(cell ? cell.snr : 1.8, 0.6);
    var offset = Math.round(jitter(cell ? -12 : 0, 28));
    var pci = cell ? cell.pci : "--";
    println(
      "lock: PCI " +
        pci +
        " signal " +
        signal.toFixed(1) +
        " dB (relative) SNR " +
        snr.toFixed(1) +
        " dB [" +
        barFor(signal) +
        "] offset " +
        (offset >= 0 ? "+" : "") +
        offset +
        " Hz"
    );
    meter.hidden = false;
    meterDb.textContent = signal.toFixed(1) + " dB";
    var pct = Math.max(4, Math.min(100, ((signal + 70) / 40) * 100));
    meterBar.style.width = pct.toFixed(1) + "%";
    meterMeta.textContent =
      mhz.toFixed(1) + " MHz · PCI " + pci + " · SNR " + snr.toFixed(1) + " dB · SIMULATION";
    sparkValues.push(signal);
    if (sparkValues.length > 40) sparkValues.shift();
    drawSpark();
  }

  function startLock(mhz) {
    interruptBusy("new command");
    var cell = null;
    CELLS.forEach(function (c) {
      if (Math.abs(c.mhz - mhz) < 0.15) cell = c;
    });
    mode = "lock";
    println("lock: " + mhz.toFixed(1) + " MHz, a line about every second; any key stops");
    if (!cell) println("lock: no decoded cell at this frequency in the example set; showing noise floor", "warn");
    lockTick(cell, mhz);
    lockTimer = setInterval(function () {
      lockTick(cell, mhz);
    }, 1000);
  }

  function runSelftest() {
    interruptBusy("new command");
    mode = "selftest";
    println("selftest: running built-in test signals (SIMULATION)…", "dim");
    selftestTimer = setTimeout(function () {
      selftestTimer = null;
      mode = "idle";
      println("selftest: 30 cells, 0 wrong; noise only: 0 phantoms of 10; per burst: search 41 ms, identify 534 ms");
    }, 700);
  }

  function parseBand(token) {
    var n = Number(token);
    if (n === 1 || n === 3 || n === 7) return n;
    return null;
  }

  function runCommand(raw) {
    var text = String(raw || "").trim();
    if (!text) return;
    println("lte> " + text, "cmd");

    if (mode === "lock") stopLock();
    else if (mode === "scan") finishScan(true, "command");
    else if (mode === "selftest") {
      stopSelftest();
      println("selftest: stopped");
    }

    var parts = text.split(/\s+/);
    var cmd = parts[0].toLowerCase();

    if (cmd === "help") {
      helpText();
      return;
    }
    if (cmd === "clear") {
      term.innerHTML = "";
      boot();
      return;
    }
    if (cmd === "selftest") {
      runSelftest();
      return;
    }
    if (cmd === "xtal") {
      if (!storedXtal) println("crystal: not stored yet; run scan");
      else {
        println(
          "crystal: " +
            storedXtal.ppb +
            " ppb (cell at " +
            storedXtal.mhz.toFixed(1) +
            " MHz, PCI " +
            storedXtal.pci +
            "), stored"
        );
      }
      return;
    }
    if (cmd === "scan") {
      if (parts.length === 1) {
        startScan(0);
        return;
      }
      var band = parseBand(parts[1]);
      if (!band) {
        println("scan: unknown band. try scan 1, scan 3, scan 7, or scan");
        return;
      }
      startScan(band);
      return;
    }
    if (cmd === "lock") {
      var mhz = Number(parts[1]);
      if (!parts[1] || !isFinite(mhz)) {
        println("lock: usage: lock <MHz>   e.g. lock 2140.0");
        return;
      }
      startLock(mhz);
      return;
    }

    println("unknown command. type help");
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var value = input.value;
    input.value = "";
    runCommand(value);
    input.focus();
  });

  document.querySelectorAll(".buttons button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      runCommand(btn.getAttribute("data-cmd"));
      input.focus();
    });
  });

  function onAnyKey(ev) {
    if (mode === "scan") {
      ev.preventDefault();
      finishScan(true, "key");
      return;
    }
    if (mode === "lock") {
      if (ev.key === "Shift" || ev.key === "Control" || ev.key === "Alt" || ev.key === "Meta") return;
      ev.preventDefault();
      stopLock();
    }
  }

  input.addEventListener("keydown", onAnyKey);
  term.addEventListener("keydown", onAnyKey);
  document.addEventListener("keydown", function (ev) {
    if (ev.target === input || ev.target === term) return;
    onAnyKey(ev);
  });

  term.addEventListener("click", function () {
    input.focus();
  });

  boot();
  input.focus();
})();
