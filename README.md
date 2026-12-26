# ![Dayprint](docs/dayprint.jpg)

<p align="center">
  <strong>A daily newspaper for one.</strong><br>
  Read world news and AI releases as a broadsheet, magazine, comic strip or briefing.<br>
  <a href="https://dayprint.rickbooth.me">Preview the layouts</a> ·
  <a href="https://dayprint.rickbooth.me/#demo">Try it once</a>
</p>

## Connect via MCP

No installation needed. Add **Dayprint** to your chat’s remote MCP servers using **Streamable HTTP** with **no authentication**.

```text
https://dayprint.rickbooth.me/mcp
```

> Print my Dayprint as a comic strip. Pick four recent stories about AI and space.

Hosted editions use public news only. Anyone with the link can read your paper for up to seven days.

## Install the skill

For a local archive, custom layouts or work recaps, run this in your project with Git, Node.js 22.20+ and Python 3.10+:

```sh
npx skills add Rixcy/dayprint
```

Choose your agent (Claude Code, Codex, Cursor, GitHub Copilot CLI, OpenCode or Amp) and **Project** if prompted.

In a new chat, say **“Print my Dayprint.”** Save your preferences, then ask again. Work sources are off by default.

[Full guide](docs/guide.md) · [Python only](docs/guide.md#try-it-without-an-agent) · [Privacy](docs/guide.md#privacy) · [MIT licence](LICENSE)
