import { z } from 'zod';
import { LAYOUTS } from './design.js';
import { THEMES } from './themes.js';

// What the AI describes. It is data only: nothing in it is run as code.
export const FORMATS = { vertical: [1080, 1920], portrait: [1080, 1350], square: [1080, 1080], landscape: [1920, 1080] };

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1a2b3c');
export const look = z.object({ theme: z.enum(Object.keys(THEMES)), background: color, text: color, accent: color, handle: z.string().max(32), series: z.string().max(28) }).partial();

// One frame's content. The layout decides where everything goes.
const frame = {
  layout: z.enum(LAYOUTS).optional().describe('omit to auto-pick'),
  kicker: z.string().max(60).optional().describe('small label above headline'),
  headline: z.string().max(220).optional().describe('under 9 words; *asterisk* 1-2 key words'),
  body: z.string().max(280).optional().describe('1-2 sentences'),
  items: z.array(z.string().max(110)).max(6).optional().describe('list; chat: theirs first; terminal: "$ " lines type; swap: [was, now]'),
  number: z.string().max(8).optional().describe('number layout, e.g. "73%"'),
  attribution: z.string().max(60).optional().describe('quote author, or handle on end card'),
  flood: z.boolean().default(false).describe('accent-colour fill, once per piece'),
  media_id: z.string().optional().describe('their upload'),
  fit: z.enum(['fill', 'fit']).default('fill').describe('fit = show all over blur (screen recordings)'),
  focus_x: z.number().min(0).max(1).default(0.5).describe('crop centre 0-1'),
  focus_y: z.number().min(0).max(1).default(0.45),
  bleed: z.boolean().default(false).describe('photo fills frame, text on it'),
};

const scene = z.object({
  ...frame,
  seconds: z.number().min(1).max(60).optional().describe('card/photo length; default = reading time'),
  say: z.string().max(220).optional().describe('timed captions; [word|sound] fixes pronunciation'),
  flash: z.boolean().default(false),
  area: z.array(z.number().min(0).max(1)).length(4).optional().describe('screen: part shown [x,y,w,h] 0-1'),
  tap: z.array(z.number().min(0).max(1)).length(2).optional().describe('screen: spot to zoom to [x,y]'),
  start: z.number().min(0).optional().describe('cut source from, s'),
  end: z.number().positive().optional().describe('cut source to, s'),
  speed: z.number().min(0.5).max(2).default(1).describe('0.5-2'),
  mute: z.boolean().default(false),
  remove_silences: z.boolean().default(false).describe('jump-cut the pauses'),
  motion: z.enum(['zoom_in', 'zoom_out', 'none']).default('zoom_in').describe('camera movement'),
  title_seconds: z.number().min(1).max(30).optional().describe('title length'),
});

export const videoSpec = z.object({
  format: z.enum(Object.keys(FORMATS)).default('vertical'),
  scenes: z.array(scene).min(1).max(20),
  transition: z.enum(['cut', 'fade', 'slide']).default('cut'),
  sound_effects: z.boolean().default(true),
  voice: z.string().max(24).optional().describe('reads each "say" aloud: "auto" or a voice id'),
  captions: z
    .union([z.literal('auto'), z.array(z.object({ from: z.number().min(0), to: z.number().positive(), text: z.string().max(200) })).max(200)])
    .optional()
    .describe('"auto" transcribes, or lines timed on output'),
  music: z
    .object({
      style: z.enum(['calm', 'focus', 'upbeat', 'tense']).describe('original, free to publish'),
      media_id: z.string().describe('their own audio instead'),
      rights_confirmed: z.boolean().describe('true only after they confirm they may publish that audio'),
      volume: z.number().min(0).max(1),
    })
    .partial()
    .optional(),
  voiceover_media_id: z.string().optional().describe('their voice audio'),
  look: look.optional(),
  name: z.string().max(40).optional(),
});

export const imageSpec = z.object({
  format: z.enum(Object.keys(FORMATS)).default('portrait'),
  slides: z.array(z.object(frame)).min(1).max(10),
  look: look.optional(),
  name: z.string().max(40).optional(),
});

// What make_media advertises: one tool for both, so the frame fields are sent once.
export const mediaSpec = z.object({
  kind: z.enum(['video', 'images']),
  ...videoSpec.shape,
  format: videoSpec.shape.format.describe('default: video vertical, images portrait'),
  scenes: z.array(scene).describe('video: up to 20, in order. images: one slide each, up to 10'),
});
