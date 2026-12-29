import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const familyMessages = sqliteTable("family_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  message: text("message").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const careRooms = sqliteTable("care_rooms", {
  id: text("id").primaryKey(),
  payload: text("payload").notNull(),
  expires: integer("expires").notNull(),
});
