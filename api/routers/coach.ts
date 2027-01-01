import { z } from "zod";
import { and, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { appMeta, bookings, coaches, creditLedger, sessions, slots, students, summaries } from "@db/schema";
import { CLASS_TYPES, HANDEDNESS, LEVELS, type WeeklyTemplate } from "../../contracts/app";
import {
  buildSummariesBrief,
  dateOffset,
  defaultCapacityFor,
  findVenue,
  generatePasscode,
  hashPassword,
  verifyPassword,
  isValidTime,
  listRecentLedger,
  loadSlotsRange,
  requireCoach,
  slotDateTime,
  timeMinutes,
  toPublicSettings,
  toStudentProfile,
  todayStr,
  weekdayOf,
} from "../services/core";

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

async function completeBookingTx(tx: DbTx, bookingId: number, coachId?: number) {
  const [booking] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
  if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "课程记录不存在" });
  if (coachId) {
    const [owner] = await tx.select({ coachId: students.coachId }).from(students).where(eq(students.id, booking.studentId));
    if (owner?.coachId !== coachId) throw new TRPCError({ code: "FORBIDDEN", message: "无权操作其他教练的学员" });
  }
  if (booking.status === "cancelled") throw new TRPCError({ code: "BAD_REQUEST", message: "已取消的课程不能结课" });
  if (booking.status === "completed" && booking.creditDeducted) {
    return { booking, alreadyCompleted: true, newlyDeducted: false };
  }
  let newlyDeducted = false;
  if (!booking.creditDeducted) {
    const [student] = await tx.select().from(students).where(eq(students.id, booking.studentId)).for("update");
    if (!student || student.credits < 1) throw new TRPCError({ code: "BAD_REQUEST", message: `${student?.name || "该学员"}剩余课时不足，请先充值课时` });
    const balanceAfter = student.credits - 1;
    await tx.update(students).set({ credits: balanceAfter, updatedAt: new Date() }).where(eq(students.id, student.id));
    await tx.insert(creditLedger).values({
      studentId: student.id,
      bookingId: booking.id,
      type: "deduct",
      delta: -1,
      balanceAfter,
      note: `完课核销 ${new Date().toISOString().slice(0, 10)}（课程 #${booking.id}）`,
    });
    newlyDeducted = true;
  }
  const now = new Date();
  await tx.update(bookings).set({ status: "completed", creditDeducted: true, completedAt: now, updatedAt: now }).where(eq(bookings.id, booking.id));
  return { booking: { ...booking, status: "completed", creditDeducted: true, completedAt: now }, alreadyCompleted: false, newlyDeducted };
}

const venueInput = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1, "请填写球馆名称").max(80),
  shortName: z.string().trim().min(1, "请填写球馆简称").max(30),
  address: z.string().trim().max(200).default(""),
});

const templateInput = z.object({
  id: z.string().min(1).max(60),
  weekday: z.number().int().min(1).max(7),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  venueId: z.string().min(1),
  classType: z.enum(CLASS_TYPES),
  capacity: z.number().int().min(1).max(12),
  includesVenueFee: z.boolean(),
  enabled: z.boolean(),
  plan: z.string().trim().max(255).optional().default(""),
});

type CoachRow = typeof coaches.$inferSelect;

async function fillTemplateSlots(coach: CoachRow, days: number): Promise<number> {
  const today = todayStr();
  const enabledTemplates = coach.templates.filter((t) => t.enabled);
  if (!enabledTemplates.length) return 0;
  const venues = new Map(coach.venues.map((v) => [v.id, v]));
  const from = today;
  const to = dateOffset(today, days - 1);
  const existing = await getDb().select().from(slots).where(and(eq(slots.coachId, coach.id), gte(slots.date, from), lte(slots.date, to)));
  const byDate = new Map<string, Array<{ startTime: string; endTime: string; status: string }>>();
  for (const s of existing) {
    const list = byDate.get(s.date) || [];
    list.push({ startTime: s.startTime, endTime: s.endTime, status: s.status });
    byDate.set(s.date, list);
  }
  let created = 0;
  for (let offset = 0; offset < days; offset++) {
    const date = dateOffset(today, offset);
    const weekday = weekdayOf(date);
    const dayList = byDate.get(date) || [];
    byDate.set(date, dayList);
    for (const t of enabledTemplates.filter((tpl) => tpl.weekday === weekday)) {
      const venue = venues.get(t.venueId);
      if (!venue) continue;
      if (dayList.some((s) => s.startTime === t.startTime)) continue;
      const overlaps = dayList.some((s) => s.status !== "closed" && timeMinutes(s.startTime) < timeMinutes(t.endTime) && timeMinutes(s.endTime) > timeMinutes(t.startTime));
      if (overlaps) continue;
      try {
        await getDb().insert(slots).values({ coachId: coach.id, date, startTime: t.startTime, endTime: t.endTime, venueId: venue.id, venueName: venue.name, venueShortName: venue.shortName, venueAddress: venue.address, classType: t.classType, capacity: t.capacity || defaultCapacityFor(t.classType), includesVenueFee: t.includesVenueFee, plan: (t.plan || "").slice(0, 255), status: "open", isDemo: false });
        dayList.push({ startTime: t.startTime, endTime: t.endTime, status: "open" });
        created++;
      } catch {
        // Concurrent auto-fill race or unique constraint: slot already exists, skip safely.
      }
    }
  }
  return created;
}

const autoFillCache = new Map<string, boolean>();
const autoFillInflight = new Map<number, Promise<void>>();

async function autoFillUpcomingSlots(coach: CoachRow): Promise<void> {
  const cacheKey = `${coach.id}:${todayStr()}:${coach.templates.length}:${coach.updatedAt ? new Date(coach.updatedAt).getTime() : 0}`;
  if (autoFillCache.has(cacheKey)) return;
  const running = autoFillInflight.get(coach.id);
  if (running) return running;
  const task = fillTemplateSlots(coach, 14)
    .then(() => {
      if (autoFillCache.size > 300) autoFillCache.clear();
      autoFillCache.set(cacheKey, true);
    })
    .catch((e) => console.warn("[autofill] skipped:", e instanceof Error ? e.message : e))
    .finally(() => autoFillInflight.delete(coach.id));
  autoFillInflight.set(coach.id, task);
  return task;
}

export const coachRouter = createRouter({
  bootstrap: publicQuery.input(z.object({ token: z.string() })).query(async ({ input }) => {
    const { coach } = await requireCoach(input.token);
    await autoFillUpcomingSlots(coach);
    const today = todayStr();
    const [rangeData, allSummaries, studentRows] = await Promise.all([
      loadSlotsRange(dateOffset(today, -150), dateOffset(today, 90), { coach: true, coachId: coach.id }),
      buildSummariesBrief({ coachId: coach.id }),
      getDb().select().from(students).where(eq(students.coachId, coach.id)).orderBy(desc(students.createdAt), desc(students.id)),
    ]);
    const slotMap = new Map(rangeData.slotRows.map((s) => [s.id, s]));
    const now = new Date();
    const studentsWithStats = studentRows.map((s) => {
      const mine = rangeData.bookingRows.filter((b) => b.studentId === s.id && b.status !== "cancelled");
      const completedDates = mine
        .filter((b) => b.status === "completed")
        .map((b) => slotMap.get(b.slotId)?.date || "")
        .filter(Boolean)
        .sort();
      const futureActive = mine.filter((b) => {
        const slot = slotMap.get(b.slotId);
        return b.status === "booked" && slot && slotDateTime(slot.date, slot.startTime) > now;
      });
      return { ...toStudentProfile(s), lastLessonAt: completedDates.at(-1) || null, activeFutureCount: futureActive.length };
    });
    return {
      role: "coach" as const,
      settings: toPublicSettings(coach),
      slots: rangeData.slots,
      students: studentsWithStats,
      summaries: allSummaries,
      demoCounts: {
        students: studentRows.filter((s) => s.isDemo).length,
        slots: rangeData.slotRows.filter((s) => s.isDemo && s.coachId === coach.id).length,
      },
      serverNow: now.toISOString(),
    };
  }),

  studentDetail: publicQuery
    .input(z.object({ token: z.string(), studentId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const student = await getDb().query.students.findFirst({ where: eq(students.id, input.studentId) });
      if (!student || student.coachId !== coach.id) throw new TRPCError({ code: "NOT_FOUND", message: "学员不存在" });
      const [ledger, summaryRows] = await Promise.all([
        listRecentLedger(student.id),
        getDb().select().from(summaries).where(eq(summaries.studentId, student.id)),
      ]);
      return { student: toStudentProfile(student), ledger, summaries: await buildSummariesBrief({ rows: summaryRows }) };
    }),

  saveStudent: publicQuery
    .input(
      z.object({
        token: z.string(),
        id: z.number().int().positive().optional(),
        name: z.string().trim().min(1, "请填写学员姓名").max(30),
        phoneLast4: z.string().regex(/^\d{4}$/, "手机号后 4 位需为 4 位数字"),
        level: z.enum(LEVELS),
        handedness: z.enum(HANDEDNESS),
        goal: z.string().trim().max(120).default(""),
        initialCredits: z.number().int().min(0).max(500).default(0),
      }),
    )
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const db = getDb();
      if (input.id) {
        const existing = await db.query.students.findFirst({ where: eq(students.id, input.id) });
        if (!existing || existing.coachId !== coach.id) throw new TRPCError({ code: "NOT_FOUND", message: "学员不存在" });
        await db.update(students).set({ name: input.name, phoneLast4: input.phoneLast4, level: input.level, handedness: input.handedness, goal: input.goal, updatedAt: new Date() }).where(eq(students.id, input.id));
        const updated = await db.query.students.findFirst({ where: eq(students.id, input.id) });
        return { student: toStudentProfile(updated!), created: false };
      }
      const passcode = await generatePasscode();
      const result = await db.transaction(async (tx) => {
        const [{ id }] = await tx.insert(students).values({
          coachId: coach.id,
          name: input.name,
          phoneLast4: input.phoneLast4,
          level: input.level,
          handedness: input.handedness,
          goal: input.goal,
          passcode,
          credits: input.initialCredits,
          isDemo: false,
        }).$returningId();
        if (input.initialCredits > 0) {
          await tx.insert(creditLedger).values({ studentId: id, type: "recharge", delta: input.initialCredits, balanceAfter: input.initialCredits, note: "新建学员初始课时" });
        }
        return id;
      });
      const student = await db.query.students.findFirst({ where: eq(students.id, result) });
      return { student: toStudentProfile(student!), created: true };
    }),

  resetStudentPasscode: publicQuery
    .input(z.object({ token: z.string(), studentId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const target = await getDb().query.students.findFirst({ where: eq(students.id, input.studentId) });
      if (!target || target.coachId !== coach.id) throw new TRPCError({ code: "NOT_FOUND", message: "学员不存在" });
      const passcode = await generatePasscode();
      await getDb().update(students).set({ passcode, updatedAt: new Date() }).where(eq(students.id, input.studentId));
      return { passcode };
    }),

  adjustCredits: publicQuery
    .input(z.object({ token: z.string(), studentId: z.number().int().positive(), delta: z.number().int().min(-200).max(200).refine((v) => v !== 0, "调整数量不能为 0"), note: z.string().trim().min(1, "请填写调整备注，如微信转账").max(180) }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      return getDb().transaction(async (tx) => {
        const [student] = await tx.select().from(students).where(eq(students.id, input.studentId)).for("update");
        if (!student || student.coachId !== coach.id) throw new TRPCError({ code: "NOT_FOUND", message: "学员不存在" });
        const balanceAfter = student.credits + input.delta;
        if (balanceAfter < 0) throw new TRPCError({ code: "BAD_REQUEST", message: `扣减后余额不能小于 0（当前剩余 ${student.credits} 课时）` });
        await tx.update(students).set({ credits: balanceAfter, updatedAt: new Date() }).where(eq(students.id, student.id));
        await tx.insert(creditLedger).values({
          studentId: student.id,
          type: input.delta > 0 ? "recharge" : "adjust",
          delta: input.delta,
          balanceAfter,
          note: input.note,
        });
        return { credits: balanceAfter };
      });
    }),

  deleteStudent: publicQuery
    .input(z.object({ token: z.string(), studentId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const target = await getDb().query.students.findFirst({ where: eq(students.id, input.studentId) });
      if (!target || target.coachId !== coach.id) throw new TRPCError({ code: "NOT_FOUND", message: "学员不存在" });
      await getDb().transaction(async (tx) => {
        const myBookings = await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.studentId, input.studentId));
        if (myBookings.length) await tx.delete(bookings).where(inArray(bookings.id, myBookings.map((b) => b.id)));
        await tx.delete(summaries).where(eq(summaries.studentId, input.studentId));
        await tx.delete(creditLedger).where(eq(creditLedger.studentId, input.studentId));
        await tx.delete(sessions).where(eq(sessions.studentId, input.studentId));
        await tx.delete(students).where(eq(students.id, input.studentId));
      });
      return { ok: true };
    }),

  saveSlot: publicQuery
    .input(
      z.object({
        token: z.string(),
        id: z.number().int().positive().optional(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        startTime: z.string(),
        endTime: z.string(),
        venueId: z.string(),
        classType: z.enum(CLASS_TYPES),
        capacity: z.number().int().min(1).max(12),
        includesVenueFee: z.boolean(),
        status: z.enum(["open", "closed"]).default("open"),
        plan: z.string().trim().max(255).optional().default(""),
      }),
    )
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      if (!isValidTime(input.startTime) || !isValidTime(input.endTime) || timeMinutes(input.endTime) <= timeMinutes(input.startTime)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "结束时间必须晚于开始时间" });
      }
      if (timeMinutes(input.endTime) - timeMinutes(input.startTime) < 30) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "单节课时长至少 30 分钟" });
      }
      const db = getDb();
      const venue = findVenue(coach, input.venueId);
      const daySlots = await db.select().from(slots).where(and(eq(slots.coachId, coach.id), eq(slots.date, input.date)));
      const conflict = daySlots.find((s) => s.id !== input.id && s.status !== "closed" && timeMinutes(s.startTime) < timeMinutes(input.endTime) && timeMinutes(s.endTime) > timeMinutes(input.startTime));
      if (conflict) throw new TRPCError({ code: "CONFLICT", message: `与 ${conflict.startTime}-${conflict.endTime} 的课程时间重叠` });
      let id = input.id;
      if (id) {
        const existing = await db.query.slots.findFirst({ where: eq(slots.id, id) });
        if (!existing || existing.coachId !== coach.id) throw new TRPCError({ code: "NOT_FOUND", message: "时段不存在" });
        const activeCount = (await db.select().from(bookings).where(and(eq(bookings.slotId, id), eq(bookings.status, "booked")))).length;
        if (input.capacity < activeCount) throw new TRPCError({ code: "BAD_REQUEST", message: `已有 ${activeCount} 名学员预约，名额不能小于已约人数` });
        if (input.status === "closed" && activeCount > 0) throw new TRPCError({ code: "BAD_REQUEST", message: "该时段已有预约，请先取消或协调已有预约后再关闭" });
      }
      try {
        if (id) {
          await db.update(slots).set({ date: input.date, startTime: input.startTime, endTime: input.endTime, venueId: venue.id, venueName: venue.name, venueShortName: venue.shortName, venueAddress: venue.address, classType: input.classType, capacity: input.capacity, includesVenueFee: input.includesVenueFee, plan: input.plan, status: input.status, updatedAt: new Date() }).where(eq(slots.id, id));
        } else {
          const [{ id: newId }] = await db.insert(slots).values({ coachId: coach.id, date: input.date, startTime: input.startTime, endTime: input.endTime, venueId: venue.id, venueName: venue.name, venueShortName: venue.shortName, venueAddress: venue.address, classType: input.classType, capacity: input.capacity, includesVenueFee: input.includesVenueFee, plan: input.plan, status: input.status, isDemo: false }).$returningId();
          id = newId;
        }
      } catch (e) {
        if (e instanceof TRPCError) throw e;
        throw new TRPCError({ code: "CONFLICT", message: "同一开始时间已有时段，请直接编辑原有时段" });
      }
      return { id };
    }),

  deleteSlot: publicQuery
    .input(z.object({ token: z.string(), slotId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const slotRow = await getDb().query.slots.findFirst({ where: eq(slots.id, input.slotId) });
      if (!slotRow || slotRow.coachId !== coach.id) throw new TRPCError({ code: "NOT_FOUND", message: "时段不存在" });
      const related = await getDb().select({ id: bookings.id, status: bookings.status }).from(bookings).where(eq(bookings.slotId, input.slotId));
      if (related.some((b) => b.status === "booked")) throw new TRPCError({ code: "BAD_REQUEST", message: "该时段已有学员预约，不能直接删除，可改为关闭或取消预约" });
      if (related.length) throw new TRPCError({ code: "BAD_REQUEST", message: "该时段已有历史上课或取消记录，为保护课时流水请改为“关闭”时段" });
      await getDb().delete(slots).where(eq(slots.id, input.slotId));
      return { ok: true };
    }),

  generateWeek: publicQuery
    .input(z.object({ token: z.string(), days: z.number().int().min(1).max(14).default(7) }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const created = await fillTemplateSlots(coach, input.days);
      return { created };
    }),

  saveTemplates: publicQuery
    .input(z.object({ token: z.string(), templates: z.array(templateInput).max(80) }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const venueIds = new Set(coach.venues.map((v) => v.id));
      for (const t of input.templates) {
        if (!venueIds.has(t.venueId)) throw new TRPCError({ code: "BAD_REQUEST", message: "周模板中存在未设置的球馆，请先添加对应球馆" });
        if (timeMinutes(t.endTime) <= timeMinutes(t.startTime)) throw new TRPCError({ code: "BAD_REQUEST", message: "模板结束时间必须晚于开始时间" });
      }
      const templates: WeeklyTemplate[] = input.templates.map((t) => ({ ...t, plan: t.plan || "" }));
      const updatedAt = new Date();
      await getDb().update(coaches).set({ templates, updatedAt }).where(eq(coaches.id, coach.id));
      const created = await fillTemplateSlots({ ...coach, templates, updatedAt }, 14);
      return { ok: true, created };
    }),

  bookForStudents: publicQuery
    .input(z.object({ token: z.string(), slotId: z.number().int().positive(), studentIds: z.array(z.number().int().positive()).min(1).max(12), note: z.string().trim().max(200).default(""), mode: z.enum(["book", "completed"]).default("book") }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const ids = [...new Set(input.studentIds)];
      return getDb().transaction(async (tx) => {
        const [slot] = await tx.select().from(slots).where(eq(slots.id, input.slotId)).for("update");
        if (!slot || slot.status !== "open") throw new TRPCError({ code: "BAD_REQUEST", message: "请先开放该时段再录课" });
        if (slot.coachId !== coach.id) throw new TRPCError({ code: "FORBIDDEN", message: "无权操作其他教练的时段" });
        if (input.mode === "book" && slotDateTime(slot.date, slot.startTime) <= new Date()) throw new TRPCError({ code: "BAD_REQUEST", message: "未来课程请选择还未开始的时段；已上完的课程请用补录模式" });
        const active = await tx.select().from(bookings).where(and(eq(bookings.slotId, slot.id), eq(bookings.status, "booked")));
        if (active.length + ids.length > slot.capacity) throw new TRPCError({ code: "CONFLICT", message: `剩余名额不足（还剩 ${Math.max(0, slot.capacity - active.length)} 个）` });
        const studentRows = await tx.select().from(students).where(inArray(students.id, ids)).for("update");
        if (studentRows.length !== ids.length || studentRows.some((s) => s.coachId !== coach.id)) throw new TRPCError({ code: "NOT_FOUND", message: "部分学员不存在或不属于当前教练" });
        const createdIds: number[] = [];
        for (const sid of ids) {
          if (active.some((b) => b.studentId === sid)) throw new TRPCError({ code: "CONFLICT", message: "所选学员中有人已预约该时段" });
          const st = studentRows.find((s) => s.id === sid)!;
          if (st.credits < 1) throw new TRPCError({ code: "BAD_REQUEST", message: `${st.name}剩余课时不足，请先充值` });
          const balanceAfter = st.credits - 1;
          await tx.update(students).set({ credits: balanceAfter, updatedAt: new Date() }).where(eq(students.id, sid));
          const status = input.mode === "completed" ? "completed" : "booked";
          const [{ id: bookingId }] = await tx.insert(bookings).values({ slotId: slot.id, studentId: sid, note: input.note, status, creditDeducted: true, completedAt: status === "completed" ? new Date() : null }).$returningId();
          await tx.insert(creditLedger).values({
            studentId: sid,
            bookingId,
            type: "deduct",
            delta: -1,
            balanceAfter,
            note: `${status === "completed" ? "补录完课核销" : "教练代约锁定"} ${slot.date} ${slot.startTime} · ${slot.venueShortName}`,
          });
          createdIds.push(bookingId);
        }
        return { bookingIds: createdIds };
      });
    }),

  cancelBooking: publicQuery
    .input(z.object({ token: z.string(), bookingId: z.number().int().positive(), note: z.string().trim().max(120).default("教练协调取消") }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      return getDb().transaction(async (tx) => {
        const [booking] = await tx.select().from(bookings).where(eq(bookings.id, input.bookingId)).for("update");
        if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "预约记录不存在" });
        const [owner] = await tx.select({ coachId: students.coachId }).from(students).where(eq(students.id, booking.studentId));
        if (owner?.coachId !== coach.id) throw new TRPCError({ code: "FORBIDDEN", message: "无权操作其他教练的学员" });
        if (booking.status !== "booked") throw new TRPCError({ code: "BAD_REQUEST", message: "仅待上课的预约可在此取消" });
        let refunded = false;
        if (booking.creditDeducted) {
          const [student] = await tx.select().from(students).where(eq(students.id, booking.studentId)).for("update");
          if (student) {
            const balanceAfter = student.credits + 1;
            await tx.update(students).set({ credits: balanceAfter, updatedAt: new Date() }).where(eq(students.id, student.id));
            await tx.insert(creditLedger).values({ studentId: student.id, bookingId: booking.id, type: "refund", delta: 1, balanceAfter, note: `${input.note} · 退回 1 课时` });
            refunded = true;
          }
        }
        await tx.update(bookings).set({ status: "cancelled", creditDeducted: false, updatedAt: new Date() }).where(eq(bookings.id, booking.id));
        return { refunded };
      });
    }),

  completeBooking: publicQuery
    .input(z.object({ token: z.string(), bookingId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      return getDb().transaction(async (tx) => {
        const result = await completeBookingTx(tx, input.bookingId, coach.id);
        return { ok: true, newlyDeducted: result.newlyDeducted, alreadyCompleted: result.alreadyCompleted };
      });
    }),

  saveSummary: publicQuery
    .input(z.object({ token: z.string(), bookingId: z.number().int().positive(), tags: z.array(z.string().trim().min(1).max(20)).max(12), comment: z.string().trim().min(1, "请填写教练点评").max(3000), nextFocus: z.string().trim().max(255).default(""), photoKeys: z.array(z.string()).max(2).default([]) }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      return getDb().transaction(async (tx) => {
        await completeBookingTx(tx, input.bookingId, coach.id);
        const [booking] = await tx.select().from(bookings).where(eq(bookings.id, input.bookingId));
        const existing = await tx.select().from(summaries).where(eq(summaries.bookingId, input.bookingId));
        const now = new Date();
        if (existing[0]) {
          await tx.update(summaries).set({ tags: input.tags, comment: input.comment, nextFocus: input.nextFocus, photoKeys: input.photoKeys, updatedAt: now }).where(eq(summaries.id, existing[0].id));
          return { summaryId: existing[0].id, updated: true };
        }
        const [{ id }] = await tx.insert(summaries).values({ bookingId: input.bookingId, slotId: booking.slotId, studentId: booking.studentId, tags: input.tags, comment: input.comment, nextFocus: input.nextFocus, photoKeys: input.photoKeys, isDemo: false }).$returningId();
        return { summaryId: id, updated: false };
      });
    }),

  addTechTag: publicQuery
    .input(z.object({ token: z.string(), tag: z.string().trim().min(1).max(20) }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const tags = coach.techTags.includes(input.tag) ? coach.techTags : [...coach.techTags, input.tag];
      await getDb().update(coaches).set({ techTags: tags, updatedAt: new Date() }).where(eq(coaches.id, coach.id));
      return { tags };
    }),

  saveSettings: publicQuery
    .input(z.object({ token: z.string(), coachName: z.string().trim().min(1, "请填写教练称呼").max(60), wechatId: z.string().trim().min(1, "请填写微信号").max(80), cancelHours: z.number().int().min(0).max(72), venues: z.array(venueInput).min(1).max(20), templates: z.array(templateInput).max(80).optional(), techTags: z.array(z.string().trim().min(1).max(20)).min(1).max(60) }))
    .mutation(async ({ input }) => {
      const { coach } = await requireCoach(input.token);
      const venueIds = new Set(input.venues.map((v) => v.id));
      if (venueIds.size !== input.venues.length) throw new TRPCError({ code: "BAD_REQUEST", message: "球馆标识重复" });
      for (const t of input.templates || []) {
        if (!venueIds.has(t.venueId)) throw new TRPCError({ code: "BAD_REQUEST", message: "周模板中存在未设置的球馆" });
        if (timeMinutes(t.endTime) <= timeMinutes(t.startTime)) throw new TRPCError({ code: "BAD_REQUEST", message: "模板结束时间必须晚于开始时间" });
      }
      await getDb().update(coaches).set({ name: input.coachName, wechatId: input.wechatId, cancelHours: input.cancelHours, venues: input.venues, ...(input.templates ? { templates: input.templates } : {}), techTags: [...new Set(input.techTags)], updatedAt: new Date() }).where(eq(coaches.id, coach.id));
      return { ok: true };
    }),

  changePassword: publicQuery
    .input(z.object({ token: z.string(), oldPassword: z.string().min(6), newPassword: z.string().min(8, "新口令至少 8 位，建议字母加数字").max(32) }))
    .mutation(async ({ input }) => {
      const { coach, session } = await requireCoach(input.token);
      if (!verifyPassword(input.oldPassword, coach.passwordHash)) throw new TRPCError({ code: "FORBIDDEN", message: "原管理口令不正确" });
      await getDb().update(coaches).set({ passwordHash: hashPassword(input.newPassword), updatedAt: new Date() }).where(eq(coaches.id, coach.id));
      await getDb().delete(sessions).where(and(eq(sessions.coachId, coach.id), eq(sessions.role, "coach"), ne(sessions.token, session.token)));
      return { ok: true };
    }),

  clearDemo: publicQuery.input(z.object({ token: z.string() })).mutation(async ({ input }) => {
    const { coach } = await requireCoach(input.token);
    return getDb().transaction(async (tx) => {
      const [demoStudents, demoSlots] = await Promise.all([
        tx.select().from(students).where(and(eq(students.isDemo, true), eq(students.coachId, coach.id))),
        tx.select().from(slots).where(and(eq(slots.isDemo, true), eq(slots.coachId, coach.id))),
      ]);
      const studentIds = demoStudents.map((s) => s.id);
      const slotIds = demoSlots.map((s) => s.id);
      const studentSet = new Set(studentIds);
      const slotSet = new Set(slotIds);
      const allBookings = await tx.select().from(bookings);
      const demoBookings = allBookings.filter((b) => studentSet.has(b.studentId) || slotSet.has(b.slotId));
      const bookingSet = new Set(demoBookings.map((b) => b.id));
      if (demoBookings.length) await tx.delete(bookings).where(inArray(bookings.id, demoBookings.map((b) => b.id)));
      const allSummaries = await tx.select().from(summaries);
      const demoSummaryIds = allSummaries.filter((s) => s.isDemo || studentSet.has(s.studentId) || slotSet.has(s.slotId) || bookingSet.has(s.bookingId)).map((s) => s.id);
      if (demoSummaryIds.length) await tx.delete(summaries).where(inArray(summaries.id, demoSummaryIds));
      const allLedger = await tx.select().from(creditLedger);
      const demoLedgerIds = allLedger.filter((l) => studentSet.has(l.studentId) || (l.bookingId !== null && bookingSet.has(l.bookingId))).map((l) => l.id);
      if (demoLedgerIds.length) await tx.delete(creditLedger).where(inArray(creditLedger.id, demoLedgerIds));
      if (studentIds.length) await tx.delete(sessions).where(inArray(sessions.studentId, studentIds));
      if (studentIds.length) await tx.delete(students).where(inArray(students.id, studentIds));
      if (slotIds.length) await tx.delete(slots).where(inArray(slots.id, slotIds));
      await tx.insert(appMeta).values({ key: "demo_cleared", value: new Date().toISOString() }).onDuplicateKeyUpdate({ set: { value: new Date().toISOString() } });
      return { students: studentIds.length, slots: slotIds.length, bookings: demoBookings.length, summaries: demoSummaryIds.length };
    });
  }),
});
