(() => {
  const LAYERS = [
    {
      id: "ambience",
      name: "Ambience",
      hint: "Wind and sea-like noise, looped and filtered.",
    },
    {
      id: "effects",
      name: "Effects",
      hint: "Short engine or whoosh bursts on a timer.",
    },
    {
      id: "music",
      name: "Music",
      hint: "Simple synthesized pad with a slow pulse.",
    },
    {
      id: "speech",
      name: "Speech-like",
      hint: "Formant-ish beeps. Not a real voice clone.",
    },
  ];

  const PRESETS = {
    island: { ambience: 0.84, effects: 0.3, music: 0.56, speech: 0.22 },
    f16: { ambience: 0.36, effects: 0.92, music: 0.46, speech: 0.58 },
  };

  const PRESET_LABEL = {
    island: "Tropical island",
    f16: "F-16 flythrough",
  };

  const state = {
    playing: false,
    preset: "island",
    layers: {
      ambience: { level: PRESETS.island.ambience, mute: false, solo: false },
      effects: { level: PRESETS.island.effects, mute: false, solo: false },
      music: { level: PRESETS.island.music, mute: false, solo: false },
      speech: { level: PRESETS.island.speech, mute: false, solo: false },
    },
  };

  const desk = document.getElementById("desk");
  const meterGrid = document.getElementById("meter-grid");
  const playBtn = document.getElementById("btn-play");
  const stopBtn = document.getElementById("btn-stop");
  const statusEl = document.getElementById("play-status");
  const waveCanvas = document.getElementById("wave");
  const waveCtx = waveCanvas.getContext("2d");

  let audioCtx = null;
  let graph = null;
  let rafId = 0;
  let effectTimer = 0;
  let speechTimer = 0;
  const meterFills = {};
  const meterReads = {};

  function anySolo() {
    return LAYERS.some((layer) => state.layers[layer.id].solo);
  }

  function audibleGain(id) {
    const layer = state.layers[id];
    if (layer.mute) return 0;
    if (anySolo() && !layer.solo) return 0;
    return layer.level;
  }

  function layerIsSounding(id) {
    return state.playing && audibleGain(id) > 0.001;
  }

  function makeNoiseBuffer(ctx, seconds, brown) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.4;
      } else {
        data[i] = white;
      }
    }
    return buffer;
  }

  function startAmbience(ctx, dest) {
    const sea = ctx.createBufferSource();
    sea.buffer = makeNoiseBuffer(ctx, 2.4, true);
    sea.loop = true;

    const wind = ctx.createBufferSource();
    wind.buffer = makeNoiseBuffer(ctx, 1.8, false);
    wind.loop = true;

    const seaFilter = ctx.createBiquadFilter();
    seaFilter.type = "lowpass";
    seaFilter.frequency.value = 420;
    seaFilter.Q.value = 0.7;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 1400;
    windFilter.Q.value = 0.55;

    const seaGain = ctx.createGain();
    seaGain.gain.value = 0.55;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.18;

    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(seaFilter.frequency);

    sea.connect(seaFilter);
    seaFilter.connect(seaGain);
    seaGain.connect(dest);

    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(dest);

    sea.start();
    wind.start();
    lfo.start();

    return [sea, wind, lfo];
  }

  function fireWhoosh(ctx, dest) {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(ctx, 0.7, false);

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.18);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.62);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.7, now + 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.64);

    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(now);
    src.stop(now + 0.68);
  }

  function fireEngine(ctx, dest) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(78, now);
    osc.frequency.exponentialRampToValueAtTime(146, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.7);

    const noise = ctx.createBufferSource();
    noise.buffer = makeNoiseBuffer(ctx, 0.75, false);

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 900;
    noiseFilter.Q.value = 0.8;

    const mix = ctx.createGain();
    mix.gain.value = 1;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.28, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.22;

    osc.connect(mix);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(mix);
    mix.connect(env);
    env.connect(dest);

    osc.start(now);
    noise.start(now);
    osc.stop(now + 0.74);
    noise.stop(now + 0.74);
  }

  function startMusic(ctx, dest) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 980;
    filter.Q.value = 0.6;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.11;

    const pulse = ctx.createGain();
    pulse.gain.value = 0.7;

    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.18;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.22;
    lfo.connect(lfoDepth);
    lfoDepth.connect(pulse.gain);

    const chord = [196.0, 246.94, 293.66, 392.0];
    const oscs = chord.map((freq, index) => {
      const osc = ctx.createOscillator();
      osc.type = index === 3 ? "triangle" : "sine";
      osc.frequency.value = freq;
      osc.detune.value = index % 2 === 0 ? -6 : 7;
      const g = ctx.createGain();
      g.gain.value = index === 3 ? 0.35 : 0.7;
      osc.connect(g);
      g.connect(filter);
      osc.start();
      return osc;
    });

    filter.connect(padGain);
    padGain.connect(pulse);
    pulse.connect(dest);
    lfo.start();

    return [...oscs, lfo];
  }

  function fireSyllable(ctx, dest) {
    const now = ctx.currentTime;
    const vowels = [
      [730, 1090],
      [270, 2290],
      [530, 1840],
      [570, 840],
    ];
    const pair = vowels[Math.floor(Math.random() * vowels.length)];

    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(118 + Math.random() * 36, now);
    osc.frequency.linearRampToValueAtTime(104 + Math.random() * 20, now + 0.2);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.22, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    pair.forEach((freq, i) => {
      const formant = ctx.createBiquadFilter();
      formant.type = "bandpass";
      formant.frequency.value = freq;
      formant.Q.value = i === 0 ? 7 : 9;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 1 : 0.55;
      osc.connect(formant);
      formant.connect(g);
      g.connect(env);
    });

    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  function scheduleEffects() {
    if (!graph || !state.playing) return;
    if (Math.random() > 0.45) fireWhoosh(audioCtx, graph.inputs.effects);
    else fireEngine(audioCtx, graph.inputs.effects);
    effectTimer = window.setTimeout(scheduleEffects, 900 + Math.random() * 900);
  }

  function scheduleSpeech() {
    if (!graph || !state.playing) return;
    fireSyllable(audioCtx, graph.inputs.speech);
    if (Math.random() > 0.55) {
      window.setTimeout(() => {
        if (graph && state.playing) fireSyllable(audioCtx, graph.inputs.speech);
      }, 180);
    }
    speechTimer = window.setTimeout(scheduleSpeech, 700 + Math.random() * 700);
  }

  function buildGraph(ctx) {
    const master = ctx.createGain();
    master.gain.value = 0.85;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 12;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.18;

    const masterAnalyser = ctx.createAnalyser();
    masterAnalyser.fftSize = 1024;

    master.connect(compressor);
    compressor.connect(masterAnalyser);
    masterAnalyser.connect(ctx.destination);

    const inputs = {};
    const gains = {};
    const analysers = {};
    const sources = [];

    LAYERS.forEach((layer) => {
      const input = ctx.createGain();
      input.gain.value = 1;
      const gain = ctx.createGain();
      gain.gain.value = audibleGain(layer.id);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      input.connect(gain);
      gain.connect(analyser);
      analyser.connect(master);
      inputs[layer.id] = input;
      gains[layer.id] = gain;
      analysers[layer.id] = analyser;
    });

    sources.push(...startAmbience(ctx, inputs.ambience));
    sources.push(...startMusic(ctx, inputs.music));

    return { master, inputs, gains, analysers, masterAnalyser, sources };
  }

  function applyMix() {
    LAYERS.forEach((layer) => {
      const cfg = state.layers[layer.id];
      const channel = desk.querySelector(`[data-layer="${layer.id}"]`);
      const slider = channel.querySelector("input[type='range']");
      const output = channel.querySelector("output");
      const muteBtn = channel.querySelector("[data-action='mute']");
      const soloBtn = channel.querySelector("[data-action='solo']");
      slider.value = String(Math.round(cfg.level * 100));
      output.textContent = `${Math.round(cfg.level * 100)}%`;
      muteBtn.setAttribute("aria-pressed", cfg.mute ? "true" : "false");
      soloBtn.setAttribute("aria-pressed", cfg.solo ? "true" : "false");
      channel.classList.toggle("is-silent", !layerIsSounding(layer.id) && state.playing);
      if (graph) {
        graph.gains[layer.id].gain.setTargetAtTime(
          audibleGain(layer.id),
          audioCtx.currentTime,
          0.03
        );
      }
    });
  }

  function rmsFromAnalyser(analyser) {
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i += 1) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / data.length);
  }

  function drawWave() {
    const width = waveCanvas.width;
    const height = waveCanvas.height;
    waveCtx.fillStyle = "#0a100e";
    waveCtx.fillRect(0, 0, width, height);
    waveCtx.strokeStyle = "#24332c";
    waveCtx.beginPath();
    waveCtx.moveTo(0, height / 2);
    waveCtx.lineTo(width, height / 2);
    waveCtx.stroke();

    if (!graph || !state.playing) return;

    const data = new Uint8Array(graph.masterAnalyser.fftSize);
    graph.masterAnalyser.getByteTimeDomainData(data);
    waveCtx.strokeStyle = "#7dcea0";
    waveCtx.lineWidth = 1.6;
    waveCtx.beginPath();
    for (let i = 0; i < data.length; i += 1) {
      const x = (i / (data.length - 1)) * width;
      const y = (data[i] / 255) * height;
      if (i === 0) waveCtx.moveTo(x, y);
      else waveCtx.lineTo(x, y);
    }
    waveCtx.stroke();
  }

  function tickMeters() {
    LAYERS.forEach((layer) => {
      let value = 0;
      if (graph && state.playing) {
        value = Math.min(1, rmsFromAnalyser(graph.analysers[layer.id]) * 3.4);
      }
      meterFills[layer.id].style.width = `${Math.round(value * 100)}%`;
      meterReads[layer.id].textContent = state.playing
        ? `${Math.round(value * 100)}`
        : "0";
    });
    drawWave();
    rafId = window.requestAnimationFrame(tickMeters);
  }

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function updateTransport() {
    playBtn.setAttribute("aria-pressed", state.playing ? "true" : "false");
    playBtn.textContent = state.playing ? "Playing" : "Play mix";
    stopBtn.disabled = !state.playing;
  }

  async function playMix() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) {
      setStatus("This browser has no Web Audio API.");
      return;
    }
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    if (state.playing) return;

    graph = buildGraph(audioCtx);
    state.playing = true;
    applyMix();
    updateTransport();
    setStatus(`Playing ${PRESET_LABEL[state.preset]} mix. Local synthesis only.`);
    scheduleEffects();
    scheduleSpeech();
    fireWhoosh(audioCtx, graph.inputs.effects);
    fireSyllable(audioCtx, graph.inputs.speech);
  }

  function stopMix() {
    window.clearTimeout(effectTimer);
    window.clearTimeout(speechTimer);
    effectTimer = 0;
    speechTimer = 0;
    if (graph) {
      graph.sources.forEach((node) => {
        try {
          node.stop();
        } catch (err) {
          /* already stopped */
        }
      });
      try {
        graph.master.disconnect();
      } catch (err) {
        /* already disconnected */
      }
      graph = null;
    }
    state.playing = false;
    applyMix();
    updateTransport();
    setStatus("Stopped. Press Play to start the mix again.");
  }

  function applyPreset(name) {
    const preset = PRESETS[name];
    if (!preset) return;
    state.preset = name;
    LAYERS.forEach((layer) => {
      state.layers[layer.id].level = preset[layer.id];
    });
    document.querySelectorAll(".preset").forEach((btn) => {
      const active = btn.dataset.preset === name;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    applyMix();
    if (state.playing) {
      setStatus(`Playing ${PRESET_LABEL[name]} mix. Preset changed layer balances only.`);
    } else {
      setStatus(`${PRESET_LABEL[name]} balances loaded. Press Play to hear the mix.`);
    }
  }

  function renderDesk() {
    LAYERS.forEach((layer) => {
      const meter = document.createElement("article");
      meter.className = "meter";
      meter.dataset.layer = layer.id;
      meter.innerHTML = `
        <div class="meter-label">
          <strong>${layer.name}</strong>
          <span>0</span>
        </div>
        <div class="meter-track"><div class="meter-fill"></div></div>
      `;
      meterGrid.appendChild(meter);
      meterFills[layer.id] = meter.querySelector(".meter-fill");
      meterReads[layer.id] = meter.querySelector(".meter-label span");

      const channel = document.createElement("article");
      channel.className = "channel";
      channel.dataset.layer = layer.id;
      channel.innerHTML = `
        <h2>${layer.name}</h2>
        <p class="layer-hint">${layer.hint}</p>
        <div class="level-row">
          <label for="level-${layer.id}">
            Level
            <output>${Math.round(state.layers[layer.id].level * 100)}%</output>
          </label>
          <input
            id="level-${layer.id}"
            type="range"
            min="0"
            max="100"
            value="${Math.round(state.layers[layer.id].level * 100)}"
          />
        </div>
        <div class="toggles">
          <button type="button" class="toggle" data-action="mute" aria-pressed="false">Mute</button>
          <button type="button" class="toggle" data-action="solo" aria-pressed="false">Solo</button>
        </div>
      `;
      desk.appendChild(channel);

      channel.querySelector("input[type='range']").addEventListener("input", (event) => {
        state.layers[layer.id].level = Number(event.target.value) / 100;
        applyMix();
      });
      channel.querySelector("[data-action='mute']").addEventListener("click", () => {
        state.layers[layer.id].mute = !state.layers[layer.id].mute;
        applyMix();
      });
      channel.querySelector("[data-action='solo']").addEventListener("click", () => {
        state.layers[layer.id].solo = !state.layers[layer.id].solo;
        applyMix();
      });
    });
  }

  playBtn.addEventListener("click", () => {
    playMix().catch(() => {
      setStatus("Could not start audio. Try Play again.");
    });
  });
  stopBtn.addEventListener("click", stopMix);

  document.querySelectorAll(".preset").forEach((btn) => {
    btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
  });

  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.target.closest("input, button, a")) return;
    event.preventDefault();
    if (state.playing) stopMix();
    else playMix().catch(() => {});
  });

  renderDesk();
  applyMix();
  tickMeters();
})();
