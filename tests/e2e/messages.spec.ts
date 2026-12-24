import { expect, test } from "@playwright/test";
import { convexTest } from "convex-test";
import { defineSchema, queryGeneric } from "convex/server";
import { v } from "convex/values";
import { api, internal } from "../../convex/_generated/api";
import * as serverModule from "../../convex/_generated/server";
import * as messageModule from "../../convex/message";
import * as migrationModule from "../../convex/migrations";
import schema from "../../convex/schema";

const modules = {
  "../../convex/_generated/server.ts": async () => serverModule,
  "../../convex/message.ts": async () => messageModule,
  "../../convex/migrations.ts": async () => migrationModule,
};

const authAdapter = {
  findOne: queryGeneric({
    args: {
      model: v.string(),
      where: v.array(
        v.object({
          field: v.string(),
          value: v.union(v.string(), v.number()),
          operator: v.optional(v.string()),
        }),
      ),
    },
    handler: async (_ctx, args) => ({
      _id: args.where.find((condition) => condition.field === "_id")?.value,
    }),
  }),
};

function setup() {
  const t = convexTest(schema, modules);
  t.registerComponent("betterAuth", defineSchema({}), {
    "./_generated/server.ts": async () => serverModule,
    "./adapter.ts": async () => authAdapter,
  });
  return t;
}

test("orders mixed message dates and preserves them through migration", async () => {
  const t = setup();
  const now = Date.now();
  const ids = await t.run(async (ctx) => {
    const common = {
      authorId: "author",
      title: "Message",
      contentNl: "",
      contentEn: "",
      updatedAt: now,
    };
    const legacy = await ctx.db.insert("message", {
      ...common,
      publishedAt: now + 2000,
      createdAt: now - 1000,
    });
    const current = await ctx.db.insert("message", {
      ...common,
      articleDate: now + 1000,
      publishedAt: now + 4000,
    });
    const undated = await ctx.db.insert("message", common);
    return { legacy, current, undated };
  });

  const before = await t.query(api.message.list, {});
  expect(before.map((message) => message._id)).toEqual([ids.legacy, ids.current, ids.undated]);

  const result = await t.mutation(internal.migrations.migrateMessageDates, {
    cursor: null,
    dryRun: false,
    oneBatchOnly: true,
  });
  expect(result?.isDone).toBe(true);

  const after = await t.query(api.message.list, {});
  expect(after.map((message) => message._id)).toEqual(before.map((message) => message._id));
  expect(after.map((message) => message.articleDate)).toEqual([
    now + 2000,
    now + 1000,
    before[2]._creationTime,
  ]);
  for (const message of after) {
    expect(message).not.toHaveProperty("publishedAt");
    expect(message).not.toHaveProperty("createdAt");
  }
});

test("returns the newest 50 messages across both date fields", async () => {
  const t = setup();
  await t.run(async (ctx) => {
    for (let date = 1; date <= 110; date++) {
      await ctx.db.insert("message", {
        authorId: "author",
        title: "Message",
        contentNl: "",
        contentEn: "",
        updatedAt: 111 - date,
        ...(date % 2 ? { publishedAt: date } : { articleDate: date }),
      });
    }
  });

  const messages = await t.query(api.message.list, {});
  expect(messages.map((message) => message.articleDate ?? message.publishedAt)).toEqual(
    Array.from({ length: 50 }, (_, index) => 110 - index),
  );
});

test("records the authenticated editor and rejects anonymous writes", async () => {
  const t = setup();
  const input = {
    title: "Message",
    contentNl: "",
    contentEn: "",
    imageId: await t.run((ctx) =>
      ctx.db.insert("image", {
        authorId: "author",
        originalName: "image",
        variants: [],
        createdAt: Date.now(),
      }),
    ),
    imageClasses: "",
    externalLinks: [],
    hashtags: [],
    articleDate: 123,
  };
  await expect(t.mutation(api.message.create, input)).rejects.toThrow("Not authenticated");

  const author = t.withIdentity({ subject: "author", sessionId: "session" });
  const editor = t.withIdentity({ subject: "editor", sessionId: "session" });
  const id = await author.mutation(api.message.create, input);
  const created = await t.run((ctx) => ctx.db.get(id));
  expect(created).toMatchObject({ articleDate: 123, updatedBy: "author" });
  expect(created).not.toHaveProperty("createdAt");

  await t.run((ctx) => ctx.db.patch(id, { updatedAt: 1 }));
  await editor.mutation(api.message.update, {
    ...input,
    messageId: id,
    articleDate: 456,
  });
  const updated = await t.run((ctx) => ctx.db.get(id));
  expect(updated).toMatchObject({ articleDate: 456, updatedBy: "editor" });
  expect(updated?.updatedAt).toBeGreaterThan(1);
  await expect(t.mutation(api.message.update, { ...input, messageId: id })).rejects.toThrow(
    "Not authenticated",
  );
});
