# What costs money

Checked 29 December 2026 on each provider's own pages unless a line says otherwise. Some were stored copies from October to December 2026. Prices change: check the linked page before you pay.

Brand Builder itself is free (MIT). Setup offers only the free routes. Paid ones stay available when you ask for them.

## Platforms

| Platform | API price | Works on your own computer |
|---|---|---|
| Bluesky | No price found | Yes |
| Reddit | Nothing is sent; you press Post yourself | Yes |
| YouTube | No price listed; daily quota | Yes |
| LinkedIn | No price found | Likely. LinkedIn asks for https return addresses; localhost not confirmed |
| Facebook Page | No price found | Likely. Meta asks for https; its localhost exception not confirmed today |
| Instagram | No price found | No: Instagram fetches your media from a public address |
| Threads | No price found | No: https only (from a third-party guide, not confirmed on Meta's pages) |
| TikTok | No price found | No: the sign-in used here needs https |
| **X** | **Paid** | Yes, and you pay |

"No price found" means the pages read list none, not that the provider has promised it is free. No real account has been connected with this plugin yet.

## Paid walls

### X
- $0.015 a post, $0.20 a post with a link.
- Reading results costs too: $0.010 for your account, plus up to $0.005 a post. So X is left out of results unless you ask.
- No free tier is listed. You buy credits. A new account gets $20 of credit after saving a card.
- To keep it off, leave the `X_` keys empty.

### A server online
Needed for Instagram, Threads and TikTok, or to let other people use your copy.

- Render: the free instance has no disk (your sign-ins would be lost) and sleeps after 15 minutes, so it will not do. Paid instances start at $7 a month. The size [owner setup](OWNER-SETUP.md) asks for, 2 CPU and 4 GB, is $85 a month, plus $0.25 per GB of disk a month.
- A free option, **not tried with this plugin**: Oracle Cloud Always Free (2 OCPU, 12 GB memory, 200 GB storage). Signing up needs a card, not charged unless you upgrade. Oracle may take back a server that stays under 20% use for 7 days. You also need a domain name for the https address.
- Your own domain name is a yearly cost. A host's free address may be enough; whether platform reviews accept it is not confirmed.

### Reviews, to let other people sign in
No review fee found for Google, Meta or TikTok, and Google says it does not charge for verification. The walls are not money: Meta also verifies your business, and TikTok does not audit personal or team tools.

## vidIQ, a free way past the server

vidIQ is another company. If your AI app has its tools, its free plan can post where this plugin cannot without a paid server.

- $0, with 150 credits a month.
- Posting to Instagram, TikTok, Threads, Facebook Pages, YouTube and Bluesky costs 0 credits.
- X costs 5 credits a post, 40 with a link.
- Free plan: 3 YouTube uploads a day. No LinkedIn. Facebook Pages owned by a Meta business portfolio cannot be connected.
- Paid plans are $19 (Boost) and $49 (Max) a month, US list price. You do not need them to post.
- Not confirmed: how many accounts the free plan can connect.

## Free parts
Node.js, ffmpeg, the fonts, the music, and captions (faster-whisper) cost nothing. The AI app you run this in has its own pricing, not covered here.

## Sources
- https://docs.x.com/x-api/getting-started/pricing
- https://render.com/pricing and https://render.com/docs/llms-full.txt
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- https://docs.oracle.com/en-us/iaas/Content/GSG/Tasks/signingup_topic-Sign_Up_for_Free_Oracle_Cloud_Promotion.htm
- https://developers.google.com/youtube/v3/getting-started
- https://developers.google.com/identity/protocols/oauth2/web-server (localhost allowed)
- https://support.google.com/cloud/answer/13463817
- https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
- https://developers.facebook.com/documentation/facebook-login/security
- https://developers.tiktok.com/docs/en/login-kit-web
- https://docs.postqueen.ai/installation/providers/threads (third party)
- https://support.vidiq.com/en/articles/15082430-vidiq-mcp
- https://support.vidiq.com/en/articles/13928456-features-credits-by-plan
- https://vidiq.com/plans/
