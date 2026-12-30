import { contentHash } from '../posts.js';
import { collaboratorsOf, isDocument, isTrial } from '../rules.js';
import { esc, steps } from '../handoff.js';


// The same quiet editorial look as the graphics: paper, ink, one accent, hairlines instead of boxes.
const CSS = `
@font-face{font-family:Display;src:url(/font/display.ttf) format('truetype');font-display:swap}
@font-face{font-family:Display;font-style:italic;src:url(/font/display-italic.ttf) format('truetype');font-display:swap}
:root{color-scheme:light dark;--bg:#f1ece2;--ink:#17140f;--soft:#635d53;--line:rgba(23,20,15,.16);--accent:#b73b0c;--warn:#8a5200}
@media(prefers-color-scheme:dark){:root{--bg:#11110f;--ink:#ede9df;--soft:#a19e94;--line:rgba(237,233,223,.16);--accent:#c9ec52;--warn:#e7b65c}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 ui-sans-serif,-apple-system,'Segoe UI',Inter,Roboto,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:600px;margin:0 auto;padding:28px 24px 72px}
header{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding-bottom:14px;border-bottom:1px solid var(--line);margin-bottom:44px}
.mark{font:italic 24px/1 Display,Georgia,serif;white-space:nowrap}.mark i{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--accent);margin-left:3px}
nav{display:flex;gap:4px;font-size:14px;margin:-10px -8px}nav a{padding:12px 8px;text-decoration:none;color:var(--soft)}nav a:hover{color:var(--ink)}
h1{font:400 clamp(40px,10vw,56px)/1 Display,Georgia,serif;letter-spacing:-.012em;margin:0 0 16px;text-wrap:balance}
h2{font:400 28px/1.15 Display,Georgia,serif;margin:44px 0 10px}
p{margin:8px 0;max-width:52ch}small,.soft{color:var(--soft);font-size:14px}a{color:inherit;text-underline-offset:3px}
.card{border:1px solid var(--line);border-radius:8px;padding:18px;margin:12px 0}.card>:first-child{margin-top:0}.card>:last-child{margin-bottom:0}
.group{font:600 13px/1.4 ui-sans-serif,-apple-system,'Segoe UI',sans-serif;color:var(--soft);margin:28px 0 8px}
.pick{display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:72px;border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin:8px 0;text-decoration:none}
a.pick:hover,summary.pick:hover{border-color:var(--ink)}summary.pick{cursor:pointer}
.pick b{display:block}.pick small{display:block;line-height:1.4}.pick em{flex:none;font-size:14px;font-weight:600;line-height:1;font-style:normal;border:1px solid var(--ink);border-radius:3px;padding:12px 14px}
.more[open]>summary em{visibility:hidden}
.pick.done{border-color:var(--accent)}.pick.done em{border:0;color:var(--accent);padding:0}
details form{padding:4px 2px 12px}
.good{border:1px solid var(--accent);border-radius:8px;padding:14px 16px;margin:16px 0}
.post:has(input[name$=_skip]:checked){opacity:.5}
.big.open{margin:16px 0 0}.pair{display:flex;gap:8px;margin-top:12px}.pair form{flex:1}
.file{display:block;position:relative;border:1px solid var(--ink);border-radius:3px;padding:15px 18px;font-weight:600;text-align:center;cursor:pointer}
.file input{position:absolute;inset:0;opacity:0;cursor:pointer}.file:focus-within{outline:2px solid var(--accent);outline-offset:3px}
.big,button{display:block;width:100%;border:1px solid var(--ink);border-radius:3px;padding:15px 18px;font-family:inherit;font-size:16px;font-weight:600;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer;background:var(--ink);color:var(--bg);transition:background-color .15s ease,border-color .15s ease,transform .1s ease}
.big:hover,button:hover{background:var(--accent);border-color:var(--accent)}.big:active,button:active{transform:scale(.99)}
button.quiet{background:transparent;color:var(--ink);border-color:var(--line);font-weight:500;font-size:14px;padding:10px;min-height:44px}button.danger{color:var(--warn);border-color:var(--warn)}button.danger:hover{background:transparent;color:var(--warn);border-color:var(--warn)}[aria-busy=true]{opacity:.6;pointer-events:none}button.quiet:hover{border-color:var(--ink);background:transparent}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px}summary{list-style:none}summary::-webkit-details-marker{display:none}
input[type=text],input[type=password],select{width:100%;padding:12px;border-radius:3px;border:1px solid var(--line);background:transparent;color:var(--ink);font:inherit;margin:4px 0 12px}
select option{background:var(--bg);color:var(--ink)}
label.row{display:flex;gap:12px;align-items:center;min-height:44px;margin:2px 0}input[type=checkbox],input[type=radio]{width:18px;height:18px;accent-color:var(--accent);flex:none}
.text{white-space:pre-wrap;overflow-wrap:anywhere}img,video{display:block;max-width:100%;max-height:360px;margin-top:12px}audio{width:100%;margin-top:12px}
.warn{color:var(--warn)}footer{margin-top:56px;padding-top:6px;border-top:1px solid var(--line);font-size:13px;color:var(--soft)}footer a{display:inline-block;padding:10px 2px}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}`;

export function layout(title, body, { nav = false } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style></head><body><main>
<header><span class="mark">Brand Builder<i></i></span>${nav ? '<nav><a href="/connect">Accounts</a><a href="/approve">Posts</a><a href="/settings">Settings</a></nav>' : ''}</header>
${body}
<footer><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/data-deletion">Delete my data</a></footer>
</main><script src="/app.js"></script></body></html>`;
}

const hidden = (name, value) => `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;

// Two short groups are quicker to scan than one list of eight.
const GROUPS = [['Photos and video', ['instagram', 'youtube', 'tiktok', 'facebook']], ['Text', ['threads', 'x', 'bluesky']]];

export function connectPage({ platforms, user, configured, costOf = () => null, csrf, flowId, flow, notice, added, showUnavailable }) {
  const accounts = user?.accounts || {};
  const connected = Object.keys(accounts).length;
  // Free ones first; anything that costs money stays folded away until asked for.
  const costly = (p) => Boolean(costOf(p)) && !accounts[p.id];
  const missing = (cost) => platforms.filter((p) => !configured(p) && Boolean(costOf(p)) === cost).map((p) => p.label).join(', ');
  const words = (p, under) => `<span><b>${esc(p.label)}</b><small class="soft">${esc(under)}</small></span>`;
  const row = (p) => {
    const account = accounts[p.id];
    const note = costly(p) ? costOf(p) : p.needs;
    const verb = account ? 'Reconnect' : 'Connect';
    let control;
    if (account && !account.broken) control = `<div class="pick done"><span><b class="on">${esc(p.label)}</b><small class="soft">${esc(account.name)}</small></span><em>✓ Connected</em></div>`;
    else if (p.form) {
      const { help, steps: how, fields } = p.form;
      control = `<details><summary class="pick" aria-label="${verb} ${esc(p.label)}">${words(p, note)}<em>${verb}</em></summary>
<form method="post" action="/connect/${p.id}">${hidden('csrf', csrf)}${hidden('flow', flowId || '')}
<p><a href="${esc(help)}" target="_blank" rel="noopener noreferrer">${esc(how[0])}</a></p>
<p>${esc(how[1])}</p>
${fields.map((f) => `<input type="${f.type}" name="${f.name}" placeholder="${esc(f.placeholder)}" aria-label="${esc(f.label)}" autocomplete="${f.autocomplete}" autocapitalize="none" required>`).join('\n')}
<button data-busy="Connecting…">${verb} ${esc(p.label)}</button></form></details>`;
    } else control = `<a class="pick" href="/connect/${p.id}/start${flowId ? `?flow=${esc(flowId)}` : ''}" aria-label="${verb} ${esc(p.label)}" data-busy="Opening…">${words(p, account ? 'The sign-in ran out.' : note)}<em>${verb}</em></a>`;
    if (account && p.id === 'facebook' && account.meta.pages?.length > 1) {
      control += `<form method="post" action="/connect/facebook/page">${hidden('csrf', csrf)}${hidden('flow', flowId || '')}<label>Which Page?<select name="page">${account.meta.pages.map((page) => `<option value="${esc(page.id)}"${page.id === account.id ? ' selected' : ''}>${esc(page.name)}</option>`).join('')}</select></label><button class="quiet">Use this Page</button></form>`;
    }
    return control;
  };
  const groups = GROUPS.map(([title, ids]) => {
    const rows = platforms.filter((p) => ids.includes(p.id) && configured(p) && !costly(p)).map(row);
    return rows.length ? `<h2 class="group">${title}</h2>${rows.join('')}` : '';
  }).join('');
  const extras = platforms.filter((p) => !p.manual && configured(p) && costly(p));
  const paid = extras.length
    ? `<details class="more"><summary class="pick"><span><b>Paid options</b><small class="soft">${esc(extras.map((p) => p.label).join(', '))}</small></span><em>Show</em></summary>
<p class="soft">These usually cost money. You do not need them to start.</p>${extras.map(row).join('')}</details>`
    : '';
  const done = flow
    ? connected
      ? `<form class="card" method="post" action="/connect/finish">${hidden('csrf', csrf)}${hidden('flow', flowId)}
<p>Let <strong>${esc(flow.clientName)}</strong> (${esc(new URL(flow.redirectUri).host)}) plan and queue posts for these accounts. Nothing is posted until you approve it on this site, unless you turn autopilot on.</p>
<button data-busy="Finishing…">Done</button></form>`
      : '<p class="soft">Connect one account and a Done button appears.</p>'
    : '';
  const upload = connected && !flow
    ? `<h2>Add photos, videos or sound</h2><label class="file">Choose files<input type="file" id="files" multiple accept="image/jpeg,image/png,image/gif,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/wav,audio/mp4,.m4a" data-csrf="${esc(csrf)}"></label><p class="soft" id="uploaded" role="status">Your AI app can then use them.</p>`
    : '';
  // What just happened, and what to do next, come first.
  const next = connected
    ? flow
      ? `<p class="soft">${added ? `✓ ${esc(added)} is connected.` : `${connected} connected.`} Press Done below, or add another.</p>`
      : `<p class="good" role="status">${added ? `✓ ${esc(added)} is connected.` : 'All set.'} Go back to your AI app and say <strong>"plan my week"</strong>.</p>`
    : '';
  return layout('Connect your accounts', `<h1>Connect your accounts</h1>
<p>Tap one, log in, done. Your main passwords are never typed here.</p>
${notice ? `<p class="warn" role="alert">${esc(notice)}</p>` : ''}
${next}
${groups || '<div class="card"><p>No free platform is set up on this server yet. The owner adds them once (see the owner setup guide).</p></div>'}
<p class="soft">Anything not connected, and LinkedIn and Reddit always, waits on the Posts page for you to copy and post.</p>
${showUnavailable && missing(false) ? `<p class="soft">Free, not set up yet: ${esc(missing(false))}.</p>` : ''}
${paid}
${showUnavailable && missing(true) ? `<p class="soft">Cost money, not set up: ${esc(missing(true))}.</p>` : ''}
${done}${upload}`, { nav: !flow });
}

function preview(m) {
  if (!m) return '';
  if (m.kind === 'audio') return `<audio src="/preview/${esc(m.id)}" controls></audio>`;
  return m.kind === 'video' ? `<video src="/preview/${esc(m.id)}" controls preload="metadata"></video>` : `<img src="/preview/${esc(m.id)}" alt="">`;
}

const when = (time) => (time ? `<time datetime="${new Date(time).toISOString()}">${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC</time>` : 'Right after you approve');

// The choices that change what happens when it goes out, in words, so approving covers them.
function choices(p) {
  const lines = [];
  if (isDocument(p)) lines.push(`Posts as one document to swipe through: “${p.options.title}”`);
  if (isTrial(p)) lines.push(p.options.format === 'trial_auto' ? 'Trial reel: non-followers see it first. If it does well, Instagram shows your followers too.' : 'Trial reel: only non-followers see it, unless you share it with followers in Instagram.');
  if (collaboratorsOf(p).length) lines.push(`Invites ${collaboratorsOf(p).map((name) => `@${name}`).join(', ')} to co-author it`);
  if (p.platform === 'instagram' && p.options.syntheticMedia) lines.push('Labelled as made with AI');
  return lines.map((line) => `<p class="soft">${esc(line)}</p>`).join('');
}

function youtubeFields(p, user) {
  const kids = p.options.madeForKids ?? user.settings.madeForKids;
  return `<p><strong>Title:</strong> ${esc(p.options.title)}</p>
<label>Who can watch<select name="p_${p.id}_privacy">${['public', 'unlisted', 'private'].map((v) => `<option${(p.options.privacy || 'public') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
<p>Is it made for kids?</p>
<label class="row"><input type="radio" name="p_${p.id}_madeForKids" value="no"${kids === false ? ' checked' : ''}> No</label>
<label class="row"><input type="radio" name="p_${p.id}_madeForKids" value="yes"${kids === true ? ' checked' : ''}> Yes</label>
<label class="row"><input type="checkbox" name="p_${p.id}_syntheticMedia"${p.options.syntheticMedia ? ' checked' : ''}> It shows realistic AI-made or altered scenes</label>`;
}

// TikTok's own rules: the person picks the audience (no default), switches start off.
function tiktokFields(p, creator) {
  if (!creator) return '<p class="warn">TikTok did not answer, so this one cannot be approved right now.</p>';
  const box = (name, label, disabled) => `<label class="row"><input type="checkbox" name="p_${p.id}_${name}"${disabled ? ' disabled' : ''}> ${label}</label>`;
  return `${p.options.brandedContent || p.options.yourBrand ? '<p class="warn">Your AI app marked this as promotional. Tick the matching box below.</p>' : ''}<p>Posting to <strong>${esc(creator.creator_nickname)}</strong></p>
<label>Who can watch<select name="p_${p.id}_privacy"><option value="">Choose…</option>${(creator.privacy_level_options || []).map((v) => `<option value="${esc(v)}">${esc(v.replaceAll('_', ' ').toLowerCase())}</option>`).join('')}</select></label>
${box('allowComment', 'Allow comments', creator.comment_disabled)}${box('allowDuet', 'Allow Duet', creator.duet_disabled)}${box('allowStitch', 'Allow Stitch', creator.stitch_disabled)}
${box('disclose', 'This promotes a brand, product or service')}${box('yourBrand', 'My own brand (labelled "Promotional content")')}${box('brandedContent', 'Paid partnership (labelled "Paid partnership"; cannot be private)')}
<p class="soft">By posting, you agree to TikTok's <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noopener noreferrer">Music Usage Confirmation</a>. Paid partnerships also follow TikTok's <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noopener noreferrer">Branded Content Policy</a>.</p>`;
}

// Nothing is sent for these: the card copies the text, opens the platform and waits for "I posted it".
function handCard(p, platform, media, csrf) {
  const files = p.mediaIds.map((id) => media[id]).filter(Boolean);
  const { subreddit, title, link } = p.options;
  const form = (action, label) => `<form method="post" action="${action}">${hidden('csrf', csrf)}${hidden('post', p.id)}<button class="quiet" data-busy="Saving…">${label}</button></form>`;
  const save = files.map((m, i) => `<a href="/preview/${esc(m.id)}" download="${esc(m.name)}">Save ${m.kind === 'video' ? 'the video' : files.length > 1 ? `photo ${i + 1}` : 'the photo'}</a>`).join(' · ');
  return `<div class="card"><p><strong>${subreddit ? `r/${esc(subreddit)}` : esc(platform.label)}</strong>${p.publishAt ? ` <span class="soft">planned for ${when(p.publishAt)}</span>` : ''}</p>
${title ? `<p><strong>${esc(title)}</strong></p>` : ''}${p.text ? `<p class="text">${esc(p.text)}</p>` : ''}${link ? `<p class="text soft">${esc(link)}</p>` : ''}${files.map(preview).join('')}
${save ? `<p>${save}, then add ${files.length > 1 ? 'them' : 'it'} on ${esc(platform.label)}'s screen.</p>` : ''}${steps(p).map((step) => `<p class="soft">${esc(step)}</p>`).join('')}
<a class="big open" href="${esc(platform.compose(p, files))}" target="_blank" rel="noopener noreferrer"${p.text ? ` data-copy="${esc(p.text)}"` : ''}>Open ${esc(platform.label)}</a>
${p.text ? '<p class="soft" role="status">Press Post there. If the text box is empty, copy the text above into it.</p>' : '<p class="soft">Press Post there.</p>'}
<div class="pair">${form('/posted', 'I posted it')}${form('/cancel', 'Skip')}</div></div>`;
}

export function approvePage({ posts, media, user, csrf, platforms, creator, tiktokAudited, handoff, notice, approved, posted }) {
  const label = Object.fromEntries(platforms.map((p) => [p.id, p.label]));
  const byId = Object.fromEntries(platforms.map((p) => [p.id, p]));
  const head = (p) => `<p><strong>${esc(label[p.platform])}</strong> <span class="soft">${esc(user.accounts[p.platform]?.name)} · ${when(p.publishAt)}</span></p>${p.replyTo ? '<p class="soft">Reply to a comment</p>' : ''}<p class="text">${esc(p.text)}</p>${p.mediaIds.map((id) => preview(media[id])).join('')}`;
  // In the order they go out, so the page can head each day.
  const waiting = posts.filter((p) => p.status === 'needs_approval').sort((a, b) => (a.publishAt || 0) - (b.publishAt || 0));
  const cards = waiting.map((p) => {
    let extra = p.note ? `<p class="warn">${esc(p.note)}</p>` : '';
    extra += choices(p);
    if (p.platform === 'youtube' && !p.replyTo) extra += youtubeFields(p, user);
    if (p.platform === 'tiktok') extra += tiktokAudited ? tiktokFields(p, creator) : '<p class="soft">Goes to your TikTok inbox. You tap Post in the TikTok app.</p>';
    if (p.platform === 'x') extra += `<p class="soft">X charges the app owner about $${/https?:\/\//.test(p.text) ? '0.20 (it has a link)' : '0.015'} for this post.</p>`;
    return `<div class="card post">${head(p)}${extra}${hidden(`p_${p.id}_seen`, contentHash(p))}<label class="row"><input type="checkbox" name="p_${p.id}_skip"> Skip this one</label></div>`;
  });
  const ready = posts.filter((p) => p.status === 'ready').sort((a, b) => (a.publishAt || 0) - (b.publishAt || 0));
  const scheduled = posts.filter((p) => p.status === 'scheduled').map((p) => `<div class="card">${head(p)}${choices(p)}<form method="post" action="/cancel">${hidden('csrf', csrf)}${hidden('post', p.id)}<button class="quiet" data-busy="Cancelling…">Cancel this post</button></form></div>`);
  const past = posts.filter((p) => !['needs_approval', 'ready', 'scheduled', 'cancelled'].includes(p.status)).slice(-15).reverse()
    .map((p) => `<div class="card"><p><strong>${esc(label[p.platform])}</strong> <span class="soft">${esc(p.status.replaceAll('_', ' '))}</span></p><p class="text">${esc((p.platform === 'reddit' ? p.options.title : p.text).slice(0, 140))}</p>${p.error ? `<p class="warn">${esc(p.error)}</p>` : ''}${p.note ? `<p class="soft">${esc(p.note)}</p>` : ''}${p.url ? `<p><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">See it</a></p>` : ''}</div>`);
  // The button sits after the last post on purpose: approving should pass by everything it approves.
  return layout('Your posts', `<h1>Your posts</h1>
${approved ? `<p class="good" role="status">✓ ${approved} scheduled. Nothing else to do for ${approved === 1 ? 'it' : 'them'}.</p>` : ''}
${posted ? '<p class="good" role="status">✓ Marked as posted.</p>' : ''}
${notice ? `<p class="warn" role="alert">${esc(notice)}</p>` : ''}
${cards.length ? `<h2>Waiting for your OK (${cards.length})</h2><form method="post" action="/approve" id="approve">${hidden('csrf', csrf)}${cards.join('')}<button data-busy="Approving…">Approve ${cards.length === 1 ? 'this post' : `${cards.length} posts`}</button></form>` : ready.length ? '' : '<p>Nothing is waiting for you.</p>'}
${ready.length ? `<h2>For you to post (${ready.length})</h2>${handoff ? `<p class="soft">Also saved as files you can copy from, in ${esc(handoff)}</p>` : ''}${ready.map((p) => handCard(p, byId[p.platform], media, csrf)).join('')}` : ''}
${scheduled.length ? `<h2>Going out</h2>${scheduled.join('')}` : ''}
${past.length ? `<h2>Recent</h2>${past.join('')}` : ''}`, { nav: true });
}

export function settingsPage({ user, csrf, platforms, notice }) {
  const s = user.settings;
  const toggle = (field, value, label, quiet) => `<form method="post" action="/settings">${hidden('csrf', csrf)}${hidden(field, value)}<button${quiet ? ' class="quiet"' : ''} data-busy="Saving…">${label}</button></form>`;
  const kids = s.madeForKids === true ? 'yes' : s.madeForKids === false ? 'no' : '';
  return layout('Settings', `<h1>Settings</h1>
${notice ? `<p role="alert">${esc(notice)}</p>` : ''}
<div class="card"><h2>Autopilot is ${s.autopilot ? 'ON' : 'off'}</h2>
<p>${s.autopilot ? 'New posts go out without asking you. Replies, paid promotions and anything a platform says you must choose still wait for you.' : 'Every post waits for your OK.'}</p>
${platforms.some((p) => p.paid && user.accounts[p.id]) ? '<p class="warn">Posts on X cost money, with or without autopilot.</p>' : ''}
${toggle('autopilot', s.autopilot ? 'off' : 'on', s.autopilot ? 'Turn autopilot off' : 'Turn autopilot on', true)}</div>
<div class="card"><h2>Posting is ${s.paused ? 'PAUSED' : 'running'}</h2>${toggle('paused', s.paused ? 'off' : 'on', s.paused ? 'Resume posting' : 'Pause everything', !s.paused)}</div>
<div class="card"><form method="post" action="/settings">${hidden('csrf', csrf)}<label>Are your YouTube videos made for kids?<select name="madeForKids"><option value="">Ask me each time</option><option value="no"${kids === 'no' ? ' selected' : ''}>No, never</option><option value="yes"${kids === 'yes' ? ' selected' : ''}>Yes, always</option></select></label><button class="quiet">Save</button></form></div>
<h2>Accounts</h2>
${platforms.filter((p) => user.accounts[p.id]).map((p) => `<div class="card"><p><strong>${esc(p.label)}</strong> ${esc(user.accounts[p.id].name)}</p><form method="post" action="/disconnect">${hidden('csrf', csrf)}${hidden('platform', p.id)}<button class="quiet">Disconnect</button></form></div>`).join('') || '<p>None.</p>'}
<h2>Delete everything</h2>
<div class="card"><form method="post" action="/delete-account">${hidden('csrf', csrf)}<label class="row"><input type="checkbox" name="sure" required> Delete my accounts, plans, posts and files from this server</label><button class="quiet danger">Delete everything</button></form></div>`, { nav: true });
}

// Drafts for the owner to read and change. Platform reviews require these pages to exist.
export function legalPage(kind, config) {
  const who = esc(config.operatorName);
  const contact = config.contactEmail ? `<a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>` : 'the person who gave you this link';
  const pages = {
    privacy: `<h1>Privacy</h1><p>This service is run by ${who}. It plans and publishes social media posts for you.</p>
<h2>What it keeps</h2><p>The sign-in tokens each platform gives it (encrypted), your account names, your brand notes, your posts and their results, and files you add. It never sees your platform passwords, except a Bluesky app password, which is used once to sign in and is not kept. Videos and images are made on this computer, and speech in your videos is turned into captions here, not by another company.</p>
<h2>What it does with it</h2><p>Only what you ask: publishing your posts, reading your results and the comments on your posts. It does not sell or share your data, and does not use it to train AI models. Your AI app sees what you ask it to work on, under that app's own privacy terms.</p>
<h2>Signing in</h2><p>Anyone who can sign in to one of your connected accounts can open your account here. Disconnect shared accounts you do not want to count.</p>
<h2>Platforms</h2><p>Nothing is sent to LinkedIn or Reddit from here: you post those yourself. YouTube features use YouTube API Services: see the <a href="https://policies.google.com/privacy">Google Privacy Policy</a> and <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. You can revoke access at <a href="https://myaccount.google.com/permissions">your Google account</a>.</p>
<h2>Deleting</h2><p>Settings, then Delete everything, removes it all at once. Uploaded files are removed a few days after they are posted, or after a month if unused. Questions: ${contact}.</p>`,
    terms: `<h1>Terms</h1><p>This service is run by ${who}. You may use it for accounts you own or are allowed to manage.</p><p>You are responsible for what you publish and for following each platform's rules. No spam, fake engagement, impersonation or content you have no right to post.</p><p>It is provided as it is, without a promise that posts will always go out. You can stop using it and delete your data at any time. Questions: ${contact}.</p>`,
    'data-deletion': `<h1>Delete your data</h1><p>Sign in, open <a href="/settings">Settings</a> and use <strong>Delete everything</strong>. It removes your accounts, tokens, plans, posts and files from this server at once.</p><p>If you cannot sign in, contact ${contact}.</p>`,
  };
  return layout(kind, pages[kind]);
}

export const CLIENT_JS = `
for (const t of document.querySelectorAll('time[datetime]')) t.textContent = new Date(t.dateTime).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const busy = (el) => { const label = el.querySelector('em') || el; el.dataset.was = label.textContent; label.textContent = el.dataset.busy; el.setAttribute('aria-busy', 'true'); };
for (const a of document.querySelectorAll('a[data-busy]')) a.addEventListener('click', () => busy(a));
for (const form of document.querySelectorAll('form')) form.addEventListener('submit', () => { const b = form.querySelector('button[data-busy]'); if (b) busy(b); });
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
// Opening the platform also copies the text, ready to paste.
for (const a of document.querySelectorAll('a[data-copy]')) a.addEventListener('click', () => {
  const hint = a.nextElementSibling;
  navigator.clipboard?.writeText(a.dataset.copy).then(() => { hint.textContent = 'Your text is copied: paste it there, then press Post.'; }, () => {});
});
const approve = document.getElementById('approve');
if (approve) {
  let day;
  for (const card of approve.querySelectorAll('.post')) {
    const time = card.querySelector('time');
    const name = time ? new Date(time.dateTime).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) : 'Right after you approve';
    if (name !== day) { const h = document.createElement('h3'); h.className = 'group'; h.textContent = day = name; card.before(h); }
  }
  const button = approve.querySelector('button[data-busy]');
  const count = () => { const left = approve.querySelectorAll('.post input[name$=_skip]:not(:checked)').length; button.textContent = left ? 'Approve ' + (left === 1 ? '1 post' : left + ' posts') : 'Skip them all'; };
  approve.addEventListener('change', count);
}
const input = document.getElementById('files');
if (input) input.addEventListener('change', async () => {
  const out = document.getElementById('uploaded');
  const lines = [];
  const files = [...input.files];
  for (const [i, file] of files.entries()) {
    out.textContent = 'Uploading ' + (i + 1) + ' of ' + files.length + ': ' + file.name;
    const res = await fetch('/upload?name=' + encodeURIComponent(file.name), { method: 'PUT', headers: { 'X-CSRF': input.dataset.csrf, 'Content-Type': 'application/octet-stream' }, body: file });
    const body = await res.json().catch(() => ({}));
    lines.push(res.ok ? '✓ Added ' + file.name : 'Not added: ' + file.name + ' (' + (body.error || 'upload failed') + ')');
  }
  out.textContent = lines.join('  ');
});
`;
