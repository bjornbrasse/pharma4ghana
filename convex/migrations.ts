import { Migrations } from "@convex-dev/migrations";
import { components } from "./_generated/api";
import schema from "./schema";

const migrations = new Migrations(components.migrations, { schema });

export const migrateMessageDates = migrations.define({
  table: "message",
  migrateOne: (_ctx, message) => ({
    articleDate: message.articleDate ?? message.publishedAt ?? message._creationTime,
    publishedAt: undefined,
    createdAt: undefined,
  }),
});
