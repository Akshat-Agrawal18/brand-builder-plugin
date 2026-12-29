// A few finished palettes and type pairings. Restraint is the point: one ink, one accent, one display face.
export const THEMES = {
  paper: { background: '#F1ECE2', ink: '#17140F', accent: '#C2400F', muted: '#6B645A', display: 'serif', grain: 5 },
  ink: { background: '#11110F', ink: '#EDE9DF', accent: '#C9EC52', muted: '#98958B', display: 'serif', grain: 3 },
  signal: { background: '#F4F3EF', ink: '#0C0C0E', accent: '#2338E0', muted: '#60606A', display: 'grotesk', grain: 0 },
  forest: { background: '#14291F', ink: '#EEE7D2', accent: '#EBA23C', muted: '#A3AE9F', display: 'serif', grain: 4 },
};

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (a, b, share) => {
  const [x, y] = [channels(a), channels(b)];
  return `#${x.map((c, i) => Math.round((c * (1 - share) + y[i] * share) * 255).toString(16).padStart(2, '0')).join('')}`;
};

// A theme with the person's own brand colours laid over it. Unreadable choices are corrected and reported.
export function palette(name = 'paper', look = {}) {
  const theme = { ...(THEMES[name] || THEMES.paper) };
  const notes = [];
  if (look.background) theme.background = look.background;
  if (look.text) theme.ink = look.text;
  if (look.accent) theme.accent = look.accent;
  if (contrast(theme.ink, theme.background) < 4.5) {
    const readable = contrast('#111111', theme.background) > contrast('#F5F3EE', theme.background) ? '#111111' : '#F5F3EE';
    if (look.text) notes.push(`The text colour ${look.text} is hard to read on ${theme.background}, so ${readable} was used.`);
    theme.ink = readable;
  }
  if (look.background || look.text) theme.muted = mix(theme.ink, theme.background, 0.32);
  if (contrast(theme.accent, theme.background) < 2.6) {
    if (look.accent) notes.push(`The accent colour ${look.accent} disappears on ${theme.background}, so it was strengthened.`);
    let step = 0.15;
    const original = theme.accent;
    while (contrast(theme.accent, theme.background) < 2.6 && step <= 1) {
      theme.accent = mix(original, theme.ink, step);
      step += 0.15;
    }
  }
  theme.notes = notes;
  return theme;
}

// The whole frame in the accent colour, for the one beat that should land hardest.
export function flood(theme) {
  const background = theme.accent;
  const ink = contrast('#11110F', background) >= contrast('#F6F4EF', background) ? '#11110F' : '#F6F4EF';
  return { ...theme, background, ink, accent: ink, muted: mix(ink, background, 0.18) };
}
