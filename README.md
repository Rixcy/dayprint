# ![Dayprint](docs/dayprint.jpg)

<p align="center">
  <strong>A daily newspaper for one.</strong><br>
  Read world news, AI releases and an optional work recap in one illustrated edition.<br>
  <a href="https://dayprint.rickbooth.me">dayprint.rickbooth.me</a>
</p>
<p align="center">
  <a href="#connect-via-mcp">Connect via MCP</a> ·
  <a href="#install-the-skill">Install the skill</a> ·
  <a href="#try-it-without-an-agent">Try without an agent</a> ·
  <a href="#design-your-paper">Layouts</a> ·
  <a href="#privacy">Privacy</a>
</p>

## Connect via MCP

**No install, GitHub account or API key needed.** In a chat that supports remote MCP servers, add a connector named **Dayprint**. Choose **Streamable HTTP** with no authentication and paste this server URL:

```text
https://dayprint.rickbooth.me/mcp
```

Then ask for a paper:

> Print my Dayprint as a comic strip. Pick four recent stories about AI and space. Lead with a discovery.

Your chat picks stories from [six public feeds](site/wire.js). Dayprint gives you a link to the paper, and chats that support MCP Apps can show it inline. Try asking for the same stories as a broadsheet, magazine or briefing. **Anyone with the link can read it** until the news update it uses is seven days old. Select **Print or save PDF** in the browser to keep a copy.

For a work recap, custom layout or permanent archive, [install the local skill](#install-the-skill). Just curious? [Pick a layout and copy a one-off prompt](https://dayprint.rickbooth.me/#demo) to try in your chat without connecting anything.

## Install the skill

Dayprint is an [Agent Skill](skills/printing-the-day/SKILL.md) for **Claude Code, Codex, Cursor, GitHub Copilot CLI, OpenCode and Amp**. You’ll need a browser and an agent that can run Python 3.10+ with time zone data. Dayprint doesn’t need a separate API key.

Run this in your project folder. The [installer](https://github.com/vercel-labs/skills) needs Git and Node.js 22.20+. Choose your agent and **Project** if prompted.

```sh
npx skills add Rixcy/dayprint
```

Open a new chat in that project and say **“Print my Dayprint.”** Your first request opens the [setup wizard](#design-your-paper) in your browser. Save your choices, then ask again for today’s paper.

| Agent | Type in chat |
| --- | --- |
| Claude Code | `/printing-the-day` |
| Codex CLI or IDE | `$printing-the-day` |
| Cursor Agent | `/printing-the-day` |
| Copilot CLI | `/printing-the-day` |
| OpenCode | `@printing-the-day` |
| Amp | `Print my Dayprint` |

<details>
<summary>Install without Node.js</summary>

With a recent GitHub CLI, run `gh skill install Rixcy/dayprint printing-the-day` and choose your agent. In Amp you can also run `amp skill add Rixcy/dayprint`.

To install by hand, copy the entire [printing-the-day folder](skills/printing-the-day) into `.claude/skills/` for Claude Code or `.agents/skills/` for the other agents above. Keep the scripts, fonts and illustrations alongside `SKILL.md`.

</details>

## Try it without an agent

For a paper made from public news, you only need a browser, Python 3.10+ and time zone data. [Download the ZIP](https://github.com/Rixcy/dayprint/archive/refs/heads/main.zip), unzip it and run these commands from the folder containing this README:

```sh
cd skills/printing-the-day/scripts
python3 dayprint.py serve
```

Choose a layout and at least one news topic, click **Save setup**, then **Print from public feeds**. Dayprint picks stories from [ten public feeds](skills/printing-the-day/scripts/wire.py), including BBC News, NASA and OpenAI, and links to the originals. This uses **no model tokens** and never reads your work accounts.

Press Ctrl+C to stop the reader. Run `python3 dayprint.py serve` from the same `scripts` folder to reopen your archive.

## Design your paper

![Dayprint’s setup wizard previews a four-panel Comic strip with a fox reporter](docs/setup.jpg)

1. Choose a classic **Broadsheet**, a **Magazine** with an illustrated cover, a **Comic strip** with a fox reporter or a numbered **Briefing**. Or design your own with custom type, ink colour and up to three columns.
2. Pick AI, world news, technology or science. To include work, tell your agent what it may read. Try “my pull requests in org/app” for GitHub or “only #design and #release” for Slack.
3. Name your paper, set your time zone and choose today or yesterday for your work recap. Try an editor’s note like “Lead with decisions waiting on me, then cover AI coding tools.”

Already printed today? You can **update the latest edition**, **keep it and print another** or **preview tomorrow** using what’s known now. Click the date to browse past editions. Download a single HTML file to read offline, or use the print button to save a PDF.

## More ways to print

Run these [Python commands](skills/printing-the-day/scripts/dayprint.py) from the folder containing this README.

<details>
<summary>Read the sample paper offline</summary>

```sh
python3 skills/printing-the-day/scripts/dayprint.py render < examples/edition.json > paper.html
```

Open `paper.html` to read *The Night Mail*. To turn the same stories into a comic, change `"layout": "broadsheet"` to `"layout": "comic"` in [the sample](examples/edition.json) and run the command again. All illustrations ship with Dayprint. The sample stories and wizard previews are fictional.

</details>

<details>
<summary>Send stories from your own app</summary>

Pipe one JSON object to `render` on standard input. It writes a self-contained HTML file to standard output without opening the wizard, touching your archive, fetching sources or calling a model. Your app chooses what to include. Invalid input exits nonzero with a message on standard error.

Supply a paper `title`, a `day` in `YYYY-MM-DD` format and 1–10 `stories`, lead first. Each story needs `section`, `title`, `byline`, an HTTPS `url` and a `date` on the issue day or up to seven days earlier. You can add `text`, a short `note` or a second credit in `via` with its own `byline` and `url`.

Choose `broadsheet`, `magazine`, `comic`, `brief` or `custom` for `layout`. For `custom`, include the wizard’s `custom` settings. Set `art` to `train`, `dish` or `beacon`. The comic uses its own illustrated panels, so you can leave `art` out.

</details>

<details>
<summary>Schedule a daily edition</summary>

Dayprint installs no schedule. After setup, point your scheduler at this command for a public-feed edition:

```sh
python3 skills/printing-the-day/scripts/dayprint.py print --action daily
```

It writes `latest.html` in your Dayprint folder and skips days that already have a regular edition. A preview alone doesn’t block it. For work coverage, schedule **“Print my Dayprint with --action daily”** through your agent in the same workspace instead.

</details>

## Privacy

**Hosted editions use public news only.** The MCP server accepts topic filters, a news update ID, story numbers and a layout. It caches public stories on Cloudflare. The link carries your selection and reading order, so Dayprint doesn’t store a personal archive. Your chat’s usual usage limits and fees apply.

**The local skill leaves work sources off by default.** The wizard detects tools by name without reading or connecting accounts. For GitHub, Slack, Notion, calendars, agent threads and other work tools, you choose which to include and what your agent may read. Never enter passwords or tokens in the wizard.

Printing from public feeds never reads work accounts. When your agent writes an issue, it sees your preferences and the material it gathers through its existing tools. Your usual agent usage applies. Check **Sources** at the foot of the paper for missing coverage.

Dayprint saves editions and preferences in `~/.dayprint` on the machine running it. Set `DAYPRINT_HOME` to use another folder. In an Amp orb, the skill uses that thread’s `.amp/in/orb-backup/dayprint`. Keep the reader and exports private: Dayprint doesn’t encrypt the archive, and disabling a source won’t remove it from past editions.

## Contributing

Please use fictional stories in examples and screenshots. Run the offline tests before opening a pull request:

```sh
python3 -m unittest discover -s tests
```

For the site and MCP server, use Node.js 22.19+ and run:

```sh
cd site
npm ci
npm test
npm run build
```

Run `npm run preview` after building so the in-chat reader gets the same asset headers as the deployed Worker. Trigger the scheduled event in Cloudflare’s Local Explorer to populate the local news feed. Each five-minute slot checks one publisher. Readers share the cached results and never trigger a refresh.

---

Dayprint uses the [MIT License](LICENSE). [Newsreader](skills/printing-the-day/assets/newsreader-OFL.txt), [DM Sans](skills/printing-the-day/assets/dmsans-OFL.txt), [UnifrakturMaguntia](skills/printing-the-day/assets/unifrakturmaguntia-OFL.txt) and [Bangers](skills/printing-the-day/assets/bangers-OFL.txt) ship under the SIL Open Font License 1.1.
