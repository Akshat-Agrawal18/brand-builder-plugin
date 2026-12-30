import bluesky from './bluesky.js';
import facebook from './facebook.js';
import instagram from './instagram.js';
import linkedin from './linkedin.js';
import reddit from './reddit.js';
import threads from './threads.js';
import tiktok from './tiktok.js';
import x from './x.js';
import youtube from './youtube.js';

export const platforms = [instagram, youtube, tiktok, facebook, threads, linkedin, x, bluesky, reddit];
export const platformById = Object.fromEntries(platforms.map((p) => [p.id, p]));
export const isConfigured = (platform, config) => platform.keys.every((key) => config.env[key]);

// Why using a platform costs money, or null when it is free. Setup offers only the free ones.
export const costOf = (platform) => platform.paid || null;
