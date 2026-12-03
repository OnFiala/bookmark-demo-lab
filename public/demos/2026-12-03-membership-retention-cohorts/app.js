"use strict";

const MONTHS = ["led", "úno", "bře", "dub", "kvě", "čvn", "čvc", "srp", "zář", "říj", "lis", "pro"];
const DISPLAY_CAP = 18;
const MIN_CURVE_N = 8;
const SVG_NS = "http://www.w3.org/2000/svg";

const churnFormat = new Intl.NumberFormat("cs-CZ", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const moneyFormat = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});
const intFormat = new Intl.NumberFormat("cs-CZ");

function utc(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day));
}

function todayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

function addMonths(date, count) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + count;
  const day = date.getUTCDate();
  const anchor = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), Math.min(day, last)));
}

function iso(date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${date.getUTCFullYear()}-${month}-${day}`;
}

function formatCzechDate(date) {
  return `${date.getUTCDate()}. ${date.getUTCMonth() + 1}. ${date.getUTCFullYear()}`;
}

function cohortKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function cohortLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS[month - 1]} ${String(year).slice(2)}`;
}

function ymd(year, month, day) {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

function parseDate(raw) {
  const value = String(raw || "").trim();
  if (!value) return null;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (match) return ymd(+match[1], +match[2], +match[3]);
  match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(value);
  if (match) return ymd(+match[1], +match[2], +match[3]);
  match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (match) return ymd(+match[3], +match[2], +match[1]);
  match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (match) return ymd(+match[3], +match[2], +match[1]);
  return null;
}

function normHeader(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isStartHeader(value) {
  const name = normHeader(value);
  return name === "od" || name === "start" || name.includes("zacatek") || name.includes("nastup") || name.includes("start");
}

function isEndHeader(value) {
  const name = normHeader(value);
  return name === "do" || name === "end" || name.includes("konec") || name.includes("ukoncen") || name.includes("end");
}

function detectDelimiter(line) {
  const counts = [
    [",", (line.match(/,/g) || []).length],
    [";", (line.match(/;/g) || []).length],
    ["\t", (line.match(/\t/g) || []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

function splitCsvLine(line, delimiter) {
  const cells = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function parseCsv(text) {
  const source = String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const lines = source.split("\n");
  const first = lines.find((line) => line.trim());
  const delimiter = first ? detectDelimiter(first) : ",";
  const records = [];
  const errors = [];
  let startCol = 0;
  let endCol = 1;
  let headerChecked = false;

  lines.forEach((line, index) => {
    const lineNo = index + 1;
    if (!line.trim()) return;
    const cells = splitCsvLine(line, delimiter).map((cell) => cell.trim());
    if (!headerChecked) {
      headerChecked = true;
      if (cells.some((cell) => isStartHeader(cell) || isEndHeader(cell))) {
        const start = cells.findIndex(isStartHeader);
        const end = cells.findIndex(isEndHeader);
        if (start >= 0) startCol = start;
        if (end >= 0) endCol = end;
        return;
      }
    }
    if (cells.every((cell) => !cell)) return;
    const startRaw = cells[startCol] || "";
    const endRaw = cells[endCol] || "";
    if (!startRaw && !endRaw) return;
    const start = parseDate(startRaw);
    if (!start) {
      errors.push({ line: lineNo, message: `neplatný začátek „${startRaw || "—"}“` });
      return;
    }
    let end = null;
    if (endRaw) {
      end = parseDate(endRaw);
      if (!end) {
        errors.push({ line: lineNo, message: `neplatný konec „${endRaw}“` });
        return;
      }
      if (end < start) {
        errors.push({ line: lineNo, message: "konec je dřív než začátek" });
        return;
      }
    }
    records.push({ start, end, line: lineNo });
  });

  return { records, errors, delimiter };
}

function maxOffset(start, asOf, cap) {
  let offset = 0;
  while (offset < cap && addMonths(start, offset + 1) <= asOf) offset += 1;
  return offset;
}

function retainedAt(record, offset, asOf) {
  const checkpoint = addMonths(record.start, offset);
  if (checkpoint > asOf) return null;
  if (!record.end || record.end > checkpoint) return true;
  return false;
}

function rateOf(members, offset, asOf) {
  let eligible = 0;
  let retained = 0;
  members.forEach((record) => {
    const kept = retainedAt(record, offset, asOf);
    if (kept === null) return;
    eligible += 1;
    if (kept) retained += 1;
  });
  return {
    k: offset,
    eligible,
    retained,
    rate: eligible ? retained / eligible : null,
  };
}

function analyze(records) {
  if (!records.length) return null;
  let latest = records[0].start;
  records.forEach((record) => {
    if (record.start > latest) latest = record.start;
    if (record.end && record.end > latest) latest = record.end;
  });
  const today = todayUtc();
  const asOf = today > latest ? today : latest;

  let maxK = 0;
  records.forEach((record) => {
    const offset = maxOffset(record.start, asOf, DISPLAY_CAP);
    if (offset > maxK) maxK = offset;
  });

  const curve = [];
  for (let offset = 0; offset <= maxK; offset += 1) {
    curve.push(rateOf(records, offset, asOf));
  }

  const groups = new Map();
  records.forEach((record) => {
    const key = cohortKey(record.start);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  });

  const cohorts = [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([key, members]) => ({
      key,
      label: cohortLabel(key),
      n: members.length,
      cells: Array.from({ length: maxK + 1 }, (_, offset) => rateOf(members, offset, asOf)),
    }));

  const monthMs = (365.2425 / 12) * 24 * 60 * 60 * 1000;
  let exposure = 0;
  let churns = 0;
  records.forEach((record) => {
    if (record.end) {
      exposure += Math.max((record.end.getTime() - record.start.getTime()) / monthMs, 1);
      churns += 1;
    } else {
      const months = (asOf.getTime() - record.start.getTime()) / monthMs;
      if (months > 0) exposure += months;
    }
  });
  const churn = exposure > 0 ? churns / exposure : 0;

  const series = [];
  for (const point of curve) {
    if (point.k > 0 && point.eligible < MIN_CURVE_N) break;
    series.push(point);
  }
  let median = null;
  series.forEach((point) => {
    if (median === null && point.rate !== null && Math.round(point.rate * 100) <= 50) {
      median = point.k;
    }
  });
  const lastReliable = series.length ? series[series.length - 1].k : 0;
  const active = records.filter((record) => !record.end).length;

  return {
    asOf,
    maxK,
    curve,
    series,
    cohorts,
    churn,
    churns,
    exposure,
    median,
    lastReliable,
    active,
    n: records.length,
  };
}

function ltvFrom(churn, fee) {
  if (!Number.isFinite(fee) || fee < 0) return null;
  if (!(churn > 0)) return null;
  return fee / churn;
}

function mulberry32(seed) {
  let value = seed >>> 0;
  return function next() {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = Math.imul(value ^ (value >>> 15), value | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateSampleCsv() {
  const rand = mulberry32(20261203);
  const horizon = utc(2026, 12, 1);
  const lines = ["start,end"];
  for (let index = 0; index < 18; index += 1) {
    const cohort = addMonths(utc(2025, 6, 1), index);
    const month = cohort.getUTCMonth();
    let base = 13;
    if (month === 0 || month === 8) base = 18;
    else if (month === 5 || month === 6 || month === 7) base = 9;
    const count = base + Math.floor(rand() * 3);
    for (let member = 0; member < count; member += 1) {
      const day = 1 + Math.floor(rand() * 27);
      const start = utc(cohort.getUTCFullYear(), month + 1, day);
      let end = null;
      for (let age = 0; age < 36; age += 1) {
        const next = addMonths(start, age + 1);
        if (next > horizon) break;
        const hazard = age === 0 ? 0.22 : age === 1 ? 0.16 : age === 2 ? 0.12 : age === 3 ? 0.09 : 0.06;
        if (rand() < hazard) {
          const prev = addMonths(start, age);
          const span = Math.max(1, next.getTime() - prev.getTime() - 86400000);
          end = new Date(prev.getTime() + Math.floor(rand() * span) + 86400000);
          if (end <= start) end = new Date(start.getTime() + 86400000);
          if (end > horizon) end = null;
          break;
        }
      }
      lines.push(`${iso(start)},${end ? iso(end) : ""}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function mix(from, to, amount) {
  return from.map((channel, index) => Math.round(channel + (to[index] - channel) * amount));
}

function colorFor(rate) {
  const low = [248, 230, 214];
  const mid = [216, 106, 50];
  const high = [14, 92, 72];
  const rgb = rate <= 0.5 ? mix(low, mid, rate / 0.5) : mix(mid, high, (rate - 0.5) / 0.5);
  return rgb;
}

function cssColor(rgb) {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function textColor(rgb) {
  const linear = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return luminance > 0.42 ? "#1c1914" : "#f6f4ef";
}

function formatChurn(churn) {
  if (!(churn > 0)) return "0 %";
  const percent = churn * 100;
  if (percent < 0.1) return "< 0,1 %";
  return `${churnFormat.format(percent)} %`;
}

function formatMedian(analysis) {
  if (!analysis) return "—";
  if (analysis.median === null) {
    return analysis.lastReliable > 0 ? `${analysis.lastReliable}+` : "—";
  }
  return String(analysis.median);
}

function medianHint(analysis) {
  if (!analysis || analysis.median === null) return "křivka pořád nad 50 %";
  return "první měsíc na 50 % a níž";
}

function readingFor(analysis) {
  if (!analysis || !analysis.series.length) return "";
  if (analysis.median === null) {
    return `I po ${analysis.lastReliable} měsících zůstává nad polovinou členů.`;
  }
  const point = analysis.series.find((item) => item.k === analysis.median) || analysis.curve[analysis.median];
  const percent = Math.round((point?.rate || 0) * 100);
  return `V měsíci ${analysis.median} klesá retence na ${percent} %. To je medián délky členství.`;
}

function summaryFor(analysis, skipped) {
  const parts = [
    `${intFormat.format(analysis.n)} členství`,
    `${intFormat.format(analysis.active)} aktivních`,
  ];
  if (skipped === 1) parts.push("1 řádek vynechán");
  else if (skipped > 1 && skipped < 5) parts.push(`${skipped} řádky vynechány`);
  else if (skipped >= 5) parts.push(`${intFormat.format(skipped)} řádků vynecháno`);
  parts.push(`stav k ${formatCzechDate(analysis.asOf)}`);
  return parts.join(" · ");
}

function svgEl(name, attrs) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, String(value)));
  return node;
}

function renderCurve(analysis) {
  const svg = document.getElementById("curve");
  svg.replaceChildren();
  const series = analysis.series.filter((point) => point.rate !== null);
  if (!series.length) return;

  const width = 720;
  const height = 186;
  const pad = { l: 46, r: 14, t: 12, b: 26 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const maxK = Math.max(1, series[series.length - 1].k);
  const x = (k) => pad.l + (k / maxK) * innerW;
  const y = (rate) => pad.t + (1 - rate) * innerH;

  [0, 0.25, 0.5, 0.75, 1].forEach((rate) => {
    const yPos = y(rate);
    svg.appendChild(
      svgEl("line", {
        x1: pad.l,
        x2: width - pad.r,
        y1: yPos,
        y2: yPos,
        stroke: rate === 0.5 ? "#a33b24" : "#e4dcd0",
        "stroke-dasharray": rate === 0.5 ? "4 4" : "0",
        "stroke-width": 1,
      }),
    );
    const label = svgEl("text", {
      x: pad.l - 8,
      y: rate === 1 ? yPos + 10 : yPos + 4,
      "text-anchor": "end",
      fill: "#5e584e",
      "font-size": 11,
      "font-family": "ui-monospace, Menlo, Consolas, monospace",
    });
    label.textContent = rate === 0 ? "0" : `${Math.round(rate * 100)} %`;
    svg.appendChild(label);
  });

  const area = [`M ${x(series[0].k)} ${y(0)}`];
  series.forEach((point) => area.push(`L ${x(point.k)} ${y(point.rate)}`));
  area.push(`L ${x(series[series.length - 1].k)} ${y(0)} Z`);
  svg.appendChild(
    svgEl("path", {
      d: area.join(" "),
      fill: "rgba(20, 92, 72, 0.14)",
      stroke: "none",
    }),
  );

  const line = series
    .map((point, index) => `${index === 0 ? "M" : "L"} ${x(point.k)} ${y(point.rate)}`)
    .join(" ");
  svg.appendChild(
    svgEl("path", {
      d: line,
      fill: "none",
      stroke: "#145c48",
      "stroke-width": 2.5,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }),
  );

  if (analysis.median !== null) {
    svg.appendChild(
      svgEl("line", {
        x1: x(analysis.median),
        x2: x(analysis.median),
        y1: pad.t,
        y2: y(0),
        stroke: "#a33b24",
        "stroke-width": 1,
        "stroke-dasharray": "3 3",
      }),
    );
  }

  series.forEach((point) => {
    svg.appendChild(
      svgEl("circle", {
        cx: x(point.k),
        cy: y(point.rate),
        r: 3.2,
        fill: "#f7f4ee",
        stroke: "#145c48",
        "stroke-width": 2,
      }),
    );
  });

  series.forEach((point) => {
    if (maxK > 12 && point.k % 2 !== 0 && point.k !== maxK) return;
    const label = svgEl("text", {
      x: x(point.k),
      y: height - 10,
      "text-anchor": point.k === 0 ? "start" : point.k === maxK ? "end" : "middle",
      fill: "#5e584e",
      "font-size": 11,
      "font-family": "ui-monospace, Menlo, Consolas, monospace",
    });
    label.textContent = String(point.k);
    svg.appendChild(label);
  });
}

function renderHeat(analysis) {
  const table = document.getElementById("heat");
  table.replaceChildren();
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  const corner = document.createElement("th");
  corner.scope = "col";
  corner.textContent = "Nástup";
  headRow.appendChild(corner);
  const sizeHead = document.createElement("th");
  sizeHead.scope = "col";
  sizeHead.textContent = "n";
  headRow.appendChild(sizeHead);
  for (let offset = 0; offset <= analysis.maxK; offset += 1) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = String(offset);
    headRow.appendChild(cell);
  }
  head.appendChild(headRow);
  table.appendChild(head);

  const body = document.createElement("tbody");
  analysis.cohorts.forEach((cohort) => {
    const row = document.createElement("tr");
    const label = document.createElement("th");
    label.scope = "row";
    label.textContent = cohort.label;
    row.appendChild(label);
    const size = document.createElement("td");
    size.textContent = String(cohort.n);
    row.appendChild(size);
    cohort.cells.forEach((cell) => {
      const td = document.createElement("td");
      if (cell.rate === null || cell.eligible === 0) {
        td.className = "na";
        td.textContent = "·";
        td.title = `${cohort.label}, měsíc ${cell.k}: ještě nelze spočítat`;
      } else {
        const rgb = colorFor(cell.rate);
        td.className = "cell";
        td.style.background = cssColor(rgb);
        td.style.color = textColor(rgb);
        td.textContent = String(Math.round(cell.rate * 100));
        td.title = `${cohort.label}, měsíc ${cell.k}: ${Math.round(cell.rate * 100)} % (${cell.retained} z ${cell.eligible})`;
      }
      row.appendChild(td);
    });
    body.appendChild(row);
  });
  table.appendChild(body);
}

function readFee() {
  const fee = document.getElementById("fee");
  const value = Number(String(fee.value).replace(",", "."));
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

function renderLtv(analysis) {
  const node = document.getElementById("kpi-ltv");
  const value = ltvFrom(analysis.churn, readFee());
  node.textContent = value === null ? "—" : moneyFormat.format(value);
}

function renderErrors(errors) {
  const list = document.getElementById("errors");
  list.replaceChildren();
  if (!errors.length) {
    list.hidden = true;
    return;
  }
  list.hidden = false;
  errors.slice(0, 8).forEach((error) => {
    const item = document.createElement("li");
    item.textContent = error.line ? `Řádek ${error.line}: ${error.message}` : error.message;
    list.appendChild(item);
  });
  if (errors.length > 8) {
    const more = document.createElement("li");
    more.textContent = `A dalších ${errors.length - 8} řádků.`;
    list.appendChild(more);
  }
}

let lastAnalysis = null;

function showEmpty(message) {
  document.getElementById("empty").hidden = false;
  document.getElementById("empty").querySelector("p").textContent = message;
  document.getElementById("dashboard").hidden = true;
  document.getElementById("heat-card").hidden = true;
  document.getElementById("summary").hidden = true;
}

function renderDashboard(analysis, skipped) {
  document.getElementById("empty").hidden = true;
  document.getElementById("dashboard").hidden = false;
  document.getElementById("heat-card").hidden = false;
  const summary = document.getElementById("summary");
  summary.hidden = false;
  summary.textContent = summaryFor(analysis, skipped);
  document.getElementById("kpi-churn").textContent = formatChurn(analysis.churn);
  document.getElementById("kpi-median").textContent = formatMedian(analysis);
  document.getElementById("median-hint").textContent = medianHint(analysis);
  document.getElementById("reading").textContent = readingFor(analysis);
  renderLtv(analysis);
  renderCurve(analysis);
  renderHeat(analysis);
}

function compute() {
  const parsed = parseCsv(document.getElementById("csv").value);
  renderErrors(parsed.errors);
  if (!parsed.records.length) {
    lastAnalysis = null;
    showEmpty(
      parsed.errors.length
        ? "Žádný platný řádek. Opravte CSV a zkuste to znovu."
        : "Zatím není co kreslit. Vložte CSV, přetáhněte soubor, nebo načtěte ukázková data.",
    );
    return;
  }
  lastAnalysis = analyze(parsed.records);
  renderDashboard(lastAnalysis, parsed.errors.length);
}

function readFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById("csv").value = String(reader.result || "");
    compute();
  };
  reader.onerror = () => {
    renderErrors([{ line: 0, message: "soubor se nepodařilo přečíst" }]);
  };
  reader.readAsText(file);
}

function boot() {
  const dropzone = document.getElementById("dropzone");
  const csv = document.getElementById("csv");
  document.getElementById("btn-run").addEventListener("click", compute);
  document.getElementById("btn-sample").addEventListener("click", () => {
    csv.value = generateSampleCsv();
    compute();
  });
  document.getElementById("file").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) readFile(file);
    event.target.value = "";
  });
  document.getElementById("fee").addEventListener("input", () => {
    if (lastAnalysis) renderLtv(lastAnalysis);
  });

  ["dragenter", "dragover"].forEach((name) => {
    dropzone.addEventListener(name, (event) => {
      event.preventDefault();
      dropzone.classList.add("is-drag");
    });
  });
  ["dragleave", "drop"].forEach((name) => {
    dropzone.addEventListener(name, (event) => {
      event.preventDefault();
      dropzone.classList.remove("is-drag");
    });
  });
  dropzone.addEventListener("drop", (event) => {
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) {
      readFile(file);
      return;
    }
    const text = event.dataTransfer ? event.dataTransfer.getData("text/plain") : "";
    if (text) {
      csv.value = text;
      compute();
    }
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    parseCsv,
    analyze,
    generateSampleCsv,
    ltvFrom,
    addMonths,
    utc,
    iso,
  };
}
