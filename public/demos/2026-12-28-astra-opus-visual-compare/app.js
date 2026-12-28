(function () {
  "use strict";

  var STORAGE_KEY = "astra-opus-visual-compare-notes-v1";
  var stage = document.getElementById("stage");
  var statusEl = document.getElementById("status");
  var wipeUi = document.getElementById("wipe-ui");
  var wipeRange = document.getElementById("wipe-range");
  var playBtn = document.getElementById("btn-play");
  var exampleBtn = document.getElementById("btn-example");
  var modeButtons = document.querySelectorAll(".mode-btn");

  var sides = {
    left: makeSide("left"),
    right: makeSide("right"),
  };

  var urls = { left: null, right: null };
  var exampleOn = { left: true, right: true };
  var playing = false;
  var rafId = 0;
  var startTs = 0;

  function makeSide(name) {
    return {
      name: name,
      canvas: document.getElementById("canvas-" + name),
      img: document.getElementById("img-" + name),
      video: document.getElementById("video-" + name),
      source: document.getElementById("source-" + name),
      fileInput: document.getElementById("file-" + name),
    };
  }

  function setStatus(text, isError) {
    statusEl.textContent = text;
    statusEl.classList.toggle("is-error", Boolean(isError));
  }

  function hideMedia(side) {
    side.canvas.hidden = true;
    side.img.hidden = true;
    side.video.hidden = true;
    side.video.pause();
  }

  function revoke(name) {
    if (urls[name]) {
      URL.revokeObjectURL(urls[name]);
      urls[name] = null;
    }
  }

  function showExample(name) {
    var side = sides[name];
    revoke(name);
    hideMedia(side);
    side.canvas.hidden = false;
    side.img.removeAttribute("src");
    side.video.removeAttribute("src");
    side.video.load();
    side.source.textContent = "Example, not a model output";
    exampleOn[name] = true;
    updatePlayButton();
    refreshStatus();
    drawExamples(performance.now());
  }

  function refreshStatus() {
    if (exampleOn.left && exampleOn.right) {
      setStatus("Showing the built-in example pair. Example, not a model output.");
      return;
    }
    if (exampleOn.left || exampleOn.right) {
      setStatus("One side is still the built-in example. Example, not a model output.");
      return;
    }
    setStatus("Comparing local files. Nothing is uploaded.");
  }

  function looksLikeVideo(file) {
    if (file.type && file.type.indexOf("video/") === 0) return true;
    return /\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(file.name || "");
  }

  function looksLikeImage(file) {
    if (file.type && file.type.indexOf("image/") === 0) return true;
    return /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(file.name || "");
  }

  function loadFile(name, file) {
    var side = sides[name];
    if (!file) return;

    var video = looksLikeVideo(file);
    var image = looksLikeImage(file);
    if (!video && !image) {
      setStatus("That file is not an image or video this browser can label. Try another file.", true);
      return;
    }

    revoke(name);
    hideMedia(side);
    var url = URL.createObjectURL(file);
    urls[name] = url;
    exampleOn[name] = false;
    side.source.textContent = file.name || "Local file";

    if (video) {
      side.video.hidden = false;
      side.video.src = url;
      side.video.onerror = function () {
        setStatus("Could not decode that video in this browser.", true);
      };
      side.video.onloadeddata = function () {
        refreshStatus();
        updatePlayButton();
      };
    } else {
      side.img.hidden = false;
      side.img.onload = function () {
        refreshStatus();
        updatePlayButton();
      };
      side.img.onerror = function () {
        setStatus("Could not decode that image in this browser.", true);
      };
      side.img.src = url;
    }
  }

  function anyVideo() {
    return (!sides.left.video.hidden && sides.left.video.src) ||
      (!sides.right.video.hidden && sides.right.video.src);
  }

  function updatePlayButton() {
    playBtn.hidden = !anyVideo();
    playBtn.textContent = playing ? "Pause both" : "Play both";
  }

  function setPlaying(next) {
    playing = next;
    ["left", "right"].forEach(function (name) {
      var video = sides[name].video;
      if (video.hidden || !video.src) return;
      if (playing) {
        var attempt = video.play();
        if (attempt && typeof attempt.catch === "function") {
          attempt.catch(function () {
            setStatus("Playback was blocked. Use Play both after interacting with the page.", true);
          });
        }
      } else {
        video.pause();
      }
    });
    updatePlayButton();
  }

  function setMode(mode) {
    stage.setAttribute("data-mode", mode);
    wipeUi.hidden = mode !== "wipe";
    modeButtons.forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-mode") === mode);
    });
  }

  function setWipe(value) {
    var n = Math.max(0, Math.min(100, Number(value) || 0));
    stage.style.setProperty("--wipe", n + "%");
    wipeRange.value = String(n);
    wipeRange.setAttribute("aria-valuenow", String(n));
  }

  function hash(n) {
    var x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  }

  function drawPerson(ctx, x, y, scale, t, cgi) {
    var bob = Math.sin(t * (cgi ? 2.2 : 2.6)) * (cgi ? 2 : 3.4);
    var stride = Math.sin(t * (cgi ? 3.4 : 3.8));
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(scale, scale);

    ctx.fillStyle = cgi ? "#f0c7b0" : "#c99578";
    ctx.beginPath();
    ctx.ellipse(0, -46, 11, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = cgi ? "#3a6cff" : "#3d4a3a";
    ctx.beginPath();
    ctx.moveTo(-14, -32);
    ctx.lineTo(14, -32);
    ctx.lineTo(18, 8);
    ctx.lineTo(-18, 8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = cgi ? "#2a4ad0" : "#2b3328";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-8, 8);
    ctx.lineTo(-10 - stride * 8, 34);
    ctx.moveTo(8, 8);
    ctx.lineTo(10 + stride * 8, 34);
    ctx.stroke();

    ctx.strokeStyle = cgi ? "#f0c7b0" : "#c99578";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-14, -26);
    ctx.lineTo(-22, -8 + stride * 6);
    ctx.moveTo(14, -26);
    ctx.lineTo(22, -8 - stride * 6);
    ctx.stroke();

    if (cgi) {
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(4, -48, 8, -0.4, 0.8);
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(40, 24, 18, 0.35)";
      ctx.beginPath();
      ctx.ellipse(3, -42, 4, 2, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawScene(canvas, kind, now) {
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    var w = canvas.width;
    var h = canvas.height;
    var t = now / 1000;
    var cgi = kind === "cgi";

    var sky = ctx.createLinearGradient(0, 0, 0, h);
    if (cgi) {
      sky.addColorStop(0, "#6ec8ff");
      sky.addColorStop(0.55, "#d7f1ff");
      sky.addColorStop(1, "#f4fbff");
    } else {
      sky.addColorStop(0, "#6f8194");
      sky.addColorStop(0.5, "#b7b1a4");
      sky.addColorStop(1, "#8d8476");
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = cgi ? "#ffef9a" : "#f0d7a2";
    ctx.beginPath();
    ctx.arc(cgi ? 760 : 742, cgi ? 86 : 98, cgi ? 46 : 38, 0, Math.PI * 2);
    ctx.fill();
    if (cgi) {
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.arc(748, 74, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    for (var i = 0; i < 7; i += 1) {
      var bx = 40 + i * 130;
      var bh = 120 + ((i * 47) % 90);
      ctx.fillStyle = cgi
        ? "hsl(" + (210 + i * 8) + ", 28%, " + (42 + (i % 3) * 8) + "%)"
        : "hsl(" + (28 + i * 6) + ", 12%, " + (28 + (i % 3) * 6) + "%)";
      ctx.fillRect(bx, h - 150 - bh, 108, bh);
      ctx.fillStyle = cgi ? "rgba(255,255,255,0.55)" : "rgba(255, 214, 140, 0.28)";
      for (var wy = 0; wy < 5; wy += 1) {
        for (var wx = 0; wx < 3; wx += 1) {
          if (!cgi && hash(i * 20 + wy * 3 + wx) < 0.35) continue;
          ctx.fillRect(bx + 14 + wx * 28, h - 150 - bh + 16 + wy * 28, 16, 18);
        }
      }
    }

    ctx.fillStyle = cgi ? "#8f97a8" : "#5c564c";
    ctx.fillRect(0, h - 150, w, 150);
    ctx.fillStyle = cgi ? "#cfd6e4" : "#6e675c";
    ctx.fillRect(0, h - 150, w, 10);

    var walk = ((t * (cgi ? 70 : 62)) % (w + 80)) - 40;
    drawPerson(ctx, walk, h - 168, 1.15, t, cgi);
    drawPerson(ctx, (walk + 280) % (w + 40), h - 164, 0.95, t + 1.7, cgi);

    if (!cgi) {
      ctx.fillStyle = "rgba(20, 16, 12, 0.18)";
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = 0.12;
      for (var g = 0; g < 900; g += 1) {
        var gx = hash(g * 3.1 + Math.floor(now / 90)) * w;
        var gy = hash(g * 7.7 + Math.floor(now / 90) * 1.3) * h;
        ctx.fillStyle = hash(g + now) > 0.5 ? "#fff" : "#000";
        ctx.fillRect(gx, gy, 1.4, 1.4);
      }
      ctx.restore();

      var vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.75);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.38)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
    }

    ctx.fillStyle = "rgba(8, 9, 12, 0.72)";
    ctx.fillRect(16, h - 50, 292, 34);
    ctx.fillStyle = "#f3d59a";
    ctx.font = "600 16px Segoe UI, sans-serif";
    ctx.fillText("Example, not a model output", 28, h - 28);
  }

  function drawExamples(now) {
    if (!startTs) startTs = now;
    if (exampleOn.left) drawScene(sides.left.canvas, "footage", now);
    if (exampleOn.right) drawScene(sides.right.canvas, "cgi", now);
  }

  function loop(now) {
    drawExamples(now);
    rafId = window.requestAnimationFrame(loop);
  }

  function readNotes() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
    } catch (err) {
      return {};
    }
  }

  function writeNotes() {
    var payload = {
      side: (document.querySelector('input[name="footage-side"]:checked') || {}).value || "",
      look: document.getElementById("note-look").value,
      people: document.getElementById("note-people").value,
      light: document.getElementById("note-light").value,
      motion: document.getElementById("note-motion").value,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      setStatus("Notes could not be saved in this browser.", true);
    }
  }

  function restoreNotes() {
    var saved = readNotes();
    if (saved.look) document.getElementById("note-look").value = saved.look;
    if (saved.people) document.getElementById("note-people").value = saved.people;
    if (saved.light) document.getElementById("note-light").value = saved.light;
    if (saved.motion) document.getElementById("note-motion").value = saved.motion;
    if (saved.side) {
      var radio = document.querySelector('input[name="footage-side"][value="' + saved.side + '"]');
      if (radio) radio.checked = true;
    }
  }

  sides.left.fileInput.addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    loadFile("left", file);
  });
  sides.right.fileInput.addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    loadFile("right", file);
  });

  exampleBtn.addEventListener("click", function () {
    showExample("left");
    showExample("right");
    sides.left.fileInput.value = "";
    sides.right.fileInput.value = "";
    setPlaying(false);
  });

  playBtn.addEventListener("click", function () {
    setPlaying(!playing);
  });

  modeButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      setMode(btn.getAttribute("data-mode"));
    });
  });

  wipeRange.addEventListener("input", function () {
    setWipe(wipeRange.value);
  });

  function wipeFromPointer(event) {
    var rect = stage.getBoundingClientRect();
    if (!rect.width) return;
    var pct = ((event.clientX - rect.left) / rect.width) * 100;
    setWipe(pct);
  }

  var wiping = false;

  stage.addEventListener("pointerdown", function (event) {
    if (stage.getAttribute("data-mode") !== "wipe") return;
    if (event.target === wipeRange || wipeRange.contains(event.target)) return;
    wiping = true;
    if (stage.setPointerCapture) stage.setPointerCapture(event.pointerId);
    wipeFromPointer(event);
    event.preventDefault();
  });

  stage.addEventListener("pointermove", function (event) {
    if (!wiping) return;
    wipeFromPointer(event);
  });

  function endWipe() {
    wiping = false;
  }

  stage.addEventListener("pointerup", endWipe);
  stage.addEventListener("pointercancel", endWipe);

  ["note-look", "note-people", "note-light", "note-motion"].forEach(function (id) {
    document.getElementById(id).addEventListener("input", writeNotes);
  });
  document.querySelectorAll('input[name="footage-side"]').forEach(function (input) {
    input.addEventListener("change", writeNotes);
  });

  window.addEventListener("keydown", function (event) {
    if (stage.getAttribute("data-mode") !== "wipe") return;
    if (event.key === "ArrowLeft") {
      setWipe(Number(wipeRange.value) - 2);
      event.preventDefault();
    } else if (event.key === "ArrowRight") {
      setWipe(Number(wipeRange.value) + 2);
      event.preventDefault();
    }
  });

  restoreNotes();
  setMode("side");
  setWipe(50);
  showExample("left");
  showExample("right");
  rafId = window.requestAnimationFrame(loop);

  window.addEventListener("beforeunload", function () {
    window.cancelAnimationFrame(rafId);
    revoke("left");
    revoke("right");
  });
})();
