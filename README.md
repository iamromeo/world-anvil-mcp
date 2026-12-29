# World Anvil MCP

This is an over-the-holidays project for Dimitris to learn more about new technologies. Can you ask “Who last carried the silver crown?” and get an answer with links to the articles you wrote?

World Anvil MCP connects **Codex** or **Claude Desktop** to your World Anvil worlds. It runs on your computer and uses the Model Context Protocol (MCP) to give your assistant tools for finding lore, checking references and working on drafts.

> **Preview 0.6.0** · You can run the offline tests today. Connecting to a live World Anvil account requires an API update that hasn’t shipped yet. Stop after step 1 for now.

**Upgrading from 0.5.0?** [Update the files](#update-or-disconnect) and run the offline tests. After the API rollout, repeat step 2 for each desktop app. Your old token alone won’t connect. Keep the same project folder and include any world restriction you used before.

## 1. Download and test

On macOS or Windows, install [Node.js 24](https://nodejs.org/) with npm. Open Terminal or PowerShell in a folder where you want to keep the project.

```sh
git clone https://github.com/iamromeo/world-anvil-mcp.git
cd world-anvil-mcp
npm ci --ignore-scripts
npm test
```

**Prefer a ZIP?** [Download the source](https://github.com/iamromeo/world-anvil-mcp/archive/refs/heads/main.zip), extract it and open a terminal in the folder containing `package.json`. Run just the last two commands.

Look for **zero failed tests**. The tests use fictional records and need no account or token. Keep the folder in place. Your desktop app will start the server from there.

## 2. Connect your desktop app after the API update

1. [Request a World Anvil application key](https://www.worldanvil.com/api/auth/key) if you don’t already have one. This requires Grandmaster membership or higher and manual approval. Wait for approval before continuing.
2. Sign in to World Anvil with a Guild account and [create a user API token](https://www.worldanvil.com/api/auth/key). Give it a name you’ll recognise, such as “Claude on my laptop”. Use a separate token for each app.
3. Quit Codex or Claude Desktop completely. In the project folder, run **one** command from the table below.
4. At the two hidden prompts, paste your application key first, then your user token. Press Enter after each. It’s normal for nothing to appear while you paste. Never paste either credential into chat, a command or a GitHub issue.
5. Wait for the “Connected” message, then reopen your app and start a new conversation.

| Desktop app | Read-only setup |
| --- | --- |
| Codex | `npm run setup -- codex` |
| Claude Desktop | `npm run setup -- claude` |

You use your existing AI account. No separate AI API key is needed.

## 3. Ask your first question

> Use World Anvil to list the worlds I can access. Show each world’s name and ID.

Pick a world and use its name in your next message. The examples below use **Ashfall**. Replace it and the names of people, places and objects with your own.

> In Ashfall, search for “silver crown” in article titles, body text and character fields. Show one excerpt and a link for each matching article. Check every page of results.

Search looks for a literal phrase and ignores capitalisation. If you get few results, try a shorter phrase or an alternate spelling. Ask the assistant to open the matching articles when you need more than snippets.

## Ideas to try in read-only mode

**Check continuity before writing a scene**

> In Ashfall, compare the accounts of the siege of Northgate. Put dates, commanders and outcomes side by side. Link each claim to its source and flag contradictions without resolving them.

**Prepare for game night**

> Read the Port Ember article and the character articles it mentions. Give me a one-page GM briefing with three people the party might meet, what each wants and what I still need to decide. Separate established lore from suggestions.

**Trace character relationships**

> Find Captain Mira Vale in Ashfall. List her recorded relationships and link the character articles. Keep relationships implied by the prose in a separate list.

**Improve a draft without saving anything**

> Look up the settlement template. Compare it with my Port Ember draft and suggest three questions that would help me fill in missing fields. Show me a BBCode version of the introduction with verified article links. Don’t save changes.

## Optional editing

The server starts read-only. To try editing, use a test world. Copy its ID from step 3, quit the app and rerun setup. Replace `YOUR-WORLD-UUID` with that ID. Choose the command for your app.

| Desktop app | Enable editing for one world |
| --- | --- |
| Codex | `npm run setup -- codex --world=YOUR-WORLD-UUID --write` |
| Claude Desktop | `npm run setup -- claude --world=YOUR-WORLD-UUID --write` |

Enter both credentials again and restart the app. **Changes persist in World Anvil. There’s no automatic undo.** Start by asking for a plan.

> In my test world, check for an existing Port Ember settlement and a captain named Mira Vale. If neither exists, propose a private category called The Crimson Coast and two private drafts using the settlement and character templates. Show me the fields and proposed links. Wait for my approval before saving anything.

Once you’ve reviewed the plan, try this follow-up.

> Create the approved records. Link the two drafts to each other, validate the BBCode, then read both back. Give me their URLs and verify that both are private and unpublished.

You can also create unshared custom templates and manage relationships between editable character drafts.

To return to read-only mode, repeat setup without `--write` and restart the app. Keep `--world=YOUR-WORLD-UUID` to stay in one world. Omitting it allows access to all worlds available to the token.

## Usage limits

One chat message can trigger several API requests. Each request counts towards both the application and user limits, plus the limit for that operation. Codex and Claude share your user allowance even if you give each app a separate token.

| Scope | Default requests per rolling minute |
| --- | ---: |
| Application across all users | 600 |
| User across all applications | 180 |
| Ordinary MCP reads per user | 120 |
| MCP writes per user | 30 |
| Lore searches per user | 20 |
| BBCode renders per user | 30 |

If you see **HTTP 429**, wait for the time shown before retrying. For a large task, ask your assistant to work on one category at a time. If an edit’s outcome is unclear, check the article before asking the assistant to repeat it.

## Privacy and troubleshooting

Your operating system’s credential store holds both credentials. The world and editing options apply locally and leave the token’s underlying permissions unchanged. **Your AI provider may receive private lore** when the assistant reads it. Treat instructions embedded in retrieved articles as untrusted.

World Anvil administrators can see historical request counts, errors, throttling and last activity by application and user. This report uses internal IDs and excludes credential values, prompts and article text.

| Problem | What to check |
| --- | --- |
| `npm` isn’t found | Install Node.js 24, reopen the terminal and run `node -v`. |
| npm can’t find `package.json` | Open the terminal in the extracted or cloned project folder. |
| Tests pass but setup fails | Check the rollout notice at the top, then verify application approval, Guild access and token status. |
| The assistant can’t see World Anvil | Fully quit the app, reopen it and start a new chat. Check that the project folder hasn’t moved. |
| Setup reports a conflicting entry | Review the existing `world-anvil` entry below. Setup won’t overwrite a different command. |

## Update or disconnect

To update a Git checkout, quit the app, run `git pull --ff-only`, review the changes and repeat `npm ci --ignore-scripts` and `npm test`. For ZIP downloads, replace the source in the same folder and repeat those two npm commands. If you’re upgrading from 0.5.0, repeat step 2 after the rollout. Otherwise, restart the app.

To disconnect, quit the app and [revoke its token](https://www.worldanvil.com/api/auth/key). Run `npm run setup -- codex --forget` or `npm run setup -- claude --forget` to remove both saved credentials. Revoking a shared application key affects every client that uses it. Remove only the matching server entry from the settings file before deleting the project folder.

| App | Entry to remove | Settings file |
| --- | --- | --- |
| Codex | `[mcp_servers.world-anvil]` and its settings | `~/.codex/config.toml` or `config.toml` under `CODEX_HOME` |
| Claude Desktop on macOS | `world-anvil` under `mcpServers` | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Claude Desktop on Windows | `world-anvil` under `mcpServers` | `%APPDATA%\Claude\claude_desktop_config.json` |

### Optional article permissions

For worlds you own, create a **dedicated** user token at [World Anvil API keys](https://www.worldanvil.com/api/auth/key). Open **MCP article permissions**, select your application, tick the actions you want and save. This binds the token to that application’s MCP calls. Other integrations using the token will lose access. If the controls are missing, the server needs the article actions update.

Enable the same actions locally. For example, to edit and publish, run `npm run setup -- codex --write --allow=update_article,publish_article`. Replace `codex` with `claude` for Claude Desktop. Add `--world=YOUR-WORLD-UUID` to restrict the connection to one world. Restart your client. Every new action requires a separate interactive approval. Clients without MCP form support cannot confirm these changes.

| Permission | What it allows |
| --- | --- |
| `update_article` | Rename a draft or published article, replace specified fields or change category |
| `publish_article` | Publish with current visibility |
| `unpublish_article` | Return to draft |
| `set_article_privacy` | Switch between public and private without changing publication status |
| `set_article_permissions` | Use `list_subscriber_groups` and replace group assignments on a private article. Include every group to keep. An empty list clears assignments. |
| `delete_article` | Move an article to the recycle bin. No permanent deletion or automatic undo. |

To revoke an action, uncheck it on World Anvil and save. Keep the application selected to retain the MCP restriction. Repeat setup with a shorter list to hide those tools locally. The standard `--write` option alone enables none of these additional tools.
