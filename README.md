# Brand Builder

A plugin for AI agents that helps you build a personal brand. Say how you want to be known, and your agent plans, writes, designs, queues and measures posts. It draws the images, carousels and videos in code, so you never have to film or record anything.

It runs on your own computer. No server to rent, no posting service in between. Nothing goes out until you approve it.

> **Status:** early version (0.8.0). All tests run against stand-in platforms. It has not yet been run against a real platform or account.

![A post and two video frames made by the plugin](docs/images/made.jpg)

## What it does

- **Position and plan.** A few short questions, then a strategy, profile text to paste in and a week of posts.
- **Platform playbooks.** How to write for Instagram and LinkedIn: openings, shapes, what gets shared, and which common claims are unconfirmed.
- **Make.** Reels planned before they are made (who would send it, the first frame, the loop, one ask), from words or from your own screenshots with the camera moving in: a voiceover, moving backgrounds, chat and typing screens, transitions, timed captions, original music and sound effects, all drawn and synthesised by code. Carousels and covers too, in four themes.
- **Edit.** If you give it footage: trim, cut pauses, crop to 9:16, add captions and music.
- **Hand you what to post.** A page per platform with a Copy button for each text and the files beside it.
- **Publish for you** on the platforms you connect, through their own APIs.
- **Learn.** Reads results and comments where the platform allows it, and keeps the numbers you read off the app.

## What goes out by itself

| Platform | Connected | Not connected |
|---|---|---|
| LinkedIn, Reddit | You post (always) | You post |
| Instagram | Reels and video stories; photos and carousels you post | You post |
| Threads | Text; posts with pictures you post | You post |
| Facebook Page, YouTube, TikTok (to your inbox), Bluesky | The plugin posts | You post |
| X | Paid: $0.015 a post, $0.20 with a link | You post, free |

Connecting is optional. What each needs from you: [setup](docs/OWNER-SETUP.md). Prices and sources: [costs](docs/COSTS.md). Limits: [platform rules](docs/PLATFORM-RULES.md).

## Install

You need [Node.js](https://nodejs.org) 20 or newer. For video and images you also need ffmpeg:

| System | Command |
|---|---|
| Windows | `winget install Gyan.FFmpeg` |
| macOS | `brew install ffmpeg` |
| Linux (Debian, Ubuntu) | `sudo apt install ffmpeg` |

Automatic captions for your own footage are optional: `pip install faster-whisper`. The speech model downloads once, from Hugging Face.

A voiceover is optional too: `pip install kokoro-onnx`. The open Kokoro voice reads each scene's words on your computer. Its model (about 350 MB) downloads once, from the library's release page on GitHub. Without it, Linux and Mac fall back to the computer's basic voice, which sounds robotic.

### Claude Code

```
claude plugin marketplace add Akshat-Agrawal18/brand-builder-plugin
claude plugin install brand-builder@brand-builder
```

Restart Claude Code and say **"set up my brand"**. To update later: `claude plugin marketplace update brand-builder`, then `claude plugin update brand-builder@brand-builder`.

### Other MCP apps

Clone this repository, then add the server to your app's MCP settings:

```json
{
  "mcpServers": {
    "brand-builder": {
      "command": "node",
      "args": ["/path/to/brand-builder-plugin/server/dist/server.mjs", "--stdio"]
    }
  }
}
```

The server is already built, so there is no `npm install` step.

### Try it with pretend accounts

From a clone of this repository. Nothing real is contacted.

```
node server/dist/server.mjs --demo
```

Open the link it prints and try connecting, approving and the settings.

## Connect your accounts (optional)

Platforms only accept posts from a registered app, so if you want one posted for you, you register it once. Put the keys in `~/.brand-builder/keys.env` (start from [`server/keys.example.env`](server/keys.example.env)). Bluesky needs only an app password and Threads only a pasted token. The steps are in [setup](docs/OWNER-SETUP.md).

Posts go out only while your AI app is open. A missed time is never posted late.

## You stay in control

![The connect page and the approval page](docs/images/pages.jpg)

- The agent queues posts and **you approve them on a web page**, a week at a time. The agent has no tool that approves.
- **Autopilot** is off by default. Replies, paid promotions and choices a platform requires of you still wait.
- **Pause everything** with one button. The agent can pause, not resume.
- A failed post is never retried by itself.
- On Reddit: one community per post, no copies in other communities, at most two a day, no votes or comments.
- No follows, likes, DMs, auto-comments, engagement pods or bought followers.

## Things to ask

- "Set up my brand"
- "Plan my week"
- "Make a reel about what I learned this week"
- "Edit this video and add captions"
- "What worked last week?"
- "Reply to my comments"

## Your data

Everything stays in `~/.brand-builder` on your computer. Sign-in tokens are encrypted on disk. There is no tracking. Finished videos and images are in `~/.brand-builder/renders`.

## Limits

- On-screen text supports the Latin alphabet only.
- No AI-generated footage, filmed-looking people or places, or talking avatars. It never copies your voice.
- Captions and music have not been checked with a real speech model or by ear.
- The Instagram upload, trial reels, collaborators and the AI label have only run against stand-in platforms. After your first trial reel, check in Instagram that it went out as a trial.
- No comment-to-DM replies and no ads.
- Reddit: no results or comments are read, and photos or videos are added by hand on Reddit's screen. Its filled-in screen has not been checked with a signed-in account; if the text box is empty, paste (the text is copied for you).

## Development

```
cd server
npm install
npm test
npm run build   # rebuilds dist/ and THIRD-PARTY-NOTICES.md
```

| Folder | What is in it |
|---|---|
| `skills/` | the six skills the agent follows |
| `server/src/` | MCP server, web pages, publisher and studio |
| `server/dist/` | the built server the plugin runs |
| `server/assets/` | fonts and the image renderer |
| `docs/` | costs, setup and platform rules |

## Contributing

Issues and pull requests are welcome. Please run the tests first and follow the [code of conduct](CODE_OF_CONDUCT.md). For a security problem, open an issue without the details and ask for a private way to send them.

## Licence

[MIT](LICENSE), copyright (c) 2026 Akshat Agrawal. Fonts, the image renderer and bundled packages keep their own licences, listed in [third-party notices](THIRD-PARTY-NOTICES.md).

Platform names are trademarks of their owners. This project is not affiliated with or endorsed by any of them.
