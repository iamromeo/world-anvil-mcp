import { catalog, inspectBBCode, link, UserError } from "./authoring.ts";
import { z } from "zod";
export const id = z
  .string()
  .regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i)
  .transform((v) => v.toLowerCase());
const token = z
  .string()
  .trim()
  .regex(/^[!-~]{1,512}$/);
export const actions = [
  "update_article",
  "publish_article",
  "unpublish_article",
  "set_article_privacy",
  "set_article_permissions",
  "delete_article",
] as const;
export type ArticleAction = (typeof actions)[number];
export const settings = z.object({
  token,
  applicationKey: token,
  world: z.union([id, z.literal("")]).default(""),
  write: z.boolean().default(false),
  actions: z.array(z.enum(actions)).default([]),
});
export type Settings = z.infer<typeof settings>;
export { UserError } from "./authoring.ts";
type Data = Record<string, unknown>;
const ref = z.object({
  id,
  title: z.string().optional(),
  name: z.string().optional(),
  url: z.string().nullish(),
  entityClass: z.string().optional(),
  isDraft: z.boolean().nullish(),
  state: z.string().nullish(),
  folderId: z.preprocess(
    (value) => (value === -1 || value === "-1" ? null : value),
    z.string().nullish(),
  ),
});
const list = z.object({
  entities: z.array(ref),
  filteredEntityCount: z.number().int().nonnegative().default(0),
});
export class Api {
  readonly config: Settings;
  private request: typeof fetch;
  constructor(config: Settings, request: typeof fetch = fetch) {
    this.config = config;
    this.request = request;
  }
  private async call(
    path: string,
    method = "GET",
    entity?: string,
    body?: Data,
  ) {
    const url = new URL(
      "https://www.worldanvil.com/api/external/boromir/" + path,
    );
    if (entity) url.searchParams.set("id", entity);
    if (method === "GET" && entity) url.searchParams.set("granularity", "1");
    const res = await this.request(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "WorldAnvilMCP/0.6.0 (https://www.worldanvil.com)",
        "x-world-anvil-client": "world-anvil-mcp",
        "x-auth-token": this.config.token,
        "x-application-key": this.config.applicationKey,
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 429) {
      const wait = res.headers.get("retry-after");
      throw new UserError(
        "World Anvil rate limit reached. " +
          (wait && /^[1-9][0-9]{0,4}$/.test(wait)
            ? "Wait " + wait + " seconds before retrying."
            : "Try again later."),
      );
    }
    if (path === "article/mcp-action" && !res.ok) {
      if (res.status === 404)
        throw new UserError(
          "This World Anvil server does not have the article action endpoint yet.",
        );
      if (res.status === 409)
        throw new UserError(
          "Article state changed or confirmation expired. Read the article again.",
        );
      if (res.status === 401 || res.status === 403)
        throw new UserError(
          "Check your MCP application grant, token and world ownership.",
        );
      if (res.status === 422)
        throw new UserError(
          "Invalid article changes. Group assignment requires a private article and valid group IDs.",
        );
    }
    if (res.status === 409)
      throw new UserError(
        "These characters already have a relationship. List existing relationships before editing.",
      );
    if (!res.ok)
      throw new UserError(
        [401, 403].includes(res.status)
          ? "Check your World Anvil application key, API token and permissions."
          : "World Anvil returned HTTP " + res.status + ".",
      );
    const data = (await res.json()) as Data;
    if (data.success === false || data.success === "false" || data.error)
      throw new UserError(
        "World Anvil rejected the request. Check access and input.",
      );
    return data;
  }
  async identity() {
    return z
      .object({ id, username: z.string() })
      .parse(await this.call("identity"));
  }
  check(world: string) {
    if (this.config.world && world !== this.config.world)
      throw new UserError("This world is outside the configured scope.");
  }
  async world(world: string) {
    this.check(world);
    const data = await this.call("world", "GET", world);
    if (data.id !== world) throw new UserError("World mismatch.");
    return {
      ...ref.parse(data),
      ...z
        .object({
          subtitle: z.string().nullish(),
          description: z.string().nullish(),
        })
        .parse(data),
    };
  }
  async page(
    kind: "worlds" | "articles" | "categories",
    parent: string,
    offset: number,
    limit: number,
  ) {
    if (kind === "worlds" && this.config.world)
      return {
        entities: offset
          ? []
          : [ref.parse(await this.world(this.config.world))],
        nextOffset: null,
      };
    if (kind !== "worlds") this.check(parent);
    const { entities, filteredEntityCount } = list.parse(
      await this.call(
        kind === "worlds" ? "user/worlds" : "world/" + kind,
        "POST",
        parent,
        { offset, limit },
      ),
    );
    const count = entities.length + filteredEntityCount;
    return { entities, nextOffset: count >= limit ? offset + count : null };
  }
  async lore(world: string, query: string, offset: number, limit: number) {
    this.check(world);
    return this.call("article/search", "POST", undefined, {
      world,
      query,
      offset,
      limit,
    });
  }
  async search(world: string, query: string, offset: number) {
    const matches = [];
    let next: number | null = offset;
    for (let i = 0; i < 5 && next !== null; i++) {
      const page = await this.page("articles", world, next, 50);
      matches.push(
        ...page.entities.filter((x) =>
          (x.title ?? x.name ?? "").toLowerCase().includes(query.toLowerCase()),
        ),
      );
      next = page.nextOffset;
      if (matches.length >= 25) break;
    }
    return { matches, nextOffset: next };
  }
  private knownTemplates?: z.infer<typeof catalog>;
  async templates() {
    if (!this.knownTemplates)
      this.knownTemplates = catalog.parse(
        (await this.call("article/templates")).templates,
      );
    return this.knownTemplates;
  }
  async template(name: string) {
    const templates = await this.templates();
    if (!Object.hasOwn(templates, name))
      throw new UserError("Unknown template. Use list_templates.");
    return templates[name];
  }
  async article(world: string, article: string) {
    this.check(world);
    const data = await this.call("article", "GET", article);
    if (data.id !== article || z.object({ id }).parse(data.world).id !== world)
      throw new UserError("Article does not belong to this world.");
    const templateType = z.string().parse(data.templateType ?? "article");
    const limits =
      templateType === "article" ? {} : await this.template(templateType);
    const fields: Record<string, string> = {};
    for (const name of Object.keys(limits)) {
      const value = data[name];
      if (typeof value === "string" && value.length) fields[name] = value;
    }
    const category = data.category ? ref.parse(data.category) : null;
    return {
      ...ref.parse(data),
      customTemplate: data.customArticleTemplate
        ? ref.parse(data.customArticleTemplate)
        : null,
      world,
      templateType,
      fields,
      category,
      folderId: category?.id ?? null,
      ...z
        .object({
          content: z.string().nullish(),
          excerpt: z.string().nullish(),
          isDraft: z.boolean(),
        })
        .parse(data),
    };
  }
  async articleLink(world: string, article: string, label?: string) {
    const row = await this.article(world, article);
    return {
      mention: link(label ?? row.title ?? "", row.templateType, article),
      title: row.title,
      article,
      template: row.templateType,
    };
  }
  async validateText(world: string, values: string[]) {
    this.check(world);
    const checked = new Map<string, string>();
    for (const text of values) {
      for (const [target, template] of inspectBBCode(text)) {
        if (!checked.has(target)) {
          if (checked.size >= 30)
            throw new UserError(
              "Check up to 30 unique article links at a time.",
            );
          checked.set(target, (await this.article(world, target)).templateType);
        }
        if (checked.get(target) !== template)
          throw new UserError(
            "Wrong template in mention. Use article_link for " + target,
          );
      }
    }
    return { valid: true, linkedArticles: checked.size };
  }
  async render(
    world: string,
    article: string | undefined,
    content: string | undefined,
    offset: number,
  ) {
    this.check(world);
    if (!content && !article)
      throw new UserError("Provide BBCode content or a saved article ID.");
    const data = await this.call("article/render", "POST", undefined, {
      world,
      article,
      content,
    });
    const html = z.string().parse(data.html);
    const end = offset + 16000;
    return {
      html: html.slice(offset, end),
      nextOffset: end < html.length ? end : null,
      totalCharacters: html.length,
    };
  }
  async customTemplates(world: string, templateId?: string) {
    this.check(world);
    const result = await this.call(
      "article/custom-templates",
      "POST",
      undefined,
      { world, id: templateId },
    );
    if (templateId && result.id !== templateId)
      throw new UserError("Custom template mismatch.");
    return result;
  }
  async createTemplate(
    world: string,
    template: string,
    title: string,
    sections: Record<string, string>,
    description?: string,
  ) {
    this.check(world);
    if (!this.config.write) throw new UserError("Writes are disabled.");
    await this.template(template);
    if (!Object.keys(sections).length)
      throw new UserError("Provide at least one template section.");
    await this.validateText(world, Object.values(sections));
    return this.call("article/custom-templates", "PUT", undefined, {
      world,
      template,
      title,
      sections,
      description,
    });
  }
  async relationships(world: string, character: string) {
    this.check(world);
    return this.call("character/relationships", "POST", undefined, {
      world,
      character,
    });
  }
  async saveRelationship(args: Data & { world: string; id?: number }) {
    this.check(args.world);
    if (!this.config.write) throw new UserError("Writes are disabled.");
    const { world, id, ...fields } = args;
    if (id === undefined) {
      if (fields.character1 === fields.character2)
        throw new UserError("Choose two different characters.");
      if (
        (!fields.kind || fields.kind === "custom") &&
        (!fields.type1 || !fields.type2)
      )
        throw new UserError("Provide both character roles.");
    } else if (!Object.keys(fields).length)
      throw new UserError("Provide a relationship change.");
    await this.validateText(
      world,
      Object.values(fields).filter((v): v is string => typeof v === "string"),
    );
    return this.call(
      "character/relationship",
      id === undefined ? "PUT" : "PATCH",
      undefined,
      args,
    );
  }
  async createCategory(world: string, title: string) {
    this.check(world);
    if (!this.config.write) throw new UserError("Writes are disabled.");
    return ref.parse(
      await this.call("category", "PUT", undefined, {
        title,
        world: { id: world },
        state: "private",
      }),
    );
  }
  async subscriberGroups(world: string, article: string) {
    this.check(world);
    if (
      !this.config.write ||
      !this.config.actions.includes("set_article_permissions")
    )
      throw new UserError("Group management disabled.");
    return z
      .object({
        state: z.string(),
        groups: z.array(
          z.object({ id, title: z.string(), assigned: z.boolean() }),
        ),
      })
      .parse(
        await this.call("article/mcp-action", "POST", undefined, {
          world,
          article,
          action: "list_subscriber_groups",
          changes: {},
        }),
      );
  }

  async articleAction(
    action: ArticleAction,
    world: string,
    article: string,
    changes: Data,
    confirm: (message: string) => Promise<boolean>,
  ) {
    this.check(world);
    if (!this.config.write || !this.config.actions.includes(action))
      throw new UserError("This action is disabled.");
    const body = { world, article, action, changes };
    const preview = z
      .object({
        world: z.string(),
        article: z.object({
          id,
          title: z.string(),
          isDraft: z.boolean(),
          state: z.string(),
          groups: z.array(id),
        }),
        groupNames: z.array(z.string()),
        confirmation: z.string().regex(/^[0-9a-f]{48}$/),
      })
      .parse(await this.call("article/mcp-action", "POST", undefined, body));
    if (preview.article.id !== article)
      throw new UserError("Article mismatch.");
    const snapshot = preview.article;
    const show = (value: string) =>
      JSON.stringify(
        value
          .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, " ")
          .slice(0, 200),
      );
    const details = {
      update_article:
        "Replace fields: " +
        Object.keys(changes).join(", ") +
        (typeof changes.title === "string"
          ? " · New title " + show(changes.title)
          : "") +
        (Object.hasOwn(changes, "category")
          ? " · Category " + (changes.category ?? "none")
          : ""),
      publish_article: "Publish this draft with its current visibility.",
      unpublish_article: "Return this article to draft.",
      set_article_privacy: "Change visibility to " + changes.state + ".",
      set_article_permissions:
        "Replace all " +
        snapshot.groups.length +
        " current group assignments with " +
        (preview.groupNames.map(show).join(", ") || "no groups") +
        ".",
      delete_article: "Move this article to the recycle bin.",
    }[action];
    const message = [
      details,
      "World " + show(preview.world) + " (" + world + ")",
      "Article " + show(snapshot.title) + " (" + article + ")",
      (snapshot.isDraft ? "Draft" : "Published") + " · " + snapshot.state,
    ].join("\n");
    if (!(await confirm(message)))
      throw new UserError("Cancelled. No changes were sent.");
    const saved = z
      .object({
        id,
        title: z.string(),
        action: z.literal(action),
        state: z.string(),
        isDraft: z.boolean(),
        groups: z.array(id).nullish(),
      })
      .parse(
        await this.call("article/mcp-action", "PATCH", undefined, {
          ...body,
          confirmation: preview.confirmation,
        }),
      );
    if (saved.id !== article)
      throw new UserError(
        "Unexpected response. Check World Anvil before retrying.",
      );
    return saved;
  }
  async save(
    world: string,
    content: string | undefined,
    options: (
      | { article: string }
      | {
          title: string;
          template?: string;
          customTemplate?: string;
          private?: boolean;
        }
    ) & {
      category?: string | null;
      fields?: Record<string, string>;
    },
  ) {
    this.check(world);
    if (!this.config.write) throw new UserError("Writes are disabled.");
    let template: string;
    if ("article" in options) {
      const before = await this.article(world, options.article);
      if (!before.isDraft) throw new UserError("Only drafts can be edited.");
      template = before.templateType;
    } else {
      if (options.customTemplate) {
        const preset = await this.customTemplates(
          world,
          options.customTemplate,
        );
        template = z.string().parse(preset.template);
        if (options.template && options.template !== template)
          throw new UserError("The custom template uses " + template + ".");
        const defaults = z
          .record(z.string(), z.string().nullish())
          .parse(preset.sections);
        await this.validateText(
          world,
          Object.entries(defaults)
            .filter(([key]) => key !== "content" || !content)
            .map(([, value]) => value ?? ""),
        );
      } else {
        template = options.template ?? "article";
        if (!content)
          throw new UserError("A draft needs content or a custom template.");
      }
    }
    const limits: Record<string, number> =
      template === "article" ? {} : await this.template(template);
    const changes: Data = {};
    const texts: string[] = [];
    for (const [field, value] of Object.entries(options.fields ?? {})) {
      if (!Object.hasOwn(limits, field))
        throw new UserError(
          "Unsupported field " +
            field +
            " for " +
            template +
            ". Use get_template.",
        );
      if (!value.trim() || [...value].length > limits[field])
        throw new UserError(
          field + " needs 1–" + limits[field] + " characters.",
        );
      changes[field] = value;
      texts.push(value);
    }
    if (content !== undefined) {
      changes.content = content;
      texts.push(content);
    }
    if (options.category !== undefined) changes.category = options.category;
    if (!Object.keys(changes).length && "article" in options)
      throw new UserError("Supply content, fields or category.");
    await this.validateText(world, texts);
    const saved =
      "article" in options
        ? await this.call("article", "PATCH", options.article, changes)
        : await this.call("article", "PUT", undefined, {
            world: { id: world },
            templateType: template,
            isDraft: true,
            title: options.title,
            ...(options.private ? { state: "private" } : {}),
            ...(options.customTemplate
              ? { customArticleTemplate: { id: options.customTemplate } }
              : {}),
            ...changes,
          });
    const result = ref.parse(saved);
    return {
      ...result,
      templateType: template,
      folderId:
        options.category === undefined ? result.folderId : options.category,
    };
  }
}
