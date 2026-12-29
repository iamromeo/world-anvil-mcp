import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createRequire } from "node:module";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import * as fs from "node:fs";
import { Api, settings, UserError } from "./api.ts";
import { makeServer } from "./tools.ts";
import { codexConfig } from "./config.ts";

function claudeConfig(original: string, command: string, args: string[]) {
  const doc = JSON.parse(original || "{}");
  doc.mcpServers ??= {};
  if (typeof doc.mcpServers !== "object" || Array.isArray(doc.mcpServers))
    throw new UserError("Invalid Claude MCP settings.");
  const current = doc.mcpServers["world-anvil"];
  if (current !== undefined) {
    if (
      current?.command === command &&
      JSON.stringify(current.args) === JSON.stringify(args)
    )
      return original;
    throw new UserError(
      "Review the existing world-anvil entry in Claude settings first.",
    );
  }
  doc.mcpServers["world-anvil"] = { command, args };
  return JSON.stringify(doc, null, 2) + "\n";
}
async function prompt(label: string) {
  if (!process.stdin.isTTY)
    throw new UserError("Run setup in an interactive terminal.");
  const terminal = createInterface({
    input: process.stdin,
    terminal: true,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
  });
  process.stderr.write(label + " (hidden) > ");
  try {
    return await terminal.question("");
  } finally {
    terminal.close();
    process.stderr.write("\n");
  }
}
async function main() {
  const [action, client, ...options] = process.argv.slice(2);
  if (
    !["setup", "serve"].includes(action) ||
    !["codex", "claude"].includes(client) ||
    options.some(
      (x) =>
        x !== "--write" &&
        x !== "--forget" &&
        !x.startsWith("--world=") &&
        !x.startsWith("--allow="),
    )
  )
    throw new UserError(
      "Use npm run setup -- codex or npm run setup -- claude.",
    );
  const { Entry } = createRequire(import.meta.url)(
    "@napi-rs/keyring",
  ) as typeof import("@napi-rs/keyring");
  const key = new Entry("com.worldanvil.mcp.source", client);
  if (action === "serve") {
    const saved = key.getPassword();
    if (!saved) throw new UserError("No stored credentials. Run setup first.");
    await makeServer(new Api(settings.parse(JSON.parse(saved)))).connect(
      new StdioServerTransport(),
    );
    return;
  }
  if (options.includes("--forget")) {
    if (key.getPassword() !== null) key.deleteCredential();
    console.log(
      "Stored credentials removed. Remove the world-anvil entry from your client and restart it.",
    );
    return;
  }
  const file =
    client === "codex"
      ? join(process.env.CODEX_HOME || join(homedir(), ".codex"), "config.toml")
      : join(
          process.platform === "win32"
            ? process.env.APPDATA!
            : join(homedir(), "Library", "Application Support"),
          "Claude",
          "claude_desktop_config.json",
        );
  const read = () => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
  const original = read();
  const updated = (client === "codex" ? codexConfig : claudeConfig)(
    original,
    process.execPath,
    [import.meta.filename, "serve", client],
  );
  const world = options.find((x) => x.startsWith("--world="))?.slice(8);
  if (world === "")
    throw new UserError("Provide a world UUID or omit --world.");
  const parsed = settings.safeParse({
    applicationKey: await prompt("World Anvil application key"),
    token: await prompt("World Anvil user API token"),
    world,
    write: options.includes("--write"),
    actions: options
      .filter((x) => x.startsWith("--allow="))
      .flatMap((x) => x.slice(8).split(",")),
  });
  if (!parsed.success)
    throw new UserError(
      "Check your application key, user token and optional world UUID.",
    );
  const api = new Api(parsed.data);
  await api.identity();
  if (parsed.data.world) await api.world(parsed.data.world);
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const stage = file + "." + randomUUID();
  const previous = key.getPassword();
  try {
    if (updated !== original)
      fs.writeFileSync(stage, updated, { flag: "wx", mode: 0o600 });
    if (read() !== original)
      throw new UserError("Settings changed. Close your client and retry.");
    key.setPassword(JSON.stringify(parsed.data));
    try {
      if (updated !== original) fs.renameSync(stage, file);
    } catch (e) {
      if (previous === null) key.deleteCredential();
      else key.setPassword(previous);
      throw e;
    }
  } finally {
    fs.rmSync(stage, { force: true });
  }
  console.log(
    "Connected",
    client,
    parsed.data.write ? "with writes enabled" : "read-only",
    "for",
    parsed.data.world || "all accessible worlds",
    ". Restart your client.",
  );
}
main().catch((e) => {
  console.error(
    e instanceof UserError
      ? e.message
      : "World Anvil connection failed. Check API availability, credentials, the OS credential store and client settings.",
  );
  process.exitCode = 1;
});
