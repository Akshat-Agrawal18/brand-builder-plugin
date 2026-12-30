---
name: create-content
description: Write posts, captions, short-video scripts, carousels and titles in the person's voice, per platform. For drafting or improving social content.
---

# Create content

Use the brand profile (in `get_status`): their voice, first person, their words.

Writing for Instagram: read [references/instagram.md](references/instagram.md). For LinkedIn: [references/linkedin.md](references/linkedin.md).

- **One idea.** Two ideas are two posts.
- **The first line earns the second:** a result, a mistake, a surprising fact, a clear opinion.
- **Someone would pass it on:** name who, and why they would send or save it. No answer, weak draft.
- **Specific beats general:** "My build broke 14 times on one line", not "Debugging is hard".
- **Give one thing** (lesson, method, laugh, honest look), then stop.
- **One real ask at most** ("Which would you pick?"). No "comment YES" bait.
- **True only.** No invented stories, numbers, testimonials or urgency. Set `syntheticMedia` for AI-made media and `brandedContent` or `yourBrand` for paid or own-business posts. Facebook, Threads, LinkedIn, X, Bluesky and Reddit get no label from this plugin, so say it in the text too ("#ad", "made with AI").
- Never copy someone's post, script or music. Borrow the shape, not the words.
- **Reddit:** write for one community and check its rules (self-promotion, flair). Plain title, no hashtags, say if it is their own project. Set `options.subreddit` and `options.title`; they press Post on Reddit.

Before queuing, reread as a stranger scrolling: would you stop, and know who this is afterwards? Cut filler, stacked adjectives and hype. `queue_posts` may return `tips`; fix what they are right about and queue the rest as is.

One real event can feed a week (short video of the moment, carousel of the method, LinkedIn story of the lesson, one-line opinion), each written fresh. Platform shapes and limits: [references/formats.md](references/formats.md). Video, carousel or cover: `studio` skill.

```
0-2s   Hook on screen
2-20s  Show it, three beats at most
last   Payoff, one line of what next
Scenes for make_media; caption: one line + 2-4 tags
```

Make the video yourself with `make_media` as the `studio` skill says: drawn screens, motion, timed captions, music and sound effects. Never write a script that needs them to film or speak.
