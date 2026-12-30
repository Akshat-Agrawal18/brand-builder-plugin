# Setup

Everything runs on your own computer. There is no server to rent and no posting service in between.

**You can skip this whole page.** With nothing connected, every post waits for you with its text and files ready to copy and post.

Connect a platform only if you want it posted for you. Creating developer apps and accepting platform terms are yours to do. Menus change, so follow the platform's current screens.

For every platform that signs in through a browser, the return address is `http://localhost:8787/oauth/callback/<name>`.

| Platform (`name`) | What you do once | What then goes out by itself | Keys in `~/.brand-builder/keys.env` |
|---|---|---|---|
| Bluesky | Make an app password and paste it on the Connect page | Everything | none |
| Threads | At developers.facebook.com/apps make an app with the Threads use case, add yourself as a Threads tester and accept the invite in Threads, then press **Generate access token** under User Token Generator and paste it on the Connect page | Text posts and replies | none |
| Instagram (`instagram`) | Switch to a Creator or Business account and link it to a Facebook Page. Make a Meta app with Facebook Login | Reels, trial reels, video stories, replies | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` |
| Facebook Page (`facebook`) | The same Meta app | Text, links, photos, videos, replies | the same |
| YouTube (`youtube`) | At console.cloud.google.com switch on YouTube Data API v3 and YouTube Analytics API, set the consent screen to External and **In production**, make a web OAuth client | Videos and Shorts | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| TikTok (`tiktok`) | At developers.tiktok.com make an app with Login Kit for Desktop and the Content Posting API. TikTok has to approve it first | Video to your TikTok inbox; you tap Post | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` |
| X (`x`), **paid** | X developer console, OAuth 2.0 read and write, buy credits | Everything | `X_CLIENT_ID`, `X_CLIENT_SECRET` |

**LinkedIn and Reddit need no setup.** The plugin never signs in to them: you copy and post.

## Always by hand

- LinkedIn and Reddit: every post.
- Instagram photos and carousels: Instagram only takes a picture from a public web address, which would mean hosting your files online.
- Threads posts with pictures or video, for the same reason.
- Anything on a platform you have not connected.

The files are in `~/.brand-builder/to-post/`: one page per platform, with a Copy button for each text and the pictures, videos or PDF beside it.

## Not yet tried with real accounts

No real platform has been connected with these routes. In particular, check on your first try:

- **Instagram:** that Meta accepts the `localhost` return address while your app is in development mode, and that the reel upload goes through. Meta's page says this upload is only for apps using Facebook Login for Business.
- **Threads:** that your app's settings page shows the token button.
- **TikTok:** whether TikTok approves an app used by one person. Its sandbox does not cover public posting.
