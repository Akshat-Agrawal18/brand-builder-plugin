// Background music made from scratch by this code, so there is nothing to license:
// a short chord loop with soft synthesised drums.
const RATE = 44100;
const STYLES = {
  calm: { bpm: 72, kick: false, hat: false, pluck: true },
  focus: { bpm: 86, kick: true, hat: true, pluck: true, soft: true },
  upbeat: { bpm: 116, kick: true, hat: true, pluck: false },
  // Low minor chords for a trailer mood.
  tense: { bpm: 92, kick: true, hat: true, pluck: false, soft: true, chords: [[45, 48, 52], [45, 48, 52], [41, 45, 48], [43, 47, 50]] },
};
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

export function makeMusic(styleName) {
  const style = STYLES[styleName] || STYLES.calm;
  const beat = 60 / style.bpm;
  const bar = beat * 4;
  const out = new Float32Array(Math.round(bar * CHORDS.length * RATE));
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  // Notes that ring past the end wrap to the start, so the loop has no seam.
  const add = (at, length, wave) => {
    const start = Math.round(at * RATE);
    for (let i = 0; i < length * RATE; i++) out[(start + i) % out.length] += wave(i / RATE);
  };
  (style.chords || CHORDS).forEach((chord, index) => {
    const at = index * bar;
    for (const note of chord) {
      const f = hz(note);
      add(at, bar + 0.4, (t) => {
        const envelope = Math.min(1, t / 0.5) * Math.min(1, Math.max(0, (bar + 0.4 - t) / 0.6));
        return envelope * 0.07 * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * f * 1.004 * t * 2));
      });
    }
    for (let b = 0; b < 4; b++) {
      const bass = hz(chord[0] - 24);
      if (b % 2 === 0 || styleName === 'upbeat') add(at + b * beat, beat * 0.9, (t) => 0.2 * Math.exp(-3 * t) * Math.min(1, t * 80) * Math.sin(2 * Math.PI * bass * t));
      if (style.kick && (styleName === 'upbeat' || b % 2 === 0)) add(at + b * beat, 0.28, (t) => (style.soft ? 0.3 : 0.5) * Math.exp(-14 * t) * Math.sin(2 * Math.PI * (45 * t + (80 / 30) * (1 - Math.exp(-30 * t)))));
      if (style.hat) {
        let last = 0;
        add(at + (b + 0.5) * beat, 0.07, (t) => { const n = noise(); const high = n - last; last = n; return (style.soft ? 0.04 : 0.08) * Math.exp(-60 * t) * high; });
      }
      if (style.pluck) {
        const f = hz(chord[(b + index) % 3] + 12);
        add(at + b * beat + beat / 2, beat * 1.5, (t) => 0.08 * Math.exp(-4.5 * t) * Math.min(1, t * 200) * Math.sin(2 * Math.PI * f * t));
      }
    }
  });
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  return toWav(out, 0.8 / peak);
}

function toWav(out, gain) {
  const wav = Buffer.alloc(44 + out.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + out.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(out.length * 2, 40);
  out.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * gain)) * 32767), 44 + i * 2));
  return wav;
}

// Short sounds made from scratch, each placed at its moment in a track as long as the video.
const EFFECTS = {
  // Air moving past: noise whose brightness rises and falls.
  whoosh: () => {
    let low = 0;
    return [0.42, (t, noise) => { const s = Math.sin((Math.PI * t) / 0.42); low += (noise - low) * (0.02 + 0.22 * s * s); return 0.55 * s * s * low; }];
  },
  pop: () => [0.11, (t) => 0.3 * Math.exp(-34 * t) * Math.min(1, t * 600) * Math.sin(2 * Math.PI * (480 * t + 2400 * t * t))],
  key: () => {
    let last = 0;
    return [0.022, (t, noise) => { const high = noise - last; last = noise; return 0.09 * Math.exp(-260 * t) * high; }];
  },
  hit: () => [0.5, (t, noise) => 0.55 * Math.exp(-10 * t) * Math.sin(2 * Math.PI * (52 * t + 3 * (1 - Math.exp(-28 * t)))) + 0.1 * Math.exp(-90 * t) * noise],
  tap: () => [0.07, (t) => 0.3 * Math.exp(-70 * t) * Math.sin(2 * Math.PI * 950 * t)],
  ding: () => [0.7, (t) => 0.16 * Math.exp(-6 * t) * Math.min(1, t * 300) * (Math.sin(2 * Math.PI * 1318.5 * t) + 0.5 * Math.sin(2 * Math.PI * 1975.5 * t))],
};

export function makeEffects(events, seconds) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  let seed = 11;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const { kind, at } of events) {
    const [length, wave] = EFFECTS[kind]();
    const start = Math.round(at * RATE);
    for (let i = 0; i < length * RATE && start + i < out.length; i++) if (start + i >= 0) out[start + i] += wave(i / RATE, noise());
  }
  return toWav(out, 1);
}
