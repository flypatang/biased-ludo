// All sounds are synthesised, so there are no audio files to download.

/** One note. `to` slides the pitch; `at` and `length` are in seconds. */
function tone(ctx, out, at, { from, to = from, length = 0.15, type = 'sine', volume = 0.3 }) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length);
}

/** A burst of filtered noise: clicks, thuds and whooshes. */
function noise(ctx, out, at, { length = 0.05, pitch = 2000, volume = 0.5 }) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(out);
  source.start(at);
}

const melody = (ctx, out, t, notes, gap, options) =>
  notes.forEach((from, i) => tone(ctx, out, t + i * gap, { from, ...options }));

export const SOUNDS = {
  roll: (c, o, t) => { for (let i = 0; i < 6; i++) noise(c, o, t + i * 0.075, { pitch: 1500 + Math.random() * 2000, volume: 1.2 }); },
  step: (c, o, t) => tone(c, o, t, { from: 620, to: 820, length: 0.07, type: 'triangle', volume: 0.25 }),
  stuck: (c, o, t) => melody(c, o, t, [220, 175], 0.13, { type: 'triangle' }),
  capture: (c, o, t) => { noise(c, o, t, { length: 0.12, pitch: 500, volume: 1.5 }); tone(c, o, t + 0.05, { from: 900, to: 120, length: 0.5, type: 'triangle' }); },
  home: (c, o, t) => melody(c, o, t, [523, 659, 784, 1047], 0.09, { length: 0.3 }),
  // An angelic choir, more or less.
  blessed: (c, o, t) => [523, 659, 784, 1047].forEach((from) => tone(c, o, t, { from, length: 1.1, volume: 0.12 })),
  seven: (c, o, t) => melody(c, o, t, [523, 587, 659, 698, 784, 880, 1175], 0.08, { length: 0.22, type: 'square', volume: 0.12 }),
  // Sad trombone.
  blank: (c, o, t) => [[311, 294], [294, 277], [277, 262], [262, 196]].forEach(([from, to], i) =>
    tone(c, o, t + i * 0.27, { from, to, length: i === 3 ? 0.6 : 0.25, type: 'sawtooth', volume: 0.15 })),
  // Slide whistle.
  banana: (c, o, t) => { tone(c, o, t, { from: 500, to: 1500, length: 0.25 }); tone(c, o, t + 0.25, { from: 1500, to: 200, length: 0.55 }); },
  helicopter: (c, o, t) => { for (let i = 0; i < 18; i++) noise(c, o, t + i * 0.075, { length: 0.06, pitch: 180, volume: 3 * Math.sin(((i + 1) / 19) * Math.PI) }); },
  // Three knocks of the gavel, then off to the yard.
  appeal: (c, o, t) => {
    for (let i = 0; i < 3; i++) noise(c, o, t + i * 0.2, { length: 0.1, pitch: 700, volume: 2 });
    tone(c, o, t + 0.9, { from: 700, to: 90, length: 0.6, type: 'triangle' });
  },
  // Rattle the handle, find it locked.
  locked: (c, o, t) => {
    for (let i = 0; i < 4; i++) noise(c, o, t + i * 0.09, { pitch: 3000, volume: 1 });
    tone(c, o, t + 0.45, { from: 110, length: 0.45, type: 'sawtooth', volume: 0.2 });
  },
  // Tape rewinding.
  extraTurn: (c, o, t) => { for (let i = 0; i < 7; i++) tone(c, o, t + i * 0.07, { from: 400 + i * 160, to: 900 + i * 160, length: 0.07, type: 'square', volume: 0.08 }); },
  threeSixes: (c, o, t) => melody(c, o, t, [140, 140], 0.25, { length: 0.22, type: 'sawtooth', volume: 0.2 }),
  win: (c, o, t) => {
    [[392, 0], [392, 0.15], [392, 0.3], [523, 0.45], [392, 0.75], [523, 0.9]].forEach(([from, at], i) =>
      tone(c, o, t + at, { from, length: i === 5 ? 1.2 : 0.2, type: 'square', volume: 0.12 }));
    [659, 784, 1047].forEach((from) => tone(c, o, t + 0.9, { from, length: 1.2, type: 'triangle', volume: 0.15 }));
  },
};

let ctx = null;
let out = null;
let muted = false;

export function setMuted(value) {
  muted = value;
  if (muted) ctx?.suspend();
}

/** Browsers only allow sound after a tap, so call this from tap handlers. */
export function unlock() {
  if (muted) return;
  if (!ctx) {
    const Context = globalThis.AudioContext;
    if (!Context) return;
    ctx = new Context();
    out = ctx.createDynamicsCompressor(); // keeps overlapping sounds from clipping
    out.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

export function play(name) {
  // If the context isn't running, skip: queued sounds would all fire at once later.
  if (muted || ctx?.state !== 'running') return;
  SOUNDS[name](ctx, out, ctx.currentTime + 0.01);
}
