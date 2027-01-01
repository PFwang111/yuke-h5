import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gt, gte, inArray, lte, or, sql } from "drizzle-orm";
import { getDb } from "../queries/connection";
import {
  appMeta,
  bookings,
  coaches,
  creditLedger,
  sessions,
  settings,
  slots,
  students,
  summaries,
  type BookingRow,
  type CoachRow,
  type SlotRow,
  type StudentRow,
} from "@db/schema";
import {
  DEFAULT_TECH_TAGS,
  type BookingBrief,
  type ClassType,
  type PublicSettings,
  type SlotView,
  type StudentProfile,
  type SummaryBrief,
  type Venue,
  type WeeklyTemplate,
} from "../../contracts/app";

export const DEFAULT_VENUES: Venue[] = [
  { id: "xingyu", name: "星羽羽毛球馆", shortName: "星羽馆", address: "北苑路 88 号星羽运动中心 2F（示例地址）" },
  { id: "aoti", name: "奥体羽球中心", shortName: "奥体中心", address: "奥体中心综合馆 3 号馆（示例地址）" },
];

export const DEFAULT_TEMPLATES: WeeklyTemplate[] = [
  { id: "t-mon-1", weekday: 1, startTime: "19:00", endTime: "20:00", venueId: "xingyu", classType: "1v2", capacity: 2, includesVenueFee: false, enabled: true },
  { id: "t-tue-1", weekday: 2, startTime: "18:30", endTime: "20:00", venueId: "aoti", classType: "1v1", capacity: 1, includesVenueFee: false, enabled: true },
  { id: "t-wed-1", weekday: 3, startTime: "19:00", endTime: "20:00", venueId: "xingyu", classType: "1v2", capacity: 2, includesVenueFee: false, enabled: true },
  { id: "t-sat-1", weekday: 6, startTime: "10:00", endTime: "12:00", venueId: "xingyu", classType: "小班", capacity: 4, includesVenueFee: true, enabled: true },
];

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function legacyHashPassword(password: string) {
  return createHash("sha256").update(`${process.env.APP_SECRET || "yuke-private"}:${password}`).digest("hex");
}

export function verifyPassword(password: string, stored: string) {
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const expected = Buffer.from(parts[2], "hex");
    const actual = scryptSync(password, parts[1], expected.length);
    return expected.length === actual.length && timingSafeEqual(actual, expected);
  }
  const expected = Buffer.from(stored, "utf8");
  const actual = Buffer.from(legacyHashPassword(password), "utf8");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

export function chinaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return { year: Number(get("year")), month: Number(get("month")), day: Number(get("day")) };
}

export function toDateStr(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function dateOffset(baseDate: string, days: number) {
  const d = new Date(`${baseDate}T12:00:00+08:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayStr() {
  const p = chinaParts();
  return toDateStr(p.year, p.month, p.day);
}

export function slotDateTime(date: string, time: string) {
  return new Date(`${date}T${time}:00+08:00`);
}

export function weekdayOf(date: string) {
  const day = new Date(`${date}T12:00:00+08:00`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function defaultCapacity(classType: string) {
  if (classType === "1v1") return 1;
  if (classType === "1v2") return 2;
  return 4;
}

export function toPublicSettings(row: CoachRow): PublicSettings {
  return {
    coachCode: row.code,
    coachName: row.name,
    wechatId: row.wechatId,
    cancelHours: row.cancelHours,
    venues: row.venues,
    templates: row.templates,
    techTags: row.techTags,
    defaultDuration: row.defaultDuration,
  };
}

export function toStudentProfile(row: StudentRow): StudentProfile {
  return {
    id: row.id,
    name: row.name,
    phoneLast4: row.phoneLast4,
    level: row.level,
    handedness: row.handedness,
    goal: row.goal,
    passcode: row.passcode,
    credits: row.credits,
    isDemo: row.isDemo,
    createdAt: row.createdAt,
  };
}

let initPromise: Promise<void> | null = null;

export function ensureInitialized() {
  if (!initPromise) {
    initPromise = doInitialize().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

function ensurePoolKeepAlive() {
  const g = globalThis as { __yukePoolKeepAlive?: ReturnType<typeof setInterval> };
  if (g.__yukePoolKeepAlive) return;
  const timer = setInterval(() => {
    getDb().select({ id: coaches.id }).from(coaches).limit(1).catch(() => undefined);
  }, 45_000);
  if (typeof timer === "object" && "unref" in timer) timer.unref();
  g.__yukePoolKeepAlive = timer;
}

async function doInitialize() {
  const db = getDb();
  let primaryCoach = (await db.select().from(coaches).orderBy(coaches.id).limit(1))[0];
  if (!primaryCoach) {
    const legacy = await db.query.settings.findFirst({ where: eq(settings.id, 1) });
    const base = legacy
      ? {
          name: legacy.coachName,
          wechatId: legacy.wechatId,
          passwordHash: legacy.passwordHash,
          cancelHours: legacy.cancelHours,
          venues: legacy.venues,
          templates: legacy.templates,
          techTags: legacy.techTags,
          defaultDuration: legacy.defaultDuration,
        }
      : {
          name: "王文峰教练",
          wechatId: "Badminton_Lin",
          passwordHash: hashPassword("888888"),
          cancelHours: 6,
          venues: DEFAULT_VENUES,
          templates: DEFAULT_TEMPLATES,
          techTags: DEFAULT_TECH_TAGS,
          defaultDuration: 60,
        };
    const preferred = await db.query.coaches.findFirst({ where: eq(coaches.code, "8000") });
    const code = preferred ? await generateCoachCode() : "8000";
    try {
      await db.insert(coaches).values({ ...base, code });
    } catch {
      // Another instance created the primary coach first.
    }
    primaryCoach = (await db.select().from(coaches).orderBy(coaches.id).limit(1))[0];
  }
  if (!primaryCoach) throw new Error("初始化教练档案失败");
  ensurePoolKeepAlive();
  await db.execute(sql`CREATE TABLE IF NOT EXISTS invite_codes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(24) NOT NULL,
    max_uses INT NOT NULL DEFAULT 1,
    used_count INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMP NULL,
    note VARCHAR(120) NOT NULL DEFAULT '',
    revoked TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY invite_codes_code_unique (code)
  )`);
  // Backfill ownership for rows created under the legacy single-coach schema.
  await db.execute(sql`UPDATE students SET coach_id = ${primaryCoach.id} WHERE coach_id IS NULL`);
  await db.execute(sql`UPDATE slots SET coach_id = ${primaryCoach.id} WHERE coach_id IS NULL`);
  await db.execute(sql`UPDATE sessions SET coach_id = ${primaryCoach.id} WHERE coach_id IS NULL AND role = 'coach'`);
  const coachId = primaryCoach.id;

  const cleared = await db.query.appMeta.findFirst({ where: eq(appMeta.key, "demo_cleared") });
  const seeded = await db.query.appMeta.findFirst({ where: eq(appMeta.key, "demo_seeded_v1") });
  if (cleared || seeded) return;

  try {
    await db.insert(appMeta).values({ key: "demo_seeded_v1", value: new Date().toISOString() });
  } catch {
    return;
  }

  try {
    const today = todayStr();
    const tomorrow = dateOffset(today, 1);
    const yesterday = dateOffset(today, -1);
    const day2 = dateOffset(today, 2);
    const day3 = dateOffset(today, 3);

    await db.insert(students).values([
      { coachId, name: "杨佳宜", phoneLast4: "2688", level: "进阶", handedness: "右手持拍", goal: "提升后场高远球稳定性与反手过渡", passcode: "1024", credits: 8, isDemo: true },
      { coachId, name: "陈峻熙", phoneLast4: "7315", level: "入门", handedness: "右手持拍", goal: "打好步法基础，改善启动慢的问题", passcode: "2048", credits: 5, isDemo: true },
    ]);
    const allStudents = await db.select().from(students).where(inArray(students.passcode, ["1024", "2048"]));
    const s1 = allStudents.find((s) => s.passcode === "1024")!;
    const s2 = allStudents.find((s) => s.passcode === "2048")!;

    const venue0 = DEFAULT_VENUES[0];
    const venue1 = DEFAULT_VENUES[1];
    const slotInputs: Array<typeof slots.$inferInsert> = [
      { coachId, date: yesterday, startTime: "19:00", endTime: "20:00", venueId: venue0.id, venueName: venue0.name, venueShortName: venue0.shortName, venueAddress: venue0.address, classType: "1v1", capacity: 1, includesVenueFee: false, isDemo: true },
      { coachId, date: tomorrow, startTime: "10:00", endTime: "11:00", venueId: venue0.id, venueName: venue0.name, venueShortName: venue0.shortName, venueAddress: venue0.address, classType: "1v1", capacity: 1, includesVenueFee: false, isDemo: true },
      { coachId, date: tomorrow, startTime: "14:00", endTime: "15:00", venueId: venue1.id, venueName: venue1.name, venueShortName: venue1.shortName, venueAddress: venue1.address, classType: "1v1", capacity: 1, includesVenueFee: true, isDemo: true },
    ];
    for (const d of [tomorrow, day2, day3]) {
      for (const [startTime, endTime] of [["09:00", "10:00"], ["11:00", "12:30"], ["16:00", "17:00"], ["19:30", "20:30"]] as const) {
        const v = startTime.startsWith("16") || startTime.startsWith("11") ? venue1 : venue0;
        slotInputs.push({
          coachId,
          date: d,
          startTime,
          endTime,
          venueId: v.id,
          venueName: v.name,
          venueShortName: v.shortName,
          venueAddress: v.address,
          classType: startTime === "09:00" ? "1v2" : "1v1",
          capacity: startTime === "09:00" ? 2 : 1,
          includesVenueFee: v.id === "aoti",
          isDemo: true,
        });
      }
    }
    await db.insert(slots).values(slotInputs);
    const demoSlots = await db.select().from(slots).where(eq(slots.isDemo, true));
    const pastSlot = demoSlots.find((s) => s.date === yesterday)!;
    const mineSlot = demoSlots.find((s) => s.date === tomorrow && s.startTime === "10:00")!;
    const fullSlot = demoSlots.find((s) => s.date === tomorrow && s.startTime === "14:00")!;

    const now = new Date();
    const bRows = await db.insert(bookings).values([
      { slotId: pastSlot.id, studentId: s1.id, note: "重点练后场发力", status: "completed", creditDeducted: true, completedAt: slotDateTime(yesterday, "20:00"), createdAt: slotDateTime(yesterday, "12:00"), updatedAt: now },
      { slotId: mineSlot.id, studentId: s1.id, note: "想巩固高远球落点", status: "booked", creditDeducted: true, createdAt: now, updatedAt: now },
      { slotId: fullSlot.id, studentId: s2.id, note: "入门步伐练习", status: "booked", creditDeducted: true, createdAt: now, updatedAt: now },
    ]);
    void bRows;
    const insertedBookings = await db.select().from(bookings).where(inArray(bookings.slotId, [pastSlot.id, mineSlot.id, fullSlot.id]));

    await db.insert(creditLedger).values([
      { studentId: s1.id, type: "recharge", delta: 10, balanceAfter: 10, note: "初始课时包（演示数据）", createdAt: slotDateTime(yesterday, "10:00") },
      { studentId: s1.id, type: "deduct", delta: -1, balanceAfter: 9, note: `完课核销 ${yesterday} 19:00`, bookingId: insertedBookings.find((b) => b.slotId === pastSlot.id)?.id, createdAt: slotDateTime(yesterday, "20:00") },
      { studentId: s1.id, type: "deduct", delta: -1, balanceAfter: 8, note: `预约锁定 ${tomorrow} 10:00`, bookingId: insertedBookings.find((b) => b.slotId === mineSlot.id)?.id, createdAt: now },
      { studentId: s2.id, type: "recharge", delta: 6, balanceAfter: 6, note: "初始课时包（演示数据）", createdAt: slotDateTime(yesterday, "10:05") },
      { studentId: s2.id, type: "deduct", delta: -1, balanceAfter: 5, note: `预约锁定 ${tomorrow} 14:00`, bookingId: insertedBookings.find((b) => b.slotId === fullSlot.id)?.id, createdAt: now },
    ]);

    await db.insert(summaries).values({
      bookingId: insertedBookings.find((b) => b.slotId === pastSlot.id)!.id,
      slotId: pastSlot.id,
      studentId: s1.id,
      tags: ["高远球", "启动步", "反手过渡"],
      comment: "高远球挥拍链路比上次顺畅很多，侧身到位后的击球点明显更靠前。后十拍连续拉吊时右肩略紧，下一拍回中重心容易偏高。反手过渡的拍面控制已有进步，但还需要更早完成引拍。",
      nextFocus: "启动步第一拍压低重心，反手过渡提前 0.3 秒引拍",
      photoKeys: [],
      isDemo: true,
      createdAt: slotDateTime(yesterday, "20:20"),
      updatedAt: now,
    });
  } catch (error) {
    await db.delete(appMeta).where(eq(appMeta.key, "demo_seeded_v1"));
    throw error;
  }
}

export async function getCoachRegMode(): Promise<"open" | "invite"> {
  const row = await getDb().query.appMeta.findFirst({ where: eq(appMeta.key, "coach_reg_mode") });
  return row?.value === "invite" ? "invite" : "open";
}

export async function createSession(role: "student" | "coach", opts: { studentId?: number; coachId?: number } = {}) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 180 * 24 * 3600 * 1000);
  await getDb().insert(sessions).values({ token, role, studentId: opts.studentId ?? null, coachId: opts.coachId ?? null, expiresAt });
  return { token, expiresAt };
}

export async function requireSession(token: string) {
  const db = getDb();
  const session = await db.query.sessions.findFirst({ where: and(eq(sessions.token, token), gt(sessions.expiresAt, new Date())) });
  if (!session) throw new TRPCError({ code: "UNAUTHORIZED", message: "登录状态已失效，请重新进入" });
  return session;
}

export async function requireStudent(token: string) {
  await ensureInitialized();
  const session = await requireSession(token);
  if (session.role !== "student" || !session.studentId) throw new TRPCError({ code: "FORBIDDEN", message: "请使用学员身份操作" });
  const student = await getDb().query.students.findFirst({ where: eq(students.id, session.studentId) });
  if (!student) throw new TRPCError({ code: "UNAUTHORIZED", message: "学员档案不存在，请重新绑定" });
  return { session, student };
}

export async function requireCoach(token: string) {
  await ensureInitialized();
  const session = await requireSession(token);
  if (session.role !== "coach") throw new TRPCError({ code: "FORBIDDEN", message: "请先登录教练端" });
  const coach = session.coachId
    ? await getDb().query.coaches.findFirst({ where: eq(coaches.id, session.coachId) })
    : (await getDb().select().from(coaches).orderBy(coaches.id).limit(1))[0];
  if (!coach) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "教练档案读取失败" });
  return { session, coach };
}

export async function generateCoachCode() {
  const db = getDb();
  for (let i = 0; i < 80; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const exists = await db.query.coaches.findFirst({ where: eq(coaches.code, code) });
    if (!exists) return code;
  }
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "教练编号分配繁忙，请重试" });
}

export async function generatePasscode() {
  const db = getDb();
  for (let i = 0; i < 60; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const exists = await db.query.students.findFirst({ where: eq(students.passcode, code) });
    if (!exists) return code;
  }
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "口令分配繁忙，请重试" });
}

export function toBookingBrief(row: BookingRow, studentName?: string): BookingBrief {
  return {
    id: row.id,
    studentId: row.studentId,
    studentName,
    note: row.note,
    status: row.status as BookingBrief["status"],
    creditDeducted: row.creditDeducted,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
  };
}

function baseSlotView(row: SlotRow, activeBookings: BookingRow[], studentId?: number, names?: Map<number, string>): SlotView {
  const activeCount = activeBookings.filter((b) => b.status === "booked").length;
  const mine = studentId ? activeBookings.find((b) => b.studentId === studentId && b.status === "booked") : undefined;
  return {
    id: row.id,
    date: row.date,
    startTime: row.startTime,
    endTime: row.endTime,
    venueId: row.venueId,
    venueName: row.venueName,
    venueShortName: row.venueShortName,
    venueAddress: row.venueAddress,
    classType: row.classType,
    capacity: row.capacity,
    includesVenueFee: row.includesVenueFee,
    plan: row.plan || "",
    status: row.status,
    isDemo: row.isDemo,
    bookedCount: activeCount,
    remainingCount: Math.max(0, row.capacity - activeCount),
    isFull: activeCount >= row.capacity,
    myBooking: mine ? toBookingBrief(mine) : null,
    bookings: names ? activeBookings.map((b) => toBookingBrief(b, names.get(b.studentId) || "学员")) : undefined,
  };
}

export async function loadSlotsRange(fromDate: string, toDate: string, viewer: { studentId?: number; coach?: boolean; coachId?: number }) {
  const db = getDb();
  const scope = viewer.coachId ? eq(slots.coachId, viewer.coachId) : undefined;
  const slotRows = await db
    .select()
    .from(slots)
    .where(scope ? and(scope, gte(slots.date, fromDate), lte(slots.date, toDate)) : and(gte(slots.date, fromDate), lte(slots.date, toDate)))
    .orderBy(asc(slots.date), asc(slots.startTime));
  const studentScope = viewer.coachId ? eq(students.coachId, viewer.coachId) : undefined;
  const [bookingRows, studentRows] = await Promise.all([
    slotRows.length
      ? db.select().from(bookings).where(and(inArray(bookings.slotId, slotRows.map((s) => s.id)), or(eq(bookings.status, "booked"), eq(bookings.status, "completed")))).orderBy(asc(bookings.id))
      : Promise.resolve([]),
    studentScope ? db.select().from(students).where(studentScope) : db.select().from(students),
  ]);
  const names = new Map(studentRows.map((s) => [s.id, s.name]));
  const bySlot = new Map<number, BookingRow[]>();
  for (const b of bookingRows) {
    const list = bySlot.get(b.slotId) || [];
    list.push(b);
    bySlot.set(b.slotId, list);
  }
  return {
    slots: slotRows.map((s) => baseSlotView(s, bySlot.get(s.id) || [], viewer.studentId, viewer.coach ? names : undefined)),
    slotRows,
    bookingRows,
    studentMap: new Map(studentRows.map((s) => [s.id, s])),
  };
}

export async function buildSummariesBrief(opts: { rows?: Array<typeof summaries.$inferSelect>; studentId?: number; coachId?: number } = {}) {
  const db = getDb();
  let summaryRows = opts.rows;
  if (!summaryRows) {
    if (opts.studentId) {
      summaryRows = await db.select().from(summaries).where(eq(summaries.studentId, opts.studentId)).orderBy(desc(summaries.createdAt));
    } else if (opts.coachId) {
      const mine = await db.select({ id: students.id }).from(students).where(eq(students.coachId, opts.coachId));
      const ids = mine.map((s) => s.id);
      summaryRows = ids.length ? await db.select().from(summaries).where(inArray(summaries.studentId, ids)).orderBy(desc(summaries.createdAt)) : [];
    } else {
      summaryRows = await db.select().from(summaries).orderBy(desc(summaries.createdAt));
    }
  }
  if (!summaryRows.length) return [] as SummaryBrief[];
  const allSlots = await db.select().from(slots).where(inArray(slots.id, [...new Set(summaryRows.map((s) => s.slotId))]));
  const allStudents = await db.select().from(students).where(inArray(students.id, [...new Set(summaryRows.map((s) => s.studentId))]));
  const slotMap = new Map(allSlots.map((s) => [s.id, s]));
  const studentMap = new Map(allStudents.map((s) => [s.id, s]));
  return summaryRows
    .map((s) => {
      const slot = slotMap.get(s.slotId);
      const student = studentMap.get(s.studentId);
      return {
        id: s.id,
        bookingId: s.bookingId,
        slotId: s.slotId,
        studentId: s.studentId,
        studentName: student?.name || "学员",
        date: slot?.date || "",
        startTime: slot?.startTime || "",
        endTime: slot?.endTime || "",
        venueName: slot?.venueShortName || slot?.venueName || "",
        tags: s.tags || [],
        comment: s.comment,
        nextFocus: s.nextFocus,
        photoCount: (s.photoKeys || []).length,
        isDemo: s.isDemo,
        createdAt: s.createdAt,
      } satisfies SummaryBrief;
    })
    .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
}

export function findVenue(coachRow: CoachRow, venueId: string) {
  const venue = coachRow.venues.find((v) => v.id === venueId);
  if (!venue) throw new TRPCError({ code: "BAD_REQUEST", message: "请选择有效的球馆" });
  return venue;
}

export function defaultCapacityFor(classType: ClassType) {
  return defaultCapacity(classType);
}

export function isValidTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function timeMinutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export async function getSettingRowOrThrow(): Promise<CoachRow> {
  await ensureInitialized();
  const row = (await getDb().select().from(coaches).orderBy(coaches.id).limit(1))[0];
  if (!row) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "教练档案读取失败" });
  return row;
}

export async function getCoachByCode(code: string) {
  await ensureInitialized();
  const coach = await getDb().query.coaches.findFirst({ where: eq(coaches.code, code) });
  if (!coach) throw new TRPCError({ code: "NOT_FOUND", message: "教练编号不存在，请核对后重试" });
  return coach;
}

export async function listRecentLedger(studentId: number) {
  return getDb().select().from(creditLedger).where(eq(creditLedger.studentId, studentId)).orderBy(desc(creditLedger.createdAt), desc(creditLedger.id)).limit(200);
}

