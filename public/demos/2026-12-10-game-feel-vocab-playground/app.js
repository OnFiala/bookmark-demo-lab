const jobs = [];

function onFrame(fn) {
  jobs.push(fn);
}

function bindSwitch(root, onChange) {
  const buttons = [...root.querySelectorAll("button")];
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      onChange(btn.dataset.value);
    });
  });
}

function setCompare(section, value) {
  section.dataset.compare = value;
}

function formatSeconds(ms) {
  return (ms / 1000).toFixed(1).replace(".", ",") + " s";
}

function initCoyote() {
  const section = document.getElementById("coyote-time");
  const stage = document.getElementById("coyote-stage");
  const runner = document.getElementById("coyote-runner");
  const platL = document.getElementById("coyote-plat-l");
  const platR = document.getElementById("coyote-plat-r");
  const meter = document.getElementById("coyote-meter");
  const meterText = document.getElementById("coyote-meter-text");
  const readout = document.getElementById("coyote-readout");
  const slider = document.getElementById("coyote-ms");
  const out = document.getElementById("coyote-out");
  const jumpBtn = document.getElementById("coyote-jump");

  const RW = 28;
  const RH = 36;
  let enabled = true;
  let grace = Number(slider.value);
  let jumpEdge = false;
  let mode = "run";
  let pauseUntil = 0;
  let lastKind = "";
  let p = { x: 16, y: 0, vy: 0, grounded: true, coyote: grace };

  function graceMs() {
    return enabled ? grace : 0;
  }

  function say(text) {
    if (readout.textContent !== text) readout.textContent = text;
  }

  function layout() {
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    const ground = H - 28;
    const lW = Math.round(W * 0.5);
    const rX = Math.round(W * 0.58);
    platL.style.width = lW + "px";
    platL.style.top = ground + "px";
    platR.style.left = rX + "px";
    platR.style.width = Math.max(0, W - rX) + "px";
    platR.style.top = ground + "px";
    return {
      W,
      H,
      ground,
      plats: [
        { id: "l", x: 0, w: lW, y: ground },
        { id: "r", x: rX, w: W - rX, y: ground },
      ],
    };
  }

  function reset(g) {
    p = {
      x: 16,
      y: g.ground - RH,
      vy: 0,
      grounded: true,
      coyote: graceMs(),
    };
    mode = "run";
    lastKind = "";
    jumpEdge = false;
  }

  function paint(g) {
    runner.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    const active = enabled && !p.grounded && p.coyote > 0;
    runner.classList.toggle("coyote-active", active);
    const max = graceMs();
    const pct = max > 0 ? Math.max(0, Math.min(100, (p.coyote / max) * 100)) : 0;
    meter.style.width = pct + "%";
    if (!enabled) meterText.textContent = "vypnuto";
    else if (p.grounded) meterText.textContent = max + " ms";
    else meterText.textContent = Math.ceil(p.coyote) + " ms";
    if (!g) return;
  }

  jumpBtn.addEventListener("click", () => {
    if (mode !== "pause") jumpEdge = true;
  });
  stage.addEventListener("click", (event) => {
    if (event.target.closest("button")) return;
    if (mode !== "pause") jumpEdge = true;
  });
  stage.addEventListener("keydown", (event) => {
    if (event.repeat) return;
    if (event.code !== "Space" && event.code !== "ArrowUp") return;
    event.preventDefault();
    if (mode !== "pause") jumpEdge = true;
  });
  jumpBtn.addEventListener("keydown", (event) => {
    if (event.repeat && (event.code === "Space" || event.code === "Enter")) {
      event.preventDefault();
    }
  });
  slider.addEventListener("input", () => {
    grace = Number(slider.value);
    out.textContent = String(grace);
    if (p.grounded) p.coyote = graceMs();
  });
  bindSwitch(document.getElementById("coyote-switch"), (value) => {
    enabled = value === "on";
    slider.disabled = !enabled;
    setCompare(section, value);
    if (!enabled) p.coyote = 0;
    else if (p.grounded) p.coyote = graceMs();
    say(
      enabled
        ? "Okno je zapnuté. Skoč ve zlaté zóně, nebo těsně po hraně."
        : "Okno je vypnuté. Za hranou skok neplatí.",
    );
  });

  const first = layout();
  reset(first);
  paint(first);

  onFrame((dt, now) => {
    const g = layout();
    if (g.W < 40) return;
    if (mode === "pause") {
      if (now >= pauseUntil) reset(g);
      paint(g);
      return;
    }

    const speed = Math.max(80, (g.plats[0].w * 0.92) / 1.35);
    if (jumpEdge) {
      jumpEdge = false;
      if (p.grounded || p.coyote > 0) {
        lastKind = p.grounded ? "ground" : "coyote";
        p.grounded = false;
        p.coyote = 0;
        p.vy = -700;
      } else {
        lastKind = "miss";
      }
    }

    p.x += speed * dt;
    const cx = p.x + RW * 0.55;

    function overlaps(pl) {
      return cx >= pl.x + 2 && cx <= pl.x + pl.w - 2;
    }

    if (p.grounded) {
      const stay = g.plats.find(overlaps);
      if (stay) {
        p.y = stay.y - RH;
        p.vy = 0;
        p.coyote = graceMs();
      } else {
        p.grounded = false;
        if (!enabled) p.coyote = 0;
      }
    }

    if (!p.grounded) {
      const prevFeet = p.y + RH;
      p.coyote = Math.max(0, p.coyote - dt * 1000);
      p.vy += 2000 * dt;
      p.y += p.vy * dt;
      const feet = p.y + RH;
      if (p.vy >= 0) {
        for (const pl of g.plats) {
          const crossed = prevFeet <= pl.y + 3 && feet >= pl.y - 1;
          if (overlaps(pl) && crossed) {
            p.y = pl.y - RH;
            p.vy = 0;
            p.grounded = true;
            p.coyote = graceMs();
            if (pl.id === "r") {
              mode = "pause";
              pauseUntil = now + 900;
              jumpEdge = false;
              say(
                lastKind === "coyote"
                  ? "Coyote time — skok po hraně prošel."
                  : "Skok ještě z plošiny. Taky platí.",
              );
            }
            break;
          }
        }
      }
    }

    if (mode !== "pause" && (p.y > g.H + 8 || p.x > g.W + 8)) {
      jumpEdge = false;
      if (!lastKind) {
        reset(g);
      } else {
        mode = "pause";
        pauseUntil = now + 900;
        if (!enabled) say("Bez okna: za hranou už skok není.");
        else if (lastKind === "miss") say("Pozdě — okno už vypršelo.");
        else if (lastKind === "coyote") say("Okno bylo krátké — skok po hraně nedoletěl.");
        else say("Brzy. Počkej na zlatou zónu u hrany.");
      }
    }

    paint(g);
  });
}

function initHitstop() {
  const section = document.getElementById("hitstop");
  const stage = document.getElementById("hit-stage");
  const arm = document.getElementById("hit-arm");
  const dummy = document.getElementById("hit-dummy");
  const spark = document.getElementById("hit-spark");
  const readout = document.getElementById("hit-readout");
  const frameLabel = document.getElementById("hit-frame");
  const ruler = document.getElementById("hit-ruler");
  const slider = document.getElementById("hit-frames");
  const out = document.getElementById("hit-out");
  const btn = document.getElementById("hit-btn");
  const FRAMES = 18;
  const CONTACT = 10;

  let frame = 0;
  let playing = false;
  let freeze = 0;
  let freezeMax = 0;
  let acc = 0;
  let enabled = true;
  let framesToFreeze = Number(slider.value);
  let ended = false;

  for (let i = 0; i < FRAMES; i += 1) {
    const tick = document.createElement("span");
    if (i === CONTACT) tick.classList.add("is-contact");
    ruler.appendChild(tick);
  }
  const ticks = [...ruler.children];

  function pose(f) {
    const angle =
      f <= CONTACT
        ? -52 + (70 * f) / CONTACT
        : 18 + (22 * (f - CONTACT)) / (FRAMES - 1 - CONTACT);
    arm.style.transform = `rotate(${angle.toFixed(2)}deg)`;
  }

  function render() {
    pose(frame);
    const frozen = playing && freeze > 0;
    stage.classList.toggle("is-frozen", frozen);
    dummy.classList.toggle("is-hit", frame >= CONTACT && (playing || ended));
    spark.hidden = !(frame >= CONTACT && (playing || ended));
    ticks.forEach((tick, i) => {
      tick.classList.toggle("is-past", frame > 0 && i < frame);
      tick.classList.toggle("is-now", playing && i === frame);
    });
    btn.disabled = playing;
    if (frozen) {
      const spent = freezeMax - freeze;
      frameLabel.textContent = `Zmrazeno ${spent} / ${freezeMax} snímků`;
    } else if (playing) {
      frameLabel.textContent = `Snímek ${frame} / ${FRAMES - 1}`;
    } else {
      frameLabel.textContent = ended ? "Úder hotový." : "Připraveno.";
    }
  }

  function finishMessage() {
    readout.textContent = enabled
      ? "Zásah měl pauzu. Úder je čitelný."
      : "Bez pauzy je zásah rychlý a lehký.";
  }

  function step() {
    if (!playing) return;
    if (freeze > 0) {
      freeze -= 1;
      render();
      return;
    }
    if (frame >= FRAMES - 1) {
      playing = false;
      ended = true;
      render();
      finishMessage();
      return;
    }
    frame += 1;
    if (frame === CONTACT) {
      const n = enabled ? framesToFreeze : 0;
      freezeMax = n;
      freeze = n > 0 ? n - 1 : 0;
    }
    if (frame >= FRAMES - 1 && freeze === 0) {
      playing = false;
      ended = true;
      render();
      finishMessage();
      return;
    }
    render();
  }

  btn.addEventListener("click", () => {
    if (playing) return;
    frame = 0;
    freeze = 0;
    freezeMax = enabled ? framesToFreeze : 0;
    acc = 0;
    ended = false;
    playing = true;
    readout.textContent = enabled
      ? "Sleduj pauzu ve chvíli, kdy se pravítko zastaví."
      : "Bez zmrazení pravítko proběhne najednou.";
    render();
  });

  slider.addEventListener("input", () => {
    framesToFreeze = Number(slider.value);
    out.textContent = String(framesToFreeze);
  });

  bindSwitch(document.getElementById("hit-switch"), (value) => {
    enabled = value === "on";
    slider.disabled = !enabled;
    setCompare(section, value);
    if (!playing) {
      readout.textContent = enabled
        ? "Úder se ve chvíli zásahu na chvíli zastaví."
        : "Bez zmrazení úder proletí.";
    }
  });

  render();
  onFrame((dt) => {
    if (!playing) return;
    acc += dt;
    let guard = 0;
    while (acc >= 1 / 60 && playing && guard < 4) {
      acc -= 1 / 60;
      step();
      guard += 1;
    }
  });
}

function initImpact() {
  const section = document.getElementById("impact-frame");
  const stage = document.getElementById("impact-stage");
  const strip = document.getElementById("impact-strip");
  const readout = document.getElementById("impact-readout");
  const btn = document.getElementById("impact-btn");
  const CELLS = 7;
  const FLASH_AT = 3;
  let enabled = true;
  let timer = 0;
  let recoilTimer = 0;

  for (let i = 0; i < CELLS; i += 1) {
    const cell = document.createElement("i");
    strip.appendChild(cell);
  }
  const cells = [...strip.children];

  function paintStrip(head) {
    cells.forEach((cell, index) => {
      const flash = enabled && index === FLASH_AT;
      cell.classList.toggle("is-flash", flash);
      cell.classList.toggle("is-hit", !flash && index >= FLASH_AT);
      cell.classList.toggle("is-now", head >= 0 && index === head);
    });
  }

  function flashOnce() {
    stage.classList.add("is-flash");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        stage.classList.remove("is-flash");
      });
    });
  }

  function play() {
    window.clearInterval(timer);
    window.clearTimeout(recoilTimer);
    if (enabled) flashOnce();
    stage.classList.add("is-recoil");
    recoilTimer = window.setTimeout(() => stage.classList.remove("is-recoil"), 180);
    let head = 0;
    paintStrip(0);
    readout.textContent = enabled
      ? "Bílý snímek trval jeden frame. Pás ho ukazuje pomalu."
      : "Bez záblesku zásah splývá s pohybem.";
    timer = window.setInterval(() => {
      head += 1;
      if (head >= CELLS) {
        window.clearInterval(timer);
        paintStrip(-1);
        return;
      }
      paintStrip(head);
    }, 170);
  }

  btn.addEventListener("click", play);
  bindSwitch(document.getElementById("impact-switch"), (value) => {
    enabled = value === "on";
    window.clearInterval(timer);
    setCompare(section, value);
    paintStrip(-1);
    readout.textContent = enabled
      ? "Živý zásah blikne na jeden snímek. Pás pod tím ho přehraje pomalu."
      : "Záblesk je vypnutý. Úder nemá odseknutý snímek.";
  });
  paintStrip(-1);
}

function initLatency() {
  const section = document.getElementById("perceived-latency");
  const well = document.getElementById("lat-well");
  const elapsed = document.getElementById("lat-elapsed");
  const status = document.getElementById("lat-status");
  const go = document.getElementById("lat-go");
  const modeButtons = [...document.querySelectorAll("#lat-modes button")];
  const WAIT = 2000;
  let feedback = true;
  let mode = "spinner";
  let running = false;
  let started = 0;
  let tick = 0;
  let done = 0;
  let token = 0;

  function placeholder() {
    if (!feedback) {
      well.replaceChildren();
      return;
    }
    if (mode === "spinner") {
      const spinner = document.createElement("div");
      spinner.className = "spinner";
      spinner.setAttribute("role", "status");
      spinner.setAttribute("aria-label", "Načítání");
      well.replaceChildren(spinner);
      return;
    }
    if (mode === "skeleton") {
      const skel = document.createElement("div");
      skel.className = "skel";
      skel.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 3; i += 1) skel.appendChild(document.createElement("span"));
      well.replaceChildren(skel);
      return;
    }
    const bar = document.createElement("div");
    bar.className = "bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", "Průběh načítání");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    bar.setAttribute("aria-valuenow", "0");
    const fill = document.createElement("span");
    fill.id = "lat-bar";
    bar.appendChild(fill);
    const pct = document.createElement("p");
    pct.id = "lat-pct";
    pct.textContent = "0 %";
    well.replaceChildren(bar, pct);
  }

  function showLoaded() {
    const title = document.createElement("h3");
    title.textContent = "Poznámka z hřiště";
    const copy = document.createElement("p");
    copy.textContent = "Coyote time je okno, ne náhoda. Čekání trvalo stejně dlouho.";
    well.replaceChildren(title, copy);
  }

  function stopTimers() {
    window.clearInterval(tick);
    window.clearTimeout(done);
    tick = 0;
    done = 0;
  }

  function finish(id) {
    if (id !== token) return;
    stopTimers();
    running = false;
    elapsed.textContent = formatSeconds(WAIT);
    showLoaded();
    status.textContent = feedback
      ? "Hotovo za 2,0 s. Náhrada čekání změnila pocit, ne délku."
      : "Hotovo za 2,0 s. Prázdné čekání působí delší.";
  }

  function start() {
    token += 1;
    const id = token;
    stopTimers();
    running = true;
    started = performance.now();
    elapsed.textContent = formatSeconds(0);
    status.textContent = feedback
      ? "Načítám 2,0 s s náhradou čekání."
      : "Načítám 2,0 s potichu, bez náhrady.";
    placeholder();
    tick = window.setInterval(() => {
      if (id !== token) return;
      const passed = Math.min(WAIT, performance.now() - started);
      elapsed.textContent = formatSeconds(passed);
      if (feedback && mode === "progress") {
        const bar = document.getElementById("lat-bar");
        const pct = document.getElementById("lat-pct");
        const track = bar ? bar.parentElement : null;
        const value = Math.round((passed / WAIT) * 100);
        if (bar) bar.style.width = value + "%";
        if (pct) pct.textContent = value + " %";
        if (track) track.setAttribute("aria-valuenow", String(value));
      }
    }, 50);
    done = window.setTimeout(() => finish(id), WAIT);
  }

  go.addEventListener("click", start);
  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      modeButtons.forEach((b) => {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      mode = btn.dataset.mode;
      if (running) placeholder();
    });
  });
  bindSwitch(document.getElementById("lat-switch"), (value) => {
    feedback = value === "on";
    setCompare(section, value);
    modeButtons.forEach((btn) => {
      btn.disabled = !feedback;
    });
    if (running) placeholder();
    else {
      status.textContent = feedback
        ? "Všechny tři náhrady čekají stejně: 2,0 s."
        : "Bez náhrady je čekání prázdné. Pořád trvá 2,0 s.";
    }
  });
}

function initOptimistic() {
  const section = document.getElementById("optimistic-ui");
  const btn = document.getElementById("opt-like");
  const label = btn.querySelector(".like-label");
  const countEl = document.getElementById("opt-count");
  const status = document.getElementById("opt-status");
  const failBox = document.getElementById("opt-fail");
  let liked = false;
  let count = 24;
  let pending = false;
  let optimistic = true;
  let rollbackTimer = 0;

  function paint() {
    btn.setAttribute("aria-pressed", liked ? "true" : "false");
    label.textContent = liked ? "Líbí se mi" : "Líbí se";
    countEl.textContent = String(count);
  }

  btn.addEventListener("click", () => {
    if (pending) return;
    pending = true;
    const willFail = failBox.checked;
    const prevLiked = liked;
    const prevCount = count;
    const requestedOptimistic = optimistic;
    if (requestedOptimistic) {
      liked = !liked;
      count += liked ? 1 : -1;
      status.textContent = "Hned zobrazeno. Čekám na server…";
      paint();
    } else {
      status.textContent = "Čekám na server. Tlačítko se ještě nemění.";
      btn.disabled = true;
    }
    window.setTimeout(() => {
      pending = false;
      btn.disabled = false;
      if (willFail) {
        liked = prevLiked;
        count = prevCount;
        status.textContent = requestedOptimistic
          ? "Server selhal. Stav se vrátil zpět."
          : "Server selhal. Nic se nezměnilo.";
        btn.classList.add("is-rollback");
        window.clearTimeout(rollbackTimer);
        rollbackTimer = window.setTimeout(() => btn.classList.remove("is-rollback"), 360);
      } else {
        if (!requestedOptimistic) {
          liked = !prevLiked;
          count = prevCount + (liked ? 1 : -1);
        }
        status.textContent = "Server potvrdil. Hotovo.";
      }
      paint();
    }, 900);
  });

  bindSwitch(document.getElementById("opt-switch"), (value) => {
    optimistic = value === "on";
    setCompare(section, value);
    status.textContent = optimistic
      ? "Klepni na srdce. Úspěch se ukáže hned, chyba ho vrátí."
      : "Klepni na srdce. Stav se změní, až server odpoví.";
  });
  paint();
}

function initGraceful() {
  const section = document.getElementById("graceful-degradation");
  const card = document.getElementById("gd-card");
  const animBox = document.getElementById("gd-anim");
  const imgBox = document.getElementById("gd-img");
  const pip = document.getElementById("gd-pip");
  const animLabel = document.getElementById("gd-anim-label");
  const addBtn = document.getElementById("gd-add");
  const status = document.getElementById("gd-status");
  const buttons = [...document.querySelectorAll("#gd-switch button")];
  let ang = 0;
  let added = false;

  function syncSwitch() {
    const full = animBox.checked && imgBox.checked;
    const degraded = !animBox.checked && !imgBox.checked;
    buttons.forEach((btn) => {
      const on =
        (btn.dataset.value === "on" && degraded) || (btn.dataset.value === "off" && full);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    setCompare(section, full ? "off" : "on");
  }

  function apply() {
    const anim = animBox.checked;
    const images = imgBox.checked;
    card.classList.toggle("no-anim", !anim);
    card.classList.toggle("no-img", !images);
    animLabel.textContent = anim
      ? "Animace běží (JS)."
      : "Animace je vypnutá. Text, rozložení i tlačítko zůstávají.";
    if (!anim) pip.style.transform = "none";
    syncSwitch();
  }

  animBox.addEventListener("change", apply);
  imgBox.addEventListener("change", apply);
  bindSwitch(document.getElementById("gd-switch"), (value) => {
    const full = value === "off";
    animBox.checked = full;
    imgBox.checked = full;
    apply();
    status.textContent = full
      ? "Plná verze: animace i obrázek jsou zapnuté."
      : "Degradace: animace i obrázek jsou pryč, karta pořád funguje.";
  });
  addBtn.addEventListener("click", () => {
    added = !added;
    addBtn.textContent = added ? "Přidáno" : "Přidat do sady";
    addBtn.setAttribute("aria-pressed", added ? "true" : "false");
    status.textContent = added
      ? "V sadě. Funguje i bez animace a obrázku."
      : "Odebráno ze sady.";
  });

  onFrame((dt) => {
    if (!animBox.checked) return;
    ang += dt * 2.4;
    pip.style.transform = `rotate(${ang}rad) translateX(11px)`;
  });
  apply();
}

function initProgressive() {
  const section = document.getElementById("progressive-disclosure");
  const extra = document.getElementById("pd-extra");
  const toggle = document.getElementById("pd-toggle");
  const summary = document.getElementById("pd-summary");
  const vol = document.getElementById("pd-vol");
  const volOut = document.getElementById("pd-vol-out");
  const hit = document.getElementById("pd-hit");
  const hitOut = document.getElementById("pd-hit-out");
  let progressive = true;
  let open = false;

  function describe() {
    const bits = [`hlasitost ${vol.value} %`];
    const advancedOpen = !progressive || open;
    if (advancedOpen) {
      bits.push(`hitstop ${hit.value}`);
      if (document.getElementById("pd-flash").checked) bits.push("impact frame");
      if (document.getElementById("pd-motion").checked) bits.push("méně pohybu");
    }
    const tail = progressive
      ? open
        ? "Podrobnosti jsou otevřené."
        : "Podrobnosti jsou schované."
      : "Všechny volby jsou venku najednou.";
    summary.textContent = `Teď: ${bits.join(", ")}. ${tail}`;
  }

  function render() {
    const show = !progressive || open;
    extra.hidden = !show;
    toggle.hidden = !progressive;
    toggle.setAttribute("aria-expanded", show ? "true" : "false");
    toggle.textContent = open ? "Skrýt podrobnosti" : "Zobrazit podrobnosti";
    describe();
  }

  toggle.addEventListener("click", () => {
    open = !open;
    render();
  });
  vol.addEventListener("input", () => {
    volOut.textContent = vol.value;
    describe();
  });
  hit.addEventListener("input", () => {
    hitOut.textContent = hit.value;
    describe();
  });
  extra.addEventListener("change", describe);
  bindSwitch(document.getElementById("pd-switch"), (value) => {
    progressive = value === "on";
    open = !progressive;
    setCompare(section, value);
    render();
  });
  render();
}

function initScent() {
  const section = document.getElementById("information-scent");
  const list = document.getElementById("scent-list");
  const result = document.getElementById("scent-result");
  const items = [
    {
      id: "coyote",
      title: "Coyote time v plošinovkách",
      blurb: "Proč skok těsně za hranou pořád projde.",
      url: "hriste.lab/coyote",
      ok: true,
    },
    {
      id: "hit",
      title: "Hitstop a váha úderu",
      blurb: "Pár snímků zmrazení ve chvíli zásahu.",
      url: "hriste.lab/hitstop",
      ok: false,
    },
    {
      id: "price",
      title: "Ceník sady",
      blurb: "Kolik stojí widgety, když je chceš všechny.",
      url: "hriste.lab/cenik",
      ok: false,
    },
  ];
  const bare = [
    { id: "coyote", title: "Klikni sem", ok: true },
    { id: "hit", title: "Více", ok: false },
    { id: "price", title: "Otevřít", ok: false },
  ];
  let rich = true;
  let tries = 0;

  function render() {
    list.replaceChildren();
    const source = rich ? items : bare;
    source.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scent-link";
      btn.dataset.id = item.id;
      const title = document.createElement("strong");
      title.textContent = item.title;
      btn.appendChild(title);
      if (rich) {
        const blurb = document.createElement("em");
        blurb.textContent = item.blurb;
        const url = document.createElement("span");
        url.className = "url";
        url.textContent = item.url;
        btn.append(blurb, url);
      }
      btn.addEventListener("click", () => openItem(item));
      list.appendChild(btn);
    });
  }

  function openItem(item) {
    tries += 1;
    const attempt = ` Pokus ${tries}.`;
    if (item.ok) {
      result.textContent = rich
        ? "Správně. Název a úryvek vedly k coyote time." + attempt
        : "Trefil jsi to naslepo. Bez náznaku to byl odhad." + attempt;
      return;
    }
    result.textContent = rich
      ? "Tohle je jiný text. Náznak tě varoval předem." + attempt
      : "Špatný odhad. Bez náznaku jsou odkazy k nerozeznání." + attempt;
  }

  bindSwitch(document.getElementById("scent-switch"), (value) => {
    rich = value === "on";
    tries = 0;
    setCompare(section, value);
    result.textContent = rich
      ? "Ještě jsi nic neotevřel."
      : "Náznak je pryč. Zbývají tři holé odkazy.";
    render();
  });
  render();
}

initCoyote();
initHitstop();
initImpact();
initLatency();
initOptimistic();
initGraceful();
initProgressive();
initScent();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.032, (now - last) / 1000);
  last = now;
  for (const fn of jobs) fn(dt, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
