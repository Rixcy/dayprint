# ![Dayprint](docs/dayprint.jpg)

<p align="center">
  <strong>A daily newspaper for one.</strong><br>
  Your work, AI releases and world news on an illustrated front page you can read offline.
</p>
<p align="center">
  <a href="#install-the-skill">Install</a> ·
  <a href="#design-your-paper">Setup wizard</a> ·
  <a href="#run-with-python">Python CLI</a> ·
  <a href="#privacy">Privacy</a>
</p>

## Install the skill

Dayprint runs as an [Agent Skill](skills/printing-the-day/SKILL.md) or a standalone Python CLI. You need Python 3.10 or newer, time zone data and a modern browser. There’s nothing to build and no separate API key.

In **Amp**, run this in the workspace where you want your paper:

```sh
amp skill add Rixcy/dayprint
```

Already downloaded the repo? Run `amp skill add ./` from its root instead.

In **Claude Code**, copy [printing-the-day](skills/printing-the-day) into your project’s `.claude/skills/` and run `/printing-the-day`. Keep the whole folder together, including the scripts, fonts and illustrations.

## Design your paper

In a new session, say **“Print my Dayprint.”** Your first request opens the setup wizard. Save your choices, then repeat the request to get today’s edition.

![Dayprint’s setup wizard previews a four-panel Comic strip with a fox reporter](docs/setup.jpg)

1. Pick a classic **Broadsheet**, a **Magazine** with an illustrated cover, a **Comic strip** with one panel per story or a numbered **Briefing**. Or design your own with a nameplate, lead story layout, ink colour and up to three columns.
2. Pick from AI, world news, technology and science. To include work, tell your agent exactly where to look, like “my pull requests in org/app” or “only #design and #release”.
3. Name your paper, set your time zone and choose today or yesterday for your work recap. Try an editor’s note like “Lead with decisions waiting on me, then cover AI coding tools.”

Ask again on the same day and Dayprint offers to **update the latest edition**, **print another** or **preview tomorrow** using only what’s known now. In the reader, click the date to open your archive. Download a single HTML file for offline reading, or print the page to paper or PDF.

## Run with Python

The [CLI](skills/printing-the-day/scripts/dayprint.py) works on its own. Run these commands from the root of this repo.

### Read today’s news without an agent

```sh
python3 skills/printing-the-day/scripts/dayprint.py serve
```

Choose at least one news topic, save your setup and click **Print from public feeds**. Dayprint ranks recent stories from [ten RSS and Atom feeds](skills/printing-the-day/scripts/wire.py) locally and links to the originals. This uses **no model tokens**. Press Ctrl+C to stop the reader. Run `serve` again to return.

### Print the sample offline

```sh
python3 skills/printing-the-day/scripts/dayprint.py render < examples/edition.json > paper.html
```

Open `paper.html` to read *The Night Mail*. To turn the same stories into a comic, change `"layout": "broadsheet"` to `"layout": "comic"` in [the sample](examples/edition.json) and run the command again. All illustrations ship with Dayprint. The sample stories and wizard previews are fictional.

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

**Work sources are off by default.** The wizard detects tools by name without reading or connecting accounts. For GitHub, Slack, Notion, calendars, agent threads and other work tools, you choose which to include and what your agent may read. Never enter passwords or tokens in the wizard.

Printing from public feeds never reads work accounts. When your agent writes an issue, it sees your preferences and the material it gathers through its existing tools. Your usual agent usage applies. Check **Sources** at the foot of the paper for missing coverage.

Dayprint saves editions and preferences in `~/.dayprint` on the machine running it. Set `DAYPRINT_HOME` to use another folder. In an Amp orb, the skill uses that thread’s `.amp/in/orb-backup/dayprint`. Keep the reader and exports private: Dayprint doesn’t encrypt the archive, and disabling a source won’t remove it from past editions.

## Contributing

Please use fictional stories in examples and screenshots. Run the offline tests before opening a pull request:

```sh
python3 -m unittest discover -s tests
```

---

Dayprint uses the [MIT License](LICENSE). [Newsreader](skills/printing-the-day/assets/newsreader-OFL.txt), [DM Sans](skills/printing-the-day/assets/dmsans-OFL.txt), [UnifrakturMaguntia](skills/printing-the-day/assets/unifrakturmaguntia-OFL.txt) and [Bangers](skills/printing-the-day/assets/bangers-OFL.txt) ship under the SIL Open Font License 1.1.
