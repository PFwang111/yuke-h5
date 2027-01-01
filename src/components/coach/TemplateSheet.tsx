import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { CLASS_TYPES, type ClassType, type Venue, type WeeklyTemplate } from "@contracts/app";
import { AppSheet, primaryBtn, secondaryBtn } from "@/components/AppPrimitives";
import { defaultCapacity } from "@/lib/appUtils";
import { cn } from "@/lib/utils";

const WEEKDAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export function TemplateSheet({
  token,
  venues,
  templates,
  open,
  onOpenChange,
}: {
  token: string;
  venues: Venue[];
  templates: WeeklyTemplate[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const [rows, setRows] = useState<WeeklyTemplate[]>([]);

  useEffect(() => {
    if (open) setRows(templates.map((t) => ({ ...t, plan: t.plan || "" })));
    // Only reset draft when the sheet opens, so background refetches never wipe in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const saveMutation = trpc.coach.saveTemplates.useMutation({
    onSuccess: (res) => {
      utils.coach.bootstrap.invalidate();
      toast.success(`周模板已保存，未来 14 天已自动排好（新增 ${res.created} 个时段）`);
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const updateRow = (id: string, patch: Partial<WeeklyTemplate>) => {
    setRows((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const addRow = () => {
    const t: WeeklyTemplate = {
      id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      weekday: 6,
      startTime: "10:00",
      endTime: "11:00",
      venueId: venues[0]?.id || "",
      classType: "1v1",
      capacity: 1,
      includesVenueFee: false,
      enabled: true,
      plan: "",
    };
    setRows((prev) => [...prev, t]);
  };

  return (
    <AppSheet
      open={open}
      onOpenChange={onOpenChange}
      title="周排课模板"
      description="每周固定档期会自动滚动铺好未来 14 天课表，不用手动反复生成"
      wide
    >
      <div className="space-y-4">
        {rows.length ? rows.map((t) => (
          <div key={t.id} className={cn("rounded-2xl border bg-white p-3.5 transition", t.enabled ? "border-[#DFE9E6]" : "border-dashed border-[#D8E0DE] opacity-75")}>
            <div className="flex items-center gap-1.5">
              <select value={t.weekday} onChange={(e) => updateRow(t.id, { weekday: Number(e.target.value) })} aria-label="星期" className="h-11 shrink-0 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs font-semibold">
                {[1, 2, 3, 4, 5, 6, 7].map((w) => <option key={w} value={w}>{WEEKDAY_NAMES[w]}</option>)}
              </select>
              <input type="time" value={t.startTime} onChange={(e) => updateRow(t.id, { startTime: e.target.value })} aria-label="开始时间" className="font-num h-11 min-w-0 flex-1 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs" />
              <span className="text-xs text-[#8E9894]">至</span>
              <input type="time" value={t.endTime} onChange={(e) => updateRow(t.id, { endTime: e.target.value })} aria-label="结束时间" className="font-num h-11 min-w-0 flex-1 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs" />
              <button type="button" aria-label="删除该档期" onClick={() => setRows((prev) => prev.filter((x) => x.id !== t.id))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#A27975] hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <select value={t.venueId} onChange={(e) => updateRow(t.id, { venueId: e.target.value })} aria-label="球馆" className="h-11 min-w-0 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs">{venues.map((v) => <option key={v.id} value={v.id}>{v.shortName}</option>)}</select>
              <select value={t.classType} onChange={(e) => { const ct = e.target.value as ClassType; updateRow(t.id, { classType: ct, capacity: defaultCapacity(ct) }); }} aria-label="课型" className="h-11 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs">{CLASS_TYPES.map((ct) => <option key={ct} value={ct}>{ct}</option>)}</select>
              <label className="flex h-11 items-center gap-1 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs text-[#66736F]">上限<input type="number" min={1} max={12} value={t.capacity} onChange={(e) => updateRow(t.id, { capacity: Math.max(1, Math.min(12, Number(e.target.value))) })} className="font-num w-full min-w-0 text-right font-bold text-[#24332E]" /></label>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4C5E58]">
              <label className="flex min-h-11 items-center gap-1.5"><input type="checkbox" checked={t.enabled} onChange={(e) => updateRow(t.id, { enabled: e.target.checked })} className="h-4 w-4 accent-[#0F766E]" />启用此档期</label>
              <label className="flex min-h-11 items-center gap-1.5"><input type="checkbox" checked={t.includesVenueFee} onChange={(e) => updateRow(t.id, { includesVenueFee: e.target.checked })} className="h-4 w-4 accent-[#0F766E]" />含场地费</label>
            </div>
            <input value={t.plan || ""} onChange={(e) => updateRow(t.id, { plan: e.target.value })} maxLength={255} placeholder="本节训练重点（选填），如：高远球侧身击球点，铺课时自动带入" aria-label="模板默认训练重点" className="mt-1 h-11 w-full rounded-xl border border-[#E0E8E6] bg-[#FAFCFB] px-3 text-xs outline-none focus:border-[#0F766E]" />
          </div>
        )) : (
          <p className="rounded-2xl bg-white py-8 text-center text-xs text-[#87928E]">还没有固定档期，点击下方按钮新增；也可以只用「临时加场」手动排课</p>
        )}

        <button type="button" onClick={addRow} className={cn(secondaryBtn, "w-full")}><Plus className="h-4 w-4" />新增固定档期</button>

        <p className="rounded-2xl bg-[#EEF6F3] px-3.5 py-3 text-xs leading-relaxed text-[#45665D]">
          保存后立即补齐未来 14 天空缺档期；已经存在的课程（含手动改过时间的）和手动关闭的时段都不会被覆盖。若需加新球馆，可先在「分享设置 → 常用球馆列表」添加。
        </p>

        <button
          type="button"
          disabled={saveMutation.isPending}
          onClick={() => saveMutation.mutate({ token, templates: rows })}
          className={cn(primaryBtn, "w-full")}
        >
          {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          {saveMutation.isPending ? "保存并排课中…" : "保存模板并自动排课"}
        </button>
      </div>
    </AppSheet>
  );
}
