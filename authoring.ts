import { z } from "zod";

export class UserError extends Error {}
export const catalog = z.record(
  z.string(),
  z.record(z.string(), z.number().int().positive()),
);
export const guidance = {
  templates:
    "Use person for characters, settlement for towns, landmark for buildings, location for geography, organization for factions and article for general lore. Look up exact field names before writing. Keep the introduction in content and specific lore in fields. Do not invent missing facts.",
  organization:
    "List categories in the same world. Ask before creating a private top-level category. Assign by UUID. Setting a category can replace an article parent. Omit category to preserve placement, or use null on an update to unfile a draft.",
  bbcode:
    "Use World Anvil BBCode rather than Markdown. Examples: [h1]History[/h1], [b]bold[/b], [i]italic[/i], [br], [ul][li]First[/li][li]Second[/li][/ul]. Keep short fields plain. Preserve existing tags and mentions.",
  links:
    "Search by title, distinguish ambiguous matches and call article_link for the exact @[Label](template:uuid) mention. Paste it into content or a long text field. Do not guess IDs.",
  custom:
    "For reusable layouts list_custom_templates, inspect get_custom_template and pass customTemplate to create_draft. Private categories do not make articles private. Set private=true when requested.",
  relationships:
    "For structured relationships list existing links first. Only two editable person drafts can be linked. Use render_bbcode to preview HTML, never execute embedded content.",
  edits:
    "Read first. Show the proposed changes and ask before writing. Only send fields that should change. Each supplied field replaces its full previous value. Never silently retry a write.",
};

export function link(label: string, template: string, id: string) {
  if (!label.trim() || /[\[\]\r\n]/.test(label))
    throw new UserError(
      "Choose a single-line link label without square brackets.",
    );
  return "@[" + label + "](" + template + ":" + id + ")";
}

// Check common paired tags without rejecting other World Anvil extensions.
export function inspectBBCode(text: string) {
  const stack: string[] = [];
  const mentions = new Map<string, string>();
  const tokens =
    /@\[([^\[\]\n]+)\]\(([a-zA-Z]+):([0-9a-f-]{36})\)|@\[|\[(\/?)(h[1-5]?|p|b|i|u|s|ul|ol|li|code|center|table|tr|th|td)\]/gi;
  for (const m of text.matchAll(tokens)) {
    if (stack.at(-1) === "code" && m[0].toLowerCase() !== "[/code]") continue;
    if (m[0] === "@[")
      throw new UserError("Malformed article mention. Use article_link.");
    if (m[1]) {
      const target = m[3].toLowerCase();
      if (!z.uuid().safeParse(target).success)
        throw new UserError("Invalid article ID in mention.");
      if (mentions.has(target) && mentions.get(target) !== m[2])
        throw new UserError("Conflicting link templates.");
      mentions.set(target, m[2]);
      continue;
    }
    const tag = m[5].toLowerCase();
    if (!m[4]) stack.push(tag);
    else if (stack.pop() !== tag)
      throw new UserError("Unmatched BBCode tag " + m[0]);
  }
  if (stack.length) throw new UserError("Missing [/" + stack.at(-1) + "]");
  return mentions;
}
