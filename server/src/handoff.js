import fs from 'node:fs';
import path from 'node:path';
import { platformById } from './platforms/index.js';
import { jpegsToPdf } from './pdf.js';
import { collaboratorsOf, isDocument, isTrial } from './rules.js';

// Posts that go out by hand are also written to one file per platform: the text with a Copy
// button and the pictures or videos beside it. Open the file in any browser, copy, post.

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const handoffDir = (config) => path.join(config.dataDir, 'to-post');

// What the platform's own screen needs switched on, since nothing is sent for them.
export function steps(post) {
  const out = [];
  if (isDocument(post)) out.push(`Add the PDF as a document and give it the title "${post.options.title}".`);
  if (isTrial(post)) out.push('Turn on Trial before you share the reel.');
  if (collaboratorsOf(post).length) out.push(`Invite ${collaboratorsOf(post).map((name) => `@${name}`).join(', ')} as collaborators.`);
  if (post.options.syntheticMedia) out.push('Switch on the AI label.');
  if (post.options.format === 'story') out.push('Post it as a story.');
  return out;
}

const STYLE = `:root{color-scheme:light dark}body{font:16px/1.6 system-ui,sans-serif;max-width:600px;margin:0 auto;padding:24px 20px 64px}
article{border-top:1px solid #8886;padding:24px 0}h1{font-size:28px;margin:0 0 4px}h2{font-size:18px;margin:0 0 8px}
textarea,input{width:100%;box-sizing:border-box;font:inherit;padding:12px;border:1px solid #8886;border-radius:6px;background:transparent;color:inherit}
button{font:600 16px/1 system-ui,sans-serif;width:100%;min-height:48px;margin:8px 0 12px;border:0;border-radius:6px;background:#1b6ac9;color:#fff;cursor:pointer}
img,video{display:block;max-width:100%;max-height:320px;margin:8px 0}a{color:inherit;display:inline-block;padding:8px 0}small{opacity:.75}`;

const SCRIPT = `for (const t of document.querySelectorAll('time')) t.textContent = new Date(t.dateTime).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
for (const b of document.querySelectorAll('button[data-for]')) b.addEventListener('click', () => {
  const box = document.getElementById(b.dataset.for);
  const done = () => { b.textContent = 'Copied'; };
  const old = () => { box.select(); if (document.execCommand('copy')) done(); else b.textContent = 'Press Ctrl+C'; };
  if (navigator.clipboard) navigator.clipboard.writeText(box.value).then(done, old); else old();
});`;

const copyable = (id, value, label, rows) => `${rows ? `<textarea id="${id}" rows="${rows}" readonly aria-label="${label}">${esc(value)}</textarea>` : `<input id="${id}" readonly aria-label="${label}" value="${esc(value)}">`}<button type="button" data-for="${id}">Copy ${label}</button>`;

export function handoffPage(platform, entries) {
  const cards = entries.map(({ post, files }) => {
    const { title, subreddit, link } = post.options;
    const text = link && !post.text.includes(link) && platform.id !== 'reddit' ? `${post.text}\n\n${link}` : post.text;
    const rows = Math.min(16, Math.max(3, text.split('\n').reduce((n, line) => n + Math.ceil((line.length + 1) / 60), 0)));
    const shown = files.map(({ name, kind }) => {
      const src = `files/${encodeURIComponent(name)}`;
      const view = kind === 'video' ? `<video src="${src}" controls preload="metadata"></video>` : kind === 'image' ? `<img src="${src}" alt="">` : '';
      return `${view}<a href="${src}" download>Save ${esc(name)}</a><br>`;
    }).join('');
    return `<article>
<h2>${post.publishAt ? `<time datetime="${new Date(post.publishAt).toISOString()}">${new Date(post.publishAt).toISOString().slice(0, 16).replace('T', ' ')} UTC</time>` : 'Any time'}${subreddit ? ` · r/${esc(subreddit)}` : ''}</h2>
${title ? copyable(`title-${post.id}`, title, 'title') : ''}
${text ? copyable(`text-${post.id}`, text, 'text', rows) : ''}
${shown}
${steps(post).map((step) => `<p>${esc(step)}</p>`).join('')}
<a href="${esc(platform.compose(post, files))}" target="_blank" rel="noopener noreferrer">Open ${esc(platform.label)}</a>
</article>`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(platform.label)}: to post</title><style>${STYLE}</style></head><body>
<h1>${esc(platform.label)}: ${entries.length} to post</h1>
<small>Copy, open ${esc(platform.label)}, paste, add the files, press Post.</small>
${cards.join('\n')}
<script>${SCRIPT}</script></body></html>`;
}

// Rewrites the folder to match what is waiting now. Returns the files written.
export function writeHandoff({ config, store, media }, userId) {
  const dir = handoffDir(config);
  const filesDir = path.join(dir, 'files');
  const db = store.read();
  const ready = Object.values(db.posts)
    .filter((p) => p.userId === userId && p.status === 'ready')
    .sort((a, b) => (a.publishAt || a.createdAt) - (b.publishAt || b.createdAt));
  if (!ready.length && !fs.existsSync(dir)) return [];
  fs.mkdirSync(filesDir, { recursive: true, mode: 0o700 });

  const keep = new Set();
  const byPlatform = new Map();
  for (const post of ready) {
    const items = post.mediaIds.map((id) => db.media[id]).filter(Boolean);
    const files = [];
    if (isDocument(post)) {
      const name = `${post.id}.pdf`;
      fs.writeFileSync(path.join(filesDir, name), jpegsToPdf(items.map((m) => fs.readFileSync(media.filePath(m.id)))), { mode: 0o600 });
      files.push({ name, kind: 'document' });
    } else {
      items.forEach((m, i) => {
        const name = `${post.id}-${i + 1}${path.extname(m.name)}`;
        const to = path.join(filesDir, name);
        if (!fs.existsSync(to)) fs.copyFileSync(media.filePath(m.id), to);
        files.push({ name, kind: m.kind });
      });
    }
    for (const file of files) keep.add(file.name);
    byPlatform.set(post.platform, [...(byPlatform.get(post.platform) || []), { post, files }]);
  }

  for (const name of fs.readdirSync(filesDir)) if (!keep.has(name)) fs.rmSync(path.join(filesDir, name), { force: true });
  for (const name of fs.readdirSync(dir)) if (name.endsWith('.html') && !byPlatform.has(name.slice(0, -5))) fs.rmSync(path.join(dir, name), { force: true });
  return [...byPlatform].map(([id, entries]) => {
    const file = path.join(dir, `${id}.html`);
    fs.writeFileSync(file, handoffPage(platformById[id], entries), { mode: 0o600 });
    return file;
  });
}
