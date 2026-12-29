import fs from 'node:fs';
import path from 'node:path';
import { InvalidClientMetadataError, InvalidGrantError, InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { randomId, sha256 } from './store.js';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const COOKIE = 'bb_session';

// ----- Browser sessions for the Connect, Approve and Settings pages -----

export function sessionService({ config, store }) {
  const secure = config.publicUrl.startsWith('https://') ? '; Secure' : '';

  function localKey() {
    const file = path.join(config.dataDir, 'local.key');
    try {
      fs.writeFileSync(file, randomId(24), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    return fs.readFileSync(file, 'utf8');
  }

  const cookieOf = (req) => req.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

  function read(req) {
    const value = cookieOf(req);
    if (!value) return null;
    const session = store.read().sessions[sha256(value)];
    return session && session.expiresAt > Date.now() ? { ...session, hash: sha256(value) } : null;
  }

  // A new id each time someone signs in, so an old cookie can never be upgraded.
  function start(req, res, userId = null) {
    const value = randomId(32);
    const old = cookieOf(req);
    // Visitors who never sign in are forgotten after a day.
    const session = { userId, csrf: randomId(18), expiresAt: Date.now() + (userId ? 30 : 1) * DAY };
    store.update((db) => {
      if (old) delete db.sessions[sha256(old)];
      db.sessions[sha256(value)] = session;
    });
    res.append('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${secure}`);
    return { ...session, hash: sha256(value) };
  }

  return { read, start, localKey };
}

// ----- OAuth server the AI app signs in through ("add connector, log in") -----

export function oauthProvider({ config, store }) {
  const allowedRedirect = (value) => {
    const u = new URL(value);
    if (['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return u.protocol === 'http:' || u.protocol === 'https:';
    return u.protocol === 'https:' && config.allowedRedirectHosts.includes(u.hostname);
  };

  function issue(db, { userId, clientId, scopes, resource }) {
    const access = randomId(32);
    const refresh = randomId(32);
    const grant = { userId, clientId, scopes, resource };
    db.tokens[sha256(access)] = { ...grant, type: 'access', expiresAt: Date.now() + HOUR };
    db.tokens[sha256(refresh)] = { ...grant, type: 'refresh', expiresAt: Date.now() + 90 * DAY };
    return { access_token: access, refresh_token: refresh, token_type: 'bearer', expires_in: 3600, scope: scopes.join(' ') };
  }

  const codeFor = (db, client, code) => {
    const found = db.codes[sha256(code)];
    if (!found || found.clientId !== client.client_id || found.expiresAt < Date.now()) throw new InvalidGrantError('That sign-in code is no longer valid.');
    return found;
  };

  return {
    clientsStore: {
      getClient: (id) => store.read().clients[id],
      registerClient: (client) => {
        if (!client.redirect_uris.every(allowedRedirect)) throw new InvalidClientMetadataError('This server does not accept sign-ins that return to that address.');
        store.update((db) => {
          const ids = Object.keys(db.clients);
          if (ids.length >= 500) delete db.clients[ids[0]];
          db.clients[client.client_id] = client;
        });
        return client;
      },
    },

    async authorize(client, params, res) {
      const flow = randomId(18);
      store.update((db) => {
        db.flows[flow] = {
          kind: 'authorize',
          clientId: client.client_id,
          clientName: client.client_name || 'Your AI app',
          redirectUri: params.redirectUri,
          state: params.state,
          challenge: params.codeChallenge,
          scopes: params.scopes || [],
          resource: params.resource?.href,
          expiresAt: Date.now() + HOUR / 2,
        };
      });
      res.redirect(302, `/connect?flow=${flow}`);
    },

    // Called after the person presses Done on the Connect page.
    finish(flowId, userId) {
      return store.update((db) => {
        const flow = db.flows[flowId];
        if (flow?.kind !== 'authorize' || flow.expiresAt < Date.now()) return null;
        delete db.flows[flowId];
        const code = randomId(32);
        db.codes[sha256(code)] = { ...flow, userId, expiresAt: Date.now() + 5 * 60_000 };
        const url = new URL(flow.redirectUri);
        url.searchParams.set('code', code);
        if (flow.state) url.searchParams.set('state', flow.state);
        return url.href;
      });
    },

    async challengeForAuthorizationCode(client, code) {
      return codeFor(store.read(), client, code).challenge;
    },

    async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
      return store.update((db) => {
        const found = codeFor(db, client, code);
        if (redirectUri && redirectUri !== found.redirectUri) throw new InvalidGrantError('Redirect address does not match.');
        delete db.codes[sha256(code)];
        return issue(db, found);
      });
    },

    async exchangeRefreshToken(client, refreshToken) {
      return store.update((db) => {
        const found = db.tokens[sha256(refreshToken)];
        if (found?.type !== 'refresh' || found.clientId !== client.client_id || found.expiresAt < Date.now()) throw new InvalidGrantError('Please sign in again.');
        delete db.tokens[sha256(refreshToken)];
        return issue(db, found);
      });
    },

    async verifyAccessToken(token) {
      const found = store.read().tokens[sha256(token)];
      if (found?.type !== 'access' || found.expiresAt < Date.now()) throw new InvalidTokenError('Sign in again.');
      return { token, clientId: found.clientId, scopes: found.scopes, expiresAt: Math.floor(found.expiresAt / 1000), extra: { userId: found.userId } };
    },

    async revokeToken(client, { token }) {
      store.update((db) => {
        if (db.tokens[sha256(token)]?.clientId === client.client_id) delete db.tokens[sha256(token)];
      });
    },
  };
}
