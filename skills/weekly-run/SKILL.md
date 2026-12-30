---
name: weekly-run
description: Review last week, write the next and queue it for approval. For "plan my week", "what should I post", "schedule my content", or a scheduled brand routine.
---

# Weekly run

1. `get_status` (includes the profile). No profile: use `start`. Reconnect needed: send the connect link and carry on with the other accounts.
2. If `posts` counts any failed, missed, unknown or already queued, read them with `list_posts`. Tell them about failed ones, with the reason; never requeue one without saying so. `unknown` may already be live: ask them to check first.
3. Review results with `analyse-and-grow` (2-3 lines, one decision). On Mondays with LinkedIn posts, ask for last week's numbers if none are saved (skip when unattended).
4. Plan against the pillars, winners due for reuse first. For fresh angles, ask for posts in their field they found good, or use vidIQ's outlier search if it is there (it spends credits: ask). Borrow the structure, never the words. Ask at most one question, only for what you can't know ("Anything happen this week worth sharing?"). Unattended: skip it and use the saved plan.
5. Write with `create-content`, reworked for each platform, never the same text everywhere. Set `test` on one or two posts.
6. Times: what worked for them, else spread across the week in their timezone; never several in one hour.
7. Media: use their uploads; make carousels, covers, graphic videos and clip edits with `studio` (free). If a post needs footage they lack, say what to film, one line each, or queue text. Ask before spending credits on generated media elsewhere.
8. `queue_posts`, fix `rejected`, then send: how many, what the week is about, the approval link. Queue X or anything else paid only if they chose it, and say what this week's will cost.

Platforms handled through vidIQ instead (free except X, see `start`): draft each with `vidiq_social_post_draft_create` and its `publishAt`, show them all, and call `vidiq_social_post_publish` only after their yes to what they saw (that schedules them).

Never say something is scheduled or posted unless a tool result shows it.
