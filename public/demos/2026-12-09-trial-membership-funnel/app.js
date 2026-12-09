(function () {
  var STEPS = [
    "Přihlášky na zkušební lekci",
    "Přišli na zkušební lekci",
    "Dostali nabídku členství",
    "Koupili členství",
  ];
  var SAMPLE_COUNTS = [40, 28, 17, 9];
  var SAMPLE_PRICE = 1490;

  var form = document.getElementById("form");
  var countInputs = STEPS.map(function (_, i) {
    return document.getElementById("step-" + i);
  });
  var priceInput = document.getElementById("price");
  var warningEl = document.getElementById("warning");
  var overallEl = document.getElementById("overall");
  var leakEl = document.getElementById("leak");
  var leakNameEl = document.getElementById("leak-name");
  var leakDetailEl = document.getElementById("leak-detail");
  var funnelEl = document.getElementById("funnel");
  var revenueEl = document.getElementById("revenue");
  var revenueDetailEl = document.getElementById("revenue-detail");
  var summaryEl = document.getElementById("summary");
  var resetBtn = document.getElementById("reset");

  var committedCounts = SAMPLE_COUNTS.slice();
  var committedPrice = SAMPLE_PRICE;

  function formatInt(n) {
    var digits = Math.abs(Math.trunc(n)).toString();
    var grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return (n < 0 ? "-" : "") + grouped;
  }

  function formatKc(n) {
    return formatInt(n) + " Kč";
  }

  function formatPct(ratio) {
    if (ratio == null || !isFinite(ratio)) return "—";
    var pct = Math.round(ratio * 1000) / 10;
    var negative = pct < 0;
    var abs = Math.abs(pct);
    var whole = Math.trunc(abs);
    var frac = Math.round((abs - whole) * 10);
    if (frac === 10) {
      whole += 1;
      frac = 0;
    }
    var text = formatInt(whole);
    if (frac !== 0) text += "," + frac;
    return (negative ? "-" : "") + text + " %";
  }

  function lostPhrase(n) {
    var abs = formatInt(n);
    if (n === 1) return "únik 1 člověk";
    if (n >= 2 && n <= 4) return "únik " + abs + " lidé";
    return "únik " + abs + " lidí";
  }

  function parseLoose(raw) {
    var compact = String(raw).replace(/[\s\u00a0\u202f]/g, "");
    if (compact === "") return { value: 0, empty: true, invalid: false };
    if (!/^\d+$/.test(compact)) {
      var match = compact.match(/^\d+/);
      var prefix = match ? Number(match[0]) : 0;
      var safePrefix = Number.isSafeInteger(prefix) ? prefix : 0;
      return { value: safePrefix, empty: false, invalid: true };
    }
    var n = Number(compact);
    if (!Number.isSafeInteger(n)) return { value: 0, empty: false, invalid: true };
    return { value: n, empty: false, invalid: false };
  }

  function readEntered(commit) {
    var invalid = false;
    var pendingEmpty = false;
    var counts = committedCounts.slice();

    countInputs.forEach(function (input, i) {
      var parsed = parseLoose(input.value);
      if (parsed.empty) {
        if (!commit) {
          pendingEmpty = true;
          return;
        }
        counts[i] = 0;
        return;
      }
      if (parsed.invalid) {
        invalid = true;
        return;
      }
      counts[i] = parsed.value;
    });

    var priceParsed = parseLoose(priceInput.value);
    var price = committedPrice;
    if (priceParsed.empty) {
      if (!commit) pendingEmpty = true;
      else price = 0;
    } else if (priceParsed.invalid) {
      invalid = true;
    } else {
      price = priceParsed.value;
    }

    return {
      counts: counts,
      price: price,
      invalid: invalid,
      pendingEmpty: pendingEmpty,
    };
  }

  function cascadeClamp(counts) {
    var next = counts.slice();
    var clamped = false;
    for (var i = 1; i < next.length; i++) {
      if (next[i] > next[i - 1]) {
        next[i] = next[i - 1];
        clamped = true;
      }
    }
    return { counts: next, clamped: clamped };
  }

  function clampFocused(counts) {
    var active = countInputs.indexOf(document.activeElement);
    if (active <= 0) return { counts: counts.slice(), selfClamped: false };
    var next = counts.slice();
    if (next[active] > next[active - 1]) {
      next[active] = next[active - 1];
      return { counts: next, selfClamped: true };
    }
    return { counts: next, selfClamped: false };
  }

  function laterExceeds(counts) {
    for (var i = 1; i < counts.length; i++) {
      if (counts[i] > counts[i - 1]) return true;
    }
    return false;
  }

  function writeCount(input, value) {
    var canonical = formatInt(value);
    if (input.value !== canonical) input.value = canonical;
  }

  function writeInputs(counts, price, commit, selfClamped) {
    if (commit) {
      countInputs.forEach(function (input, i) {
        writeCount(input, counts[i]);
      });
    } else if (selfClamped) {
      var index = countInputs.indexOf(document.activeElement);
      if (index >= 0) writeCount(countInputs[index], counts[index]);
    }

    var priceParsed = parseLoose(priceInput.value);
    var priceFocused = document.activeElement === priceInput;
    if (!commit && !priceFocused) return;
    if (!commit && (priceParsed.empty || priceParsed.invalid)) return;
    if (!commit && priceParsed.value === price) return;
    var canonicalPrice = formatInt(price);
    if (priceInput.value !== canonicalPrice) priceInput.value = canonicalPrice;
  }

  function transitionMeta(counts, i) {
    if (i === 0) return "Výchozí krok";
    var prev = counts[i - 1];
    var curr = counts[i];
    if (prev === 0) return "Z předchozího kroku nelze spočítat · " + lostPhrase(0);
    var ratio = curr / prev;
    return formatPct(ratio) + " z předchozího · " + lostPhrase(prev - curr);
  }

  function findLeak(counts) {
    if (counts[0] === 0) {
      return {
        calm: true,
        name: "Nelze spočítat",
        detail: "Nejdřív zadejte přihlášky na zkušební lekci.",
        to: -1,
      };
    }
    var best = null;
    for (var i = 1; i < counts.length; i++) {
      var prev = counts[i - 1];
      if (prev === 0) continue;
      var lost = prev - counts[i];
      var drop = lost / prev;
      var candidate = { to: i, lost: lost, drop: drop };
      if (
        !best ||
        candidate.drop > best.drop + 1e-12 ||
        (Math.abs(candidate.drop - best.drop) <= 1e-12 && candidate.lost > best.lost)
      ) {
        best = candidate;
      }
    }
    if (!best || best.drop <= 1e-12) {
      return {
        calm: true,
        name: "Žádný únik",
        detail: "Mezi kroky se nikdo neztratil.",
        to: -1,
      };
    }
    return {
      calm: false,
      name: STEPS[best.to - 1] + " → " + STEPS[best.to],
      detail: "Propad " + formatPct(best.drop) + " · " + lostPhrase(best.lost),
      to: best.to,
    };
  }

  function renderFunnel(counts, leakTo) {
    funnelEl.innerHTML = counts
      .map(function (count, i) {
        var width = counts[0] === 0 ? 0 : Math.min(100, (count / counts[0]) * 100);
        var leakClass = i === leakTo ? " step is-leak" : " step";
        return (
          '<li class="' +
          leakClass.trim() +
          '" data-step="' +
          i +
          '">' +
          '<div class="step-head">' +
          '<span class="num-badge">' +
          (i + 1) +
          "</span>" +
          '<span class="name">' +
          STEPS[i] +
          "</span>" +
          '<span class="count">' +
          formatInt(count) +
          "</span>" +
          "</div>" +
          '<div class="track"><div class="bar bar-' +
          i +
          '" style="width:' +
          width +
          '%"></div></div>' +
          '<p class="meta">' +
          transitionMeta(counts, i) +
          "</p>" +
          "</li>"
        );
      })
      .join("");
  }

  function showWarning(state) {
    var parts = [];
    if (state.invalid || state.pendingEmpty) parts.push("Zadejte celé nezáporné číslo.");
    if (state.clamped) parts.push("Pozdější krok nemůže být vyšší než předchozí. Upraveno.");
    else if (state.pendingClamp) parts.push("Pozdější krok nemůže být vyšší než předchozí.");
    if (!parts.length) {
      warningEl.hidden = true;
      warningEl.textContent = "";
      return;
    }
    warningEl.hidden = false;
    warningEl.textContent = parts.join(" ");
  }

  function refresh(commit) {
    var entered = readEntered(!!commit);
    var display = entered.counts.slice();
    var selfClamped = false;
    var clamped = false;
    var pendingClamp = false;

    if (commit) {
      var full = cascadeClamp(display);
      display = full.counts;
      clamped = full.clamped;
    } else {
      var focused = clampFocused(display);
      display = focused.counts;
      selfClamped = focused.selfClamped;
      pendingClamp = laterExceeds(display);
    }

    writeInputs(display, entered.price, !!commit, selfClamped);
    committedCounts = display.slice();
    committedPrice = entered.price;

    var bought = display[3];
    var overall = display[0] === 0 ? null : bought / display[0];
    var leak = findLeak(display);
    var revenue = entered.price * bought;

    overallEl.textContent = formatPct(overall);
    leakEl.classList.toggle("is-calm", leak.calm);
    leakNameEl.textContent = leak.name;
    leakDetailEl.textContent = leak.detail;
    revenueEl.textContent = formatKc(revenue);
    revenueDetailEl.textContent = formatKc(entered.price) + " × " + formatInt(bought);
    renderFunnel(display, leak.to);
    showWarning({
      invalid: entered.invalid,
      pendingEmpty: entered.pendingEmpty,
      clamped: (commit && clamped) || (selfClamped && !pendingClamp),
      pendingClamp: pendingClamp,
    });

    summaryEl.textContent =
      "Celková konverze " +
      overallEl.textContent +
      ". Největší únik: " +
      leak.name +
      ". " +
      leak.detail +
      ". Tržba " +
      formatKc(revenue) +
      ".";
  }

  function applySample() {
    countInputs.forEach(function (input, i) {
      input.value = formatInt(SAMPLE_COUNTS[i]);
    });
    priceInput.value = formatInt(SAMPLE_PRICE);
    committedCounts = SAMPLE_COUNTS.slice();
    committedPrice = SAMPLE_PRICE;
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    refresh(true);
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
  });

  countInputs.concat(priceInput).forEach(function (input) {
    input.addEventListener("input", function () {
      refresh(false);
    });
    input.addEventListener("blur", function () {
      refresh(true);
    });
  });

  resetBtn.addEventListener("click", applySample);

  refresh(true);
})();
