import { useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  LockKeyhole,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { CLASS_TYPES, LEVELS, type ClassType, type CoachBootstrap, type SlotView } from "@contracts/app";
import { AppSheet, EmptyState, SectionHeader, primaryBtn, secondaryBtn } from "@/components/AppPrimitives";
import { classTypeLabel, defaultCapacity, localDateStr, offsetDate, shortDate, studentInviteMessage, weekdayText } from "@/lib/appUtils";
import { useCopyWithFallback } from "@/lib/useCopyWithFallback";
import { cn } from "@/lib/utils";
import { TemplateSheet } from "./TemplateSheet";

type Props = {
  token: string;
  data: CoachBootstrap;
  onGoSummary: (bookingId: number) => void;
};

export function CoachBoard({ token, data, onGoSummary }: Props) {
  const utils = trpc.useUtils();
  const [viewMode, setViewMode] = useState<"day" | "week">("day");
  const [selectedDate, setSelectedDate] = useState(localDateStr());
  const [templateOpen, setTemplateOpen] = useState(false);
  const [statsRange, setStatsRange] = useState<"7d" | "week" | "month">("7d");
  const [statsExpanded, setStatsExpanded] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorSeed, setEditorSeed] = useState<{ slot: SlotView | null; date: string; startTime?: string }>({ slot: null, date: localDateStr() });

  const generateWeek = trpc.coach.generateWeek.useMutation({
    onSuccess: (res) => {
      utils.coach.bootstrap.invalidate();
      toast.success(res.created ? `已按周模板补入 ${res.created} 个空缺时段` : "未来 14 天已按周模板排满，无需重复添加");
    },
    onError: (e) => toast.error(e.message),
  });
  const quickToggle = trpc.coach.saveSlot.useMutation({
    onSuccess: () => utils.coach.bootstrap.invalidate(),
    onError: (e) => toast.error(e.message),
  });

  const openEditor = (slot: SlotView | null, date = selectedDate, startTime?: string) => {
    setEditorSeed({ slot, date, startTime });
    setEditorOpen(true);
  };

  const daySlots = data.slots.filter((s) => s.date === selectedDate).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const weekDates = useMemo(() => {
    const d = new Date(`${selectedDate}T12:00:00`);
    const mondayOffset = (d.getDay() + 6) % 7;
    const monday = offsetDate(selectedDate, -mondayOffset);
    return Array.from({ length: 7 }, (_, i) => offsetDate(monday, i));
  }, [selectedDate]);
  const weekSlots = data.slots.filter((s) => weekDates.includes(s.date));
  const weekTimes = [...new Set(weekSlots.map((s) => s.startTime))].sort();
  const gridTimes = weekTimes.length ? weekTimes : ["09:00", "14:00", "19:00"];
  const slotMap = new Map(weekSlots.map((s) => [`${s.date}|${s.startTime}`, s]));

  const todayCount = data.slots.filter((s) => s.date === localDateStr() && s.status === "open").reduce((sum, s) => sum + s.bookedCount, 0);
  const weekBooked = weekSlots.filter((s) => s.status === "open").reduce((sum, s) => sum + s.bookedCount, 0);
  const weekOpenSeats = weekSlots.filter((s) => s.status === "open").reduce((sum, s) => sum + s.remainingCount, 0);

  const completedStats = useMemo(() => {
    const today = localDateStr();
    let from = offsetDate(today, -6);
    if (statsRange === "week") {
      const d = new Date(`${today}T12:00:00`);
      from = offsetDate(today, -((d.getDay() + 6) % 7));
    } else if (statsRange === "month") {
      from = `${today.slice(0, 7)}-01`;
    }
    const lessons = data.slots
      .filter((s) => s.date >= from && s.date <= today)
      .map((s) => ({ slot: s, done: (s.bookings || []).filter((b) => b.status === "completed") }))
      .filter((x) => x.done.length > 0)
      .sort((a, b) => `${b.slot.date} ${b.slot.startTime}`.localeCompare(`${a.slot.date} ${a.slot.startTime}`));
    const lessonCount = lessons.length;
    const personCount = lessons.reduce((sum, x) => sum + x.done.length, 0);
    const studentCount = new Set(lessons.flatMap((x) => x.done.map((b) => b.studentId))).size;
    return { lessons, lessonCount, personCount, studentCount };
  }, [data.slots, statsRange]);

  return (
    <div className="space-y-4">
      <div className="rounded-[24px] bg-white p-3.5 shadow-[0_2px_12px_rgba(20,60,50,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-xl bg-[#EEF3F2] p-1 text-xs font-semibold">
            <button type="button" onClick={() => setViewMode("day")} className={cn("min-h-11 rounded-lg px-4 transition", viewMode === "day" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>日看板</button>
            <button type="button" onClick={() => setViewMode("week")} className={cn("min-h-11 rounded-lg px-4 transition", viewMode === "week" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>周看板</button>
          </div>
          <button type="button" onClick={() => openEditor(null, selectedDate)} className={cn(primaryBtn, "min-h-11 px-4 text-xs sm:text-sm")}><CalendarPlus className="h-4 w-4 shrink-0" />临时加场</button>
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#F0F3F2] pt-2.5">
          <button type="button" onClick={() => setTemplateOpen(true)} className={cn(secondaryBtn, "min-h-11 px-4 text-xs sm:text-sm")}><Settings2 className="h-4 w-4 shrink-0 text-[#0F766E]" />周模板</button>
          <button type="button" disabled={generateWeek.isPending} onClick={() => generateWeek.mutate({ token, days: 14 })} className="flex min-h-11 items-center gap-1 px-2 text-xs font-medium text-[#687570] hover:text-[#0F766E] disabled:opacity-50">
            <Wand2 className="h-3.5 w-3.5" />{generateWeek.isPending ? "补齐中…" : "手动补齐空缺"}
          </button>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#85908C]">周模板自动滚动铺好未来 14 天，手动改过或关闭的时段不会被覆盖。</p>
      </div>

      <div className="flex items-center justify-around rounded-2xl bg-[#EAF2EF] px-2 py-2.5 text-xs text-[#4E635C]">
        <span>今日待上 <b className="font-num text-sm text-[#1E3D35]">{todayCount}</b> 人</span>
        <span className="h-3 w-px bg-[#D2E2DC]" />
        <span>本周待上 <b className="font-num text-sm text-[#1E3D35]">{weekBooked}</b> 人次</span>
        <span className="h-3 w-px bg-[#D2E2DC]" />
        <span>本周余位 <b className="font-num text-sm text-[#0F766E]">{weekOpenSeats}</b> 位</span>
      </div>

      <section data-testid="completed-stats-card" className="rounded-[24px] border border-[#E5ECEA] bg-white p-4 shadow-[0_2px_12px_rgba(20,60,50,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-[#1E2D28]">近期已上课</p>
          <div className="flex rounded-xl bg-[#EEF3F2] p-0.5 text-[11px] font-semibold">
            {([["7d", "近7天"], ["week", "本周"], ["month", "本月"]] as const).map(([key, label]) => (
              <button key={key} type="button" onClick={() => { setStatsRange(key); setStatsExpanded(false); }} className={cn("min-h-11 rounded-lg px-2.5 transition", statsRange === key ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>{label}</button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 rounded-2xl bg-[#F5F9F7] py-2.5 text-center">
          <div><p className="font-num text-2xl font-bold text-[#0F766E]" data-testid="stat-lesson-count">{completedStats.lessonCount}</p><p className="mt-0.5 text-[11px] text-[#6E7B77]">已上课（节）</p></div>
          <div><p className="font-num text-2xl font-bold text-[#1E2D28]" data-testid="stat-person-count">{completedStats.personCount}</p><p className="mt-0.5 text-[11px] text-[#6E7B77]">消课人次</p></div>
          <div><p className="font-num text-2xl font-bold text-[#1E2D28]" data-testid="stat-student-count">{completedStats.studentCount}</p><p className="mt-0.5 text-[11px] text-[#6E7B77]">上课学员</p></div>
        </div>
        {completedStats.lessons.length ? (
          <div className="mt-2.5">
            {(statsExpanded ? completedStats.lessons : completedStats.lessons.slice(0, 3)).map(({ slot, done }) => (
              <div key={slot.id} data-testid="completed-lesson-row" className="flex items-center justify-between gap-2 border-b border-[#F0F3F2] py-2 text-xs last:border-0">
                <span className="font-num shrink-0 text-[#6E7B77]">{slot.date.slice(5)} {slot.startTime}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-[#263B36]">{done.map((b) => b.studentName || "学员").join("、")}</span>
                <span className="shrink-0 text-[11px] text-[#0F766E]">{slot.classType} · {done.length}人次</span>
              </div>
            ))}
            {completedStats.lessons.length > 3 ? (
              <button type="button" onClick={() => setStatsExpanded((v) => !v)} className="flex min-h-11 w-full items-center justify-center text-xs font-semibold text-[#0F766E]">
                {statsExpanded ? "收起明细" : `展开全部 ${completedStats.lessons.length} 节明细`}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 py-2 text-center text-xs text-[#8B9692]">所选时间段还没有已结课的课程</p>
        )}
      </section>

      {viewMode === "day" ? (
        <div>
          <div className="mb-3 flex items-center justify-between rounded-2xl bg-[#E9F2EF] px-2 py-1.5">
            <button type="button" aria-label="前一天" onClick={() => setSelectedDate(offsetDate(selectedDate, -1))} className="flex h-11 w-11 items-center justify-center rounded-xl text-[#31534B] hover:bg-white/70"><ChevronLeft className="h-5 w-5" /></button>
            <div className="text-center">
              <p className="font-bold text-[15px] text-[#1B302A]">{selectedDate === localDateStr() ? "今天 · " : ""}{shortDate(selectedDate)} 周{weekdayText(selectedDate, true)}</p>
              <p className="text-[11px] text-[#6B7E77]">{daySlots.length} 个时段 · 点击格子可代约、补录或改场地</p>
            </div>
            <button type="button" aria-label="后一天" onClick={() => setSelectedDate(offsetDate(selectedDate, 1))} className="flex h-11 w-11 items-center justify-center rounded-xl text-[#31534B] hover:bg-white/70"><ChevronRight className="h-5 w-5" /></button>
          </div>

          {daySlots.length ? (
            <div className="space-y-3">
              {daySlots.map((slot) => {
                const booked = slot.bookings?.filter((b) => b.status === "booked") || [];
                const done = slot.bookings?.filter((b) => b.status === "completed") || [];
                const closed = slot.status !== "open";
                return (
                  <div key={slot.id} className={cn("overflow-hidden rounded-[24px] border bg-white transition", closed ? "border-dashed border-[#D5DDDB] opacity-80" : "border-[#DFE9E6] shadow-[0_2px_10px_rgba(20,60,50,0.03)]")}>
                    <div className="flex items-stretch">
                      <button type="button" onClick={() => openEditor(slot)} className="min-w-0 flex-1 p-4 text-left">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-num text-xl font-bold text-[#18221F]">{slot.startTime}<span className="mx-1.5 font-normal text-[#A5AFAC]">-</span>{slot.endTime}</p>
                          <span className={cn("rounded-lg px-2 py-1 text-xs font-bold", closed ? "bg-[#EEF1F1] text-[#7C8783]" : slot.isFull ? "bg-amber-50 text-amber-700" : "bg-[#E6F4F1] text-[#0F766E]")}>{closed ? "已关闭" : slot.isFull ? "已满员" : `余 ${slot.remainingCount} 位`}</span>
                        </div>
                        <p className="mt-2 text-xs font-medium text-[#52635D]">{slot.venueName} · {classTypeLabel(slot.classType)} · {slot.includesVenueFee ? "含场地费" : "场地费自理"}</p>
                        {slot.plan ? <p className="mt-1.5 line-clamp-1 text-xs font-semibold text-[#0F766E]">重点：{slot.plan}</p> : null}
                      </button>
                      <div className="flex w-20 items-center justify-center border-l border-[#F0F3F2]">
                        <button
                          type="button"
                          disabled={quickToggle.isPending}
                          onClick={() => quickToggle.mutate({ token, id: slot.id, date: slot.date, startTime: slot.startTime, endTime: slot.endTime, venueId: slot.venueId, classType: slot.classType as ClassType, capacity: slot.capacity, includesVenueFee: slot.includesVenueFee, status: closed ? "open" : "closed", plan: slot.plan || "" })}
                          className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[10px] font-semibold text-[#64736E] hover:bg-[#F1F7F5] disabled:opacity-50"
                        >
                          {closed ? <Plus className="h-4 w-4 text-[#0F766E]" /> : <LockKeyhole className="h-4 w-4" />}
                          {closed ? "开放" : "关闭"}
                        </button>
                      </div>
                    </div>
                    {booked.length || done.length ? (
                      <div className="border-t border-[#EDF2F0] bg-[#FAFCFB] px-4 py-3">
                        {booked.length ? (
                          <div className="space-y-2">
                            {booked.map((b) => (
                              <div key={b.id} className="flex items-start justify-between gap-3 text-sm">
                                <div className="min-w-0"><span className="font-semibold text-[#1F332E]">{b.studentName}</span>{b.note ? <span className="ml-2 text-xs text-[#687770]">“{b.note}”</span> : null}</div>
                                <button type="button" onClick={() => openEditor(slot)} className="min-h-8 shrink-0 text-xs font-semibold text-[#0F766E]">管理</button>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        {done.length ? <p className="mt-1.5 text-xs text-[#7B8783]">已结课：{done.map((b) => b.studentName).join("、")}</p> : null}
                      </div>
                    ) : !closed ? (
                      <button type="button" onClick={() => openEditor(slot)} className="flex min-h-11 w-full items-center gap-1.5 border-t border-[#EDF2F0] bg-[#FAFCFB] px-4 text-xs font-medium text-[#0F766E]"><Plus className="h-3.5 w-3.5" />代约学员或补录课程</button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState title="当天还没有排课" hint="可临时加场，或点上方「周模板」设置固定档期自动排课" action={<button type="button" onClick={() => openEditor(null, selectedDate)} className={primaryBtn}><Plus className="h-4 w-4" />新增当天时段</button>} />
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-[24px] border border-[#DFE9E6] bg-white">
          <div className="flex items-center justify-between border-b border-[#E8EFED] px-4 py-3">
            <div><p className="text-sm font-bold">{shortDate(weekDates[0])} - {shortDate(weekDates[6])}</p><p className="text-[11px] text-[#7A8581]">左右滑动查看整周；点击格子直接编辑</p></div>
            <div className="flex gap-1">
              <button type="button" aria-label="上一周" onClick={() => setSelectedDate(offsetDate(selectedDate, -7))} className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F2F6F5]"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" aria-label="下一周" onClick={() => setSelectedDate(offsetDate(selectedDate, 7))} className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F2F6F5]"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="overflow-x-auto no-scrollbar">
            <div className="min-w-[54rem]">
              <div className="grid border-b border-[#E8EFED] bg-[#F5F8F7] px-2 py-2 text-center text-xs font-semibold text-[#55645F]" style={{ gridTemplateColumns: "78px repeat(7, minmax(0, 1fr))" }}>
                <span>时间</span>
                {weekDates.map((d) => <span key={d} className={cn(d === localDateStr() && "text-[#0F766E")}>{d.slice(5)} 周{weekdayText(d, true)}</span>)}
              </div>
              {gridTimes.map((time) => (
                <div key={time} className="grid border-b border-[#EEF2F1] px-2 py-1.5" style={{ gridTemplateColumns: "78px repeat(7, minmax(0, 1fr))" }}>
                  <div className="font-num flex items-center text-xs font-semibold text-[#5C6A65]">{time}</div>
                  {weekDates.map((date) => {
                    const s = slotMap.get(`${date}|${time}`);
                    if (!s) return <button key={date} type="button" onClick={() => openEditor(null, date, time)} className="m-1 min-h-16 rounded-xl border border-dashed border-[#E5ECEA] text-[11px] text-[#A1ABA7] hover:border-[#0F766E]/40 hover:text-[#0F766E]">+ 加场</button>;
                    const names = s.bookings?.filter((b) => b.status === "booked").map((b) => b.studentName || "学员") || [];
                    return (
                      <button key={date} type="button" onClick={() => openEditor(s)} className={cn("m-1 flex min-h-16 flex-col justify-between rounded-xl p-2 text-left transition", s.status !== "open" ? "bg-[#F1F3F3] text-[#9AA3A0]" : s.isFull ? "bg-amber-50 text-amber-900" : "bg-[#EDF8F4] text-[#0F5E54]")}>
                        <span className="truncate text-[10px] font-semibold">{s.venueShortName} · {s.classType}</span>
                        <span className="line-clamp-1 text-[11px] font-bold">{s.status !== "open" ? "已关闭" : names.length ? names.join("、") : `可约 余${s.remainingCount}`}</span>
                        {s.plan ? <span className="mt-0.5 line-clamp-1 text-[10px] opacity-80">{s.plan}</span> : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {editorOpen ? (
        <SlotEditor
          token={token}
          data={data}
          seed={editorSeed}
          onClose={() => setEditorOpen(false)}
          onGoSummary={(bookingId) => { setEditorOpen(false); onGoSummary(bookingId); }}
        />
      ) : null}

      <TemplateSheet token={token} venues={data.settings.venues} templates={data.settings.templates} open={templateOpen} onOpenChange={setTemplateOpen} />
    </div>
  );
}

function SlotEditor({ token, data, seed, onClose, onGoSummary }: { token: string; data: CoachBootstrap; seed: { slot: SlotView | null; date: string; startTime?: string }; onClose: () => void; onGoSummary: (bookingId: number) => void }) {
  const utils = trpc.useUtils();
  const initialStart = seed.slot?.startTime || seed.startTime || "19:00";
  const [date, setDate] = useState(seed.slot?.date || seed.date);
  const [startTime, setStartTime] = useState(initialStart);
  const [endTime, setEndTime] = useState(seed.slot?.endTime || addMinutes(initialStart, 60));
  const [venueId, setVenueId] = useState(seed.slot?.venueId || data.settings.venues[0]?.id || "");
  const [classType, setClassType] = useState<ClassType>((seed.slot?.classType as ClassType) || "1v1");
  const [capacity, setCapacity] = useState(seed.slot?.capacity || defaultCapacity(classType));
  const [includesVenueFee, setIncludesVenueFee] = useState(seed.slot?.includesVenueFee ?? false);
  const [status, setStatus] = useState<"open" | "closed">(seed.slot?.status === "closed" ? "closed" : "open");
  const [plan, setPlan] = useState(seed.slot?.plan || "");
  const [savedId, setSavedId] = useState<number | null>(seed.slot?.id || null);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"book" | "completed">("book");
  const [useNew, setUseNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newLevel, setNewLevel] = useState<(typeof LEVELS)[number]>("入门");
  const [newCredits, setNewCredits] = useState(5);
  const [createdLink, setCreatedLink] = useState<{ name: string; passcode: string } | null>(null);
  const { copyWithFeedback, copyFallbackSheet } = useCopyWithFallback();
  const [backfillIds, setBackfillIds] = useState<number[]>([]);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const currentSlot = data.slots.find((s) => s.id === savedId);

  const saveSlot = trpc.coach.saveSlot.useMutation({
    onSuccess: (res) => { setSavedId(res.id); utils.coach.bootstrap.invalidate(); toast.success("时段设置已保存并同步"); },
    onError: (e) => toast.error(e.message),
  });
  const saveStudent = trpc.coach.saveStudent.useMutation();
  const bookForStudents = trpc.coach.bookForStudents.useMutation();
  const cancelBooking = trpc.coach.cancelBooking.useMutation({
    onSuccess: () => { utils.coach.bootstrap.invalidate(); setConfirmCancelId(null); toast.success("已取消该学员预约并自动退回课时"); },
    onError: (e) => toast.error(e.message),
  });
  const deleteSlot = trpc.coach.deleteSlot.useMutation({
    onSuccess: () => { utils.coach.bootstrap.invalidate(); toast.success("空时段已删除"); onClose(); },
    onError: (e) => toast.error(e.message),
  });

  const filteredStudents = data.students.filter((s) => s.name.includes(search.trim()) || s.passcode.includes(search.trim()) || (s.phoneLast4 || "").includes(search.trim()));
  const activeBookings = currentSlot?.bookings?.filter((b) => b.status === "booked") || [];
  const completedBookings = currentSlot?.bookings?.filter((b) => b.status === "completed") || [];
  const selectedStudentLastFocus = selectedIds.length === 1 ? (data.summaries.find((s) => s.studentId === selectedIds[0] && s.nextFocus)?.nextFocus || "") : "";

  const submitBooking = async () => {
    if (!savedId) return;
    let ids = [...selectedIds];
    let createdPass: { name: string; passcode: string } | null = null;
    try {
      if (useNew) {
        if (!newName.trim()) return toast.error("请填写新学员姓名");
        if (!/^\d{4}$/.test(newPhone)) return toast.error("请填写新学员手机号后 4 位");
        const created = await saveStudent.mutateAsync({ token, name: newName.trim(), phoneLast4: newPhone, level: newLevel, handedness: "右手持拍", goal: "", initialCredits: Math.max(1, newCredits) });
        ids.push(created.student.id);
        createdPass = { name: created.student.name, passcode: created.student.passcode };
      }
      if (!ids.length) return toast.error("请至少选择一名学员");
      const res = await bookForStudents.mutateAsync({ token, slotId: savedId, studentIds: [...new Set(ids)], note: note.trim(), mode });
      utils.coach.bootstrap.invalidate();
      setSelectedIds([]);
      setUseNew(false);
      if (createdPass) setCreatedLink(createdPass);
      if (mode === "completed") {
        setBackfillIds(res.bookingIds);
        toast.success(`已补录 ${res.bookingIds.length} 节课程并同步扣减课时`);
      } else {
        toast.success(`已为 ${res.bookingIds.length} 名学员录课，课时已锁定`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "录课失败");
    }
  };

  return (
    <>
    <AppSheet open onOpenChange={(v) => { if (!v) onClose(); }} title={seed.slot ? "时段与学员管理" : "新增 / 临时时段"} description="支持开放关闭、修改课型球馆、多人代约与已上完补录" wide>
      <div className="space-y-5">
        <section className="rounded-[24px] bg-white p-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="上课日期"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="font-num h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="开始"><input type="time" value={startTime} onChange={(e) => { setStartTime(e.target.value); setEndTime(addMinutes(e.target.value, durationMinutesLocal(startTime, endTime))); }} className="font-num h-12 w-full rounded-xl border border-[#D7E2DF] px-2 text-sm" /></Field>
              <Field label="结束"><input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="font-num h-12 w-full rounded-xl border border-[#D7E2DF] px-2 text-sm" /></Field>
            </div>
          </div>
          <div className="mt-3">
            <Field label="球馆">
              <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="h-12 w-full rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm">{data.settings.venues.map((v) => <option key={v.id} value={v.id}>{v.name}（{v.shortName}）</option>)}</select>
            </Field>
          </div>
          <div className="mt-3">
            <span className="mb-1.5 block text-xs font-semibold text-[#55645F]">课型与人数上限</span>
            <div className="grid grid-cols-3 gap-2">
              {CLASS_TYPES.map((type) => <button key={type} type="button" onClick={() => { setClassType(type); setCapacity(defaultCapacity(type)); }} className={cn("min-h-11 rounded-xl border text-xs font-semibold", classType === type ? "border-[#0F766E] bg-[#E6F4F1] text-[#0F766E]" : "border-[#E0E8E6] text-[#66736F]")}>{type}</button>)}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <Field label="名额上限（人）"><input type="number" min={1} max={12} value={capacity} onChange={(e) => setCapacity(Math.max(1, Number(e.target.value)))} className="font-num h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" /></Field>
              <div className="flex items-end pb-1">
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-[#40524C]"><input type="checkbox" checked={includesVenueFee} onChange={(e) => setIncludesVenueFee(e.target.checked)} className="h-4 w-4 accent-[#0F766E]" />包含场地费</label>
              </div>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="mb-1.5 block text-xs font-semibold text-[#55645F]">本节训练重点（选填，约课学员可见）</span>
              {selectedStudentLastFocus && selectedStudentLastFocus !== plan ? (
                <button type="button" onClick={() => setPlan(selectedStudentLastFocus)} className="mb-1 min-h-11 shrink-0 text-xs font-semibold text-[#0F766E]">带入上次重点</button>
              ) : null}
            </div>
            <input value={plan} onChange={(e) => setPlan(e.target.value)} maxLength={255} aria-label="本节训练重点" placeholder="例如：高远球侧身击球点、反手过渡提前引拍" className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm outline-none focus:border-[#0F766E]" />
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[#EEF2F1] pt-3">
            <div className="flex rounded-xl bg-[#F1F5F4] p-1 text-xs font-semibold">
              <button type="button" onClick={() => setStatus("open")} className={cn("min-h-11 rounded-lg px-4", status === "open" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#78847F]")}>开放可约</button>
              <button type="button" onClick={() => setStatus("closed")} className={cn("min-h-11 rounded-lg px-4", status === "closed" ? "bg-white text-[#B45309] shadow-sm" : "text-[#78847F]")}>关闭</button>
            </div>
            <button type="button" disabled={saveSlot.isPending} onClick={() => saveSlot.mutate({ token, id: savedId || undefined, date, startTime, endTime, venueId, classType, capacity, includesVenueFee, status, plan: plan.trim() })} className={cn(primaryBtn, "min-h-11 px-4 text-xs")}>{saveSlot.isPending ? "保存中…" : "保存时段设置"}</button>
          </div>
        </section>

        <section className="rounded-[24px] bg-white p-4">
          <SectionHeader title="代约 / 补录课程" subtitle={savedId ? "1v2 与小班可一次勾选多名学员" : "先点击上方“保存时段设置”，即可继续录课"} />
          {!savedId ? (
            <button type="button" onClick={() => saveSlot.mutate({ token, id: savedId || undefined, date, startTime, endTime, venueId, classType, capacity, includesVenueFee, status, plan: plan.trim() })} className={cn(secondaryBtn, "w-full")}><Check className="h-4 w-4" />保存时段并开启录课</button>
          ) : (
            <div className="space-y-4">
              {activeBookings.length || completedBookings.length ? (
                <div className="space-y-2 rounded-2xl bg-[#F5F8F7] p-3">
                  {activeBookings.map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-xs">
                      <div className="min-w-0"><span className="font-semibold text-[#253630]">{b.studentName}</span>{b.note ? <span className="ml-2 block truncate text-[11px] text-[#7C8783]">{b.note}</span> : null}</div>
                      {confirmCancelId === b.id ? (
                        <button type="button" onClick={() => cancelBooking.mutate({ token, bookingId: b.id })} className="min-h-11 shrink-0 rounded-xl bg-red-50 px-3 font-semibold text-red-600">确认取消并退课</button>
                      ) : (
                        <button type="button" onClick={() => setConfirmCancelId(b.id)} className="min-h-11 shrink-0 px-2 text-[#7A8581]">取消</button>
                      )}
                    </div>
                  ))}
                  {completedBookings.map((b) => <div key={b.id} className="flex items-center justify-between px-3 py-1.5 text-xs text-[#6B7873]"><span>{b.studentName}</span><span>已结课</span></div>)}
                </div>
              ) : <p className="rounded-xl bg-[#F6F8F8] px-3 py-2.5 text-xs text-[#7D8884]">当前还没有学员占用这个时段</p>}

              <div className="grid grid-cols-2 rounded-xl bg-[#EEF3F2] p-1 text-xs font-semibold">
                <button type="button" onClick={() => setMode("book")} className={cn("min-h-11 rounded-lg", mode === "book" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>正常代约（未来课）</button>
                <button type="button" onClick={() => setMode("completed")} className={cn("min-h-11 rounded-lg", mode === "completed" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#687570]")}>补录已上完（扣课时）</button>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#475750]">选择学员（已选 {selectedIds.length} 人）</label>
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索姓名/尾号/口令" className="h-11 w-36 rounded-lg border border-[#E0E8E6] bg-[#FAFCFB] px-2.5 text-xs outline-none" />
                </div>
                <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                  {filteredStudents.map((s) => {
                    const checked = selectedIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedIds(checked ? selectedIds.filter((id) => id !== s.id) : [...selectedIds, s.id])}
                        className={cn("flex min-h-14 items-center justify-between rounded-xl border px-3 text-left text-xs transition", checked ? "border-[#0F766E] bg-[#E6F4F1] text-[#0B5D56]" : "border-[#E2EAE8] bg-white text-[#394943]")}
                      >
                        <span className="min-w-0 truncate font-semibold">{s.name} <span className="text-[10px] font-normal opacity-75">尾号{s.phoneLast4}</span></span>
                        <span className={cn("font-num ml-1 shrink-0 text-[10px]", s.credits > 0 ? "text-[#0F766E]" : "text-red-500")}>{s.credits}课</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-dashed border-[#CFE0DC] p-3">
                <label className="flex min-h-11 cursor-pointer items-center justify-between text-xs font-semibold text-[#31514A]">
                  <span className="flex items-center gap-1.5"><UserPlus className="h-4 w-4 text-[#0F766E]" />当场新建学员并一起录课</span>
                  <input type="checkbox" checked={useNew} onChange={(e) => setUseNew(e.target.checked)} className="h-4 w-4 accent-[#0F766E]" />
                </label>
                {useNew ? (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="学员姓名" className="h-11 rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm" />
                    <input value={newPhone} onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="手机号后4位" inputMode="numeric" className="font-num h-11 rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm" />
                    <select value={newLevel} onChange={(e) => setNewLevel(e.target.value as (typeof LEVELS)[number])} className="h-11 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs">{LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}</select>
                    <label className="flex items-center gap-2 rounded-xl border border-[#D7E2DF] bg-white px-3 text-xs">初始课时<input type="number" min={1} value={newCredits} onChange={(e) => setNewCredits(Number(e.target.value))} className="font-num w-14 bg-transparent text-sm font-bold" /></label>
                  </div>
                ) : null}
              </div>

              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="单独备注（仅所选学员可见），例如：重点练反手" className="h-12 w-full rounded-xl border border-[#D7E2DF] bg-white px-3.5 text-sm outline-none focus:border-[#0F766E]" />
              <button type="button" disabled={bookForStudents.isPending || saveStudent.isPending} onClick={submitBooking} className={cn(primaryBtn, "w-full")}>
                <Users className="h-4 w-4" />{mode === "book" ? "确认为所选学员代约（锁定课时）" : "确认补录已上完（立即扣课时）"}
              </button>

              {createdLink ? (
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#E6F4F1] p-3 text-xs text-[#0B5D56]">
                  <span><strong>{createdLink.name}</strong> 已建档 · 口令 <b className="font-num">{createdLink.passcode}</b></span>
                  <button type="button" onClick={() => { void copyWithFeedback(studentInviteMessage({ studentName: createdLink.name, coachName: data.settings.coachName, coachCode: data.settings.coachCode, passcode: createdLink.passcode }), "邀请文案（含一键加入链接）已复制"); }} className="flex min-h-11 shrink-0 items-center gap-1 font-semibold"><Copy className="h-3.5 w-3.5" />复制邀请文案</button>
                </div>
              ) : null}

              {backfillIds.length ? (
                <div className="rounded-2xl bg-[#EEF7F4] p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]"><Sparkles className="h-4 w-4" />补录完成，顺手写下本次总结？</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {backfillIds.map((id) => <button key={id} type="button" onClick={() => onGoSummary(id)} className="min-h-11 rounded-xl bg-white px-3 text-xs font-semibold text-[#0F766E]">去写课程 #{id} 总结 →</button>)}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>

        {savedId ? (
          <div className="flex items-center justify-between px-1 text-xs text-[#87928E]">
            <span>时间重叠会自动拦截，避免教练撞课</span>
            {confirmDelete ? <button type="button" onClick={() => deleteSlot.mutate({ token, slotId: savedId })} className="min-h-11 font-semibold text-red-600">确认永久删除空时段</button> : <button type="button" onClick={() => setConfirmDelete(true)} className="flex min-h-11 items-center gap-1 text-[#8A9490]"><Trash2 className="h-3.5 w-3.5" />删除空时段</button>}
          </div>
        ) : null}
      </div>
    </AppSheet>
    {copyFallbackSheet}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#55645F]">{label}</span>{children}</label>;
}

function addMinutes(time: string, mins: number) {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
function durationMinutesLocal(start: string, end: string) {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return Math.max(30, eh * 60 + em - sh * 60 - sm);
}
