(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const form = $("calc");
  const fields = {
    inputTokens: $("input-tokens"),
    outputTokens: $("output-tokens"),
    inputRate: $("input-rate"),
    outputRate: $("output-rate"),
    discount2h: $("discount-2h"),
    discount8h: $("discount-8h"),
    wait: $("wait"),
  };

  const out = {
    waitLabel: $("wait-out"),
    status: $("status"),
    costStd: $("cost-std"),
    cost2h: $("cost-2h"),
    cost8h: $("cost-8h"),
    saveStd: $("save-std"),
    save2h: $("save-2h"),
    save8h: $("save-8h"),
    meta2h: $("meta-2h"),
    meta8h: $("meta-8h"),
    fillStd: $("fill-std"),
    fill2h: $("fill-2h"),
    fill8h: $("fill-8h"),
    barStd: $("bar-std"),
    bar2h: $("bar-2h"),
    bar8h: $("bar-8h"),
    tag2h: $("tag-2h"),
    tag8h: $("tag-8h"),
    mix: $("mix"),
    rates: $("rates"),
    chart: $("chart"),
  };

  const amountFields = [
    fields.inputTokens,
    fields.outputTokens,
    fields.inputRate,
    fields.outputRate,
  ];
  const percentFields = [fields.discount2h, fields.discount8h];

  function parseNumber(raw) {
    const cleaned = String(raw).trim().replace(/[$,\s_]/g, "");
    if (cleaned === "") return { kind: "empty" };
    if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(cleaned)) {
      return { kind: "invalid" };
    }
    const value = Number(cleaned);
    if (!Number.isFinite(value)) return { kind: "invalid" };
    return { kind: "ok", value };
  }

  function readAmount(el) {
    const parsed = parseNumber(el.value);
    if (parsed.kind !== "ok") return parsed;
    if (parsed.value < 0) return { kind: "negative" };
    return parsed;
  }

  function readPercent(el) {
    const parsed = parseNumber(el.value);
    if (parsed.kind !== "ok") return parsed;
    if (parsed.value < 0 || parsed.value > 100) return { kind: "range" };
    return parsed;
  }

  function mark(el, bad) {
    el.setAttribute("aria-invalid", bad ? "true" : "false");
  }

  function formatMoney(n) {
    const abs = Math.abs(n);
    let digits = 2;
    if (abs > 0 && abs < 0.01) digits = 4;
    if (abs > 0 && abs < 0.0001) digits = 6;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    }).format(n);
  }

  function formatPct(n) {
    const rounded = Math.round(n * 10) / 10;
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return text + "%";
  }

  function formatDiscount(n) {
    if (Math.abs(n) < 0.05) return "0%";
    return "−" + formatPct(n);
  }

  function barWidth(value, max) {
    if (!(max > 0)) return 8;
    const pct = (value / max) * 100;
    if (value > 0 && pct < 2) return 2;
    return Math.max(0, Math.min(100, pct));
  }

  function clearFigures() {
    out.costStd.textContent = "—";
    out.cost2h.textContent = "—";
    out.cost8h.textContent = "—";
    out.save2h.textContent = "Save —";
    out.save8h.textContent = "Save —";
    out.barStd.textContent = "—";
    out.bar2h.textContent = "—";
    out.bar8h.textContent = "—";
    out.fillStd.style.width = "0%";
    out.fill2h.style.width = "0%";
    out.fill8h.style.width = "0%";
    out.rates.textContent = "";
    out.chart.setAttribute(
      "aria-label",
      "Monthly cost chart. Enter volume and Standard rates to compare."
    );
  }

  function windowCost(standard, waitShare, discountPct) {
    return standard * (1 - waitShare * (discountPct / 100));
  }

  function render() {
    const wait = Number(fields.wait.value);
    out.waitLabel.textContent = wait + "% can wait";
    fields.wait.setAttribute(
      "aria-valuetext",
      wait + " percent of the workload can wait"
    );

    const amounts = amountFields.map(readAmount);
    const percents = percentFields.map(readPercent);
    amountFields.forEach((el, i) => mark(el, amounts[i].kind === "invalid" || amounts[i].kind === "negative"));
    percentFields.forEach((el, i) => mark(el, percents[i].kind !== "ok"));

    const problems = [];
    if (amounts.some((item) => item.kind === "invalid")) {
      problems.push("Use plain numbers for tokens and rates.");
    }
    if (amounts.some((item) => item.kind === "negative")) {
      problems.push("Tokens and rates cannot be negative.");
    }
    if (percents.some((item) => item.kind === "invalid" || item.kind === "empty")) {
      problems.push("Enter both discount constants.");
    }
    if (percents.some((item) => item.kind === "range")) {
      problems.push("Keep each discount between 0 and 100.");
    }

    const discount2h = percents[0].kind === "ok" ? percents[0].value : null;
    const discount8h = percents[1].kind === "ok" ? percents[1].value : null;
    out.tag2h.textContent = discount2h === null ? "—" : formatDiscount(discount2h);
    out.tag8h.textContent = discount8h === null ? "—" : formatDiscount(discount8h);
    out.meta2h.textContent =
      discount2h === null ? "List —" : "List " + formatDiscount(discount2h);
    out.meta8h.textContent =
      discount8h === null ? "List —" : "List " + formatDiscount(discount8h);

    if (problems.length) {
      out.status.hidden = false;
      out.status.textContent = problems.join(" ");
      clearFigures();
      out.mix.textContent = "Fix the highlighted fields to update the estimate.";
      return;
    }

    out.status.hidden = true;
    out.status.textContent = "";

    if (amounts.some((item) => item.kind === "empty")) {
      clearFigures();
      out.mix.textContent =
        "Enter monthly input and output tokens, plus both Standard rates. The chart updates as you type.";
      return;
    }

    const inputTokens = amounts[0].value;
    const outputTokens = amounts[1].value;
    const inputRate = amounts[2].value;
    const outputRate = amounts[3].value;
    const waitShare = wait / 100;

    const standard =
      (inputTokens / 1_000_000) * inputRate +
      (outputTokens / 1_000_000) * outputRate;
    const cost2h = windowCost(standard, waitShare, discount2h);
    const cost8h = windowCost(standard, waitShare, discount8h);
    const save2h = standard - cost2h;
    const save8h = standard - cost8h;
    const mix2h = waitShare * discount2h;
    const mix8h = waitShare * discount8h;
    const max = Math.max(standard, cost2h, cost8h);

    out.costStd.textContent = formatMoney(standard);
    out.cost2h.textContent = formatMoney(cost2h);
    out.cost8h.textContent = formatMoney(cost8h);
    out.barStd.textContent = formatMoney(standard);
    out.bar2h.textContent = formatMoney(cost2h);
    out.bar8h.textContent = formatMoney(cost8h);
    out.saveStd.textContent = "Baseline bill";
    out.save2h.textContent = "Save " + formatMoney(save2h) + " · " + formatPct(mix2h);
    out.save8h.textContent = "Save " + formatMoney(save8h) + " · " + formatPct(mix8h);
    out.meta2h.textContent =
      "List " + formatDiscount(discount2h) + " · this mix " + formatDiscount(mix2h);
    out.meta8h.textContent =
      "List " + formatDiscount(discount8h) + " · this mix " + formatDiscount(mix8h);
    out.fillStd.style.width = barWidth(standard, max) + "%";
    out.fill2h.style.width = barWidth(cost2h, max) + "%";
    out.fill8h.style.width = barWidth(cost8h, max) + "%";

    const kept = 100 - wait;
    if (wait === 0) {
      out.mix.textContent =
        "0% can wait. The whole workload stays at Standard, so both windows match that bill.";
    } else if (wait === 100) {
      out.mix.textContent =
        "100% can wait. Monthly window cost = Standard × (1 − discount). The whole workload takes the window rate.";
    } else {
      out.mix.textContent =
        wait +
        "% can wait. Monthly window cost = Standard × (1 − " +
        waitShare.toFixed(2) +
        " × discount). The other " +
        kept +
        "% stays at Standard.";
    }

    const input2h = inputRate * (1 - discount2h / 100);
    const input8h = inputRate * (1 - discount8h / 100);
    const output2h = outputRate * (1 - discount2h / 100);
    const output8h = outputRate * (1 - discount8h / 100);
    out.rates.textContent =
      "Window rates if a request uses that completion window — input " +
      formatMoney(input2h) +
      " / 1M at 2h and " +
      formatMoney(input8h) +
      " / 1M at 8h (your Standard " +
      formatMoney(inputRate) +
      "). Output " +
      formatMoney(output2h) +
      " / 1M at 2h and " +
      formatMoney(output8h) +
      " / 1M at 8h (your Standard " +
      formatMoney(outputRate) +
      ").";

    out.chart.setAttribute(
      "aria-label",
      "Monthly cost. Standard " +
        formatMoney(standard) +
        ", two-hour " +
        formatMoney(cost2h) +
        ", eight-hour " +
        formatMoney(cost8h) +
        "."
    );
  }

  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", render);
  render();
})();
