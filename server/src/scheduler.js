const DAY = 86400_000;

export function startScheduler(ctx, { everyMs = 20_000 } = {}) {
  let busy = false;
  let lastCleanup = 0;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await ctx.posts.publishDue();
      if (Date.now() - lastCleanup > 6 * 3600_000) {
        lastCleanup = Date.now();
        await ctx.accounts.maintain();
        cleanup(ctx);
      }
    } catch (error) {
      console.error(`[scheduler] ${error.message}`);
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(tick, everyMs);
  tick();
  return { stop: () => clearInterval(timer), tick };
}

// Uploaded media is removed a few days after its posts are done with it.
export function cleanup({ store, media }) {
  const db = store.read();
  const used = new Set();
  const needed = new Set();
  for (const post of Object.values(db.posts)) {
    const waiting = ['needs_approval', 'ready', 'scheduled', 'publishing', 'failed', 'missed'].includes(post.status);
    const recent = Date.now() - (post.publishedAt || post.createdAt) < 3 * DAY;
    for (const id of post.mediaIds) {
      used.add(id);
      if (waiting || recent) needed.add(id);
    }
  }
  // Posted files go after 3 days; uploads never used in a post are kept for a month.
  for (const item of Object.values(db.media)) {
    const age = Date.now() - item.createdAt;
    if (!needed.has(item.id) && age > (used.has(item.id) ? 3 : 30) * DAY) media.remove(item.id);
  }
  store.update((latest) => {
    for (const bag of [latest.codes, latest.tokens, latest.sessions, latest.flows]) {
      for (const [key, value] of Object.entries(bag)) if (value.expiresAt < Date.now()) delete bag[key];
    }
  });
}
