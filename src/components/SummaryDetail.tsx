import { useState } from "react";
import { CalendarDays, Image as ImageIcon, Loader2, MapPin, Share2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { AppSheet, PosterModal, primaryBtn } from "./AppPrimitives";
import { createSummaryPoster } from "@/lib/poster";
import { studentShareUrl } from "@/lib/appUtils";

export function SummaryDetail({
  summaryId,
  token,
  open,
  onOpenChange,
  onEdit,
}: {
  summaryId: number | null;
  token: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEdit?: () => void;
}) {
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const detailQuery = trpc.media.detail.useQuery(
    { token, id: summaryId || 0 },
    { enabled: open && Boolean(summaryId), staleTime: 5 * 60 * 1000 },
  );
  const d = detailQuery.data;

  const utils = trpc.useUtils();
  const handlePoster = async () => {
    if (!d || summaryId == null) return;
    setGenerating(true);
    try {
      const fresh = await utils.media.detail.fetch({ token, id: summaryId, forPoster: true });
      const url = await createSummaryPoster({
        studentName: fresh.studentName,
        coachName: fresh.coachName,
        wechatId: fresh.wechatId,
        date: fresh.date,
        startTime: fresh.startTime,
        endTime: fresh.endTime,
        venueName: fresh.venueName,
        tags: fresh.tags,
        comment: fresh.comment,
        nextFocus: fresh.nextFocus,
        photoUrls: fresh.photoDataUrls.length ? fresh.photoDataUrls : fresh.photoUrls,
        url: studentShareUrl(fresh.studentPasscode),
      });
      setPosterUrl(url);
      setPosterOpen(true);
    } catch (e) {
      toast.error(e instanceof Error ? `长图生成失败：${e.message}` : "长图生成失败，请重试");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <AppSheet open={open} onOpenChange={onOpenChange} title="训练总结详情" description="每一次训练复盘，都是下一次进步的起点" wide>
        {detailQuery.isLoading ? (
          <div className="flex h-64 items-center justify-center text-sm text-[#66736F]"><Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0F766E]" />正在读取训练记录…</div>
        ) : detailQuery.isError ? (
          <div className="py-12 text-center text-sm text-[#A33B32]">{detailQuery.error.message}</div>
        ) : d ? (
          <div className="space-y-5">
            <div className="court-bg rounded-[24px] p-5 text-white">
              <p className="font-num text-xs tracking-wider text-white/75">TRAINING LOG · 课后复盘</p>
              <div className="mt-2 flex items-end justify-between gap-3">
                <div>
                  <h3 className="text-2xl font-bold tracking-tight">{d.studentName}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-white/85"><CalendarDays className="h-4 w-4" />{d.date} · {d.startTime}-{d.endTime}</p>
                </div>
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs">{d.tags.length} 个标签</span>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-white/75"><MapPin className="h-3.5 w-3.5" />{d.venueName}</p>
            </div>

            <section>
              <h4 className="mb-2.5 text-xs font-semibold tracking-wider text-[#6E7A76]">本次技术标签</h4>
              <div className="flex flex-wrap gap-2">
                {d.tags.map((tag) => <span key={tag} className="mint-highlight rounded-lg text-sm font-semibold text-[#0B5D56]">{tag}</span>)}
              </div>
            </section>

            <section className="border-t border-[#E6ECEB] pt-4">
              <h4 className="mb-2 text-xs font-semibold tracking-wider text-[#6E7A76]">教练点评</h4>
              <p className="whitespace-pre-wrap text-[16px] leading-7 text-[#202927]">{d.comment}</p>
            </section>

            {d.nextFocus ? (
              <section className="rounded-2xl bg-[#EAF5F2] p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]"><Sparkles className="h-3.5 w-3.5" />下次课练习重点</h4>
                <p className="mt-1.5 text-[15px] font-medium leading-relaxed text-[#163D35]">{d.nextFocus}</p>
              </section>
            ) : null}

            {d.photoUrls.length ? (
              <section>
                <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#6E7A76]"><ImageIcon className="h-3.5 w-3.5" />动作照片（{d.photoUrls.length}）</h4>
                <div className={`grid gap-2.5 ${d.photoUrls.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                  {d.photoUrls.map((url, i) => (
                    <button key={url} type="button" onClick={() => setPreviewPhoto(url)} className="overflow-hidden rounded-2xl bg-[#EDF2F1] focus:outline-none">
                      <img src={url} alt={`本次训练动作照片 ${i + 1}`} className="aspect-[4/3] w-full object-cover" />
                    </button>
                  ))}
                </div>
              </section>
            ) : d.photoCount > 0 ? (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">部分云端照片暂未加载成功，不影响文字总结查看。</p>
            ) : null}

            <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
              <button type="button" disabled={generating} onClick={handlePoster} className={`${primaryBtn} flex-1`}>
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
                {generating ? "正在合成打卡长图…" : "生成训练打卡长图"}
              </button>
              {onEdit ? <button type="button" onClick={onEdit} className="min-h-12 rounded-2xl border border-[#CFE0DC] bg-white px-5 text-sm font-semibold text-[#0F766E]">编辑这条总结</button> : null}
            </div>
          </div>
        ) : null}
      </AppSheet>

      <PosterModal dataUrl={posterUrl} open={posterOpen} onOpenChange={setPosterOpen} filename={`训练打卡-${d?.date || "羽课"}.jpg`} />

      <AppSheet open={Boolean(previewPhoto)} onOpenChange={() => setPreviewPhoto(null)} title="动作照片预览" description="可长按图片保存">
        {previewPhoto ? <img src={previewPhoto} alt="动作照片大图" className="w-full rounded-2xl" /> : null}
      </AppSheet>
    </>
  );
}
