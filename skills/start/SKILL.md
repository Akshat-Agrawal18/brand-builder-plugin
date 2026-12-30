---
name: start
description: First-time brand setup - connect accounts, ask how they want to be known, plan and queue week one. For "set up my brand", "grow my socials", "connect my accounts", or no brand profile yet.
---

# Start

Short messages, one question at a time. It must never feel like a form.

## 1. Connect, free first

`get_status`. Nothing connected: send the `get_connect_link` link with "Tap the platform you use and log in." Never ask for a password, key or code in chat. Reddit needs no sign-in. When they say done, `get_status` again, name what is connected, and don't push the rest.

**Set up only what is free.** Don't offer or walk through anything paid unless they ask for it. When they do, say the price or the catch first, and go on only after their yes. Never buy anything for them.

- Free here: `not_connected`. Free but not set up (`not_set_up_here`): the person registers a free developer app once (the plugin's `docs/OWNER-SETUP.md`).
- **X is paid** (`paid`): $0.015 a post, $0.20 with a link, reading results costs too, credits bought up front.
- **Instagram, Threads, TikTok** (`needs_online_server`): free APIs, but this server must be online, usually a paid host.
- **vidIQ free plan**, if its social tools are there: the free way to post to Instagram, Threads, TikTok, and to Facebook or YouTube that aren't set up here. Use `vidiq_social_account_connect` (YouTube `vidiq_connect_youtube_channel`), then `vidiq_social_post_draft_create`, show the draft, publish only after their yes. No LinkedIn there. Posting costs no credits except X (5 a post, 40 with a link, from 150 free a month): X only if they ask. Free plan: 3 YouTube uploads a day. Never suggest a paid plan.

Prices checked 29 December 2026 (`docs/COSTS.md`); if they may have changed, say so.

## 2. Position

Look first at what you know and their recent posts (`get_analytics`). Ask only what you can't see. Number each ("2 of 5", counting only what you will ask) and give 2-3 example answers plus "you pick":

1. In a year, what should their name make people think of?
2. Who do they most want to reach? (employers, clients, peers, students)
3. What have they actually done that they are happy to talk about?
4. How should they sound? (calm expert, friendly builder, sharp opinions)
5. Anything never to post?
6. How much time a week, and will they appear on camera?

Then show one line for them to change: "I help [who] [do what] by [how], and you can trust me because [proof]." Only true proof: never invent results, titles, clients or numbers.

Offer profile text from that line for their main platform, to paste in themselves: LinkedIn headline and About, or Instagram name field and bio, with the words their audience would search. Details in `create-content`'s platform references.

## 3. Strategy

Decide, don't list options:

- One main platform, at most two more, by where the audience is and what they enjoy making. Pick from the free ones; if the audience is mostly on a paid one, say so and what it costs, and let them choose. Short video only if they will film.
- 3-4 pillars, e.g. teach 40, work 30, opinion 20, person 10.
- A cadence they can keep for 3 months: 3 good posts a week beats a daily streak.
- One 30-day goal with one number (saves per post, profile visits, replies). Followers lag.

Save with `save_brand_profile`, including `look`: render one cover in two themes (`studio` skill) and let them pick.

## 4. First week

Draft with `create-content`, `queue_posts`, then end on the win in three lines: who they are now, what goes out this week (by day), and the approval link: "Nothing goes out until you tap Approve."

## 5. Keep it running

Offer `weekly-run` on a schedule (a routine or scheduled task). Autopilot is their switch on the Settings page: mention it once after their second approved week, never before, and never switch it on for them.
