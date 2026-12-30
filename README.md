# Brand Builder

A plugin for AI agents that helps you build a personal brand. Say how you want to be known, and your agent plans, writes, designs, edits, queues and measures posts through each platform's official API. Nothing goes out until you approve it.

> **Status:** early version (0.6.0). All tests run against stand-in platforms. It has not yet been run against a real platform or account.

![A post and two video frames made by the plugin](docs/images/made.jpg)

## What it does

- **Position and plan.** A few short questions, then a strategy, profile text to paste in and a week of posts.
- **Platform playbooks.** How to write for Instagram and LinkedIn: openings, shapes, what gets shared, and which common claims are unconfirmed.
- **Make.** Reels, shorts, carousels and covers in four themes, with motion and original music.
- **Edit.** Trim your footage, cut pauses, crop to 9:16, add captions and music.
- **Publish.** Instagram, Facebook Pages, Threads, YouTube, TikTok, LinkedIn, X (paid) and Bluesky.
- **Instagram trial reels, collaborators and AI label.** Shown on the approval page before you say yes. They need the online server, usually paid.
- **LinkedIn swipeable documents.** Your slides become one PDF post.
- **Reddit.** No sign-in. It writes the post and opens Reddit's post screen filled in; you press Post.
- **Learn.** Reads results and comments where the platform allows it, compares each post with your own usual one, and keeps the numbers you read off LinkedIn.

Each platform allows different things. See [what each one allows](docs/PLATFORM-RULES.md).

## What it costs

The plugin is free, and setup offers only free routes. Paid ones are there when you ask.

| Route | Cost |
|---|---|
| Bluesky, Reddit, YouTube, LinkedIn, Facebook Page, from your own computer | Free |
| Instagram, Threads, TikTok through vidIQ's free plan, if your app has vidIQ | Free |
| Instagram, Threads, TikTok through this plugin | Needs a server online, usually paid ($85 a month on Render at the suggested size, plus disk) |
| X | Paid: $0.015 a post, $0.20 with a link, and reading results costs too |

LinkedIn and Facebook from your own computer are not confirmed. Details, sources and the date checked: [costs](docs/COSTS.md).

## Install

You need [Node.js](https://nodejs.org) 20 or newer. For video and images you also need ffmpeg:

| System | Command |
|---|---|
| Windows | `winget install Gyan.FFmpeg` |
| macOS | `brew install ffmpeg` |
| Linux (Debian, Ubuntu) | `sudo apt install ffmpeg` |

Automatic captions are optional: `pip install faster-whisper`. The speech model downloads on first use.

### Claude Code

```
claude plugin marketplace add Akshat-Agrawal18/brand-builder-plugin
claude plugin install brand-builder@brand-builder
```

Restart Claude Code and say **"set up my brand"**. It connects the free platforms; ask if you want a paid one.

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

## Connect your real accounts

Platforms only accept posts from a registered app, so someone has to register one with each platform, once. Registering is free; start with the free routes above and skip X unless you want to pay for it. Put the keys in `~/.brand-builder/keys.env` (start from [`server/keys.example.env`](server/keys.example.env)). Bluesky needs only an app password. The steps are in [owner setup](docs/OWNER-SETUP.md).

If you put the server online (usually a paid host), other people just log in: no keys or settings on their side.

When it runs on your own computer:

- posts go out only while your AI app is open
- Instagram, Threads and TikTok need the online server
- some platforms refuse a `localhost` return address

## You stay in control

![The connect page and the approval page](docs/images/pages.jpg)

- The agent queues posts and **you approve them on a web page**, a week at a time. The agent has no tool that approves.
- **Autopilot** is off by default. Replies, paid promotions and choices a platform requires of you still wait.
- **Pause everything** with one button. The agent can pause, not resume.
- A missed time is never posted late, and a failed post is never retried by itself.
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

Everything stays in `~/.brand-builder` on the computer or server that runs it. Sign-in tokens are encrypted on disk. There is no tracking. Finished videos and images are in `~/.brand-builder/renders`.

## Limits

- On-screen text supports the Latin alphabet only.
- No AI-generated footage or talking avatars.
- Captions and music have not been checked with a real speech model or by ear.
- Trial reels, collaborators, the AI label and LinkedIn documents have only run against stand-in platforms. After your first trial reel, check in Instagram that it went out as a trial.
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
| `docs/` | costs, owner setup and platform rules |

## Contributing

Issues and pull requests are welcome. Please run the tests first and follow the [code of conduct](CODE_OF_CONDUCT.md). For a security problem, open an issue without the details and ask for a private way to send them.

## Licence

[MIT](LICENSE), copyright (c) 2026 Akshat Agrawal. Fonts, the image renderer and bundled packages keep their own licences, listed in [third-party notices](THIRD-PARTY-NOTICES.md).

Platform names are trademarks of their owners. This project is not affiliated with or endorsed by any of them.
