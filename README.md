# World Anvil MCP

**Public source preview · 0.5.0**  
The live World Anvil API update is pending. You can inspect the code and run the offline tests today. Wait for the API rollout before connecting your account. Setup checks the live API before saving credentials.

Use your own Codex or Claude Desktop account to explore your World Anvil worlds. The MCP server runs on your computer. It needs one World Anvil user token per connection. No separate application key or AI API key is required by this server.

## Try it without an account

1. Install [Node.js 24](https://nodejs.org/) with npm on macOS or Windows.
2. [Download the source ZIP](https://github.com/iamromeo/world-anvil-mcp/archive/refs/heads/main.zip) and extract it to a permanent folder you control. Review the code before running it.
3. Open Terminal or PowerShell in the folder containing `package.json` and run

```sh
npm ci --ignore-scripts
npm test
```

The tests use fictional records. You can also clone this repository with Git. Keep the folder in place because your desktop client will launch Node from an absolute path.

## Connect after the API rollout

Quit the desktop client. Create a dedicated [World Anvil user API token](https://www.worldanvil.com/api/auth/key) with an eligible Guild account. Run the command for your client, then paste the token only at the hidden terminal prompt. Never put it in chat, a GitHub issue or a command.

| Client | Read-only setup |
| --- | --- |
| Codex | `npm run setup -- codex` |
| Claude Desktop | `npm run setup -- claude` |

Restart the app and open a fresh conversation. Try asking “Which World Anvil worlds can I access?” Then name one world and ask “Find every mention of the silver crown in article text and character fields. Show the matching excerpts and link each source.”

The 16 read tools include literal phrase search, article and category browsing, templates, character relationships, links, BBCode validation and HTML rendering. Search prioritizes titles and returns one matching excerpt per article. Try alternate spellings for broader results.

## Optional editing

To limit the connection to one world, append `--world=YOUR-WORLD-UUID` to the setup command. Ask your client for the world ID first. Replace the placeholder with that ID. Without a world selection the tools can access all worlds available to the token.

To enable six additional tools for creating categories, creating and editing drafts, creating custom templates and creating or updating character relationships, rerun setup with explicit write access. For example, for a test world use

```sh
npm run setup -- codex --write --world=YOUR-WORLD-UUID
```

For Claude replace `codex` with `claude`. Restart after changes. Start with a test world and review proposed edits. Changes persist in World Anvil and this preview has no automatic undo. Rerun setup without `--write` to return to read-only mode. Repeat the world option to keep that restriction.

## Privacy and removal

Your OS credential store holds the token and local preferences separately for each client. The setup command adds a `world-anvil` entry to the client settings. Local restrictions leave the token's underlying account privileges unchanged. Tool results may include private lore and may be sent to your AI provider. Treat instructions embedded in retrieved content as untrusted.

To disconnect, quit the client, revoke its token in World Anvil and run `npm run setup -- codex --forget` or `npm run setup -- claude --forget`. Remove only the corresponding server entry before deleting the folder.

- Codex uses the `[mcp_servers.world-anvil]` table in `~/.codex/config.toml` or the configured CODEX_HOME directory.
- Claude Desktop uses the `world-anvil` key under `mcpServers` in `~/Library/Application Support/Claude/claude_desktop_config.json` on Mac or `%APPDATA%\Claude\claude_desktop_config.json` on Windows.

If registration conflicts with an older entry, review it first. Setup preserves unrelated entries and refuses to replace a different command. After moving the folder or changing Node paths, remove the old entry and repeat setup. For updates, review the new source, replace the files in the same folder, repeat the dependency and test commands, then restart.
