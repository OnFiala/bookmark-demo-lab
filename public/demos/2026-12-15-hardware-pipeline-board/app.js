(function () {
  var STAGES = ["idea", "circuit", "pcb", "enclosure", "firmware", "manufacturing"];
  var LABELS = {
    idea: "Idea",
    circuit: "Circuit",
    pcb: "PCB",
    enclosure: "Enclosure",
    firmware: "Firmware",
    manufacturing: "Manufacturing"
  };

  function usd(cents) {
    var n = Math.round(cents);
    var dollars = Math.floor(Math.abs(n) / 100);
    var rem = Math.abs(n) % 100;
    return "$" + dollars + "." + (rem < 10 ? "0" : "") + rem;
  }

  function current() {
    return document.documentElement.dataset.stage || "idea";
  }

  function revealTab(tab) {
    var scroller = tab && tab.parentElement;
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    var left = tab.offsetLeft - (scroller.clientWidth - tab.offsetWidth) / 2;
    scroller.scrollLeft = Math.max(0, left);
  }

  function sync() {
    var id = current();
    var index = STAGES.indexOf(id);
    if (index < 0) index = 0;
    document.querySelectorAll(".tab").forEach(function (tab) {
      var on = tab.dataset.stage === id;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
    });
    var bar = document.getElementById("progress");
    bar.setAttribute("aria-valuenow", String(index + 1));
    bar.setAttribute("aria-valuetext", "Stage " + (index + 1) + " of 6, " + LABELS[id]);
    document.documentElement.style.setProperty("--p", ((index + 1) / STAGES.length) * 100 + "%");
    document.getElementById("stage-count").textContent = index + 1 + " / 6";
    document.getElementById("back").disabled = index === 0;
    document.getElementById("next").disabled = index === STAGES.length - 1;
    revealTab(document.querySelector('.tab[data-stage="' + id + '"]'));
  }

  function go(id, replace) {
    if (STAGES.indexOf(id) < 0) id = "idea";
    document.documentElement.dataset.stage = id;
    var hash = "#" + id;
    if (location.hash !== hash) {
      var url = location.pathname + location.search + hash;
      if (replace) history.replaceState({ stage: id }, "", url);
      else history.pushState({ stage: id }, "", url);
    }
    sync();
  }

  function step(delta) {
    var index = STAGES.indexOf(current());
    var next = index + delta;
    if (next < 0 || next >= STAGES.length) return;
    go(STAGES[next], false);
  }

  function updateTotals() {
    var rows = Array.prototype.slice.call(document.querySelectorAll("#bom-body tr"));
    var total = 0;
    var onCount = 0;
    rows.forEach(function (row) {
      var box = row.querySelector(".inc");
      var qty = Number(row.dataset.qty);
      var unit = Number(row.dataset.unit);
      var line = box.checked ? qty * unit : 0;
      if (box.checked) {
        total += line;
        onCount += 1;
      }
      row.classList.toggle("is-off", !box.checked);
      row.querySelector(".line").textContent = box.checked ? usd(line) : "—";
    });
    document.getElementById("bom-total").textContent = usd(total);
    document.getElementById("bom-count").textContent = onCount + " of " + rows.length + " lines";
    var all = document.getElementById("inc-all");
    all.checked = onCount === rows.length;
    all.indeterminate = onCount > 0 && onCount < rows.length;
  }

  function setHot(part, pin) {
    var board = document.getElementById("board");
    board.querySelectorAll(".part").forEach(function (node) {
      node.classList.toggle("is-hot", node === part);
    });
    var readout = document.getElementById("pcb-readout");
    if (part) {
      readout.textContent = part.dataset.name;
      if (pin) board.dataset.pinned = part.dataset.name;
    } else if (!pin) {
      var pinned = board.dataset.pinned;
      readout.textContent = pinned || "Hover or tap a part";
      if (pinned) {
        board.querySelectorAll(".part").forEach(function (node) {
          node.classList.toggle("is-hot", node.dataset.name === pinned);
        });
      }
    }
  }

  document.querySelector(".tabs").addEventListener("click", function (event) {
    var tab = event.target.closest(".tab");
    if (!tab) return;
    go(tab.dataset.stage, false);
  });

  document.getElementById("next").addEventListener("click", function () { step(1); });
  document.getElementById("back").addEventListener("click", function () { step(-1); });

  document.addEventListener("keydown", function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    var tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    }
  });

  window.addEventListener("popstate", function () {
    var raw = (location.hash || "").replace("#", "");
    var id = STAGES.indexOf(raw) >= 0 ? raw : "idea";
    document.documentElement.dataset.stage = id;
    document.documentElement.style.setProperty("--p", ((STAGES.indexOf(id) + 1) / 6) * 100 + "%");
    sync();
  });

  document.getElementById("bom").addEventListener("change", function (event) {
    if (event.target.id === "inc-all") {
      var on = event.target.checked;
      document.querySelectorAll(".inc").forEach(function (box) { box.checked = on; });
    }
    updateTotals();
  });

  var board = document.getElementById("board");
  board.addEventListener("pointerover", function (event) {
    var part = event.target.closest(".part");
    if (part) setHot(part, false);
  });
  board.addEventListener("pointerleave", function () { setHot(null, false); });
  board.addEventListener("click", function (event) {
    var part = event.target.closest(".part");
    if (!part) return;
    if (board.dataset.pinned === part.dataset.name) {
      delete board.dataset.pinned;
      setHot(part, false);
      return;
    }
    setHot(part, true);
  });
  board.addEventListener("focusin", function (event) {
    var part = event.target.closest(".part");
    if (part) setHot(part, false);
  });

  document.getElementById("copy-fw").addEventListener("click", function () {
    var button = document.getElementById("copy-fw");
    var text = document.getElementById("sketch").textContent.replace(/^\n/, "").replace(/\n$/, "");
    var done = function () {
      button.textContent = "Copied";
      window.setTimeout(function () { button.textContent = "Copy"; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        fallbackCopy(text);
        done();
      });
    } else {
      fallbackCopy(text);
      done();
    }
  });

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }

  var raw = (location.hash || "").replace("#", "");
  var initial = STAGES.indexOf(raw) >= 0 ? raw : "idea";
  if (location.hash !== "#" + initial) {
    history.replaceState({ stage: initial }, "", location.pathname + location.search + "#" + initial);
  }
  document.documentElement.dataset.stage = initial;
  updateTotals();
  sync();
})();
