import { handoffDir, writeHandoff } from './handoff.js';
import { platformById } from './platforms/index.js';
import { community } from './platforms/reddit.js';
import { advise, collaboratorsOf, validate } from './rules.js';
import { randomId, sha256 } from './store.js';

const DAY = 86400_000;
const LIVE = ['needs_approval', 'ready', 'scheduled', 'publishing', 'published', 'in_tiktok_inbox', 'unknown'];

const same = (a, b) => Boolean(a && b) && a.trim().toLowerCase() === b.trim().toLowerCase();

// Reddit counts near-copies in other communities as spam, so any of title, text, link or files repeating is enough.
function isRepeat(post, other) {
  if (post.platform !== 'reddit') return other.text === post.text && other.mediaIds.join() === post.mediaIds.join();
  return same(other.options.title, post.options.title) || same(other.text, post.text) || same(other.options.link, post.options.link)
    || (post.mediaIds.length > 0 && other.mediaIds.join() === post.mediaIds.join());
}

// A post goes out by hand when the platform takes none from apps, is not connected, or cannot take
// this one from a computer. It is never sent: it waits for the person to press Post there.
function waitingStatus(user, post, media) {
  const platform = platformById[post.platform];
  const byHand = platform && !post.replyTo && (platform.manual || !user.accounts[post.platform] || platform.byHand?.(post, media));
  return byHand ? 'ready' : 'needs_approval';
}

// What the person approved. If any of it changes, the approval no longer counts.
export const contentHash = (p) => sha256(JSON.stringify([p.platform, p.accountId, p.text, p.options, p.mediaIds, p.publishAt, p.replyTo || null]));

export function postService(ctx) {
  const { config, store, media, accounts } = ctx;

  const mediaFor = (db, post) => post.mediaIds.map((id) => db.media[id]);
  // "@sam" and "sam" are the same person.
  function tidy(post) {
    const names = post.options.collaborators;
    if (names) post.options = { ...post.options, collaborators: [...new Set(names.map((name) => name.trim().replace(/^@/, '')).filter(Boolean))] };
  }

  function parseTime(value) {
    if (!value) return null;
    if (!/(Z|[+-]\d\d:?\d\d)$/.test(value) || Number.isNaN(Date.parse(value))) throw new Error('publish_at must be a time with a timezone, like 2027-01-04T18:00:00+00:00.');
    const time = Date.parse(value);
    if (time < Date.now() - 5 * 60_000) throw new Error('That time has already passed.');
    if (time > Date.now() + 90 * DAY) throw new Error('Plan at most 90 days ahead.');
    return time;
  }

  // A human must decide these, even on autopilot.
  function needsPerson(user, post) {
    if (post.replyTo) return 'replies are always checked by you';
    if (post.platform === 'tiktok' && config.tiktokAudited) return 'TikTok requires you to pick the audience yourself';
    if (post.platform === 'youtube' && post.options.madeForKids == null && user.settings.madeForKids == null) return 'YouTube requires you to say if it is made for kids';
    if (post.options.brandedContent || post.options.yourBrand) return 'paid or promotional posts need your check';
    if (collaboratorsOf(post).length) return 'it invites someone else to the post';
    return null;
  }

  function markApproved(post, by) {
    Object.assign(post, { status: 'scheduled', approvedAt: Date.now(), approvedBy: by });
    post.approvedHash = contentHash(post);
  }

  function check(db, user, post) {
    const platform = platformById[post.platform];
    if (!platform) return [`Unknown platform ${post.platform}.`];
    const problems = [];
    if (post.replyTo && !platform.can.reply) problems.push(`${platform.label} does not allow replying from here.`);
    else if (post.replyTo && !user.accounts[post.platform]) problems.push(`${platform.label} is not connected yet, so reply in the app.`);
    if (post.mediaIds.some((id) => db.media[id]?.userId !== user.id)) return [...problems, 'One of the media ids does not exist.'];
    problems.push(...validate(post, mediaFor(db, post)));
    const others = Object.values(db.posts).filter((o) => o.userId === user.id && o.platform === post.platform && o.id !== post.id && LIVE.includes(o.status));
    const when = post.publishAt || Date.now();
    if (!post.replyTo) {
      const repeat = others.find((o) => !o.replyTo && isRepeat(post, o) && Math.abs((o.publishAt || o.createdAt) - when) < 30 * DAY);
      if (repeat) problems.push(`The same post is already queued or published there. Platforms treat repeats as spam.${platform.manual ? ' Write a different one for each community, or skip it.' : ''}`);
      const sameDay = others.filter((o) => !o.replyTo && new Date(o.publishAt || o.createdAt).toDateString() === new Date(when).toDateString());
      const cap = platform.dailyCap ?? config.dailyCap;
      if (sameDay.length >= cap) problems.push(`That is already ${cap} posts on ${platform.label} that day.`);
    }
    return problems;
  }

  // The person's own computer keeps a file of what is theirs to post.
  const writeFile = (userId) => (userId === 'local' ? writeHandoff(ctx, userId) : []);
  const andFile = (userId, result) => {
    writeFile(userId);
    return result;
  };

  // Each item can go to several platforms; every platform becomes its own post.
  function queue(userId, items) {
    const result = store.update((db) => {
      const user = store.user(db, userId);
      const queued = [];
      const rejected = [];
      const tips = new Set();
      items.forEach((item, index) => {
        for (const platform of item.platforms) {
          const own = item.per_platform?.[platform] || {};
          let publishAt;
          try {
            publishAt = parseTime(item.publish_at);
          } catch (error) {
            rejected.push({ item: index + 1, platform, problems: [error.message] });
            continue;
          }
          const post = {
            id: randomId(9),
            userId,
            platform,
            accountId: user.accounts[platform]?.id,
            text: own.text ?? item.text ?? '',
            options: { ...item.options, ...own.options },
            mediaIds: own.media_ids ?? item.media_ids ?? [],
            replyTo: item.reply_to || undefined,
            pillar: item.pillar,
            test: item.test,
            publishAt,
            createdAt: Date.now(),
          };
          if (platform === 'reddit') post.options.subreddit = community(post.options.subreddit);
          tidy(post);
          post.status = waitingStatus(user, post, mediaFor(db, post));
          const problems = check(db, user, post);
          if (problems.length) {
            rejected.push({ item: index + 1, platform, problems });
            continue;
          }
          const why = needsPerson(user, post);
          if (post.status === 'ready') {
            // Nothing to approve or automate here.
          } else if (user.settings.autopilot && !why) {
            if (platform === 'youtube') post.options.madeForKids ??= user.settings.madeForKids;
            markApproved(post, 'autopilot');
          }
          else if (user.settings.autopilot) post.note = `Waiting for you: ${why}.`;
          db.posts[post.id] = post;
          queued.push(post);
          for (const tip of advise(post, mediaFor(db, post))) tips.add(tip);
        }
      });
      return { queued, rejected, tips: [...tips] };
    });
    const files = writeFile(userId);
    return files.length && result.queued.some((p) => p.status === 'ready') ? { ...result, files } : result;
  }

  function edit(userId, postId, changes) {
    return andFile(userId, store.update((db) => {
      const post = db.posts[postId];
      if (!post || post.userId !== userId) throw new Error('No such post.');
      if (!['needs_approval', 'ready', 'scheduled', 'failed', 'missed'].includes(post.status)) throw new Error(`A post that is ${post.status} can no longer be changed.`);
      const next = { ...post };
      if (changes.text !== undefined) next.text = changes.text;
      if (changes.options) next.options = { ...post.options, ...changes.options };
      if (changes.media_ids) next.mediaIds = changes.media_ids;
      if (changes.publish_at !== undefined) next.publishAt = parseTime(changes.publish_at);
      else if (['failed', 'missed'].includes(post.status)) next.publishAt = null;
      if (post.platform === 'reddit') next.options = { ...next.options, subreddit: community(next.options.subreddit) };
      tidy(next);
      next.status = waitingStatus(db.users[userId], next, mediaFor(db, next));
      next.accountId = db.users[userId].accounts[post.platform]?.id;
      delete next.approvedAt;
      delete next.approvedHash;
      delete next.error;
      const problems = check(db, db.users[userId], next);
      if (problems.length) throw new Error(problems.join(' '));
      db.posts[postId] = next;
      return next;
    }));
  }

  function cancel(userId, postId) {
    return andFile(userId, store.update((db) => {
      const post = db.posts[postId];
      if (!post || post.userId !== userId) throw new Error('No such post.');
      if (!['needs_approval', 'ready', 'scheduled', 'failed', 'missed', 'unknown'].includes(post.status)) throw new Error(`A post that is ${post.status} cannot be cancelled here.`);
      post.status = 'cancelled';
      return post;
    }));
  }

  // Numbers the person reads off the app, for platforms that share none with apps like this.
  function logResults(userId, postId, results) {
    return andFile(userId, store.update((db) => {
      const post = db.posts[postId];
      if (!post || post.userId !== userId) throw new Error('No such post.');
      // Numbers for a post that was theirs to make mean they made it.
      if (post.status === 'ready') Object.assign(post, { status: 'published', publishedAt: Date.now() });
      if (!['published', 'in_tiktok_inbox'].includes(post.status)) throw new Error('Numbers can be saved for a published post only.');
      post.results = { ...post.results, ...results };
      return post;
    }));
  }

  // Only the web page calls this: the person says they pressed Post on the platform's own screen.
  function markPosted(userId, postId) {
    return andFile(userId, store.update((db) => {
      const post = db.posts[postId];
      if (!post || post.userId !== userId || post.status !== 'ready') throw new Error('That post is not waiting to be posted.');
      Object.assign(post, { status: 'published', publishedAt: Date.now() });
      return post;
    }));
  }

  // Only the web page calls this. There is deliberately no tool for the AI to approve its own posts.
  function approve(userId, decisions) {
    return store.update((db) => {
      let approved = 0;
      let skipped = 0;
      const problems = [];
      const overdue = {};
      const waiting = Object.values(db.posts).filter((p) => p.userId === userId && p.status === 'needs_approval').sort((a, b) => (a.publishAt || 0) - (b.publishAt || 0));
      for (const post of waiting) {
        const decision = decisions[post.id];
        if (!decision) continue;
        if (decision.skip) {
          post.status = 'cancelled';
          skipped++;
          continue;
        }
        // The page showed one version of the post. If it changed since, show it again.
        if (decision.seen !== contentHash(post)) {
          problems.push('A post changed while you were looking. Check it again.');
          continue;
        }
        const options = { ...post.options, ...decision.options };
        if (post.platform === 'youtube' && !post.replyTo && options.madeForKids == null) {
          const preset = db.users[userId].settings.madeForKids;
          if (preset == null) { problems.push('Say whether the YouTube video is made for kids.'); continue; }
          options.madeForKids = preset;
        }
        if (post.platform === 'tiktok' && config.tiktokAudited) {
          if (!options.privacy) { problems.push('Choose who can watch the TikTok video.'); continue; }
          if (options.disclose && !options.yourBrand && !options.brandedContent) { problems.push('Say what the TikTok promotion is for.'); continue; }
          if (options.brandedContent && options.privacy === 'SELF_ONLY') { problems.push('Branded content on TikTok cannot be private.'); continue; }
        }
        post.options = options;
        // Times that passed while waiting are spread out, not fired all at once.
        if (post.publishAt && post.publishAt < Date.now()) {
          overdue[post.platform] = (overdue[post.platform] ?? -1) + 1;
          post.publishAt = Date.now() + overdue[post.platform] * 30 * 60_000;
        }
        delete post.note;
        markApproved(post, 'you');
        approved++;
      }
      return { approved, skipped, problems };
    });
  }

  // The person may have deleted everything while a post was going out.
  const record = (postId, changes) => store.update((db) => { if (db.posts[postId]) Object.assign(db.posts[postId], changes); });

  async function publishOne(post) {
    const platform = platformById[post.platform];
    try {
      const { account, tokens } = await accounts.tokensFor(post.userId, post.platform);
      if (account.id !== post.accountId) throw new Error('A different account is connected now. Approve the post again.');
      const items = mediaFor(store.read(), post);
      if (items.some((m) => !m)) throw new Error('The media for this post is gone.');
      const result = await platform.publish({ ...ctx, bytesFor: media.bytes }, account, tokens, post, items);
      record(post.id, { status: result.inbox ? 'in_tiktok_inbox' : 'published', remoteId: result.remoteId, url: result.url, note: result.note, publishedAt: Date.now() });
    } catch (error) {
      if (error.needsReconnect) accounts.markBroken(post.userId, post.platform);
      // No automatic retry: a platform may have accepted the post before the error arrived.
      record(post.id, { status: 'failed', error: error.message });
    }
  }

  async function publishDue() {
    const now = Date.now();
    const due = store.update((db) => {
      const claimed = [];
      for (const post of Object.values(db.posts)) {
        if (post.status === 'publishing' && post.claimedAt < now - 3600_000) {
          post.status = 'unknown';
          post.error = 'The server stopped while publishing. Check the platform before posting it again.';
        }
        if (post.status !== 'scheduled') continue;
        const user = db.users[post.userId];
        if (!user || user.settings.paused) continue;
        const at = post.publishAt ?? post.approvedAt;
        if (at > now) continue;
        if (post.approvedHash !== contentHash(post)) {
          post.status = 'needs_approval';
          continue;
        }
        if (at < now - config.missedAfterHours * 3600_000) {
          post.status = 'missed';
          post.error = 'Its time passed while publishing was paused or the server was off. Nothing was posted.';
          continue;
        }
        post.status = 'publishing';
        post.claimedAt = now;
        claimed.push({ ...post });
      }
      return claimed;
    });
    for (const post of due) await publishOne(post);
    return due.length;
  }

  const list = (userId) => Object.values(store.read().posts).filter((p) => p.userId === userId).sort((a, b) => (a.publishAt || a.createdAt) - (b.publishAt || b.createdAt));

  return { queue, edit, cancel, approve, markPosted, logResults, publishDue, list, handoffDir: () => handoffDir(config) };
}
