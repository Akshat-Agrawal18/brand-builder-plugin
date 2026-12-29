// Background music made from scratch by this code, so there is nothing to license:
// a short chord loop with soft synthesised drums.
const RATE = 44100;
const STYLES = {
  calm: { bpm: 72, kick: false, hat: false, pluck: true },
  focus: { bpm: 86, kick: true, hat: true, pluck: true, soft: true },
  upbeat: { bpm: 116, kick: true, hat: true, pluck: false },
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
  CHORDS.forEach((chord, index) => {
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
  out.forEach((v, i) => wav.writeInt16LE(Math.round((v / peak) * 0.8 * 32767), 44 + i * 2));
  return wav;
}
