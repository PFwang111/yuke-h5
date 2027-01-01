import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { bookings, coaches, creditLedger, slots, students, summaries, type SlotRow } from "@db/schema";
import { HANDEDNESS, type SlotView } from "../../contracts/app";
import {
  buildSummariesBrief,
  dateOffset,
  getSettingRowOrThrow,
  listRecentLedger,
  loadSlotsRange,
  requireStudent,
  slotDateTime,
  toBookingBrief,
  toPublicSettings,
  toStudentProfile,
  todayStr,
} from "../services/core";

export const studentRouter = createRouter({
  bootstrap: publicQuery.input(z.object({ token: z.string() })).query(async ({ input }) => {
    const { student } = await requireStudent(input.token);
    const today = todayStr();
    const settingRow = student.coachId
      ? await getDb().query.coaches.findFirst({ where: eq(coaches.id, student.coachId) })
      : await getSettingRowOrThrow();
    if (!settingRow) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "教练档案读取失败" });
    const [rangeData, ledger, summaryRows, allMyBookings] = await Promise.all([
      loadSlotsRange(today, dateOffset(today, 21), { studentId: student.id, coachId: settingRow.id }),
      listRecentLedger(student.id),
      getDb().select().from(summaries).where(eq(summaries.studentId, student.id)).orderBy(desc(summaries.createdAt)),
      getDb().select().from(bookings).where(eq(bookings.studentId, student.id)).orderBy(desc(bookings.createdAt)).limit(150),
    ]);
    const slotIds = [...new Set(allMyBookings.map((b) => b.slotId))];
    const extraSlots = slotIds.length ? await getDb().select().from(slots).where(inArray(slots.id, slotIds)) : [];
    const mySlotMap = new Map(extraSlots.map((s) => [s.id, s]));
    const slotViewMap = new Map(rangeData.slots.map((s) => [s.id, s]));
    const toLocalSlot = (slotRow: SlotRow): SlotView => {
      const found = slotViewMap.get(slotRow.id);
      if (found) return { ...found, myBooking: null };
      return {
        id: slotRow.id,
        date: slotRow.date,
        startTime: slotRow.startTime,
        endTime: slotRow.endTime,
        venueId: slotRow.venueId,
        venueName: slotRow.venueName,
        venueShortName: slotRow.venueShortName,
        venueAddress: slotRow.venueAddress,
        classType: slotRow.classType,
        capacity: slotRow.capacity,
        includesVenueFee: slotRow.includesVenueFee,
        plan: slotRow.plan || "",
        status: slotRow.status,
        isDemo: slotRow.isDemo,
        bookedCount: 0,
        remainingCount: slotRow.capacity,
        isFull: false,
        myBooking: null,
      };
    };
    const summaryByBooking = new Map(summaryRows.map((s) => [s.bookingId, s.id]));
    const myBookings = allMyBookings
      .filter((b) => mySlotMap.has(b.slotId))
      .map((b) => ({ ...toBookingBrief(b), summaryId: summaryByBooking.get(b.id) || null, slot: toLocalSlot(mySlotMap.get(b.slotId)!) }));

    const briefSummaries = await buildSummariesBrief({ rows: summaryRows });
    const studentRow = await getDb().query.students.findFirst({ where: eq(students.id, student.id) });
    return {
      role: "student" as const,
      student: toStudentProfile(studentRow || student),
      settings: toPublicSettings(settingRow),
      slots: rangeData.slots,
      bookings: myBookings,
      ledger: ledger.map((l) => ({ id: l.id, type: l.type, delta: l.delta, balanceAfter: l.balanceAfter, note: l.note, bookingId: l.bookingId, createdAt: l.createdAt })),
      summaries: briefSummaries,
    };
  }),

  book: publicQuery
    .input(z.object({ token: z.string(), slotId: z.number().int().positive(), note: z.string().trim().max(200).default("") }))
    .mutation(async ({ input }) => {
      const { student } = await requireStudent(input.token);
      return getDb().transaction(async (tx) => {
        const [slot] = await tx.select().from(slots).where(eq(slots.id, input.slotId)).for("update");
        if (!slot || slot.status !== "open") throw new TRPCError({ code: "BAD_REQUEST", message: "该时段当前未开放预约" });
        if (student.coachId && slot.coachId !== student.coachId) throw new TRPCError({ code: "FORBIDDEN", message: "该时段不属于你的教练，无法预约" });
        if (slotDateTime(slot.date, slot.startTime) <= new Date()) throw new TRPCError({ code: "BAD_REQUEST", message: "该时段已经开始或结束，无法预约" });
        const active = await tx.select().from(bookings).where(and(eq(bookings.slotId, slot.id), eq(bookings.status, "booked")));
        if (active.some((b) => b.studentId === student.id)) throw new TRPCError({ code: "CONFLICT", message: "你已经预约了这个时段" });
        if (active.length >= slot.capacity) throw new TRPCError({ code: "CONFLICT", message: "手慢了，该时段刚刚被约满，请选择其他时段" });
        const [lockedStudent] = await tx.select().from(students).where(eq(students.id, student.id)).for("update");
        if (!lockedStudent || lockedStudent.credits < 1) throw new TRPCError({ code: "BAD_REQUEST", message: "剩余课时不足，请联系教练充值后再约课" });
        const balanceAfter = lockedStudent.credits - 1;
        await tx.update(students).set({ credits: balanceAfter, updatedAt: new Date() }).where(eq(students.id, student.id));
        const [{ id: bookingId }] = await tx.insert(bookings).values({ slotId: slot.id, studentId: student.id, note: input.note, status: "booked", creditDeducted: true }).$returningId();
        await tx.insert(creditLedger).values({
          studentId: student.id,
          bookingId,
          type: "deduct",
          delta: -1,
          balanceAfter,
          note: `预约锁定 ${slot.date} ${slot.startTime} · ${slot.venueShortName}`,
        });
        return { bookingId, credits: balanceAfter };
      });
    }),

  cancel: publicQuery
    .input(z.object({ token: z.string(), bookingId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const { student } = await requireStudent(input.token);
      const coachRow = student.coachId ? await getDb().query.coaches.findFirst({ where: eq(coaches.id, student.coachId) }) : null;
      const cancelHours = coachRow?.cancelHours ?? 6;
      return getDb().transaction(async (tx) => {
        const [booking] = await tx.select().from(bookings).where(eq(bookings.id, input.bookingId)).for("update");
        if (!booking || booking.studentId !== student.id) throw new TRPCError({ code: "NOT_FOUND", message: "未找到这条预约" });
        if (booking.status !== "booked") throw new TRPCError({ code: "BAD_REQUEST", message: "该课程已处理，无法重复取消" });
        const [slot] = await tx.select().from(slots).where(eq(slots.id, booking.slotId)).for("update");
        if (!slot) throw new TRPCError({ code: "NOT_FOUND", message: "时段不存在" });
        const hoursLeft = (slotDateTime(slot.date, slot.startTime).getTime() - Date.now()) / 3600000;
        if (hoursLeft < cancelHours) {
          throw new TRPCError({ code: "FORBIDDEN", message: `临近开课（开课前 ${cancelHours} 小时内），不可自助取消，请直接微信联系教练协调` });
        }
        let refunded = false;
        if (booking.creditDeducted) {
          const [lockedStudent] = await tx.select().from(students).where(eq(students.id, student.id)).for("update");
          if (lockedStudent) {
            const balanceAfter = lockedStudent.credits + 1;
            await tx.update(students).set({ credits: balanceAfter, updatedAt: new Date() }).where(eq(students.id, student.id));
            await tx.insert(creditLedger).values({
              studentId: student.id,
              bookingId: booking.id,
              type: "refund",
              delta: 1,
              balanceAfter,
              note: `取消退回 ${slot.date} ${slot.startTime} · ${slot.venueShortName}`,
            });
            refunded = true;
          }
        }
        await tx.update(bookings).set({ status: "cancelled", creditDeducted: false, updatedAt: new Date() }).where(eq(bookings.id, booking.id));
        return { ok: true, refunded };
      });
    }),

  updateProfile: publicQuery
    .input(z.object({ token: z.string(), name: z.string().trim().min(1).max(30), goal: z.string().trim().max(120).default(""), handedness: z.enum(HANDEDNESS) }))
    .mutation(async ({ input }) => {
      const { student } = await requireStudent(input.token);
      await getDb().update(students).set({ name: input.name, goal: input.goal, handedness: input.handedness, updatedAt: new Date() }).where(eq(students.id, student.id));
      return { ok: true };
    }),
});
