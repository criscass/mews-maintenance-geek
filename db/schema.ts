import {
  pgTable,
  pgEnum,
  text,
  uuid,
  integer,
  boolean,
  timestamp,
  time,
  date,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const userRole = pgEnum("user_role", ["admin", "technician"]);

export const campaignStatus = pgEnum("campaign_status", [
  "draft",
  "active",
  "paused",
  "completed",
  "archived",
]);

export const campaignRoomStatus = pgEnum("campaign_room_status", [
  "pending", // waiting to be picked by the daily job
  "blocked", // blocked in Mews today, awaiting work
  "done",
  "skipped", // returned to pending pool unless permanently excluded
  "excluded", // out of scope (e.g. room removed from Mews)
]);

export const mewsBlockStatus = pgEnum("mews_block_status", [
  "active", // block exists in Mews
  "released", // deleted early after work was done
  "expired", // end time passed naturally
  "orphaned", // found in Mews without a matching campaign room
]);

// Mews resource (room) housekeeping states, mirrored as-is
export const roomState = pgEnum("room_state", [
  "Dirty",
  "Clean",
  "Inspected",
  "OutOfService",
  "OutOfOrder",
]);

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

export const hotels = pgTable("hotels", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  // Mews enterprise this hotel maps to. AccessToken is stored encrypted
  // (AES-256-GCM via TOKEN_ENCRYPTION_KEY), never in plain text.
  mewsEnterpriseId: text("mews_enterprise_id"),
  mewsAccessTokenEncrypted: text("mews_access_token_encrypted").notNull(),
  timezone: text("timezone").notNull().default("Europe/Rome"),
  // Defaults applied to new campaigns; each campaign can override.
  defaultBlockStart: time("default_block_start").notNull().default("09:30"),
  defaultBlockEnd: time("default_block_end").notNull().default("13:00"),
  defaultDailyQuota: integer("default_daily_quota").notNull().default(4),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: userRole("role").notNull().default("technician"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hotelId: uuid("hotel_id")
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    mewsResourceId: text("mews_resource_id").notNull(),
    name: text("name").notNull(),
    floor: text("floor"),
    categoryId: text("mews_category_id"),
    categoryName: text("category_name"),
    state: roomState("state"),
    // False when the resource disappears from Mews or is deactivated there.
    isActive: boolean("is_active").notNull().default(true),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("rooms_hotel_resource_uq").on(t.hotelId, t.mewsResourceId),
    index("rooms_hotel_idx").on(t.hotelId),
  ],
);

export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hotelId: uuid("hotel_id")
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Shown to technicians and written into the Mews block notes.
    taskDescription: text("task_description").notNull(),
    status: campaignStatus("status").notNull().default("draft"),
    dailyQuota: integer("daily_quota").notNull(),
    blockStart: time("block_start").notNull(),
    blockEnd: time("block_end").notNull(),
    // Room scope filters; null = all rooms of the hotel.
    scopeFloors: text("scope_floors").array(),
    scopeCategoryIds: text("scope_category_ids").array(),
    // Months after completion when the campaign should re-spawn; null = one-off.
    recurrenceMonths: integer("recurrence_months"),
    // Set when this campaign was auto-created from a completed recurring one.
    spawnedFromCampaignId: uuid("spawned_from_campaign_id"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("campaigns_hotel_status_idx").on(t.hotelId, t.status)],
);

export const campaignRooms = pgTable(
  "campaign_rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    status: campaignRoomStatus("status").notNull().default("pending"),
    // Local hotel date the room was last blocked for.
    blockedForDate: date("blocked_for_date"),
    skipCount: integer("skip_count").notNull().default(0),
    lastSkipReason: text("last_skip_reason"),
    doneBy: uuid("done_by").references(() => users.id),
    doneAt: timestamp("done_at", { withTimezone: true }),
    notes: text("notes"),
  },
  (t) => [
    uniqueIndex("campaign_rooms_uq").on(t.campaignId, t.roomId),
    index("campaign_rooms_status_idx").on(t.campaignId, t.status),
  ],
);

// Append-only history of everything done in a room — campaign work and
// ad-hoc interventions alike. The long-term value Mews doesn't keep.
export const maintenanceLog = pgTable(
  "maintenance_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hotelId: uuid("hotel_id")
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, {
      onDelete: "set null",
    }),
    campaignRoomId: uuid("campaign_room_id").references(() => campaignRooms.id, {
      onDelete: "set null",
    }),
    // Denormalized so history stays readable if the campaign is deleted.
    title: text("title").notNull(),
    notes: text("notes"),
    performedBy: uuid("performed_by").references(() => users.id),
    performedAt: timestamp("performed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("maintenance_log_room_idx").on(t.roomId, t.performedAt)],
);

// Every Mews resource block we created, for reconciliation and cleanup.
export const mewsBlocks = pgTable(
  "mews_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hotelId: uuid("hotel_id")
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    campaignRoomId: uuid("campaign_room_id")
      .notNull()
      .references(() => campaignRooms.id, { onDelete: "cascade" }),
    mewsBlockId: text("mews_block_id").notNull().unique(),
    startUtc: timestamp("start_utc", { withTimezone: true }).notNull(),
    endUtc: timestamp("end_utc", { withTimezone: true }).notNull(),
    status: mewsBlockStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mews_blocks_status_idx").on(t.hotelId, t.status)],
);
