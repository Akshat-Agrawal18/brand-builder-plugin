import express from 'express';
import { MAX_BYTES } from '../media.js';
import { platforms, platformById, isConfigured, costOf } from '../platforms/index.js';
import { rewrite } from '../platforms/http.js';
import { randomId, sha256 } from '../store.js';
import { approvePage, connectPage, legalPage, settingsPage, CLIENT_JS } from './pages.js';
import fs from 'node:fs';
import { asset } from '../studio/ffmpeg.js';

export function webRoutes(ctx) {
  const { config, store, accounts, posts, media, sessions, provider } = ctx;
  const router = express.Router();
  const form = express.urlencoded({ extended: false, limit: '256kb' });
  const configured = (p) => isConfigured(p, config);
  const userOf = (session) => (session?.userId ? store.read().users[session.userId] : null);
  const flowOf = (id) => {
    const flow = id ? store.read().flows[id] : null;
    return flow?.kind === 'authorize' && flow.expiresAt > Date.now() ? flow : null;
  };
  const back = (flowId, params = {}) => `/connect?${new URLSearchParams({ ...(flowId ? { flow: flowId } : {}), ...params })}`;

  router.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  });

  // Every form carries a secret tied to the browser, so other sites cannot press these buttons.
  const signedIn = (req, res, next) => {
    req.session = sessions.read(req);
    if (!userOf(req.session)) return res.redirect(303, '/connect');
    if (req.method !== 'GET') {
      const token = req.get('x-csrf') || req.body?.csrf;
      const origin = req.get('origin');
      if (token !== req.session.csrf || (origin && origin !== 'null' && origin !== new URL(config.publicUrl).origin)) return res.status(403).send('That page was out of date. Go back, reload and try again.');
    }
    next();
  };
  const anySession = (req, res, next) => {
    req.session = sessions.read(req);
    if (!req.session || req.body?.csrf !== req.session.csrf) return res.status(403).send('That page was out of date. Go back, reload and try again.');
    next();
  };

  router.get('/', (req, res) => res.redirect(303, '/connect'));
  router.get('/healthz', (req, res) => res.json({ ok: true }));
  router.get('/app.js', (req, res) => res.type('text/javascript').send(CLIENT_JS));
  for (const [name, file] of [['display', 'InstrumentSerif-Regular.ttf'], ['display-italic', 'InstrumentSerif-Italic.ttf']]) {
    router.get(`/font/${name}.ttf`, (req, res) => res.set('Cache-Control', 'public, max-age=604800').type('font/ttf').send(fs.readFileSync(asset(`fonts/${file}`))));
  }
  for (const kind of ['privacy', 'terms', 'data-deletion']) router.get(`/${kind}`, (req, res) => res.send(legalPage(kind, config)));

  router.get('/connect', (req, res) => {
    let session = sessions.read(req);
    const flow = flowOf(req.query.flow);
    // On your own computer the link from the AI app carries a key instead of a login.
    if (config.loopback && req.query.k && req.query.k === sessions.localKey()) {
      sessions.start(req, res, 'local');
      store.update((db) => { store.user(db, 'local'); });
      return res.redirect(303, back(req.query.flow));
    }
    if (config.loopback && flow && session?.userId !== 'local') {
      store.update((db) => { store.user(db, 'local'); });
      session = sessions.start(req, res, 'local');
    }
    if (config.loopback && !session) return res.status(401).send('Open the link your AI app gave you (ask it to "connect my accounts").');
    session ??= sessions.start(req, res);
    res.send(connectPage({ platforms, user: userOf(session), configured, costOf: (p) => costOf(p, config), csrf: session.csrf, flowId: flow ? req.query.flow : null, flow, notice: req.query.error ? String(req.query.error).slice(0, 300) : '', added: userOf(session)?.accounts[req.query.added] && platformById[req.query.added]?.label, showUnavailable: config.loopback }));
  });

  function connected(req, res, session, platformId, result, flowId) {
    const { userId, returned } = accounts.link(session.userId, platformId, result);
    sessions.start(req, res, userId);
    res.redirect(303, back(flowId, returned ? { error: 'Welcome back. This is your earlier account. Tap any other button again to add it here.' } : { added: platformId }));
  }

  router.get('/connect/:platform/start', (req, res) => {
    const platform = platformById[req.params.platform];
    const session = sessions.read(req);
    if (!platform || platform.form || !configured(platform) || !session) return res.redirect(303, '/connect');
    const state = randomId(24);
    const verifier = randomId(48);
    store.update((db) => {
      db.flows[state] = { kind: 'platform', platform: platform.id, session: session.hash, verifier, authorizeFlow: req.query.flow, expiresAt: Date.now() + 10 * 60_000 };
    });
    const redirectUri = `${config.publicUrl}/oauth/callback/${platform.id}`;
    const challenge = Buffer.from(sha256(verifier), 'hex').toString('base64url');
    res.redirect(303, rewrite(config, platform.authorizeUrl(ctx, { redirectUri, state, challenge })));
  });

  router.get('/oauth/callback/:platform', async (req, res) => {
    const platform = platformById[req.params.platform];
    const session = sessions.read(req);
    const state = String(req.query.state || '');
    const flow = store.update((db) => {
      const found = db.flows[state];
      if (found?.kind === 'platform') delete db.flows[state];
      return found;
    });
    // The sign-in must finish in the same browser that started it.
    if (!platform || flow?.kind !== 'platform' || flow.platform !== platform.id || flow.expiresAt < Date.now() || flow.session !== session?.hash) {
      return res.redirect(303, back(null, { error: 'That sign-in expired. Tap the button again.' }));
    }
    if (req.query.error || !req.query.code) return res.redirect(303, back(flow.authorizeFlow, { error: `${platform.label} was not connected. Nothing changed.` }));
    try {
      const result = await platform.exchange(ctx, { code: String(req.query.code), redirectUri: `${config.publicUrl}/oauth/callback/${platform.id}`, verifier: flow.verifier });
      connected(req, res, session, platform.id, result, flow.authorizeFlow);
    } catch (error) {
      res.redirect(303, back(flow.authorizeFlow, { error: `${platform.label}: ${error.message}` }));
    }
  });

  const attempts = new Map();
  router.post('/connect/bluesky', form, anySession, async (req, res) => {
    const platform = platformById.bluesky;
    const recent = (attempts.get(req.ip) || []).filter((t) => t > Date.now() - 15 * 60_000);
    if (recent.length >= 10) return res.redirect(303, back(req.body.flow, { error: 'Too many tries. Wait a few minutes.' }));
    attempts.set(req.ip, [...recent, Date.now()]);
    try {
      const result = await platform.connectWithForm(ctx, req.body);
      connected(req, res, req.session, platform.id, result, req.body.flow);
    } catch (error) {
      res.redirect(303, back(req.body.flow, { error: error.message }));
    }
  });

  router.post('/connect/facebook/page', form, signedIn, (req, res) => {
    store.update((db) => {
      const account = db.users[req.session.userId].accounts.facebook;
      const page = account?.meta.pages?.find((p) => p.id === req.body.page);
      if (!page) return;
      Object.assign(account, { id: page.id, name: page.name });
    });
    res.redirect(303, back(req.body.flow));
  });

  router.post('/connect/finish', form, signedIn, (req, res) => {
    if (!Object.keys(userOf(req.session).accounts).length) return res.redirect(303, back(req.body.flow));
    const target = provider.finish(req.body.flow, req.session.userId);
    if (!target) return res.redirect(303, back(null, { error: 'That sign-in expired. Start again from your AI app.' }));
    res.redirect(303, target);
  });

  router.get('/approve', signedIn, async (req, res) => {
    const user = userOf(req.session);
    const mine = posts.list(req.session.userId);
    let creator = null;
    if (config.tiktokAudited && user.accounts.tiktok && mine.some((p) => p.platform === 'tiktok' && p.status === 'needs_approval')) {
      creator = await accounts.tokensFor(req.session.userId, 'tiktok').then(({ tokens }) => platformById.tiktok.creatorInfo(ctx, tokens)).catch(() => null);
    }
    res.send(approvePage({ posts: mine, media: store.read().media, user, csrf: req.session.csrf, platforms, creator, tiktokAudited: config.tiktokAudited, notice: String(req.query.notice || '').slice(0, 300), posted: req.query.posted === '1', approved: Math.max(0, Math.min(999, parseInt(req.query.approved, 10) || 0)) }));
  });

  router.post('/approve', form, signedIn, async (req, res) => {
    const decisions = {};
    for (const post of posts.list(req.session.userId)) {
      const field = (name) => req.body[`p_${post.id}_${name}`];
      if (field('seen') === undefined) continue;
      const on = (name) => field(name) === 'on';
      const options = {};
      if (post.platform === 'youtube' && !post.replyTo) {
        if (field('privacy')) options.privacy = field('privacy');
        if (field('madeForKids')) options.madeForKids = field('madeForKids') === 'yes';
        options.syntheticMedia = on('syntheticMedia');
      }
      if (post.platform === 'tiktok' && config.tiktokAudited) {
        Object.assign(options, { privacy: field('privacy'), allowComment: on('allowComment'), allowDuet: on('allowDuet'), allowStitch: on('allowStitch'), disclose: on('disclose'), yourBrand: on('yourBrand'), brandedContent: on('brandedContent') });
      }
      decisions[post.id] = { seen: field('seen'), skip: on('skip'), options };
    }
    const result = posts.approve(req.session.userId, decisions);
    const notice = [result.skipped && `${result.skipped} skipped`, ...new Set(result.problems)].filter(Boolean).join('. ');
    ctx.wake?.();
    res.redirect(303, `/approve?${new URLSearchParams({ ...(result.approved ? { approved: result.approved } : {}), ...(notice ? { notice } : {}) })}`);
  });

  router.post('/cancel', form, signedIn, (req, res) => {
    let notice = 'Cancelled.';
    try {
      posts.cancel(req.session.userId, req.body.post);
    } catch (error) {
      notice = error.message;
    }
    res.redirect(303, `/approve?${new URLSearchParams({ notice })}`);
  });

  router.post('/posted', form, signedIn, (req, res) => {
    let done = { posted: 1 };
    try {
      posts.markPosted(req.session.userId, req.body.post);
    } catch (error) {
      done = { notice: error.message };
    }
    res.redirect(303, `/approve?${new URLSearchParams(done)}`);
  });

  router.get('/settings', signedIn, (req, res) => res.send(settingsPage({ user: userOf(req.session), csrf: req.session.csrf, platforms })));

  router.post('/settings', form, signedIn, (req, res) => {
    const { autopilot, paused, madeForKids } = req.body;
    store.update((db) => {
      const settings = db.users[req.session.userId].settings;
      if (autopilot) settings.autopilot = autopilot === 'on';
      if (paused) settings.paused = paused === 'on';
      if (madeForKids !== undefined) settings.madeForKids = madeForKids === 'yes' ? true : madeForKids === 'no' ? false : null;
    });
    ctx.wake?.();
    res.redirect(303, '/settings');
  });

  router.post('/disconnect', form, signedIn, (req, res) => {
    if (platformById[req.body.platform]) accounts.disconnect(req.session.userId, req.body.platform);
    res.redirect(303, '/settings');
  });

  router.post('/delete-account', form, signedIn, (req, res) => {
    const userId = req.session.userId;
    for (const item of Object.values(store.read().media)) if (item.userId === userId) media.remove(item.id);
    store.update((db) => {
      delete db.users[userId];
      for (const [key, owner] of Object.entries(db.identities)) if (owner === userId) delete db.identities[key];
      for (const bag of [db.posts, db.tokens, db.sessions, db.codes]) for (const [key, value] of Object.entries(bag)) if (value.userId === userId) delete bag[key];
    });
    res.send(legalPage('data-deletion', config).replace('<h1>Delete your data</h1>', '<h1>Done. Everything is deleted.</h1>'));
  });

  router.put('/upload', signedIn, express.raw({ type: () => true, limit: MAX_BYTES }), (req, res) => {
    try {
      const record = media.add(req.session.userId, req.body, String(req.query.name || 'upload'));
      res.json({ media_id: record.id });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  router.get('/preview/:id', signedIn, (req, res) => {
    const record = store.read().media[req.params.id];
    if (!record || record.userId !== req.session.userId) return res.sendStatus(404);
    res.type(record.mime).sendFile(media.filePath(record.id), { dotfiles: 'allow' });
  });

  // Platforms that fetch media (Instagram, Threads) use this long unguessable address.
  router.get('/m/:token/:name', (req, res) => {
    const record = Object.values(store.read().media).find((m) => m.publicToken === req.params.token);
    if (!record) return res.sendStatus(404);
    res.type(record.mime).sendFile(media.filePath(record.id), { dotfiles: 'allow' });
  });

  return router;
}
