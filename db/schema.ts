import {
  bigint,
  boolean,
  index,
  int,
  json,
  mysqlTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import type { ClassType, Venue, WeeklyTemplate } from "../contracts/app";

export const settings = mysqlTable("settings", {
  id: int("id").primaryKey(),
  coachName: varchar("coach_name", { length: 60 }).notNull().default("林教练"),
  wechatId: varchar("wechat_id", { length: 80 }).notNull().default("Badminton_Lin"),
  passwordHash: varchar("password_hash", { length: 200 }).notNull(),
  cancelHours: int("cancel_hours").notNull().default(6),
  venues: json("venues").$type<Venue[]>().notNull(),
  templates: json("templates").$type<WeeklyTemplate[]>().notNull(),
  techTags: json("tech_tags").$type<string[]>().notNull(),
  defaultDuration: int("default_duration").notNull().default(60),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const appMeta = mysqlTable("app_meta", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: text("value").notNull(),
});

export const coaches = mysqlTable(
  "coaches",
  {
    id: serial("id").primaryKey(),
    code: varchar("code", { length: 4 }).notNull(),
    name: varchar("name", { length: 60 }).notNull().default("教练"),
    wechatId: varchar("wechat_id", { length: 80 }).notNull().default(""),
    passwordHash: varchar("password_hash", { length: 200 }).notNull(),
    cancelHours: int("cancel_hours").notNull().default(6),
    venues: json("venues").$type<Venue[]>().notNull(),
    templates: json("templates").$type<WeeklyTemplate[]>().notNull(),
    techTags: json("tech_tags").$type<string[]>().notNull(),
    defaultDuration: int("default_duration").notNull().default(60),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("coaches_code_unique").on(table.code)],
);

export const sessions = mysqlTable("sessions", {
  token: varchar("token", { length: 80 }).primaryKey(),
  role: varchar("role", { length: 16 }).notNull(),
  studentId: bigint("student_id", { mode: "number", unsigned: true }),
  coachId: bigint("coach_id", { mode: "number", unsigned: true }),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const students = mysqlTable(
  "students",
  {
    id: serial("id").primaryKey(),
    coachId: bigint("coach_id", { mode: "number", unsigned: true }),
    name: varchar("name", { length: 60 }).notNull(),
    phoneLast4: varchar("phone_last4", { length: 4 }).notNull(),
    level: varchar("level", { length: 16 }).notNull().default("入门"),
    handedness: varchar("handedness", { length: 16 }).notNull().default("右手持拍"),
    goal: varchar("goal", { length: 255 }).notNull().default(""),
    passcode: varchar("passcode", { length: 4 }).notNull(),
    credits: int("credits").notNull().default(0),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("students_passcode_unique").on(table.passcode), index("students_coach_idx").on(table.coachId)],
);

export const slots = mysqlTable(
  "slots",
  {
    id: serial("id").primaryKey(),
    coachId: bigint("coach_id", { mode: "number", unsigned: true }),
    date: varchar("date", { length: 10 }).notNull(),
    startTime: varchar("start_time", { length: 5 }).notNull(),
    endTime: varchar("end_time", { length: 5 }).notNull(),
    venueId: varchar("venue_id", { length: 40 }).notNull(),
    venueName: varchar("venue_name", { length: 80 }).notNull(),
    venueShortName: varchar("venue_short_name", { length: 30 }).notNull(),
    venueAddress: varchar("venue_address", { length: 220 }).notNull().default(""),
    classType: varchar("class_type", { length: 16 }).notNull(),
    capacity: int("capacity").notNull().default(1),
    includesVenueFee: boolean("includes_venue_fee").notNull().default(false),
    plan: varchar("plan", { length: 255 }).notNull().default(""),
    status: varchar("status", { length: 16 }).notNull().default("open"),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("slots_coach_date_start_unique").on(table.coachId, table.date, table.startTime),
    index("slots_date_idx").on(table.date),
    index("slots_coach_idx").on(table.coachId),
  ],
);

export const bookings = mysqlTable(
  "bookings",
  {
    id: serial("id").primaryKey(),
    slotId: bigint("slot_id", { mode: "number", unsigned: true }).notNull(),
    studentId: bigint("student_id", { mode: "number", unsigned: true }).notNull(),
    note: varchar("note", { length: 300 }).notNull().default(""),
    status: varchar("status", { length: 16 }).notNull().default("booked"),
    creditDeducted: boolean("credit_deducted").notNull().default(false),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("bookings_slot_idx").on(table.slotId), index("bookings_student_idx").on(table.studentId)],
);

export const creditLedger = mysqlTable(
  "credit_ledger",
  {
    id: serial("id").primaryKey(),
    studentId: bigint("student_id", { mode: "number", unsigned: true }).notNull(),
    bookingId: bigint("booking_id", { mode: "number", unsigned: true }),
    type: varchar("type", { length: 24 }).notNull(),
    delta: int("delta").notNull(),
    balanceAfter: int("balance_after").notNull(),
    note: varchar("note", { length: 220 }).notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("ledger_student_idx").on(table.studentId)],
);

export const summaries = mysqlTable(
  "summaries",
  {
    id: serial("id").primaryKey(),
    bookingId: bigint("booking_id", { mode: "number", unsigned: true }).notNull(),
    slotId: bigint("slot_id", { mode: "number", unsigned: true }).notNull(),
    studentId: bigint("student_id", { mode: "number", unsigned: true }).notNull(),
    tags: json("tags").$type<string[]>().notNull(),
    comment: text("comment").notNull(),
    nextFocus: varchar("next_focus", { length: 255 }).notNull().default(""),
    photoKeys: json("photo_keys").$type<string[]>().notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("summaries_booking_unique").on(table.bookingId),
    index("summaries_student_idx").on(table.studentId),
  ],
);

export const inviteCodes = mysqlTable("invite_codes", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 24 }).notNull(),
  maxUses: int("max_uses").notNull().default(1),
  usedCount: int("used_count").notNull().default(0),
  expiresAt: timestamp("expires_at"),
  note: varchar("note", { length: 120 }).notNull().default(""),
  revoked: boolean("revoked").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("invite_codes_code_unique").on(table.code)]);

export type StudentRow = typeof students.$inferSelect;
export type SlotRow = typeof slots.$inferSelect;
export type BookingRow = typeof bookings.$inferSelect;
export type SummaryRow = typeof summaries.$inferSelect;
export type CoachRow = typeof coaches.$inferSelect;
export type SettingsRow = typeof settings.$inferSelect; // legacy singleton table, kept for safe migration; all reads go through coaches
export type { ClassType };
export type InviteCodeRow = typeof inviteCodes.$inferSelect;
