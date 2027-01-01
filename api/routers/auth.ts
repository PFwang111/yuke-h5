import { z } from "zod";
import { and, eq, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { bookings, coaches, creditLedger, inviteCodes, sessions, slots, students, summaries } from "@db/schema";
import { HANDEDNESS, LEVELS } from "../../contracts/app";
import {
  createSession,
  ensureInitialized,
  generateCoachCode,
  generatePasscode,
  getCoachByCode,
  getCoachRegMode,
  hashPassword,
  verifyPassword,
  requireSession,
  toPublicSettings,
  toStudentProfile,
} from "../services/core";
import { assertNotLocked, assertQuota, clearFailures, clientIp, recordFailure, recordQuota } from "../lib/rateLimit";
import type { TrpcContext } from "../context";

function normalizeInvite(raw: string) {
  const clean = raw.trim().toUpperCase().replace(/[\s-]/g, "");
  if (clean.length === 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return raw.trim().toUpperCase();
}

function affectedRows(res: unknown): number {
  const r = res as { affectedRows?: number } | Array<{ affectedRows?: number }> | null | undefined;
  if (!r) return 0;
  if (Array.isArray(r)) return Number(r[0]?.affectedRows ?? 0);
  return Number(r.affectedRows ?? 0);
}

async function consumeInvite(raw: string, ctx: TrpcContext) {
  const ipKey = `register-coach:ip:${clientIp(ctx)}`;
  assertNotLocked(ipKey);
  const invite = normalizeInvite(raw);
  const master = process.env.COACH_INVITE_CODE?.trim();
  if (master && invite === master) {
    clearFailures(ipKey);
    return;
  }
  const db = getDb();
  const row = await db.query.inviteCodes.findFirst({ where: eq(inviteCodes.code, invite) });
  if (row) {
    const exp = row.expiresAt ? (row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt)).getTime() : null;
    const usable = !row.revoked && row.usedCount < row.maxUses && (!exp || exp > Date.now());
    if (usable) {
      const res = await db.execute(
        sql`UPDATE invite_codes SET used_count = used_count + 1 WHERE code = ${invite} AND revoked = 0 AND used_count < max_uses`,
      );
      if (affectedRows(res) === 1) {
        clearFailures(ipKey);
        return;
      }
    }
  }
  recordFailure(ipKey, { maxFails: 5, lockMs: 10 * 60_000 });
  throw new TRPCError({ code: "FORBIDDEN", message: "邀请码无效、已过期或可用次数已用完" });
}

export const authRouter = createRouter({
  coachList: publicQuery.query(async () => {
    await ensureInitialized();
    const rows = await getDb().select().from(coaches).orderBy(coaches.id);
    const counts = await getDb().select({ coachId: students.coachId }).from(students);
    const byCoach = new Map<number, number>();
    for (const c of counts) byCoach.set(c.coachId as number, (byCoach.get(c.coachId as number) || 0) + 1);
    return rows.map((c) => ({ code: c.code, name: c.name, studentCount: byCoach.get(c.id) || 0 }));
  }),

  coachPublic: publicQuery.input(z.object({ code: z.string().trim().regex(/^\d{4}$/, "请输入 4 位数字教练编号") })).query(async ({ input }) => {
    const coach = await getCoachByCode(input.code);
    const demos = await getDb().select().from(students).where(eq(students.coachId, coach.id));
    return {
      ...toPublicSettings(coach),
      venues: coach.venues.map((v) => ({ name: v.name, shortName: v.shortName })),
      demoStudents: demos.filter((s) => s.isDemo).slice(0, 2).map((s) => ({ name: s.name, passcode: s.passcode, level: s.level, credits: s.credits })),
    };
  }),

  registrationPolicy: publicQuery.query(async () => {
    await ensureInitialized();
    return { mode: await getCoachRegMode() };
  }),

  registerCoach: publicQuery
    .input(
      z.object({
        name: z.string().trim().min(1, "请填写教练称呼").max(60),
        invite: z.string().trim().max(32).optional().default(""),
        password: z.string().min(8, "管理口令至少 8 位，建议字母加数字").max(32),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await ensureInitialized();
      const mode = await getCoachRegMode();
      const ip = clientIp(ctx);
      const quotaKey = `coach-reg-ok:${ip}`;
      assertQuota(quotaKey, 3, 60 * 60_000, "本机网络今日注册新工作台次数较多，请一小时后再试");
      if (mode === "invite") {
        if (!input.invite) throw new TRPCError({ code: "BAD_REQUEST", message: "当前为邀请制注册，请填写邀请码" });
        await consumeInvite(input.invite, ctx);
      }
      const db = getDb();
      const code = await generateCoachCode();
      const [{ id }] = await db
        .insert(coaches)
        .values({
          code,
          name: input.name,
          wechatId: "",
          passwordHash: hashPassword(input.password),
          cancelHours: 6,
          venues: [
            { id: "venue-1", name: "示例羽毛球馆", shortName: "示例馆", address: "" },
          ],
          templates: [
            { id: "t-new-wed", weekday: 3, startTime: "19:00", endTime: "20:00", venueId: "venue-1", classType: "1v2", capacity: 2, includesVenueFee: false, enabled: true },
            { id: "t-new-sat", weekday: 6, startTime: "10:00", endTime: "11:00", venueId: "venue-1", classType: "1v1", capacity: 1, includesVenueFee: true, enabled: true },
          ],
          techTags: ["高远球", "挑球", "网前搓放", "平抽挡", "杀球", "发球接发", "米字步法", "启动步", "双打轮转", "反手过渡"],
        })
        .$returningId();
      recordQuota(quotaKey, 60 * 60_000);
      const session = await createSession("coach", { coachId: id });
      const coach = await db.query.coaches.findFirst({ where: eq(coaches.id, id) });
      if (!coach) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "创建失败，请重试" });
      return { token: session.token, role: "coach" as const, code: coach.code, settings: toPublicSettings(coach) };
    }),

  // Legacy ?u=<passcode> links no longer auto-login; only expose owning coach's public code (rate-limited).
  legacyPasscodeCoach: publicQuery
    .input(z.object({ code: z.string().trim().regex(/^\d{4}$/, "口令格式不正确") }))
    .query(async ({ input, ctx }) => {
      await ensureInitialized();
      const key = `legacy-pass-coach:${clientIp(ctx)}`;
      assertQuota(key, 20, 10 * 60_000, "查询次数过多，请稍后再试");
      recordQuota(key, 10 * 60_000);
      const student = await getDb().query.students.findFirst({ where: eq(students.passcode, input.code) });
      if (!student || !student.coachId) return { coachCode: null };
      const coach = await getDb().query.coaches.findFirst({ where: eq(coaches.id, student.coachId) });
      return { coachCode: coach?.code || null };
    }),

  loginStudent: publicQuery
    .input(z.object({
      code: z.string().trim().regex(/^\d{4}$/, "请输入 4 位数字口令"),
      coachCode: z.string().trim().regex(/^\d{4}$/, "教练编号无效").optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      await ensureInitialized();
      const ipKey = `login-student:ip:${clientIp(ctx)}`;
      const codeKey = `login-student:code:${input.code}`;
      assertNotLocked(ipKey);
      assertNotLocked(codeKey);
      const student = await getDb().query.students.findFirst({ where: eq(students.passcode, input.code) });
      if (!student) {
        recordFailure(ipKey, { maxFails: 5, lockMs: 10 * 60_000 });
        recordFailure(codeKey, { maxFails: 15, lockMs: 15 * 60_000 });
        throw new TRPCError({ code: "UNAUTHORIZED", message: "口令不正确，请核对后重试" });
      }
      if (input.coachCode) {
        const owner = student.coachId
          ? await getDb().query.coaches.findFirst({ where: eq(coaches.id, student.coachId) })
          : null;
        if (!owner || owner.code !== input.coachCode) {
          recordFailure(ipKey, { maxFails: 8, lockMs: 10 * 60_000 });
          throw new TRPCError({ code: "BAD_REQUEST", message: "该口令不属于当前教练，请核对邀请链接或联系教练重新发送" });
        }
      }
      clearFailures(ipKey, codeKey);
      const session = await createSession("student", { studentId: student.id });
      return { token: session.token, role: "student" as const, student: toStudentProfile(student) };
    }),

  registerStudent: publicQuery
    .input(
      z.object({
        coachCode: z.string().trim().regex(/^\d{4}$/, "教练编号无效"),
        name: z.string().trim().min(1, "请填写姓名或昵称").max(30),
        phoneLast4: z.string().regex(/^\d{4}$/, "手机号后 4 位需为 4 位数字"),
        level: z.enum(LEVELS),
        handedness: z.enum(HANDEDNESS),
        goal: z.string().trim().max(120).default(""),
      }),
    )
    .mutation(async ({ input }) => {
      await ensureInitialized();
      const coach = await getCoachByCode(input.coachCode);
      const passcode = await generatePasscode();
      const [{ id }] = await getDb().insert(students).values({ coachId: coach.id, name: input.name, phoneLast4: input.phoneLast4, level: input.level, handedness: input.handedness, goal: input.goal, passcode, credits: 0, isDemo: false }).$returningId();
      const student = await getDb().query.students.findFirst({ where: eq(students.id, id) });
      if (!student) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "建档失败，请重试" });
      const session = await createSession("student", { studentId: student.id });
      return { token: session.token, role: "student" as const, student: toStudentProfile(student) };
    }),

  loginCoach: publicQuery
    .input(z.object({ code: z.string().trim().regex(/^\d{4}$/, "请输入 4 位数字教练编号"), password: z.string().min(6, "管理口令不正确").max(64) }))
    .mutation(async ({ input, ctx }) => {
      await ensureInitialized();
      const ipKey = `login-coach:ip:${clientIp(ctx)}`;
      const codeKey = `login-coach:code:${input.code}`;
      assertNotLocked(ipKey);
      assertNotLocked(codeKey);
      const coach = await getDb().query.coaches.findFirst({ where: and(eq(coaches.code, input.code)) });
      if (!coach || !verifyPassword(input.password, coach.passwordHash)) {
        recordFailure(ipKey, { maxFails: 5, lockMs: 10 * 60_000 });
        recordFailure(codeKey, { maxFails: 15, lockMs: 15 * 60_000 });
        throw new TRPCError({ code: "UNAUTHORIZED", message: "教练编号或管理口令不正确" });
      }
      clearFailures(ipKey, codeKey);
      if (!coach.passwordHash.startsWith("scrypt$")) {
        await getDb().update(coaches).set({ passwordHash: hashPassword(input.password) }).where(eq(coaches.id, coach.id));
      }
      const session = await createSession("coach", { coachId: coach.id });
      return { token: session.token, role: "coach" as const, code: coach.code, settings: toPublicSettings(coach) };
    }),

  me: publicQuery.input(z.object({ token: z.string().min(10) })).query(async ({ input }) => {
    await ensureInitialized();
    const session = await requireSession(input.token);
    if (session.role === "coach") {
      const coach = session.coachId
        ? await getDb().query.coaches.findFirst({ where: eq(coaches.id, session.coachId) })
        : (await getDb().select().from(coaches).orderBy(coaches.id).limit(1))[0];
      if (!coach) throw new TRPCError({ code: "UNAUTHORIZED", message: "教练档案不存在" });
      return { role: "coach" as const, code: coach.code, student: null, settings: toPublicSettings(coach) };
    }
    const student = session.studentId ? await getDb().query.students.findFirst({ where: eq(students.id, session.studentId) }) : undefined;
    if (!student) throw new TRPCError({ code: "UNAUTHORIZED", message: "学员身份已失效，请重新绑定" });
    const coach = student.coachId ? await getDb().query.coaches.findFirst({ where: eq(coaches.id, student.coachId) }) : undefined;
    return { role: "student" as const, student: toStudentProfile(student), settings: coach ? toPublicSettings(coach) : null };
  }),

  logout: publicQuery.input(z.object({ token: z.string() })).mutation(async ({ input }) => {
    await getDb().delete(sessions).where(eq(sessions.token, input.token));
    return { ok: true };
  }),

  deleteCoachWorkspace: publicQuery
    .input(z.object({ code: z.string().trim().regex(/^\d{4}$/), adminKey: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const expected = process.env.ADMIN_KEY || "";
      if (!expected || input.adminKey !== expected) throw new TRPCError({ code: "FORBIDDEN", message: "仅平台管理员可删除教练工作台" });
      const coach = await getCoachByCode(input.code);
      if (coach.id === 1) throw new TRPCError({ code: "BAD_REQUEST", message: "主教练工作台不能直接删除，可在设置中修改资料" });
      const db = getDb();
      return db.transaction(async (tx) => {
        const stRows = await tx.select().from(students).where(eq(students.coachId, coach.id));
        const stIds = stRows.map((s) => s.id);
        const slRows = await tx.select().from(slots).where(eq(slots.coachId, coach.id));
        const slIds = slRows.map((s) => s.id);
        const photoKeys = new Set<string>();
        for (const s of stIds.length ? await tx.select().from(summaries).where(inArray(summaries.studentId, stIds)) : []) (s.photoKeys || []).forEach((k) => photoKeys.add(k));
        if (stIds.length) {
          await tx.delete(creditLedger).where(inArray(creditLedger.studentId, stIds));
          await tx.delete(summaries).where(inArray(summaries.studentId, stIds));
          await tx.delete(bookings).where(inArray(bookings.studentId, stIds));
          await tx.delete(sessions).where(inArray(sessions.studentId, stIds));
        }
        if (slIds.length) {
          await tx.delete(bookings).where(inArray(bookings.slotId, slIds));
          await tx.delete(slots).where(inArray(slots.id, slIds));
        }
        await tx.delete(sessions).where(eq(sessions.coachId, coach.id));
        await tx.delete(students).where(eq(students.coachId, coach.id));
        await tx.delete(coaches).where(eq(coaches.id, coach.id));
        return { ok: true, photoKeys: [...photoKeys] };
      });
    }),
});
