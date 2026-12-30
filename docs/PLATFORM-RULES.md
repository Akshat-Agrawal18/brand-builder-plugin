# What each platform allows (checked 29 and 30 December 2026)

Read from official pages, some as stored copies from October to December 2026. Rules change; check again before a review. For prices, see [costs](COSTS.md).

| Platform | Posts through this plugin | Results | Comments | Main limits |
|---|---|---|---|---|
| Instagram | Photo, carousel, Reel, trial reel, story | Yes | Read, reply | Creator or Business account only; JPEG; media must sit at a public address; 100 posts a day; 5 hashtags |
| Facebook | Text, link, photos, video, Reel | Yes | Read, reply | Pages only, no personal profiles; 30 Reels a day |
| Threads | Text, image, video, carousel | Yes | Read, reply | 500 characters; 250 posts a day |
| YouTube | Video, Shorts | Yes | Read, reply | No community posts by API; 100 uploads a day per app |
| TikTok | Video to inbox; direct after audit | Account and recent videos | No | Unaudited apps: private only, 5 users a day; audience chosen by hand for every direct post |
| LinkedIn | Text, link, photos, video, PDF document (your profile) | No | No | Sign-in lasts 60 days; personal results not open to these apps |
| X | Text, photos, video | Yes | No | $0.015 per post, $0.20 with a link; no auto likes or bulk follows; AI reply bots need X's written approval |
| Bluesky | Text, photos, video | Yes | Read, reply | App password sign-in (from general knowledge, not checked today) |
| Reddit | Nothing is sent: it opens Reddit's post screen filled in and you press Post | No | No | No new API apps since 31 October 2026; public API access ends March 2027; no copies across communities |

Changed recently: since 2 November 2026 YouTube no longer forces uploads from unverified apps to private.

## Instagram extras

- Trial reels are sent with `trial_params` (`MANUAL` or `SS_PERFORMANCE`). Meta announced this for the Facebook Login version of the API; this plugin uses Instagram Login, where it is not confirmed.
- `is_ai_generated` sets the AI label; `collaborators` takes up to 3 usernames; `alt_text` is sent for single photos.
- Meta's developer pages still allow 30 hashtags; the app has capped captions at 5 since December 2025, so the plugin uses 5.
- Skip rate and watch time are asked for Reels only.

## LinkedIn documents

The slides are put into one PDF and uploaded with the Documents API. LinkedIn allows up to 100 MB and 300 pages. Its pages do not say outright that a posting-only sign-in may upload one; not tried with a real account.

## Reddit

- Apps now have to be built on Reddit's Developer Platform, which runs inside communities and is not a way to post from here.
- Reddit counts identical or very similar content across communities as automated spam. The server refuses a repeated title, text, link or file for 30 days, and allows two posts a day.
- Each community has its own rules (self-promotion, flair). Read them before posting.
- The filled-in link (`/r/<community>/submit?type=...&title=...`) is not an official API. Title and link filling were reported working by other projects; text filling is reported as unreliable, so the text is also copied. Not tested with a signed-in account.

## Sources

- https://developers.facebook.com/docs/instagram-platform/content-publishing/
- https://developers.facebook.com/docs/instagram-platform/changelog
- https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/documents-api
- https://www.socialmediatoday.com/news/instagram-implements-new-limits-on-hashtag-use/808309/
- https://developers.facebook.com/documentation/instagram-platform/app-review
- https://developers.facebook.com/documentation/development/graph-api/overview/access-levels
- https://developers.facebook.com/documentation/video-api/guides/reels-publishing
- https://developers.facebook.com/documentation/pages-api/posts
- https://developers.facebook.com/documentation/threads/overview.md
- https://developers.google.com/youtube/data/revision_history
- https://support.google.com/cloud/answer/15549945
- https://developers.tiktok.com/docs/en/content-sharing-guidelines
- https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access
- https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
- https://docs.x.com/x-api/getting-started/pricing
- https://help.x.com/en/rules-and-policies/x-automation
- https://support.reddithelp.com/hc/en-us/articles/54353370049684-Changelog-October-8-2026
- https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy
- https://github.com/nygardk/react-share/pull/591 (title and link filling)
