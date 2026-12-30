import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, ImagePlus, Loader2, Plus, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import type { BookingBrief, CoachBootstrap, SlotView } from "@contracts/app";
import { AppSheet, EmptyState, PosterModal, primaryBtn, secondaryBtn } from "@/components/AppPrimitives";
import { SummaryDetail } from "@/components/SummaryDetail";
import { compressImage, copyText, shortDate, studentShareUrl, summaryNoticeText } from "@/lib/appUtils";
import { createSummaryPoster } from "@/lib/poster";
import { cn } from "@/lib/utils";

type FlatLesson = { booking: BookingBrief; slot: SlotView };

export function CoachSummaryTab({ token, data, initialBookingId, onConsumeInitial }: { token: string; data: CoachBootstrap; initialBookingId?: number | null; onConsumeInitial?: () => void }) {
  const [filter, setFilter] = useState<"booked" | "need" | "done">("booked");
  const [editingBookingId, setEditingBookingId] = useState<number | null>(null);
  const [detailSummaryId, setDetailSummaryId] = useState<number | null>(null);

  const flatLessons: FlatLesson[] = data.slots.flatMap((slot) => (slot.bookings || []).map((booking) => ({ booking, slot })));
  const summaryByBooking = new Map(data.summaries.map((s) => [s.bookingId, s]));
  const booked = flatLessons.filter((x) => x.booking.status === "booked").sort((a, b) => `${a.slot.date} ${a.slot.startTime}`.localeCompare(`${b.slot.date} ${b.slot.startTime}`));
  const needSummary = flatLessons.filter((x) => x.booking.status === "completed" && !summaryByBooking.has(x.booking.id)).sort((a, b) => `${b.slot.date} ${b.slot.startTime}`.localeCompare(`${a.slot.date} ${a.slot.startTime}`));

  useEffect(() => {
    if (initialBookingId) {
      setEditingBookingId(initialBookingId);
      onConsumeInitial?.();
    }
  }, [initialBookingId, onConsumeInitial]);

  const openLesson = (id: number) => setEditingBookingId(id);

  return (
    <div className="space-y-4">
      <div>
        <p className="font-num text-xs font-semibold tracking-widest text-[#0F766E]">30s LESSON REVIEW</p>
        <h1 className="mt-1 text-2xl font-bold tracking-[-0.04em]">写总结与课消</h1>
      </div>

      <div className="rounded-[24px] border border-[#D7ECE5] bg-[#EAF6F2] p-4">
        <p className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]"><Sparkles className="h-4 w-4" />课后 30 秒工作流</p>
        <p className="mt-1.5 text-xs leading-relaxed text-[#45665D]">点开课程 → 完成上课核销 → 勾选标签写点评 → 复制总结通知发给学员。预约时已锁定的课时不会重复扣减。</p>
      </div>

      <div className="grid grid-cols-3 rounded-2xl bg-[#E8EFED] p-1 text-xs font-semibold">
        <button type="button" onClick={() => setFilter("booked")} className={cn("min-h-11 rounded-xl transition", filter === "booked" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>待结课 {booked.length}</button>
        <button type="button" onClick={() => setFilter("need")} className={cn("min-h-11 rounded-xl transition", filter === "need" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>待写总结 {needSummary.length}</button>
        <button type="button" onClick={() => setFilter("done")} className={cn("min-h-11 rounded-xl transition", filter === "done" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>已写 {data.summaries.length}</button>
      </div>

      {filter !== "done" ? (
        <div className="space-y-3">
          {(filter === "booked" ? booked : needSummary).length ? (filter === "booked" ? booked : needSummary).map(({ booking, slot }) => {
            const isPastStart = new Date(`${slot.date}T${slot.startTime}:00+08:00`).getTime() < Date.now();
            return (
              <button key={booking.id} type="button" onClick={() => openLesson(booking.id)} className="flex w-full items-center gap-4 rounded-[22px] border border-[#E0EAE7] bg-white p-4 text-left transition hover:border-[#9CD0C2] active:scale-[0.99]">
                <div className="w-[72px] shrink-0 border-r border-[#EEF2F1] pr-3">
                  <p className="font-num text-lg font-bold text-[#1C2824]">{slot.startTime}</p>
                  <p className="mt-0.5 text-[10px] text-[#7B8783]">{shortDate(slot.date)}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#1E2D28]">{booking.studentName}</span>
                    <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-semibold", filter === "booked" ? (isPastStart ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700") : "bg-[#E6F4F1] text-[#0F766E]")}>{filter === "booked" ? (isPastStart ? "已到点待结课" : "未来预约") : "已结课 · 待写点评"}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#75827D]">{slot.venueShortName} · {slot.classType}{booking.note ? ` · ${booking.note}` : ""}</p>
                </div>
                <span className="shrink-0 rounded-xl bg-[#E6F4F1] px-3 py-2 text-xs font-semibold text-[#0F766E]">处理</span>
              </button>
            );
          }) : (
            <EmptyState title={filter === "booked" ? "没有待结课的预约" : "所有已结课程都写好总结了"} hint={filter === "booked" ? "未来课程可在开课后结课；已上完的历史课程可在「排课看板」补录" : "干得漂亮，去「学员课时」回顾每位学员的训练轨迹吧"} />
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {data.summaries.length ? data.summaries.map((s) => (
            <button key={s.id} type="button" onClick={() => setDetailSummaryId(s.id)} className="w-full rounded-[22px] border border-[#E0EAE7] bg-white p-4 text-left">
              <div className="flex items-center justify-between text-xs"><span className="font-bold text-[#1F302B]">{s.studentName} · {s.date}</span><span className="text-[#0F766E]">查看 / 编辑</span></div>
              <div className="mt-2 flex flex-wrap gap-1.5">{s.tags.map((t) => <span key={t} className="rounded-md bg-[#EEF6F3] px-2 py-0.5 text-[11px] text-[#0F766E]">{t}</span>)}</div>
              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#64716C]">{s.comment}</p>
            </button>
          )) : <EmptyState title="还没有写好的训练总结" hint="完成课程后点击“待结课”开始第一篇复盘" />}
        </div>
      )}

      {editingBookingId ? (
        <SummaryEditor
          token={token}
          data={data}
          bookingId={editingBookingId}
          onClose={() => setEditingBookingId(null)}
        />
      ) : null}

      <SummaryDetail
        summaryId={detailSummaryId}
        token={token}
        open={Boolean(detailSummaryId)}
        onOpenChange={(v) => { if (!v) setDetailSummaryId(null); }}
        onEdit={() => {
          const s = data.summaries.find((item) => item.id === detailSummaryId);
          setDetailSummaryId(null);
          if (s) setEditingBookingId(s.bookingId);
        }}
      />
    </div>
  );
}

function SummaryEditor({ token, data, bookingId, onClose }: { token: string; data: CoachBootstrap; bookingId: number; onClose: () => void }) {
  const utils = trpc.useUtils();
  const entry = data.slots.flatMap((slot) => (slot.bookings || []).filter((b) => b.id === bookingId).map((booking) => ({ booking, slot })))[0];
  const existing = data.summaries.find((s) => s.bookingId === bookingId);
  const detailQuery = trpc.media.detail.useQuery({ token, id: existing?.id || 0 }, { enabled: Boolean(existing) });

  const [tags, setTags] = useState<string[]>(existing?.tags || []);
  const [comment, setComment] = useState(existing?.comment || "");
  const [nextFocus, setNextFocus] = useState(existing?.nextFocus || "");
  const [photos, setPhotos] = useState<Array<{ key: string; preview: string }>>([]);
  const photoDirty = useRef(false);
  const [localCompleted, setLocalCompleted] = useState(entry?.booking.status === "completed");
  const [customTag, setCustomTag] = useState("");
  const [showLast, setShowLast] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedInfo, setSavedInfo] = useState<{ summaryId: number } | null>(null);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterLoading, setPosterLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (entry?.booking.status === "completed") setLocalCompleted(true);
  }, [entry?.booking.status]);

  useEffect(() => {
    if (detailQuery.data && !photoDirty.current) {
      setPhotos(detailQuery.data.photoKeys.map((key, i) => ({ key, preview: detailQuery.data.photoUrls[i] || "" })));
    }
  }, [detailQuery.data]);

  const completeBooking = trpc.coach.completeBooking.useMutation();
  const saveSummary = trpc.coach.saveSummary.useMutation();
  const uploadPhoto = trpc.media.uploadPhoto.useMutation();
  const addTechTag = trpc.coach.addTechTag.useMutation({ onSuccess: () => utils.coach.bootstrap.invalidate() });

  if (!entry) {
    return <AppSheet open onOpenChange={(v) => { if (!v) onClose(); }} title="课程记录不存在" description="该课程可能已被删除"><EmptyState title="找不到对应课程" /></AppSheet>;
  }
  const { booking, slot } = entry;
  const lastSummary = data.summaries.find((s) => s.studentId === booking.studentId && s.id !== existing?.id);
  const student = data.students.find((s) => s.id === booking.studentId);

  const handleComplete = async () => {
    try {
      const res = await completeBooking.mutateAsync({ token, bookingId });
      setLocalCompleted(true);
      utils.coach.bootstrap.invalidate();
      toast.success(res.newlyDeducted ? "已完成上课并扣 1 课时" : "已确认结课：该课已锁定课时，未重复扣费");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "结课失败");
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = 2 - photos.length;
    if (room <= 0) return toast.error("最多上传 2 张动作图片");
    setUploading(true);
    try {
      for (const file of Array.from(files).slice(0, room)) {
        const compressed = await compressImage(file);
        const res = await uploadPhoto.mutateAsync({ token, name: file.name || "photo.jpg", contentType: compressed.contentType, contentBase64: compressed.base64 });
        photoDirty.current = true;
        setPhotos((prev) => [...prev, { key: res.key, preview: compressed.dataUrl }].slice(0, 2));
      }
      toast.success("动作照片已压缩并保存到云端");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "图片上传失败");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSave = async () => {
    if (!comment.trim()) return toast.error("请写一句教练点评，学员才知道练得怎样");
    if (uploading) return toast.error("照片还在上传，请稍候");
    setSaving(true);
    try {
      if (!localCompleted) {
        await completeBooking.mutateAsync({ token, bookingId });
        setLocalCompleted(true);
      }
      const res = await saveSummary.mutateAsync({ token, bookingId, tags, comment: comment.trim(), nextFocus: nextFocus.trim(), photoKeys: photos.map((p) => p.key) });
      setSavedInfo({ summaryId: res.summaryId });
      utils.coach.bootstrap.invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存总结失败");
    } finally {
      setSaving(false);
    }
  };

  const copyNotice = async () => {
    if (!savedInfo) return;
    const passcode = detailQuery.data?.studentPasscode || student?.passcode || "";
    const link = studentShareUrl(passcode, savedInfo.summaryId);
    const text = summaryNoticeText({ studentName: booking.studentName || "学员", date: slot.date, startTime: slot.startTime, tags, nextFocus, coachName: data.settings.coachName, link });
    const ok = await copyText(text);
    toast[ok ? "success" : "error"](ok ? "总结通知文案已复制，去微信粘贴给学员吧" : "复制失败，请重试");
  };

  const handlePoster = async () => {
    if (!savedInfo) return;
    setPosterLoading(true);
    try {
      const d = await utils.media.detail.fetch({ token, id: savedInfo.summaryId, forPoster: true });
      const url = await createSummaryPoster({
        studentName: d.studentName, coachName: d.coachName, wechatId: d.wechatId, date: d.date, startTime: d.startTime, endTime: d.endTime,
        venueName: d.venueName, tags: d.tags, comment: d.comment, nextFocus: d.nextFocus, photoUrls: d.photoDataUrls.length ? d.photoDataUrls : d.photoUrls, url: studentShareUrl(d.studentPasscode),
      });
      setPosterUrl(url);
      setPosterOpen(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "打卡图生成失败");
    } finally {
      setPosterLoading(false);
    }
  };

  return (
    <>
      <AppSheet open onOpenChange={(v) => { if (!v) onClose(); }} title={existing ? "查看 / 编辑训练总结" : "写课后总结"} description={`${booking.studentName || "学员"} · ${slot.date} ${slot.startTime}-${slot.endTime} · ${slot.venueShortName}`} wide>
        {savedInfo ? (
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#D5EFEF] text-[#0F766E]"><CheckCircle2 className="h-9 w-9" /></div>
            <h3 className="mt-4 text-xl font-bold">总结已同步给 {booking.studentName}</h3>
            <p className="mt-1 text-xs text-[#6E7B76]">课时核销不会重复执行，学员刷新即可看到完整复盘</p>
            <div className="mt-5 rounded-2xl bg-white p-4 text-left text-xs leading-relaxed text-[#3D514A] shadow-sm">
              <p className="font-semibold text-[#0F766E]">【训练总结】{booking.studentName} · {shortDate(slot.date)} {slot.startTime}</p>
              <p className="mt-1.5">本次重点：{tags.join(" / ") || "综合训练"}</p>
              {nextFocus ? <p className="mt-1">下次重点：{nextFocus}</p> : null}
            </div>
            <div className="mt-5 space-y-2.5">
              <button type="button" onClick={copyNotice} className={cn(primaryBtn, "w-full")}><Send className="h-4 w-4" />复制总结通知文案（含直达链接）</button>
              <button type="button" disabled={posterLoading} onClick={handlePoster} className={cn(secondaryBtn, "w-full")}>{posterLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{posterLoading ? "正在生成打卡图…" : "顺手生成训练打卡长图"}</button>
              <button type="button" onClick={onClose} className="min-h-11 w-full text-sm font-medium text-[#6C7873]">继续下一位</button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <section className={cn("rounded-2xl p-4", localCompleted ? "bg-[#E6F4F1]" : "bg-white shadow-sm")}>
              {localCompleted ? (
                <div className="flex items-center justify-between gap-3">
                  <div><p className="flex items-center gap-1.5 text-sm font-bold text-[#0F766E]"><CheckCircle2 className="h-4 w-4" />已结课 · 课消已确认</p><p className="mt-1 text-xs text-[#547168]">系统防重复扣费，重复保存总结不会重复扣课时</p></div>
                  <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#0F766E]">已入账</span>
                </div>
              ) : (
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-sm font-bold">第一步：确认完成这节课</p><p className="mt-1 text-xs text-[#74807C]">该课已锁定课时，结课后确认核销；未预扣则补扣 1 节</p></div>
                    <span className="font-num text-xl font-bold text-[#0F766E]">-1</span>
                  </div>
                  <button type="button" disabled={completeBooking.isPending} onClick={handleComplete} className={cn(primaryBtn, "mt-3 w-full")}>{completeBooking.isPending ? "正在核销…" : "完成上课并扣 1 课时"}</button>
                </div>
              )}
            </section>

            {lastSummary ? (
              <div className="rounded-2xl border border-[#E0EAE7] bg-white">
                <button type="button" onClick={() => setShowLast((v) => !v)} className="flex min-h-11 w-full items-center justify-between px-4 text-xs font-semibold text-[#52655E]">
                  <span>课前回顾 · 上次（{shortDate(lastSummary.date)}）练到：{lastSummary.nextFocus || lastSummary.tags.join("、")}</span>
                  <span className="text-[#0F766E]">{showLast ? "收起" : "展开"}</span>
                </button>
                {showLast ? <p className="border-t border-[#EEF2F1] px-4 py-3 text-xs leading-relaxed text-[#5D6D67]">{lastSummary.comment}</p> : null}
              </div>
            ) : null}

            <section>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-bold text-[#24332E]">技术标签 <span className="text-xs font-normal text-[#85908C]">（多选，已选 {tags.length}）</span></label>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.settings.techTags.map((tag) => {
                  const on = tags.includes(tag);
                  return <button key={tag} type="button" onClick={() => setTags(on ? tags.filter((t) => t !== tag) : tags.length >= 12 ? (toast.error("一篇总结最多 12 个标签"), tags) : [...tags, tag])} className={cn("min-h-11 rounded-xl border px-3 text-xs font-semibold transition", on ? "border-[#0F766E] bg-[#D5EFEF] text-[#0B5D56]" : "border-[#E0E8E6] bg-white text-[#586863]")}>{on ? "✓ " : ""}{tag}</button>;
                })}
              </div>
              <div className="mt-2.5 flex gap-2">
                <input value={customTag} onChange={(e) => setCustomTag(e.target.value)} maxLength={20} placeholder="自定义标签，如：反手高远" className="h-11 min-w-0 flex-1 rounded-xl border border-[#D7E2DF] bg-white px-3 text-xs outline-none focus:border-[#0F766E]" />
                <button type="button" onClick={() => {
                  const t = customTag.trim();
                  if (!t) return;
                  if (!tags.includes(t)) setTags((prev) => [...prev, t].slice(0, 12));
                  addTechTag.mutate({ token, tag: t });
                  setCustomTag("");
                  toast.success("已加入本篇标签与常用标签库");
                }} className={cn(secondaryBtn, "min-h-11 px-3 text-xs")}><Plus className="h-3.5 w-3.5" />添加标签</button>
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <label htmlFor="coach-comment" className="text-sm font-bold text-[#24332E]">教练点评</label>
                <span className="text-[11px] text-[#8B9591]">说得具体，学员练得更明白</span>
              </div>
              <textarea id="coach-comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={5} maxLength={3000} placeholder="例如：高远球侧身与击球点比上次稳定，连续多拍时重心略高；反手过渡引拍还要提前。" className="w-full rounded-2xl border border-[#D7E2DF] bg-white p-4 text-sm leading-relaxed outline-none focus:border-[#0F766E]" />
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {["侧身充分，击球点靠前", "注意回动时压低重心", "多球连续中拍面控制稳定"].map((phrase) => (
                  <button key={phrase} type="button" onClick={() => setComment((prev) => `${prev}${prev && !prev.endsWith("；") ? "；" : ""}${phrase}`)} className="min-h-11 shrink-0 rounded-lg bg-[#EEF5F3] px-2.5 text-[11px] text-[#4C6B62]">+ {phrase}</button>
                ))}
              </div>
            </section>

            <section>
              <label htmlFor="next-focus" className="mb-2 block text-sm font-bold text-[#24332E]">下次课重点</label>
              <input id="next-focus" value={nextFocus} onChange={(e) => setNextFocus(e.target.value)} maxLength={255} placeholder="例如：启动步第一拍重心下压，反手过渡提前引拍" className="h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-sm outline-none focus:border-[#0F766E]" />
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between"><span className="text-sm font-bold text-[#24332E]">动作照片（选填）</span><span className="text-xs text-[#7C8883]">{photos.length}/2 张 · 自动压缩存云端</span></div>
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleUpload(e.target.files)} />
              <div className="grid grid-cols-2 gap-3">
                {photos.map((p) => (
                  <div key={p.key} className="relative overflow-hidden rounded-2xl bg-[#EDF2F1]">
                    {p.preview ? <img src={p.preview} alt="待保存的动作照片" className="aspect-[4/3] w-full object-cover" /> : <div className="flex aspect-[4/3] items-center justify-center text-xs text-[#7D8884]">已上传云端图片</div>}
                    <button type="button" aria-label="移除照片" onClick={() => { photoDirty.current = true; setPhotos(photos.filter((x) => x.key !== p.key)); }} className="absolute right-1.5 top-1.5 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white"><X className="h-4 w-4" /></button>
                  </div>
                ))}
                {photos.length < 2 ? (
                  <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#BFD4CE] bg-white text-xs font-semibold text-[#0F766E]">
                    {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}{uploading ? "压缩并上传中…" : "上传动作照片"}
                  </button>
                ) : null}
              </div>
            </section>

            <button type="button" disabled={saving || uploading} onClick={handleSave} className={cn(primaryBtn, "w-full")}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}{saving ? "正在保存并同步课时…" : existing ? "保存修改并同步学员" : "保存总结并通知学员"}
            </button>
          </div>
        )}
      </AppSheet>
      <PosterModal dataUrl={posterUrl} open={posterOpen} onOpenChange={setPosterOpen} filename={`训练打卡-${slot.date}.jpg`} />
    </>
  );
}
