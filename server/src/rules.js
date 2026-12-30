// Per-platform limits, checked before anything is queued so problems show up while planning.
const MB = 1024 * 1024;
const segmenter = new Intl.Segmenter();
export const graphemes = (text) => [...segmenter.segment(text)].length;

// X counts most Latin characters as 1, other characters as 2, and any link as 23.
export function xLength(text) {
  let links = 0;
  const rest = text.replace(/https?:\/\/\S+/g, () => { links++; return ''; });
  let total = links * 23;
  for (const { segment } of segmenter.segment(rest)) {
    const code = segment.codePointAt(0);
    total += code <= 0x10ff || (code >= 0x2000 && code <= 0x200d) || (code >= 0x2010 && code <= 0x201f) || (code >= 0x2032 && code <= 0x2037) ? 1 : 2;
  }
  return total;
}

const LIMITS = { instagram: 2200, youtube: 5000, tiktok: 2200, facebook: 63206, threads: 500, linkedin: 3000, x: 280, bluesky: 300, reddit: 40000 };
const count = { x: xLength, bluesky: graphemes, threads: graphemes };
const hashtags = (text) => (text.match(/#[\p{L}\p{N}_]+/gu) || []).length;

export const isTrial = (post) => post.platform === 'instagram' && ['trial', 'trial_auto'].includes(post.options?.format);
export const isDocument = (post) => post.platform === 'linkedin' && post.options?.format === 'document';
export const collaboratorsOf = (post) => (post.platform === 'instagram' ? post.options?.collaborators || [] : []);

export function validate(post, media) {
  const { platform, text = '', options = {}, replyTo } = post;
  const errors = [];
  const videos = media.filter((m) => m.kind === 'video');
  const images = media.filter((m) => m.kind === 'image');
  const fail = (message) => errors.push(message);
  if (media.some((m) => m.kind === 'audio')) fail('A sound file cannot be posted on its own. Put it into a video with make_media first.');
  const length = (count[platform] || ((t) => t.length))(text);
  if (length > LIMITS[platform]) fail(`Text is ${length} long; ${platform} allows ${LIMITS[platform]}.`);
  // A Reddit post can be just a title, or a title and a link.
  if (!text.trim() && (replyTo || !media.length) && !(platform === 'reddit' && !replyTo)) fail('The post has no text.');
  if (replyTo) {
    if (media.length) fail('Replies here are text only.');
    return errors;
  }
  if (videos.length && images.length && !['instagram', 'threads'].includes(platform)) fail('This platform cannot mix photos and videos in one post.');
  switch (platform) {
    case 'instagram':
      if (!media.length) fail('Instagram needs a photo or video.');
      if (media.length > 10) fail('Instagram carousels hold up to 10 items.');
      if (images.some((m) => m.mime !== 'image/jpeg')) fail('Instagram only accepts JPEG photos. Convert the image to JPEG.');
      if (videos.some((m) => m.mime === 'video/webm')) fail('Instagram videos must be MP4 or MOV.');
      // Instagram's own app stops at 5 since December 2025, though its developer pages still say 30.
      if (hashtags(text) > 5) fail('Instagram allows 5 hashtags. Keep the 3 to 5 that say what the post is about.');
      if (options.format === 'story' && media.length > 1) fail('A story is a single photo or video.');
      if (isTrial(post) && (videos.length !== 1 || media.length !== 1)) fail('A trial reel is a single video.');
      if (collaboratorsOf(post).length) {
        if (collaboratorsOf(post).length > 3) fail('Instagram takes up to 3 collaborators.');
        if (collaboratorsOf(post).some((name) => !/^[A-Za-z0-9._]{1,30}$/.test(name))) fail('A collaborator is an Instagram username, like "sam.codes".');
        if (options.format === 'story' || isTrial(post)) fail('Stories and trial reels cannot have collaborators.');
      }
      break;
    case 'youtube':
      if (videos.length !== 1 || media.length !== 1) fail('YouTube takes exactly one video. Community posts are not open to apps.');
      if (!options.title?.trim()) fail('YouTube needs a title.');
      if ((options.title || '').length > 100 || /[<>]/.test(options.title || '')) fail('The title must be 100 characters or fewer, without < or >.');
      if (options.privacy && !['public', 'unlisted', 'private'].includes(options.privacy)) fail('Privacy is public, unlisted or private.');
      break;
    case 'tiktok':
      if (videos.length !== 1 || media.length !== 1) fail('TikTok posting here takes exactly one video.');
      break;
    case 'facebook':
      if (videos.length > 1) fail('One video per Facebook post.');
      break;
    case 'threads':
      if (media.length > 20) fail('Threads carousels hold up to 20 items.');
      if (images.some((m) => m.size > 8 * MB || !['image/jpeg', 'image/png'].includes(m.mime))) fail('Threads photos must be JPEG or PNG up to 8 MB.');
      if (videos.some((m) => m.mime === 'video/webm')) fail('Threads videos must be MP4 or MOV.');
      if (videos.some((m) => m.duration > 300)) fail('Threads videos can be up to 5 minutes.');
      break;
    case 'linkedin':
      if (images.length > 20 || videos.length > 1) fail('LinkedIn takes up to 20 photos or one video.');
      if (videos.some((m) => m.mime !== 'video/mp4' || m.size > 500 * MB)) fail('LinkedIn videos must be MP4 up to 500 MB.');
      if (isDocument(post)) {
        if (videos.length || images.length < 2) fail('A document post needs 2 or more pictures, which become its pages.');
        if (images.some((m) => m.mime !== 'image/jpeg')) fail('Document pages must be JPEG pictures; make_media makes them.');
        if (images.reduce((sum, m) => sum + m.size, 0) > 90 * MB) fail('LinkedIn documents can be up to 100 MB.');
        if (!options.title?.trim()) fail('A document post needs options.title, shown above the pages.');
      }
      break;
    case 'x':
      if (images.length > 4 || videos.length > 1) fail('X takes up to 4 photos or one video.');
      if (images.some((m) => m.size > 5 * MB)) fail('X photos can be up to 5 MB.');
      break;
    case 'bluesky':
      if (images.length > 4 || videos.length > 1) fail('Bluesky takes up to 4 photos or one video.');
      if (images.some((m) => m.size > 1_000_000 || !['image/jpeg', 'image/png'].includes(m.mime))) fail('Bluesky photos must be JPEG or PNG under 1 MB.');
      if (videos.some((m) => m.mime !== 'video/mp4' || m.duration > 600)) fail('Bluesky videos must be MP4 up to 10 minutes.');
      break;
    case 'reddit':
      if (!/^[A-Za-z0-9_]{2,21}$/.test(options.subreddit || '')) fail('Reddit needs one community in options.subreddit, like "webdev".');
      if (!options.title?.trim()) fail('Reddit needs a title.');
      if ((options.title || '').length > 300) fail('Reddit titles can be up to 300 characters.');
      if (options.link && media.length) fail('A Reddit post is a link or a photo or video, not both.');
      if (videos.length > 1 || images.length > 20) fail('Reddit takes up to 20 photos or one video.');
      break;
    default:
      fail(`Unknown platform ${platform}.`);
  }
  return errors;
}

// Not limits, only what tends to cost reach there. Vendor studies, not platform promises.
export function advise(post, media) {
  const { platform, text = '', options = {}, replyTo } = post;
  const tips = [];
  if (replyTo) return tips;
  if (platform === 'linkedin') {
    if (text.split('\n')[0].length > 140) tips.push('Phones cut the text at about 140 characters: make the first line shorter.');
    if (hashtags(text) > 3) tips.push('0 to 2 hashtags tend to reach further on LinkedIn.');
    if (options.link || /https?:\/\//.test(text)) tips.push('A link usually costs reach: leave it out for reach, or for clicks put it at the end of the text, without options.link, so there is no preview card.');
  }
  if (platform === 'instagram' && options.format !== 'story' && media.some((m) => m.duration > 180)) {
    tips.push('Reels over 3 minutes are not recommended to people who do not follow them.');
  }
  return tips;
}
