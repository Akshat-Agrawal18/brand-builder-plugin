# What each platform allows (checked 29 December 2026)

Read from official pages, some as stored copies from October to December 2026. Rules change; check again before a review. For prices, see [costs](COSTS.md).

| Platform | Posts through this plugin | Results | Comments | Main limits |
|---|---|---|---|---|
| Instagram | Photo, carousel, Reel, story | Yes | Read, reply | Creator or Business account only; JPEG; media must sit at a public address; 100 posts a day |
| Facebook | Text, link, photos, video, Reel | Yes | Read, reply | Pages only, no personal profiles; 30 Reels a day |
| Threads | Text, image, video, carousel | Yes | Read, reply | 500 characters; 250 posts a day |
| YouTube | Video, Shorts | Yes | Read, reply | No community posts by API; 100 uploads a day per app |
| TikTok | Video to inbox; direct after audit | Account and recent videos | No | Unaudited apps: private only, 5 users a day; audience chosen by hand for every direct post |
| LinkedIn | Text, link, photos, video (your profile) | No | No | Sign-in lasts 60 days; personal results not open to these apps |
| X | Text, photos, video | Yes | No | $0.015 per post, $0.20 with a link; no auto likes or bulk follows; AI reply bots need X's written approval |
| Bluesky | Text, photos, video | Yes | Read, reply | App password sign-in (from general knowledge, not checked today) |
| Reddit | Nothing is sent: it opens Reddit's post screen filled in and you press Post | No | No | No new API apps since 31 October 2026; public API access ends March 2027; no copies across communities |

Changed recently: since 2 November 2026 YouTube no longer forces uploads from unverified apps to private.

## Reddit

- Apps now have to be built on Reddit's Developer Platform, which runs inside communities and is not a way to post from here.
- Reddit counts identical or very similar content across communities as automated spam. The server refuses a repeated title, text, link or file for 30 days, and allows two posts a day.
- Each community has its own rules (self-promotion, flair). Read them before posting.
- The filled-in link (`/r/<community>/submit?type=...&title=...`) is not an official API. Title and link filling were reported working by other projects; text filling is reported as unreliable, so the text is also copied. Not tested with a signed-in account.

## Sources

- https://developers.facebook.com/docs/instagram-platform/content-publishing/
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
