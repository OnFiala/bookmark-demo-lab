/**
 * Offline Czech reminder copy for a booked course slot.
 * SMS length follows GSM 03.38: 160 septets (153 if concatenated) or,
 * once any character leaves the GSM alphabet, UCS-2 at 70 / 67.
 */

const GSM_BASIC = new Set(
  Array.from(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
  ),
);
const GSM_EXT = new Set(Array.from("^{}\\[~]|€\f"));

const SAMPLE = {
  course: "Základy výživy",
  date: "4. 12. 2026",
  time: "9:00",
  place: "Sál Modřín, Praha",
  name: "Tereza",
  tone: "friendly",
};

const TONE_LABEL = {
  formal: "Formální",
  friendly: "Přátelský",
  short: "Stručný",
};

const VOCATIVE = {
  pavel: "pavle",
  karel: "karle",
  daniel: "danieli",
  samuel: "samueli",
  zdeněk: "zdeňku",
  zbyněk: "zbyňku",
  luděk: "ludku",
};

const latest = { h24: "", h2: "", free: "" };
const copyTimers = new Map();

export function smsInfo(text) {
  const chars = Array.from(text).length;
  let septets = 0;
  for (const ch of text) {
    if (GSM_BASIC.has(ch)) septets += 1;
    else if (GSM_EXT.has(ch)) septets += 2;
    else {
      const units = text.length;
      const segments = units === 0 ? 0 : units <= 70 ? 1 : Math.ceil(units / 67);
      return { chars, units, segments, encoding: "unicode", single: 70 };
    }
  }
  const segments = septets === 0 ? 0 : septets <= 160 ? 1 : Math.ceil(septets / 153);
  return { chars, units: septets, segments, encoding: "gsm", single: 160 };
}

function validDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function formatDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "—";
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const czech = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(raw);
  const match = iso || czech;
  if (!match) return raw;
  const year = Number(iso ? match[1] : match[3]);
  const month = Number(match[2]);
  const day = Number(iso ? match[3] : match[1]);
  if (!validDate(year, month, day)) return raw;
  return `${day}. ${month}. ${year}`;
}

export function formatTime(value) {
  const raw = String(value || "").trim();
  if (!raw) return "—";
  const match = /^(\d{1,2})[:.](\d{2})$/.exec(raw);
  if (!match) return raw;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return raw;
  return `${hours}:${match[2]}`;
}

function matchCase(original, lowerResult) {
  const first = original[0] || "";
  const upper = first.toLocaleUpperCase("cs");
  const lower = first.toLocaleLowerCase("cs");
  if (first === upper && first !== lower) {
    return lowerResult[0].toLocaleUpperCase("cs") + lowerResult.slice(1);
  }
  return lowerResult;
}

function heuristicVocative(name) {
  const lower = name.toLocaleLowerCase("cs");
  // Fleeting -ěk: Zdeněk → Zdeňku (n softens), Luděk → Ludku. Must run before the plain -k → u rule.
  if (lower.endsWith("ěk") && lower.length > 3) {
    const stem = name.slice(0, -2);
    if (stem.toLocaleLowerCase("cs").endsWith("n")) return stem.slice(0, -1) + "ňku";
    return stem + "ku";
  }
  if (lower.endsWith("ek") && lower.length > 3) return name.slice(0, -2) + "ku";
  if (lower.endsWith("a")) return name.slice(0, -1) + "o";
  if (/[eěéiíyýoóuúů]$/iu.test(lower)) return name;
  if (lower.endsWith("ch")) return name + "u";
  if (/[ščřžjťďňc]$/iu.test(lower)) return name + "i";
  if (/[ghk]$/iu.test(lower)) return name + "u";
  if (lower.endsWith("r")) {
    const prev = lower[lower.length - 2] || "";
    if ("aeiouáéěíóúůý".includes(prev)) return name + "e";
    return name.slice(0, -1) + "ře";
  }
  return name + "e";
}

export function vocative(raw) {
  const name = String(raw || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!name) return "";
  const parts = name.split(" ");
  const first = parts[0];
  if (first.length < 2 || !/^[\p{L}][\p{L}'’.-]*$/u.test(first)) return name;
  const key = first.toLocaleLowerCase("cs");
  parts[0] = VOCATIVE[key] ? matchCase(first, VOCATIVE[key]) : heuristicVocative(first);
  return parts.join(" ");
}

function greet(name, tone) {
  const called = name ? vocative(name) : "";
  if (tone === "formal") return called ? `Dobrý den, ${called},` : "Dobrý den,";
  if (tone === "short") return called ? `${called}:` : "Termín:";
  return called ? `Ahoj ${called},` : "Ahoj,";
}

function quote(course) {
  return `„${course || "…"}“`;
}

export function buildMessages(input) {
  const tone = TONE_LABEL[input.tone] ? input.tone : "friendly";
  const hello = greet(input.name || "", tone);
  const course = quote(input.course || "");
  const place = (input.place || "").trim() || "…";
  const date = formatDate(input.date);
  const time = formatTime(input.time);

  if (tone === "formal") {
    return {
      h24: `${hello} zítra ${date} v ${time} máte kurz ${course}. Místo: ${place}. Potvrďte prosím účast, nebo včas uvolněte místo.`,
      h2: `${hello} za 2 hodiny (v ${time}) začíná kurz ${course}. Místo: ${place}. Prosíme o včasný příchod.`,
      free: `${hello} pokud se kurzu ${course} (${date} v ${time}, ${place}) nemůžete zúčastnit, odpovězte prosím a uvolněte místo. Děkujeme.`,
    };
  }
  if (tone === "short") {
    return {
      h24: `${hello} zítra ${date} ${time} ${course}, ${place}. Potvrď účast, nebo uvolni místo.`,
      h2: `${hello} za 2 h (${time}) ${course}, ${place}. Přijď včas.`,
      free: `${hello} nemůžeš ${date} ${time} na ${course} (${place})? Napiš a uvolni místo.`,
    };
  }
  return {
    h24: `${hello} zítra ${date} v ${time} máš kurz ${course} (${place}). Když to vyjde, budeme rádi. Když ne, napiš a uvolníme místo.`,
    h2: `${hello} za 2 hodiny (v ${time}) začíná kurz ${course} (${place}). Stav se včas.`,
    free: `${hello} když na kurz ${course} (${date} v ${time}, ${place}) nemůžeš, napiš a uvolni místo. Díky!`,
  };
}

function znaky(count) {
  if (count === 1) return "1 znak";
  if (count >= 2 && count <= 4) return `${count} znaky`;
  return `${count} znaků`;
}

function smsLabel(segments) {
  return `${segments} SMS`;
}

function detailLine(info) {
  if (info.encoding === "gsm") {
    return info.segments <= 1 ? "GSM-7 · limit 160 znaků" : "GSM-7 · 153 znaků na díl";
  }
  return info.segments <= 1 ? "Unicode · limit 70 znaků" : "Unicode · 67 znaků na díl";
}

function segmentClass(segments) {
  if (segments <= 1) return "seg-1";
  if (segments === 2) return "seg-2";
  return "seg-over";
}

function readInput() {
  const tone = document.querySelector('input[name="tone"]:checked')?.value || "friendly";
  return {
    course: document.querySelector("#course").value.trim(),
    date: document.querySelector("#date").value,
    time: document.querySelector("#time").value,
    place: document.querySelector("#place").value.trim(),
    name: document.querySelector("#participant").value.trim(),
    tone,
  };
}

function paintCard(card, text) {
  const info = smsInfo(text);
  card.querySelector("[data-bubble]").textContent = text;
  card.querySelector("[data-pill]").textContent = smsLabel(info.segments);
  card.querySelector("[data-count-main]").textContent = `${znaky(info.chars)} · ${smsLabel(info.segments)}`;
  card.querySelector("[data-count-sub]").textContent = detailLine(info);
  const fill = info.units === 0 ? 0 : Math.min(100, (info.units / info.single) * 100);
  card.querySelector("[data-meter]").style.setProperty("--fill", `${fill}%`);
  card.classList.remove("seg-1", "seg-2", "seg-over");
  card.classList.add(segmentClass(info.segments));
}

function render() {
  const messages = buildMessages(readInput());
  for (const key of ["h24", "h2", "free"]) {
    latest[key] = messages[key];
    paintCard(document.querySelector(`[data-card="${key}"]`), messages[key]);
  }
}

function fallbackCopy(text) {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  } catch {
    return false;
  }
}

async function copyText(key, button) {
  const text = latest[key];
  let ok = false;
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) ok = fallbackCopy(text);

  const label = button.querySelector(".copy-label");
  const card = button.closest(".card");
  label.textContent = ok ? "Zkopírováno" : "Nepodařilo se";
  button.classList.toggle("is-copied", ok);
  card.classList.toggle("is-copied", ok);
  const previous = copyTimers.get(button);
  if (previous) clearTimeout(previous);
  copyTimers.set(
    button,
    setTimeout(() => {
      label.textContent = "Kopírovat";
      button.classList.remove("is-copied");
      card.classList.remove("is-copied");
    }, 1800),
  );
}

function restoreSample() {
  document.querySelector("#course").value = SAMPLE.course;
  document.querySelector("#date").value = SAMPLE.date;
  document.querySelector("#time").value = SAMPLE.time;
  document.querySelector("#place").value = SAMPLE.place;
  document.querySelector("#participant").value = SAMPLE.name;
  document.querySelector(`input[name="tone"][value="${SAMPLE.tone}"]`).checked = true;
  render();
}

function init() {
  const panel = document.querySelector("#panel");
  panel.addEventListener("submit", (event) => event.preventDefault());
  panel.addEventListener("input", render);
  panel.addEventListener("change", render);
  document.querySelector("#reset").addEventListener("click", restoreSample);
  document.querySelectorAll(".copy").forEach((button) => {
    button.addEventListener("click", () => {
      void copyText(button.dataset.copy, button);
    });
  });
  render();
}

if (typeof document !== "undefined") init();
