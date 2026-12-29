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
      if ((text.match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) fail('Instagram allows 30 hashtags.');
      if (options.format === 'story' && media.length > 1) fail('A story is a single photo or video.');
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
