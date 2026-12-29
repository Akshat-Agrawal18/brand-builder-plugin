import { platformById } from './platforms/index.js';
import { PlatformError } from './platforms/http.js';

const DAY = 86400_000;

export function accountService(ctx) {
  const { store } = ctx;
  const refreshing = new Map();

  const get = (userId, platformId) => store.read().users[userId]?.accounts[platformId];

  // Returns working tokens, refreshing first when they are close to running out.
  async function tokensFor(userId, platformId, { early = 5 * 60_000 } = {}) {
    const account = get(userId, platformId);
    const platform = platformById[platformId];
    if (!account) throw new PlatformError(`${platform.label} is not connected.`, { needsReconnect: true });
    let tokens = store.open(account.sealed);
    if (!tokens.expiresAt || tokens.expiresAt > Date.now() + early) return { account, tokens };
    if (!platform.refresh) {
      if (tokens.expiresAt > Date.now()) return { account, tokens };
      markBroken(userId, platformId);
      throw new PlatformError(`${platform.label} sign-in ran out. Connect it again.`, { needsReconnect: true });
    }
    const key = `${userId}:${platformId}`;
    if (!refreshing.has(key)) {
      refreshing.set(key, (async () => {
        try {
          const next = await platform.refresh(ctx, account, tokens);
          store.update((db) => {
            const current = db.users[userId]?.accounts[platformId];
            if (current) Object.assign(current, { sealed: store.seal(next), expiresAt: next.expiresAt, broken: false });
          });
          return next;
        } catch (error) {
          if (error.status === 400 || error.needsReconnect) markBroken(userId, platformId);
          throw error;
        } finally {
          refreshing.delete(key);
        }
      })());
    }
    tokens = await refreshing.get(key);
    return { account, tokens };
  }

  const markBroken = (userId, platformId) =>
    store.update((db) => {
      const account = db.users[userId]?.accounts[platformId];
      if (account) account.broken = true;
    });

  // Links a freshly signed-in platform account to a person. Signing in to an account
  // someone else linked earlier moves it: only someone with its password could do that.
  function link(userId, platformId, { account, tokens }) {
    const identity = `${platformId}:${account.identity || account.id}`;
    return store.update((db) => {
      const previous = db.identities[identity];
      let owner = userId || previous || cryptoId();
      // Someone coming back who tapped a new button first: take them to their old account.
      // Nothing is merged, so two people's accounts are never mixed without them seeing it.
      const empty = owner !== 'local' && db.users[owner] && !db.users[owner].profile
        && ![...Object.values(db.posts), ...Object.values(db.tokens)].some((entry) => entry.userId === owner);
      let returned = false;
      if (previous && previous !== owner && empty) {
        for (const [key, value] of Object.entries(db.identities)) if (value === owner) delete db.identities[key];
        delete db.users[owner];
        owner = previous;
        returned = true;
      }
      if (previous && previous !== owner) delete db.users[previous]?.accounts[platformId];
      const user = store.user(db, owner);
      const replaced = user.accounts[platformId];
      if (replaced) delete db.identities[`${platformId}:${replaced.identity || replaced.id}`];
      user.accounts[platformId] = { id: account.id, identity: account.identity, name: account.name, meta: account.meta || {}, sealed: store.seal(tokens), expiresAt: tokens.expiresAt || null, connectedAt: Date.now(), broken: false };
      db.identities[identity] = owner;
      return { userId: owner, returned };
    });
  }

  function disconnect(userId, platformId) {
    store.update((db) => {
      const account = db.users[userId]?.accounts[platformId];
      if (!account) return;
      delete db.identities[`${platformId}:${account.identity || account.id}`];
      delete db.users[userId].accounts[platformId];
      for (const post of Object.values(db.posts)) {
        if (post.userId === userId && post.platform === platformId && ['needs_approval', 'scheduled'].includes(post.status)) post.status = 'cancelled';
      }
    });
  }

  // Keeps long-lived sign-ins from lapsing while nothing is being posted.
  async function maintain() {
    for (const user of Object.values(store.read().users)) {
      for (const [platformId, account] of Object.entries(user.accounts)) {
        if (!platformById[platformId].refresh || account.broken || !account.expiresAt) continue;
        if (['instagram', 'threads'].includes(platformId) && account.expiresAt < Date.now() + 10 * DAY) {
          await tokensFor(user.id, platformId, { early: 10 * DAY }).catch(() => {});
        }
      }
    }
  }

  return { get, tokensFor, link, disconnect, markBroken, maintain };
}

const cryptoId = () => `u_${globalThis.crypto.randomUUID()}`;
