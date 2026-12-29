import { parse } from "smol-toml";
import { join } from "node:path";
import { UserError } from "./api.ts";
export function configure(original: string, dir: string, exe: string) {
  const command = join(dir, exe),
    args = [join(dir, "server.cjs"), "--codex"];
  return codexConfig(original, command, args);
}
export function codexConfig(original: string, command: string, args: string[]) {
  const read = (text: string) =>
    (parse(text).mcp_servers as Record<string, unknown> | undefined)?.[
      "world-anvil"
    ] as { command?: string; args?: string[] } | undefined;
  const current = read(original);
  if (current !== undefined) {
    if (
      current.command === command &&
      JSON.stringify(current.args) === JSON.stringify(args)
    )
      return original;
    throw new UserError(
      "A different world-anvil MCP entry already exists. Review it in Codex settings first.",
    );
  }
  const result =
    original +
    "\n[mcp_servers.world-anvil]\ncommand = " +
    JSON.stringify(command) +
    "\nargs = " +
    JSON.stringify(args) +
    "\n";
  if (read(result)?.command !== command)
    throw new UserError("Could not register the MCP server.");
  return result;
}
