import type { ClassType } from "@contracts/app";

export const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
export const WEEKDAYS_SHORT = ["日", "一", "二", "三", "四", "五", "六"];

export function localDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function offsetDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

export function parseDate(date: string) {
  return new Date(`${date}T12:00:00`);
}

export function weekdayText(date: string, short = false) {
  const idx = parseDate(date).getDay();
  return short ? WEEKDAYS_SHORT[idx] : WEEKDAYS[idx];
}

export function shortDate(date: string) {
  const [, m, d] = date.split("-");
  return `${Number(m)}月${Number(d)}日`;
}

export function formatTimestamp(value: Date | string) {
  const d = value instanceof Date ? value : new Date(value);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function durationMinutes(start: string, end: string) {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}

export function defaultCapacity(type: ClassType) {
  return type === "1v1" ? 1 : type === "1v2" ? 2 : 4;
}

export function classTypeLabel(type: string) {
  if (type === "1v1") return "1v1 私教";
  if (type === "1v2") return "1v2 双人";
  return "小班课";
}

export function slotStartDate(date: string, time: string) {
  return new Date(`${date}T${time}:00+08:00`);
}

export function buildIcs(input: { date: string; startTime: string; endTime: string; venueName: string; address?: string; classType: string; coachName: string }) {
  const compact = (s: string) => s.replace(/[-:]/g, "");
  const dtStart = `${compact(input.date)}T${compact(input.startTime)}00`;
  const dtEnd = `${compact(input.date)}T${compact(input.endTime)}00`;
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Yuke//Badminton Coach//CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:yuke-${input.date}-${input.startTime}-${Date.now()}@yuke`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART;TZID=Asia/Shanghai:${dtStart}`,
    `DTEND;TZID=Asia/Shanghai:${dtEnd}`,
    `SUMMARY:${esc(`羽毛球私教课｜${classTypeLabel(input.classType)}`)}`,
    `LOCATION:${esc(input.venueName + (input.address ? ` ${input.address}` : ""))}`,
    `DESCRIPTION:${esc(`${input.coachName} 羽毛球私教课，请提前 10 分钟到场热身。`)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    "DESCRIPTION:羽毛球私教课将于 1 小时后开始",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export function downloadText(filename: string, content: string, mime = "text/calendar;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadDataUrl(filename: string, dataUrl: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise((_, reject) => setTimeout(() => reject(new Error("clipboard-timeout")), 1500)),
      ]);
      return true;
    } catch {
      // Some WeChat / WebView builds expose navigator.clipboard but reject writes; fall through.
    }
  }
  const active = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.readOnly = true;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "0";
  ta.style.left = "0";
  ta.style.width = "2px";
  ta.style.height = "2px";
  ta.style.padding = "0";
  ta.style.border = "none";
  ta.style.fontSize = "16px";
  ta.style.opacity = "0";
  ta.style.pointerEvents = "none";
  document.body.appendChild(ta);
  try {
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    ta.remove();
    active?.focus?.({ preventScroll: true });
  }
}

export function coachShareUrl(coachCode?: string | null, summaryId?: number) {
  const url = new URL(window.location.origin + "/");
  if (coachCode) url.searchParams.set("c", coachCode);
  if (summaryId) url.searchParams.set("summary", String(summaryId));
  return url.toString();
}

export function studentInviteUrl(coachCode: string, passcode: string) {
  const url = new URL(window.location.origin + "/");
  url.searchParams.set("c", coachCode);
  url.searchParams.set("u", passcode);
  return url.toString();
}

export function studentInviteMessage(input: { studentName: string; coachName: string; coachCode: string; passcode: string }) {
  const link = studentInviteUrl(input.coachCode, input.passcode);
  return `${input.studentName} 你好，这是${input.coachName}的专属约课邀请：\n${link}\n\n点开链接后点「一键加入课表」即可直接绑定，口令 ${input.passcode} 已随链接带入无需手输（换手机也可凭口令进入）。专属链接含你的个人口令，请勿转发给他人～`;
}

export function studentConfirmText(input: { date: string; startTime: string; endTime: string; venueShortName: string; classType: string; includesVenueFee: boolean }) {
  const day = WEEKDAYS[parseDate(input.date).getDay()];
  return `【已约课】${day} ${input.startTime}-${input.endTime}｜${input.venueShortName}｜${input.classType === "1v1" ? "1v1私教" : input.classType}${input.includesVenueFee ? "（含场地费）" : ""}`;
}

export function summaryNoticeText(input: { studentName: string; date: string; startTime: string; tags: string[]; nextFocus: string; coachName: string; link: string }) {
  return `【训练总结】${input.studentName} · ${shortDate(input.date)} ${input.startTime}\n本次重点：${input.tags.length ? input.tags.join(" / ") : "综合训练"}\n${input.nextFocus ? `下次重点：${input.nextFocus}\n` : ""}点击查看完整点评并生成打卡图（首次打开需验证口令）：\n${input.link}\n—— ${input.coachName}`;
}

export async function compressImage(file: File): Promise<{ base64: string; dataUrl: string; contentType: "image/jpeg" }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片格式无法识别"));
    image.src = dataUrl;
  });
  let width = img.naturalWidth || 1200;
  let height = img.naturalHeight || 900;
  const maxSide = 1280;
  if (Math.max(width, height) > maxSide) {
    const ratio = maxSide / Math.max(width, height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  let quality = 0.78;
  let out = canvas.toDataURL("image/jpeg", quality);
  while (out.length > 1_000_000 && quality > 0.4) {
    quality -= 0.1;
    out = canvas.toDataURL("image/jpeg", quality);
  }
  return { base64: out.split(",")[1] || "", dataUrl: out, contentType: "image/jpeg" };
}
