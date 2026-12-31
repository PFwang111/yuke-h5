import { z } from "zod";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { coaches, slots, students, summaries } from "@db/schema";
import { storage } from "../lib/storage";
import { getSettingRowOrThrow, requireCoach, requireSession } from "../services/core";

export const mediaRouter = createRouter({
  uploadPhoto: publicQuery
    .input(z.object({ token: z.string(), name: z.string().min(1).max(120), contentType: z.enum(["image/jpeg", "image/png", "image/webp"]), contentBase64: z.string().max(6_000_000) }))
    .mutation(async ({ input }) => {
      await requireCoach(input.token);
      const bytes = Uint8Array.from(Buffer.from(input.contentBase64, "base64"));
      if (!bytes.length || bytes.byteLength > 4 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "图片过大，请压缩后再上传" });
      try {
        const ext = input.contentType === "image/png" ? ".png" : input.contentType === "image/webp" ? ".webp" : ".jpg";
        const saved = await storage.uploadFile({ fileContent: bytes, fileName: `summaries/${Date.now()}-${input.name.replace(/[^a-zA-Z0-9_-]/g, "")}${ext}`, contentType: input.contentType });
        return { key: saved.key, size: saved.size };
      } catch (error) {
        const message = error instanceof Error ? error.message : "未知存储错误";
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `照片云端保存失败：${message}` });
      }
    }),

  detail: publicQuery
    .input(z.object({ token: z.string(), id: z.number().int().positive(), forPoster: z.boolean().optional() }))
    .query(async ({ input }) => {
      const session = await requireSession(input.token);
      const [row] = await getDb().select().from(summaries).where(eq(summaries.id, input.id));
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "训练总结不存在或已删除" });
      const student = await getDb().query.students.findFirst({ where: eq(students.id, row.studentId) });
      if (!student) throw new TRPCError({ code: "NOT_FOUND", message: "学员档案不存在" });
      if (session.role === "coach") {
        if (!session.coachId || student.coachId !== session.coachId) throw new TRPCError({ code: "FORBIDDEN", message: "无权查看其他教练学员的训练总结" });
      } else if (session.studentId !== row.studentId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "无权查看他人的训练总结" });
      }
      const [slot, settingRow] = await Promise.all([
        getDb().query.slots.findFirst({ where: eq(slots.id, row.slotId) }),
        student.coachId ? getDb().query.coaches.findFirst({ where: eq(coaches.id, student.coachId) }) : getSettingRowOrThrow(),
      ]);
      let photoUrls: string[] = [];
      const keys = row.photoKeys || [];
      if (keys.length) {
        try {
          const result = await storage.getPresignedUrls({ keys });
          const map = new Map(result.urls.map((u) => [u.key, u.url]));
          photoUrls = keys.map((k) => map.get(k) || "").filter(Boolean);
        } catch {
          photoUrls = [];
        }
      }
      let photoDataUrls: string[] = [];
      if (input.forPoster && keys.length) {
        photoDataUrls = (await Promise.all(keys.map(async (key) => {
          try {
            const [bytes, head] = await Promise.all([storage.readFile({ fileKey: key }), storage.headFile({ fileKey: key }).catch(() => null)]);
            const mime = head?.contentType && String(head.contentType).startsWith("image/") ? String(head.contentType) : "image/jpeg";
            return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
          } catch {
            return "";
          }
        }))).filter(Boolean);
      }
      return {
        id: row.id,
        bookingId: row.bookingId,
        photoDataUrls,
        studentId: row.studentId,
        studentName: student?.name || "学员",
        studentPasscode: student?.passcode || "",
        date: slot?.date || "",
        startTime: slot?.startTime || "",
        endTime: slot?.endTime || "",
        venueName: slot?.venueName || "",
        venueAddress: slot?.venueAddress || "",
        tags: row.tags || [],
        comment: row.comment,
        nextFocus: row.nextFocus,
        photoUrls,
        photoKeys: keys,
        photoCount: keys.length,
        coachCode: settingRow && "code" in settingRow ? String(settingRow.code || "") : "",
        coachName: settingRow?.name || "教练",
        wechatId: settingRow?.wechatId || "",
        createdAt: row.createdAt,
      };
    }),
});
