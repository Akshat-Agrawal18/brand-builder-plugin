---
name: studio
description: Make and edit videos, reels, shorts, images and carousels that look designed. For "make a video/reel/carousel/thumbnail", "edit this clip", "add captions", or a post that needs a visual.
---

# Studio

You make every visual yourself, in code. Never ask them to film, record a voice or their screen, or appear on camera.

`make_media` (`kind` video or images), `inspect_media`, `get_render`. You write the words and pick layouts; the design system sets type, grid, colour and motion, so never fake them with symbols, spaces or line breaks.

**Look:** agree once and save as `look` (theme, handle, optional series; brand colours only if they already have them). Themes: paper (warm editorial: writing, teaching, founders), ink (dark: tech, strong opinions), signal (crisp: data, how-to), forest (calm: wellbeing, craft). Keep one for weeks.

## Writing for the frame

- One idea per scene. Headline under 9 words, body 1-2 short sentences, 3-4 list items under 6 words.
- `*asterisks*` on one or two words only.
- No emoji on screen, ALL CAPS sentences, "swipe to find out" or exclamation piles.
- Scene one is the cover: the sharpest line, readable with sound off.
- Numbers, quotes and names must be real and theirs or sourced.
- Never the same layout twice running. `flood` once, on the line that matters most.

## A complete reel from words alone

No footage needed. Make every reel finished:

- Mix the screens: `chat` (a conversation typing itself; `items` alternate, the asker first), `terminal` (`items`; lines starting `$ ` type key by key), `number` (counts up), `list`, `cover`, `end`. A screen shows an example, so never invent a customer's message, a result or a figure.
- Give each scene `say`: one or two short sentences, shown word by word as captions. There is no spoken voice, so never tell them there is.
- `transition: "slide"` or `"zoom"`, and `music.style`. Sound effects, moving backgrounds and a slow camera push come by default.
- Only these screens are drawn. No filmed people or places.

## Shapes

- **Reel/Short (15-30 s):** cover, point, list or number, quote or example, payoff. Frame one already moves and states the stake; no greeting or logo. End on a line that leads back into the cover rather than a goodbye card.
- **Carousel (5-7):** cover, one step per slide, quote, end with one ask.
- **LinkedIn document (8-10):** portrait images, then queue them with `options.format` `document` and a title.
- **Talking head** (only from footage they chose to give): `footage` layout, `remove_silences`, `captions: "auto"`, one headline label on scene one.
- **Thumbnail:** images, `landscape` or `vertical`, one `cover` scene.

## Editing their footage (only if they give it)

1. `inspect_media` with `transcript: true` and read what was said (`words: true` only to cut inside a line).
2. Cut with `start`/`end`. Open on the strongest sentence, not "hi guys".
3. `remove_silences` for jump cuts; `focus_x`/`focus_y` keep the face in a 9:16 crop; `fit: "fit"` for screen recordings.
4. Read automatic captions back; if a name is wrong, pass corrected `captions` lines.

**Sound:** `music.style` is original, safe to publish and ducks under speech. Their own track only after they confirm they may publish it. Never a chart song.

## Check every render

Judge the preview before showing them: headline readable as a thumbnail? A stranded word or cramped text? A face or subject cut off or covered? Would frame one stop a scroll? If not, shorten the words or change layout and render again. Then show them, and queue only what they liked. Label realistic AI-made or altered media `syntheticMedia`; designed type and graphics don't need it.

**Say plainly:** it does graphics, type, drawn chat and terminal screens, cuts and transitions, captions, music and sound effects. No spoken voice, filmed-looking footage or talking avatar. On-screen text must be in a Latin alphabet.
