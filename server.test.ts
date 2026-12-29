import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { makeServer } from "./tools.ts";
import { Api, settings } from "./api.ts";
import { configure } from "./config.ts";
const world = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const article = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const conf = settings.parse({ token: "secret", applicationKey: "fixture-app" });
const ref = { id: article, title: "Silver Keep" };
function mock(write = false) {
  const calls: { path: string; method: string; body: any }[] = [];
  let draft = true;
  const api = new Api({ ...conf, world, write }, async (url, options) => {
    const path = String(url).split("boromir/")[1];
    const method = options!.method!,
      body = JSON.parse(String(options!.body || "null"));
    calls.push({ path, method, body });
    assert.equal(new Headers(options?.headers).get("x-auth-token"), "secret");
    assert.equal(options?.redirect, "error");
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("x-application-key"), "fixture-app");
    assert.equal(headers.get("x-world-anvil-client"), "world-anvil-mcp");
    if (path === "identity")
      return Response.json({
        id: article,
        username: "Alice",
        email: "private",
      });
    if (path.startsWith("world?"))
      return Response.json({ id: world, title: "A" });
    if (path.startsWith("world/articles?"))
      return Response.json({
        entities: body.offset
          ? [ref]
          : Array(50).fill({ ...ref, title: "Other" }),
      });
    return Response.json({
      ...ref,
      world: { id: world },
      isDraft: draft,
      content: "x".repeat(16001),
      secrets: ["secret"],
    });
  });
  return {
    api,
    calls,
    publish: () => {
      draft = false;
    },
  };
}
async function connect(api: Api) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await makeServer(api).connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  return client;
}
test("read-only MCP, scoped worlds, pagination and record filtering", async () => {
  const { api, calls } = mock(),
    client = await connect(api);
  try {
    assert.equal((await client.listTools()).tools.length, 16);
    assert.deepEqual(await api.identity(), { id: article, username: "Alice" });
    const results = await client.callTool({
      name: "search_articles",
      arguments: { query: "KEEP", world },
    });
    assert.match(JSON.stringify(results), /Silver Keep/);
    assert.deepEqual(calls.at(-1)?.body, { offset: 50, limit: 50 });
    const row = await client.callTool({
      name: "get_article",
      arguments: { world, article, offset: 16000 },
    });
    assert.match(JSON.stringify(row), /Silver Keep/);
    assert.doesNotMatch(JSON.stringify(row), /secret|xx/);
    const count = calls.length;
    assert.equal(
      (
        await client.callTool({
          name: "get_world",
          arguments: { world: article },
        })
      ).isError,
      true,
    );
    await assert.rejects(api.save(world, "new", { article }));
    assert.equal(calls.length, count);
  } finally {
    await client.close();
  }
});
test("write opt-in and draft guard", async () => {
  const { api, calls, publish } = mock(true),
    client = await connect(api);
  try {
    assert.equal((await client.listTools()).tools.length, 22);
    await api.save(world, "hello", { title: "Keep" });
    assert.deepEqual(calls[0], {
      path: "article",
      method: "PUT",
      body: {
        world: { id: world },
        isDraft: true,
        templateType: "article",
        title: "Keep",
        content: "hello",
      },
    });
    await api.save(world, "edit", { article });
    assert.deepEqual(calls.at(-1), {
      method: "PATCH",
      path: "article?id=" + article,
      body: { content: "edit" },
    });
    publish();
    await assert.rejects(api.save(world, "no", { article }), /Only drafts/);
    assert.equal(calls.at(-1)?.method, "GET");
    await assert.rejects(
      new Api({ ...conf, write: true }, async () =>
        Response.json({ ...ref, isDraft: true, world: { id: article } }),
      ).save(world, "no", { article }),
      /does not belong/,
    );
  } finally {
    await client.close();
  }
});
test("API errors are sanitized", async () => {
  const api = new Api(conf, async () =>
    Response.json({ error: "secret" }, { status: 403 }),
  );
  await assert.rejects(api.identity(), (e) => !String(e).includes("secret"));
});
test("Codex registration preserves existing settings and rejects conflicting entries", () => {
  const original = '# user settings\n[mcp_servers.foo]\ncommand="foo"\n';
  const dir = '/tmp/a "path"';
  const updated = configure(original, dir, "node");
  assert.ok(updated.startsWith(original));
  assert.equal(configure(updated, dir, "node"), updated);
  assert.throws(() => configure(updated, "/other", "node"));
  assert.throws(() => configure("[broken", dir, "node"));
});

test("template discovery, field limits, private categories and verified links", async () => {
  const writes: unknown[] = [];
  const api = new Api({ ...conf, write: true }, async (url, options) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/article/templates"))
      return Response.json({
        templates: {
          article: {},
          person: { firstname: 10 },
          settlement: { government: 100 },
        },
      });
    if (options?.body) writes.push(JSON.parse(String(options.body)));
    return Response.json({
      ...ref,
      folderId: -1,
      templateType: "person",
      isDraft: true,
      world: { id: world },
      firstname: "Jessa",
      content: "Captain",
    });
  });
  const client = await connect(api);
  try {
    const mention = "@[Captain](person:" + article + ")";
    assert.equal(
      (await api.articleLink(world, article, "Captain")).mention,
      mention,
    );
    assert.equal((await api.article(world, article)).fields.firstname, "Jessa");
    const create = await client.callTool({
      name: "create_draft",
      arguments: {
        world,
        title: "Town",
        template: "settlement",
        content: "[h1]Port[/h1]" + mention,
        fields: { government: "Council" },
      },
    });
    assert.ok(!create.isError);
    assert.deepEqual(writes[0], {
      world: { id: world },
      title: "Town",
      templateType: "settlement",
      isDraft: true,
      content: "[h1]Port[/h1]" + mention,
      government: "Council",
    });
    await api.save(world, undefined, {
      article,
      fields: { firstname: "Jill" },
      category: null,
    });
    assert.deepEqual(writes[1], { firstname: "Jill", category: null });
    await api.createCategory(world, "People");
    assert.deepEqual(writes[2], {
      world: { id: world },
      title: "People",
      state: "private",
    });
    const invalidFields: Record<string, string>[] = [
      { government: "wrong" },
      { firstname: "too many characters" },
      { state: "public" },
      { isDraft: "false" },
    ];
    for (const fields of invalidFields) {
      await assert.rejects(
        api.save(world, undefined, {
          article,
          fields,
        }),
      );
    }
    for (const body of [
      "[ul][li]A[/ul][/li]",
      mention.replace("person", "settlement"),
      "@[broken](article:guess)",
    ]) {
      await assert.rejects(api.save(world, body, { article }));
    }
    assert.equal(writes.length, 3);
  } finally {
    await client.close();
  }
});

test("custom template inheritance, explicit privacy, native HTML and relationship controls", async () => {
  const writes: unknown[] = [];
  const api = new Api({ ...conf, world, write: true }, async (url, options) => {
    const path = new URL(String(url)).pathname;
    const data = JSON.parse(String(options?.body ?? "null"));
    if (path.endsWith("/article/templates"))
      return Response.json({ templates: { person: { firstname: 255 } } });
    if (path.endsWith("/article/custom-templates"))
      return Response.json({
        id: article,
        template: "person",
        sections: { content: "[b]Captain[/b]", footnotes: null },
      });
    if (path.endsWith("/article/render"))
      return Response.json({ html: "<b>Captain</b>" });
    writes.push(data);
    return Response.json({ ...ref, state: "private", isDraft: true });
  });
  const client = await connect(api);
  try {
    const result = await client.callTool({
      name: "create_draft",
      arguments: {
        world,
        title: "Sera",
        customTemplate: article,
        private: true,
        fields: { firstname: "Sera" },
      },
    });
    assert.ok(!result.isError);
    assert.deepEqual(writes[0], {
      world: { id: world },
      title: "Sera",
      templateType: "person",
      customArticleTemplate: { id: article },
      firstname: "Sera",
      state: "private",
      isDraft: true,
    });
    await assert.rejects(
      api.save(world, "Body", {
        title: "Wrong",
        template: "settlement",
        customTemplate: article,
      }),
      /custom template uses/,
    );
    assert.equal(
      (await api.render(world, article, undefined, 0)).html,
      "<b>Captain</b>",
    );
    await assert.rejects(api.render(article, article, undefined, 0), /scope/);
    await assert.rejects(
      api.saveRelationship({ world, character1: article, character2: article }),
      /different/,
    );
    await assert.rejects(
      new Api(conf).saveRelationship({ world, id: 1, history: "test" }),
      /disabled/,
    );
    const invalid = await client.callTool({
      name: "update_character_relationship",
      arguments: { world, id: 1, character1: article },
    });
    assert.ok(invalid.isError);
    assert.equal(writes.length, 1);
  } finally {
    await client.close();
  }
});
test("lore search sends a scoped literal phrase and validates page size", async () => {
  const { api, calls } = mock();
  const client = await connect(api);
  try {
    await client.callTool({
      name: "search_lore",
      arguments: { world, query: " silver_% " },
    });
    assert.deepEqual(calls, [
      {
        path: "article/search",
        method: "POST",
        body: { world, query: "silver_%", offset: 0, limit: 10 },
      },
    ]);
    for (const args of [{ world: article }, { limit: 26 }]) {
      const result = await client.callTool({
        name: "search_lore",
        arguments: { world, query: "silver", ...args },
      });
      assert.equal(result.isError, true);
    }
    assert.equal(calls.length, 1);
  } finally {
    await client.close();
  }
});
test("rate limits report the server wait without replaying the request", async () => {
  let calls = 0;
  const api = new Api(conf, async () => {
    calls++;
    return Response.json(
      { error: "secret" },
      { status: 429, headers: { "Retry-After": "17" } },
    );
  });
  await assert.rejects(api.identity(), /Wait 17 seconds/);
  assert.equal(calls, 1);
});
test("both approved application key and user token are required", () => {
  assert.equal(settings.safeParse({ token: "example" }).success, false);
  assert.equal(
    settings.safeParse({ applicationKey: "example" }).success,
    false,
  );
});

test("article actions require independent opt-in and interactive approval", async () => {
  const { ElicitRequestSchema } =
    await import("@modelcontextprotocol/sdk/types.js");
  const { actions } = await import("./api.ts");
  const calls: string[] = [];
  let approve = false;
  const api = new Api(
    { ...conf, world, write: true, actions: [...actions] },
    async (url, init) => {
      assert.ok(String(url).endsWith("/article/mcp-action"));
      const body = JSON.parse(String(init?.body));
      calls.push(init!.method + " " + body.action);
      if (body.action === "list_subscriber_groups")
        return Response.json({ state: "private", groups: [] });
      const snapshot = {
        id: article,
        title: "Silver Keep",
        state: "private",
        isDraft: true,
        groups: [],
      };
      if (init?.method === "POST")
        return Response.json({
          article: snapshot,
          groupNames: [],
          world: "Mock realm",
          confirmation: "a".repeat(48),
        });
      assert.equal(body.confirmation, "a".repeat(48));
      return Response.json({ ...snapshot, action: body.action });
    },
  );
  const client = new Client(
    { name: "test", version: "1" },
    { capabilities: { elicitation: { form: {} } } },
  );
  client.setRequestHandler(ElicitRequestSchema, async (req) => {
    assert.match(req.params.message, /Silver Keep/);
    return approve
      ? { action: "accept" as const, content: { approve: true } }
      : { action: "decline" as const };
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await makeServer(api).connect(a);
  await client.connect(b);
  try {
    const invoke = (name: string, extra = {}) =>
      client.callTool({ name, arguments: { world, article, ...extra } });
    assert.ok((await invoke("delete_article")).isError);
    assert.deepEqual(calls, ["POST delete_article"]);
    assert.ok((await invoke("publish_article", { state: "public" })).isError);
    assert.ok((await invoke("update_article", { isDraft: false })).isError);
    assert.ok((await invoke("delete_article", { world: article })).isError);
    assert.equal(calls.length, 1);
    approve = true;
    for (const action of actions) {
      const extra =
        action === "update_article"
          ? { title: "New title" }
          : action === "set_article_privacy"
            ? { state: "private" }
            : action === "set_article_permissions"
              ? { groups: [] }
              : {};
      const result = await invoke(action, extra);
      assert.ok(!result.isError, action);
      assert.deepEqual(calls.slice(-2), ["POST " + action, "PATCH " + action]);
    }
    assert.ok(!(await invoke("list_subscriber_groups")).isError);
  } finally {
    await client.close();
  }
  const limited = await connect(
    new Api({ ...conf, world, write: true, actions: ["publish_article"] }),
  );
  try {
    const names = (await limited.listTools()).tools.map((t) => t.name);
    assert.deepEqual(
      actions.filter((x) => names.includes(x)),
      ["publish_article"],
    );
    assert.ok(!names.includes("list_subscriber_groups"));
  } finally {
    await limited.close();
  }
});
