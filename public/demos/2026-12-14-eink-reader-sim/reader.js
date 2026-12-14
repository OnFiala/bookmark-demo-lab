"use strict";

var W = 400;
var H = 300;
var PAD_X = 14;
var CONTENT_TOP = 26;
var CONTENT_BOTTOM = H - 20;
var FULL_AFTER = 5;
var PARTIAL_MS = 280;
var FULL_MS = 980;
var SERIF = 'Liberation Serif, Georgia, "Times New Roman", Times, serif';
var SANS = 'Liberation Sans, Arial, "DejaVu Sans", sans-serif';
var INK = [22, 20, 16];
var PAPER = [230, 224, 206];
var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

var SAMPLE_TITLE = "Papír bez baterky";
var SAMPLE = [
  "Displej nesvítí. Stejně jako papír jen vrací světlo, které už v místnosti je, a proto tahle stránka nemá podsvícení, záři ani noční režim. Panel má úhlopříčku 3,97 palce a rastr 400 krát 300 bodů. Každý bod je buď inkoust, nebo papír.",
  "Když otočíte stránku částečně, nová písmena naskočí rychle. Stará nezmizí úplně. Zůstanou jako duch: řídké tečky tam, kde minule ležela věta. Po pěti takových otočeních počítadlo doporučí úplné obnovení.",
  "Úplné obnovení je pomalé. Panel zčerná, zbělá, znovu zčerná a teprve potom položí čistou stránku. Duchy to smaže. Skutečné čtečky ten cyklus spouštějí samy. Tady o něm rozhoduje přepínač vedle displeje a číslo v milisekundách řekne, jak dlouho trval.",
  "Text si můžete přinést sami. Přetáhněte soubor .txt na displej, vyberte ho tlačítkem, nebo ho vložte do pole a načtěte. Prohlížeč ho rozdělí na strany podle šířky řádku, mezer a výšky panelu. Nic se neodesílá. Zavřete kartu a text zmizí spolu s ní.",
  "Velikost písma a řádkování mění sazbu hned. Stejná slova se vejdou na míň nebo víc stran, okraj zůstane. Šipky na klávesnici dělají totéž co tlačítka pod rámečkem. Na konci knihy další strana ztichne. Na začátku ztichne předchozí.",
  "Níže je krátký text na listování. Není to ukázka z knihy, jen věty, které mají vydržet přes několik stran i při větším písmu.",
  "Ráno u okna",
  "Světlo padalo na stůl šikmo. Na desce ležel tenký přístroj, skoro jako sešit. Obrazovka nebyla šedá, když se na ni podíval pořádně: byla papírová. Písmena stála tiše. Žádné obnovování šedesátkrát za vteřinu, žádný ventilátor, jen stránka.",
  "Přečetl odstavec a klepl na okraj. Nový text najel pomaleji, než by čekal od telefonu, a pod ním prosvítal předchozí řádek. Slovo okno zůstalo viset v pozadí jako tužka, kterou guma nesetřela celou.",
  "Tohle není chyba. Tak pracuje elektronický inkoust. Pigment v mikrokapsli se přesouvá jen tam, kde se obraz mění, a starý pigment občas zůstane vidět. Úplný cyklus pigment srovná: všechno se na okamžik přebarví a stránka je znovu čistá.",
  "Zmenšil písmo. Na plochu se vešlo víc řádků, okraje zůstaly. Zvětšil řádkování a text se nadechl. Počítadlo stran se přepočítalo. Stejná slova, jiné stránky, jako když v sazbě změníte stupeň.",
  "Odpoledne přišel soubor z karty. Obyčejný text, žádné obrázky. Dlouhé slovo nejnepravděpodobnějšího se muselo zlomit, protože čtyřistabodový řádek by ho jinak nepustil dál. Konec odstavce nechal dýchnout prázdným řádkem.",
  "Mezi stranami není posuvník. Je jen další strana, nebo předchozí. Krátká věta dostane vlastní řádek. Mezi odstavci je mezera. Až počítadlo dojde k pěti, objeví se doporučení. Nemusíte ho poslechnout. Duchy můžete nechat, dokud nezačnou vadit.",
  "Večer už baterku nehledal. Panel nic nevyzařoval. Vypnutý i zapnutý vypadal skoro stejně: jako papír, který drží poslední větu, dokud ji někdo nepřetočí.",
  "Poslední odstavec ukázky je schválně kratší. Až na něj dojdete, tlačítko další strany ztichne. Jste na konci. Vraťte se, změňte písmo, nebo vložte vlastní text a začněte znovu od první strany."
].join("\n\n");

var state = {
  title: "",
  raw: "",
  pages: [["(prázdný text)"]],
  page: 0,
  fontSize: 16,
  leading: 13,
  mode: "partial",
  partialCount: 0,
  lastMs: null,
  lastKind: "",
  prevInk: new Uint8Array(W * H),
  ghost: new Uint8Array(W * H)
};

var busy = false;
var presented = null;
var frameBlack = null;
var frameWhite = null;
var dragDepth = 0;

var device = document.getElementById("device");
var view = document.getElementById("epd");
var vctx = view.getContext("2d", { willReadFrequently: true });
var off = document.createElement("canvas");
off.width = W;
off.height = H;
var octx = off.getContext("2d", { willReadFrequently: true });
var btnPrev = document.getElementById("btn-prev");
var btnNext = document.getElementById("btn-next");
var pageLabel = document.getElementById("page-label");
var modePartial = document.getElementById("mode-partial");
var modeFull = document.getElementById("mode-full");
var counter = document.getElementById("counter");
var fontInput = document.getElementById("font-size");
var fontOut = document.getElementById("font-out");
var leadInput = document.getElementById("leading");
var leadOut = document.getElementById("lead-out");
var refreshMs = document.getElementById("refresh-ms");
var refreshKind = document.getElementById("refresh-kind");
var fileInput = document.getElementById("file");
var paste = document.getElementById("paste");
var btnLoad = document.getElementById("btn-load");
var btnSample = document.getElementById("btn-sample");
var statusEl = document.getElementById("status");
var pageText = document.getElementById("page-text");

if (!vctx || !octx) {
  statusEl.textContent = "Prohlížeč neumí plátno.";
} else {
  frameBlack = solid(8, 8, 8);
  frameWhite = solid(246, 246, 242);
  readType();
  applyBook(SAMPLE, SAMPLE_TITLE);
  setStatus("Ukázkový text. Šipkami nebo tlačítky otočíte stránku.");
  bind();
}

function bind() {
  btnPrev.addEventListener("click", function () {
    turn(-1);
  });
  btnNext.addEventListener("click", function () {
    turn(1);
  });
  modePartial.addEventListener("click", function () {
    setMode("partial");
  });
  modeFull.addEventListener("click", function () {
    setMode("full");
  });
  fontInput.addEventListener("input", onType);
  leadInput.addEventListener("input", onType);
  fontInput.addEventListener("change", function () {
    setStatus("Písmo " + state.fontSize + " px, " + state.pages.length + " " + pagesWord(state.pages.length) + ".");
  });
  leadInput.addEventListener("change", function () {
    setStatus("Řádkování " + formatLead(state.leading) + ", " + state.pages.length + " " + pagesWord(state.pages.length) + ".");
  });
  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (file) loadFile(file);
  });
  btnLoad.addEventListener("click", loadPaste);
  btnSample.addEventListener("click", function () {
    if (busy) return;
    paste.value = "";
    applyBook(SAMPLE, SAMPLE_TITLE);
    setStatus("Ukázkový text.");
  });
  paste.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      loadPaste();
    }
  });
  window.addEventListener("keydown", onKey);
  device.addEventListener("touchstart", onTouchStart, { passive: true });
  device.addEventListener("touchend", onTouchEnd, { passive: true });
  window.addEventListener("dragenter", onDragEnter);
  window.addEventListener("dragover", onDragOver);
  window.addEventListener("dragleave", onDragLeave);
  window.addEventListener("drop", onDrop);
}

function onKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  var tag = e.target && e.target.tagName;
  if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;
  if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") {
    e.preventDefault();
    turn(1);
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") {
    e.preventDefault();
    turn(-1);
  } else if (e.key === "Home") {
    e.preventDefault();
    jump(0);
  } else if (e.key === "End") {
    e.preventDefault();
    jump(state.pages.length - 1);
  }
}

var swipe = null;

function onTouchStart(e) {
  if (!e.touches || e.touches.length !== 1) return;
  if (e.target && e.target.closest && e.target.closest("button")) {
    swipe = null;
    return;
  }
  swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}

function onTouchEnd(e) {
  if (!swipe || !e.changedTouches || !e.changedTouches[0]) return;
  var t = e.changedTouches[0];
  var dx = t.clientX - swipe.x;
  var dy = t.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
  turn(dx < 0 ? 1 : -1);
}

function onDragEnter(e) {
  e.preventDefault();
  dragDepth += 1;
  device.classList.add("is-drop");
}

function onDragOver(e) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
}

function onDragLeave() {
  dragDepth -= 1;
  if (dragDepth <= 0) {
    dragDepth = 0;
    device.classList.remove("is-drop");
  }
}

function onDrop(e) {
  e.preventDefault();
  dragDepth = 0;
  device.classList.remove("is-drop");
  var dt = e.dataTransfer;
  if (!dt) return;
  var file = dt.files && dt.files[0];
  if (file) {
    loadFile(file);
    return;
  }
  var text = dt.getData("text/plain");
  if (text && text.trim()) {
    if (!applyBook(text, "Vložený text")) return;
    setStatus("Vložený text, " + state.pages.length + " " + pagesWord(state.pages.length) + ".");
  }
}

function setMode(next) {
  if (busy || next === state.mode) return;
  state.mode = next;
  updateUi();
  if (next === "full") refresh();
}

function turn(dir) {
  if (busy) return;
  var next = state.page + dir;
  if (next < 0 || next >= state.pages.length) return;
  state.page = next;
  refresh();
}

function jump(index) {
  if (busy || index === state.page || index < 0 || index >= state.pages.length) return;
  state.page = index;
  refresh();
}

function onType() {
  readType();
  fontOut.textContent = String(state.fontSize);
  leadOut.textContent = formatLead(state.leading);
  if (busy) return;
  rebuild();
  showInstant();
}

function readType() {
  var fs = Number(fontInput.value);
  var ld = Number(leadInput.value);
  state.fontSize = fs >= 12 && fs <= 22 ? fs : 16;
  state.leading = ld >= 10 && ld <= 18 ? ld : 13;
}

function loadPaste() {
  if (busy) return;
  var text = paste.value;
  if (!text || !text.trim()) {
    setStatus("Nejdřív vložte text.");
    return;
  }
  applyBook(text, "Vložený text");
  setStatus("Vložený text, " + state.pages.length + " " + pagesWord(state.pages.length) + ".");
}

function loadFile(file) {
  if (busy) {
    setStatus("Počkejte na dokončení obnovení.");
    return;
  }
  var name = file.name || "soubor";
  var lower = name.toLowerCase();
  if (lower.endsWith(".epub")) {
    setStatus("EPUB neotevřu. Vložte text kapitoly jako .txt.");
    return;
  }
  var textLike = lower.endsWith(".txt") || lower.endsWith(".text") || (file.type && file.type.indexOf("text/") === 0);
  if (!textLike) {
    setStatus("Podporován je jen soubor .txt.");
    return;
  }
  if (file.size > 1500000) {
    setStatus("Soubor je větší než 1,5 MB.");
    return;
  }
  decodeFile(file).then(function (text) {
    if (busy) {
      setStatus("Počkejte na dokončení obnovení.");
      return;
    }
    var title = name.replace(/\.txt$/i, "").replace(/\.text$/i, "");
    applyBook(text, title);
    setStatus("Načteno „" + state.title + "“, " + state.pages.length + " " + pagesWord(state.pages.length) + ".");
  }).catch(function () {
    setStatus("Soubor se nepodařilo přečíst.");
  });
}

function decodeFile(file) {
  return file.arrayBuffer().then(function (buf) {
    var bytes = new Uint8Array(buf);
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder("utf-16le").decode(bytes);
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder("utf-16be").decode(bytes);
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (e) {
      return new TextDecoder("windows-1250").decode(bytes);
    }
  });
}

function applyBook(text, title) {
  if (busy) return false;
  state.title = String(title || "Bez názvu").replace(/\s+/g, " ").trim() || "Bez názvu";
  state.raw = String(text || "").replace(/^\uFEFF/, "").replace(/\u0000/g, "").replace(/\n{3,}/g, "\n\n");
  state.page = 0;
  state.partialCount = 0;
  state.lastMs = null;
  state.lastKind = "";
  rebuild();
  showInstant();
  return true;
}

function rebuild() {
  state.pages = paginate(wrapText(state.raw));
  if (state.page > state.pages.length - 1) state.page = state.pages.length - 1;
  if (state.page < 0) state.page = 0;
}

function showInstant() {
  var clean = renderPageInk(state.page);
  var img = paint(clean);
  vctx.putImageData(img, 0, 0);
  presented = img;
  state.prevInk = clean;
  state.ghost = new Uint8Array(W * H);
  updateUi();
}

function refresh() {
  if (busy) return;
  setBusy(true);
  pageLabel.textContent = state.page + 1 + " / " + state.pages.length;
  var clean;
  var display;
  var nextGhost;
  var finalImg;
  try {
    clean = renderPageInk(state.page);
    if (state.mode === "full") {
      display = clean;
      nextGhost = new Uint8Array(W * H);
    } else {
      var built = composite(clean);
      display = built.display;
      nextGhost = built.nextGhost;
    }
    finalImg = paint(display);
  } catch (err) {
    setBusy(false);
    setStatus("Stránku se nepodařilo vykreslit.");
    return;
  }
  animate(state.mode, finalImg, state.prevInk, clean).then(function (ms) {
    presented = finalImg;
    state.prevInk = clean;
    state.ghost = nextGhost;
    state.lastMs = ms;
    state.lastKind = state.mode === "full" ? "úplné" : "částečné";
    if (state.mode === "full") state.partialCount = 0;
    else state.partialCount += 1;
    var kind = state.mode === "full" ? "Úplné obnovení" : "Částečné obnovení";
    var msg = kind + ", " + ms + " ms. Strana " + (state.page + 1) + " z " + state.pages.length + ".";
    if (state.mode === "partial" && state.partialCount >= FULL_AFTER) {
      msg += " Doporučujeme úplné obnovení.";
    }
    setStatus(msg);
  }).catch(function () {
    setStatus("Obnovení se nepodařilo dokončit.");
  }).then(function () {
    setBusy(false);
    updateUi();
  });
}

function animate(mode, finalImg, prevClean, newClean) {
  var t0 = performance.now();
  if (mode === "full") {
    vctx.putImageData(frameBlack, 0, 0);
    return until(t0 + 240).then(function () {
      vctx.putImageData(frameWhite, 0, 0);
      return until(t0 + 500);
    }).then(function () {
      vctx.putImageData(frameBlack, 0, 0);
      return until(t0 + 720);
    }).then(function () {
      vctx.putImageData(finalImg, 0, 0);
      return until(t0 + FULL_MS);
    }).then(function () {
      return Math.round(performance.now() - t0);
    });
  }
  vctx.putImageData(partialFlash(prevClean, newClean, presented), 0, 0);
  return until(t0 + 170).then(function () {
    vctx.putImageData(finalImg, 0, 0);
    return until(t0 + PARTIAL_MS);
  }).then(function () {
    return Math.round(performance.now() - t0);
  });
}

function until(target) {
  var ms = target - performance.now();
  if (ms <= 0) return Promise.resolve();
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function setBusy(on) {
  busy = on;
  device.classList.toggle("is-refreshing", on);
  device.setAttribute("aria-busy", on ? "true" : "false");
  syncDisabled();
}

function updateUi() {
  var total = state.pages.length;
  pageLabel.textContent = state.page + 1 + " / " + total;
  view.setAttribute("aria-label", state.title + ". Strana " + (state.page + 1) + " z " + total + ".");
  pageText.textContent = (state.pages[state.page] || []).join("\n");
  fontOut.textContent = String(state.fontSize);
  leadOut.textContent = formatLead(state.leading);
  if (state.lastMs == null) {
    refreshMs.textContent = "—";
    refreshMs.setAttribute("aria-label", "Doba obnovení zatím není");
    refreshKind.textContent = "čeká na otočení";
  } else {
    refreshMs.textContent = state.lastMs + " ms";
    refreshMs.setAttribute("aria-label", "Doba obnovení " + state.lastMs + " milisekund");
    refreshKind.textContent = state.lastKind;
  }
  var due = state.partialCount >= FULL_AFTER;
  counter.textContent = due
    ? "Částečných obnovení: " + state.partialCount + " z " + FULL_AFTER + ". Doporučujeme úplné obnovení."
    : "Částečných obnovení: " + state.partialCount + " z " + FULL_AFTER;
  counter.classList.toggle("is-due", due);
  modeFull.classList.toggle("is-suggest", due && state.mode !== "full");
  var partial = state.mode === "partial";
  modePartial.setAttribute("aria-checked", partial ? "true" : "false");
  modeFull.setAttribute("aria-checked", partial ? "false" : "true");
  syncDisabled();
}

function syncDisabled() {
  btnPrev.disabled = busy || state.page <= 0;
  btnNext.disabled = busy || state.page >= state.pages.length - 1;
  fontInput.disabled = busy;
  leadInput.disabled = busy;
  modePartial.disabled = busy;
  modeFull.disabled = busy;
  btnSample.disabled = busy;
  btnLoad.disabled = busy;
  fileInput.disabled = busy;
  paste.disabled = busy;
}

function setStatus(text) {
  statusEl.textContent = text;
}

function formatLead(v) {
  return (v / 10).toFixed(1).replace(".", ",");
}

function pagesWord(n) {
  var mod100 = n % 100;
  var mod10 = n % 10;
  if (mod100 < 11 || mod100 > 14) {
    if (mod10 === 1) return "strana";
    if (mod10 >= 2 && mod10 <= 4) return "strany";
  }
  return "stran";
}

function lineHeight() {
  var ratio = state.leading / 10;
  return Math.max(state.fontSize + 2, Math.round(state.fontSize * ratio));
}

function maxLines() {
  return Math.max(1, Math.floor((CONTENT_BOTTOM - CONTENT_TOP) / lineHeight()));
}

function wrapText(text) {
  octx.font = state.fontSize + "px " + SERIF;
  var maxW = W - PAD_X * 2;
  var raw = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  var paragraphs = raw.split("\n");
  var lines = [];
  for (var p = 0; p < paragraphs.length; p++) {
    var words = paragraphs[p].trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }
    var current = "";
    for (var w = 0; w < words.length; w++) {
      var parts = splitLong(words[w], maxW);
      for (var i = 0; i < parts.length; i++) {
        var piece = parts[i];
        if (!current) {
          current = piece;
          continue;
        }
        var trial = current + " " + piece;
        if (octx.measureText(trial).width <= maxW) current = trial;
        else {
          lines.push(current);
          current = piece;
        }
      }
    }
    if (current) lines.push(current);
  }
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function splitLong(word, maxW) {
  if (octx.measureText(word).width <= maxW) return [word];
  var parts = [];
  var chunk = "";
  for (var i = 0; i < word.length; i++) {
    var ch = word.charAt(i);
    var trial = chunk + ch;
    if (chunk && octx.measureText(trial).width > maxW) {
      parts.push(chunk);
      chunk = ch;
    } else {
      chunk = trial;
    }
  }
  if (chunk) parts.push(chunk);
  return parts.length ? parts : [word];
}

function paginate(lines) {
  if (!lines.length) return [["(prázdný text)"]];
  var limit = maxLines();
  var pages = [];
  var bucket = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (line === "" && bucket.length === 0) continue;
    if (bucket.length >= limit) {
      pages.push(bucket);
      bucket = [];
      if (line === "") continue;
    }
    bucket.push(line);
  }
  if (bucket.length) pages.push(bucket);
  return pages.length ? pages : [["(prázdný text)"]];
}

function renderPageInk(index) {
  var lh = lineHeight();
  var page = state.pages[index] || ["(prázdný text)"];
  octx.setTransform(1, 0, 0, 1, 0, 0);
  octx.clearRect(0, 0, W, H);
  octx.fillStyle = "#f3f0e4";
  octx.fillRect(0, 0, W, H);
  octx.fillStyle = "#16140f";
  octx.textBaseline = "top";
  octx.textAlign = "left";
  octx.font = "600 12px " + SANS;
  octx.fillText(fitText(state.title, W - PAD_X * 2), PAD_X, 4);
  octx.fillRect(PAD_X, 18, W - PAD_X * 2, 1);
  octx.font = state.fontSize + "px " + SERIF;
  var y = CONTENT_TOP;
  for (var i = 0; i < page.length; i++) {
    if (y + state.fontSize > CONTENT_BOTTOM) break;
    if (page[i]) octx.fillText(page[i], PAD_X, y);
    y += lh;
  }
  octx.font = "11px " + SANS;
  var foot = index + 1 + " / " + state.pages.length;
  var fw = octx.measureText(foot).width;
  octx.fillRect(PAD_X, H - 16, W - PAD_X * 2, 1);
  octx.fillText(foot, Math.round((W - fw) / 2), H - 14);
  return imageToInk(octx.getImageData(0, 0, W, H));
}

function fitText(text, maxW) {
  var value = text || "";
  if (octx.measureText(value).width <= maxW) return value;
  var lo = 1;
  var hi = value.length;
  var best = "…";
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    var slice = value.slice(0, mid) + "…";
    if (octx.measureText(slice).width <= maxW) {
      best = slice;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

function imageToInk(imageData) {
  var ink = new Uint8Array(W * H);
  var d = imageData.data;
  for (var y = 0; y < H; y++) {
    for (var x = 0; x < W; x++) {
      var i = y * W + x;
      var p = i * 4;
      var lum = d[p] * 0.2126 + d[p + 1] * 0.7152 + d[p + 2] * 0.0722;
      if (lum < 156) ink[i] = 1;
    }
  }
  return ink;
}

function bayer(x, y) {
  return BAYER[(y & 3) * 4 + (x & 3)];
}

function touchesInk(clean, x, y) {
  for (var dy = -3; dy <= 3; dy++) {
    var yy = y + dy;
    if (yy < 0 || yy >= H) continue;
    var row = yy * W;
    for (var dx = -3; dx <= 3; dx++) {
      var xx = x + dx;
      if (xx < 0 || xx >= W) continue;
      if (clean[row + xx]) return true;
    }
  }
  return false;
}

function composite(clean) {
  var display = new Uint8Array(W * H);
  var nextGhost = new Uint8Array(W * H);
  var prev = state.prevInk;
  var ghost = state.ghost;
  for (var i = 0; i < clean.length; i++) {
    if (clean[i]) {
      display[i] = 1;
      continue;
    }
    var level = 0;
    if (prev[i]) level = 2;
    else if (ghost[i] > 0) level = ghost[i] - 1;
    nextGhost[i] = level;
    if (!level) continue;
    var x = i % W;
    var y = (i / W) | 0;
    var limit = level >= 2 ? 3 : 1;
    if (bayer(x, y) < limit && !touchesInk(clean, x, y)) display[i] = 2;
  }
  return { display: display, nextGhost: nextGhost };
}

function paint(mask) {
  var img = vctx.createImageData(W, H);
  var d = img.data;
  for (var y = 0; y < H; y++) {
    for (var x = 0; x < W; x++) {
      var i = y * W + x;
      var p = i * 4;
      if (mask[i] === 1) {
        d[p] = INK[0];
        d[p + 1] = INK[1];
        d[p + 2] = INK[2];
      } else if (mask[i] === 2) {
        d[p] = 156;
        d[p + 1] = 148;
        d[p + 2] = 128;
      } else {
        var n = (hash(x, y) & 7) - 3;
        d[p] = PAPER[0] + n;
        d[p + 1] = PAPER[1] + n;
        d[p + 2] = PAPER[2] + n;
      }
      d[p + 3] = 255;
    }
  }
  return img;
}

function partialFlash(prevClean, newClean, oldImg) {
  var out = vctx.createImageData(W, H);
  var o = out.data;
  var a = oldImg.data;
  for (var i = 0; i < prevClean.length; i++) {
    var p = i * 4;
    if (prevClean[i] !== newClean[i]) {
      o[p] = 10;
      o[p + 1] = 10;
      o[p + 2] = 10;
    } else {
      o[p] = a[p];
      o[p + 1] = a[p + 1];
      o[p + 2] = a[p + 2];
    }
    o[p + 3] = 255;
  }
  return out;
}

function solid(r, g, b) {
  var img = vctx.createImageData(W, H);
  var d = img.data;
  for (var i = 0; i < d.length; i += 4) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = 255;
  }
  return img;
}

function hash(x, y) {
  var h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return h;
}
