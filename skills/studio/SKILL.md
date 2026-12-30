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

## Plan every Reel before rendering

Write these down, show them with the preview, then render:

1. **Goal:** followers for the person, or users for one of their public products. One of the two.
2. **Sent to whom:** the one friend who would get it, and why: "this is us", a warning that saves money or time, proof that surprises, or a useful checklist. No answer, no Reel.
3. **Frame one:** title of 9 words or fewer stating the stake, over the most striking real thing (their screenshot). No greeting or logo.
4. **Beats:** a new picture every 2-4 s, a turn near a third and again near two thirds (`swap`, a new `screen`). No dead air.
5. **Loop:** the last line leads back into frame one. No goodbye card.
6. **Ask:** one only, "send this to..." or "link in bio".
7. **Caption:** the topic in plain search words, then 3-5 hashtags.
8. **Series:** `kicker` "Part 1 of 5", same look on every part, parts of 20-40 s.
9. **Prediction:** one thing changed, and the skip rate and shares per reach they expect. Read it after 72 h.

Fix any "Reel check" note in the result before showing it.

For a product, show the product: `add_media` their screenshots, then `screen` scenes. `area` [x,y,w,h] picks a roughly square part so text is readable on a phone, `tap` [x,y] zooms in and circles a spot (shares of the whole screenshot, 0-1). `swap` crosses out the old (`items[0]`) and lands the new (`items[1]`). Screenshots must be real and hold nothing private.

## A voiceover

Set `voice: "auto"` (or a Kokoro voice id such as `am_michael`, `af_heart`, `bm_george`). Each scene then lasts as long as its line. Spell a hard name the way it sounds: `[Akshat|Uck-shut]` shows the first and reads the second. Write numbers as words. It is a machine voice, not theirs: never call it theirs. If the result says the basic voice was used, tell them and give the one install line.

## The character hook (after "the Kumar method")

A film-trailer treatment of a plain claim, told in short calm lines. Use `punch` scenes (`headline` 1-3 words, `say` the line), `music.style: "tense"`, and a dark look. `media_id` on `punch` puts their logo or cut-out in red backlight as the character.

1. **Address:** "This is a message to every ..." a group people recognise.
2. **Name:** their own.
3. **Plain truth:** an ordinary fact about them that makes the next line unlikely.
4. **Proof:** real `screen` scenes.
5. **Mission:** what they are coming for, something they could fail at. `flash: true` on this turn.
6. **Human beat:** one honest weakness, said straight.
7. **Button:** three words or fewer, and the one ask.

Write every line new for them; a copied script reads as a knock-off. Every claim true. No invented person or backstory.

## A complete reel from words alone

No footage needed. Make every reel finished:

- Mix the screens: `chat` (a conversation typing itself; `items` alternate, the asker first), `terminal` (`items`; lines starting `$ ` type key by key), `number` (counts up), `list`, `cover`, `end`. A screen shows an example, so never invent a customer's message, a result or a figure.
- Give each scene `say`: one short sentence, shown word by word as captions, and read aloud when `voice` is "auto".
- `transition: "slide"` and `music.style`. Sound effects, moving backgrounds and a slow camera push come by default.
- Drawn screens are examples; `screen` shows their real ones. No filmed people or places.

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

**Say plainly:** it does graphics, type, drawn chat and terminal screens, cuts and transitions, captions, music and sound effects. No copy of their voice, filmed-looking footage or talking avatar. On-screen text must be in a Latin alphabet.
