import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { appMeta, coaches, inviteCodes, sessions } from "@db/schema";
import { hashPassword } from "../services/core";
import type { TrpcContext } from "../context";
import { assertNotLocked, clearFailures, clientIp, recordFailure } from "../lib/rateLimit";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateInviteCode() {
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
    if (i === 3) out += "-";
  }
  return out;
}

function requireAdmin(adminKey: string, ctx: TrpcContext) {
  const expected = process.env.ADMIN_KEY || "";
  if (!expected) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "平台未配置管理员密钥 ADMIN_KEY" });
  const ipKey = `admin-key:${clientIp(ctx)}`;
  assertNotLocked(ipKey);
  const a = Buffer.from(adminKey);
  const b = Buffer.from(expected);
  const ok = a.length === b.length && timingSafeEqual(a, b);
  if (!ok) {
    recordFailure(ipKey, { maxFails: 5, lockMs: 15 * 60_000 });
    throw new TRPCError({ code: "UNAUTHORIZED", message: "管理员密钥不正确" });
  }
  clearFailures(ipKey);
}

function tsMs(v: Date | string | null) {
  if (!v) return null;
  return (v instanceof Date ? v : new Date(v)).getTime();
}

function statusOf(row: { revoked: boolean; usedCount: number; maxUses: number; expiresAt: Date | string | null }) {
  if (row.revoked) return "revoked";
  if (row.usedCount >= row.maxUses) return "exhausted";
  const exp = tsMs(row.expiresAt);
  if (exp && exp <= Date.now()) return "expired";
  return "active";
}

export const adminRouter = createRouter({
  setCoachRegMode: publicQuery
    .input(z.object({ adminKey: z.string().min(1), mode: z.enum(["open", "invite"]) }))
    .mutation(async ({ input, ctx }) => {
      requireAdmin(input.adminKey, ctx);
      await getDb().insert(appMeta).values({ key: "coach_reg_mode", value: input.mode }).onDuplicateKeyUpdate({ set: { value: input.mode } });
      return { mode: input.mode };
    }),

  createInvite: publicQuery
    .input(
      z.object({
        adminKey: z.string().min(1),
        maxUses: z.number().int().min(1).max(100).default(1),
        validDays: z.number().int().min(0).max(365).default(7),
        note: z.string().trim().max(120).default(""),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      requireAdmin(input.adminKey, ctx);
      const code = generateInviteCode();
      const expiresAt = input.validDays > 0 ? new Date(Date.now() + input.validDays * 86_400_000) : null;
      await getDb().insert(inviteCodes).values({
        code,
        maxUses: input.maxUses,
        expiresAt,
        note: input.note,
      });
      return { code, maxUses: input.maxUses, expiresAt: expiresAt ? expiresAt.toISOString() : null };
    }),

  listInvites: publicQuery
    .input(z.object({ adminKey: z.string().min(1) }))
    .query(async ({ input, ctx }) => {
      requireAdmin(input.adminKey, ctx);
      const rows = await getDb().select().from(inviteCodes).orderBy(desc(inviteCodes.id)).limit(50);
      return rows.map((r) => ({
        id: r.id,
        code: r.code,
        maxUses: r.maxUses,
        usedCount: r.usedCount,
        note: r.note,
        revoked: r.revoked,
        status: statusOf(r),
        expiresAt: r.expiresAt ? (r.expiresAt instanceof Date ? r.expiresAt : new Date(r.expiresAt)).toISOString() : null,
        createdAt: (r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt)).toISOString(),
      }));
    }),

  revokeInvite: publicQuery
    .input(z.object({ adminKey: z.string().min(1), id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      requireAdmin(input.adminKey, ctx);
      await getDb().update(inviteCodes).set({ revoked: true }).where(eq(inviteCodes.id, input.id));
      return { ok: true };
    }),

  resetCoachPassword: publicQuery
    .input(
      z.object({
        adminKey: z.string().min(1),
        code: z.string().trim().regex(/^\d{4}$/, "请输入 4 位教练编号"),
        newPassword: z.string().min(8, "新口令至少 8 位").max(32),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      requireAdmin(input.adminKey, ctx);
      const coach = await getDb().query.coaches.findFirst({ where: eq(coaches.code, input.code) });
      if (!coach) throw new TRPCError({ code: "NOT_FOUND", message: "该教练编号不存在" });
      const db = getDb();
      await db.update(coaches).set({ passwordHash: hashPassword(input.newPassword), updatedAt: new Date() }).where(eq(coaches.id, coach.id));
      await db.delete(sessions).where(and(eq(sessions.role, "coach"), eq(sessions.coachId, coach.id)));
      return { ok: true, coachName: coach.name };
    }),
});
