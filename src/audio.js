let ctx;

function context() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  return ctx;
}

export async function unlockAudio() {
  const audio = context();
  if (audio?.state === "suspended") {
    await audio.resume();
  }
}

function beep(freq, duration, type = "sine", gain = 0.05) {
  const audio = context();
  if (!audio) return;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain, audio.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration);
  osc.connect(amp);
  amp.connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + duration);
}

export function playGo() {
  beep(880, 0.12, "triangle", 0.06);
}

export function playHit() {
  beep(1240, 0.08, "sine", 0.05);
  beep(1860, 0.1, "triangle", 0.03);
}

export function playMiss() {
  beep(140, 0.22, "sawtooth", 0.04);
}

export function playTick() {
  beep(520, 0.06, "square", 0.03);
}
