# Owner setup (done once, by you)

Creating developer accounts, accepting platform terms and submitting reviews are yours to do. Menus change, so follow the platform's current screens.

**Free first.** On your own computer, register only LinkedIn, YouTube and Facebook (Bluesky and Reddit need nothing) and skip section 1. Instagram, Threads and TikTok need the server online, and X charges per post: see [costs](COSTS.md) before starting either.

## 1. Put the server online (usually paid)

Any host that runs the `server/Dockerfile`, gives an https address and keeps a disk at `/data`. An always-on server with a disk is usually a paid plan. Run one copy only. The image includes ffmpeg and the caption model's library; give it at least 2 CPU cores and 4 GB of memory, since rendering video is heavy.

```
cd server && npm install && npm run build      # already built in dist/
```

Set as secrets: `BB_PUBLIC_URL` (your https address), `BB_ENCRYPTION_KEY` (a long random string; keep a copy), `BB_OPERATOR_NAME`, `BB_CONTACT_EMAIL`.

Read and edit `/privacy`, `/terms` and `/data-deletion` (in `server/src/web/pages.js`) before any review. They are drafts, not legal advice.

For every platform below, the redirect address is `https://YOUR-ADDRESS/oauth/callback/<name>`.

Suggested order, free ones first: Bluesky (nothing to do), LinkedIn, YouTube, Facebook. Only with the server online: Instagram and Threads, TikTok. Only if you want to pay: X.

## 2. Register each platform

| Platform (`name`) | Where | What to switch on | Keys to set |
|---|---|---|---|
| LinkedIn (`linkedin`) | linkedin.com/developers | Products: Share on LinkedIn, Sign In with OpenID Connect. It asks for a LinkedIn Page to attach the app to | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` |
| YouTube (`youtube`) | console.cloud.google.com | YouTube Data API v3 and YouTube Analytics API; consent screen External, status **In production** (in Testing, sign-ins die after 7 days); web OAuth client | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Instagram (`instagram`) | developers.facebook.com/apps | Instagram API with Instagram Login; add your account as a tester | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` |
| Threads (`threads`) | same Meta dashboard | Threads use case; add yourself as a tester | `THREADS_APP_ID`, `THREADS_APP_SECRET` |
| Facebook (`facebook`) | same Meta dashboard | Facebook Login; pages_show_list, pages_read_engagement, pages_read_user_content, pages_manage_posts, pages_manage_engagement, read_insights | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` |
| TikTok (`tiktok`) | developers.tiktok.com | Login Kit and Content Posting API; user.info.basic, user.info.stats, video.list, video.upload | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` |
| X (`x`), **paid** | X developer console | OAuth 2.0, read and write; buy credits | `X_CLIENT_ID`, `X_CLIENT_SECRET` |

A platform with no keys simply doesn't show a button.

## 3. Before other people can use it

| Platform | Your own account | Other people |
|---|---|---|
| Instagram, Threads, Facebook | Works with a role on the app, no review | App Review for each permission, plus Meta Business Verification |
| YouTube | Works (you will see an "unverified app" warning) | Google verification; until then 100 users in total |
| TikTok | App review for the permissions first | Direct public posting needs an audit (then set `TIKTOK_AUDITED=1` and add `video.publish`). TikTok does not audit personal or team tools, so it must be a product for a wide audience |
| LinkedIn | Works | Works (reconnect every 60 days) |
| X | Works, you pay per post | Works, you pay for their posts too. Leave its keys empty to switch it off |
| Bluesky | Works | Works |

## 4. Give it to people

```
node scripts/make-release.mjs https://YOUR-ADDRESS
```

`release/brand-builder` holds only the skills and your address. Or they add `https://YOUR-ADDRESS/mcp` as a custom connector. Sign-ins may only return to claude.ai, claude.com, chatgpt.com or the user's own computer; change with `BB_ALLOWED_REDIRECT_HOSTS`.

## Limits of this first version

One JSON file for storage (fine for a small group, not thousands). Uploads are held in memory while saving, so give the server enough for your largest video. YouTube allows 100 uploads a day for your whole app.
