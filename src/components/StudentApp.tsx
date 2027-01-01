import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenCheck,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  History,
  MapPin,
  NotebookPen,
  RefreshCw,
  UsersRound,
  MessageCircle,
  WalletCards,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { HANDEDNESS, type StudentProfile } from "@contracts/app";
import type { SlotView } from "@contracts/app";
import { AppMark, AppSheet, BottomDock, EmptyState, SectionHeader, primaryBtn, secondaryBtn } from "./AppPrimitives";
import { SummaryDetail } from "./SummaryDetail";
import {
  buildIcs,
  classTypeLabel,
  copyText,
  downloadText,
  durationMinutes,
  formatTimestamp,
  localDateStr,
  offsetDate,
  parseDate,
  shortDate,
  studentConfirmText,
  coachShareUrl,
  weekdayText,
} from "@/lib/appUtils";
import { cn } from "@/lib/utils";

type Props = {
  token: string;
  initialStudent: StudentProfile;
  initialSummaryId?: number | null;
  onSwitchAccount: () => void;
  onSwitchToCoach: () => void;
};

type BookingRow = {
  id: number;
  slotId: number;
  studentId: number;
  note: string;
  status: "booked" | "cancelled" | "completed";
  creditDeducted: boolean;
  completedAt: Date | null;
  createdAt: Date;
  summaryId: number | null;
  slot: SlotView;
};

export function StudentApp({ token, initialStudent, initialSummaryId, onSwitchAccount, onSwitchToCoach }: Props) {
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<"book" | "schedule" | "summaries">("book");
  const [daysCount, setDaysCount] = useState<7 | 14>(7);
  const [selectedDate, setSelectedDate] = useState(localDateStr());
  const didInitDate = useRef(false);
  const dateScrollRef = useRef<HTMLDivElement | null>(null);
  const [dateEdges, setDateEdges] = useState({ left: false, right: true });
  const [selectedSlot, setSelectedSlot] = useState<SlotView | null>(null);
  const [slotSheetOpen, setSlotSheetOpen] = useState(false);
  const [note, setNote] = useState("");
  const [bookingDone, setBookingDone] = useState<{ credits: number } | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [scheduleFilter, setScheduleFilter] = useState<"upcoming" | "completed">("upcoming");
  const [showCancelled, setShowCancelled] = useState(false);
  const [summaryId, setSummaryId] = useState<number | null>(initialSummaryId || null);
  const [summaryOpen, setSummaryOpen] = useState(Boolean(initialSummaryId));
  const [accountOpen, setAccountOpen] = useState(false);
  const [profileName, setProfileName] = useState(initialStudent.name);
  const [profileGoal, setProfileGoal] = useState(initialStudent.goal);
  const [profileHand, setProfileHand] = useState<(typeof HANDEDNESS)[number]>(HANDEDNESS.includes(initialStudent.handedness as (typeof HANDEDNESS)[number]) ? initialStudent.handedness as (typeof HANDEDNESS)[number] : "右手持拍");

  const query = trpc.student.bootstrap.useQuery(
    { token },
    {
      refetchInterval: (q) => ((q.state.error as { data?: { code?: string } } | null)?.data?.code === "UNAUTHORIZED" ? false : 10_000),
      refetchOnWindowFocus: true,
      retry: (count, err) => ((err as { data?: { code?: string } })?.data?.code === "UNAUTHORIZED" ? false : count < 3),
      retryDelay: (n) => Math.min(n * 800, 2500),
    },
  );
  useEffect(() => {
    if ((query.error as { data?: { code?: string } } | null)?.data?.code === "UNAUTHORIZED") {
      toast.info("登录状态已失效，请重新验证口令");
      onSwitchAccount();
    }
  }, [query.error, onSwitchAccount]);
  const data = query.data;
  const student = data?.student || initialStudent;
  const settings = data?.settings;
  const slots = useMemo(() => data?.slots || [], [data?.slots]);

  useEffect(() => {
    if (!didInitDate.current && slots.length) {
      const today = localDateStr();
      const todaySlots = slots.filter((s) => s.date === today && s.status === "open" && !s.isFull && slotIsFuture(s));
      setSelectedDate(todaySlots.length ? today : offsetDate(today, 1));
      didInitDate.current = true;
    }
  }, [slots]);

  useEffect(() => {
    if (initialSummaryId) {
      setSummaryId(initialSummaryId);
      setSummaryOpen(true);
    }
  }, [initialSummaryId]);

  useEffect(() => {
    if (!accountOpen) return;
    setProfileName(student.name);
    setProfileGoal(student.goal);
    if (HANDEDNESS.includes(student.handedness as (typeof HANDEDNESS)[number])) setProfileHand(student.handedness as (typeof HANDEDNESS)[number]);
  }, [accountOpen, student.name, student.goal, student.handedness]);

  const bookMutation = trpc.student.book.useMutation({
    onSuccess: (res) => {
      setBookingDone({ credits: res.credits });
      utils.student.bootstrap.invalidate();
      toast.success("预约成功，课时已锁定");
    },
    onError: (e) => toast.error(e.message, { duration: 6000 }),
  });
  const cancelMutation = trpc.student.cancel.useMutation({
    onSuccess: (res) => {
      setSlotSheetOpen(false);
      utils.student.bootstrap.invalidate();
      toast.success(res.refunded ? "已取消预约，1 课时已退回余额" : "已取消预约");
    },
    onError: (e) => toast.error(e.message, { duration: 5000 }),
  });
  const updateProfile = trpc.student.updateProfile.useMutation({
    onSuccess: () => { toast.success("个人资料已更新"); setAccountOpen(false); utils.student.bootstrap.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const today = localDateStr();
  const dateItems = useMemo(() => {
    return Array.from({ length: daysCount }, (_, i) => {
      const date = offsetDate(today, i);
      const dayOpen = slots.filter((s) => s.date === date && s.status === "open" && slotIsFuture(s));
      const bookableCount = dayOpen.filter((s) => !s.myBooking && !s.isFull).length;
      return { date, remain: bookableCount, total: dayOpen.length, hasMine: dayOpen.some((s) => Boolean(s.myBooking)) };
    });
  }, [daysCount, slots, today]);

  const updateDateEdges = () => {
    const el = dateScrollRef.current;
    if (!el) return;
    const atStart = el.scrollLeft <= 4;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setDateEdges((prev) => (prev.left === !atStart && prev.right === !atEnd ? prev : { left: !atStart, right: !atEnd }));
  };

  useEffect(() => {
    updateDateEdges();
    const raf = requestAnimationFrame(updateDateEdges);
    window.addEventListener("resize", updateDateEdges);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", updateDateEdges); };
  }, [daysCount, dateItems.length]);

  const daySlots = slots.filter((s) => s.date === selectedDate);
  const mineSlots = daySlots.filter((s) => s.myBooking && s.status === "open");
  const openSlots = daySlots.filter((s) => !s.myBooking && s.status === "open" && !s.isFull && slotIsFuture(s));
  const fullSlots = daySlots.filter((s) => !s.myBooking && s.status === "open" && s.isFull && slotIsFuture(s));
  const pastSlots = daySlots.filter((s) => s.status === "open" && !slotIsFuture(s) && !s.myBooking);
  const closedSlots = daySlots.filter((s) => s.status !== "open");

  const bookings = (data?.bookings || []) as BookingRow[];
  const upcoming = bookings.filter((b) => b.status === "booked").sort((a, b) => `${a.slot.date} ${a.slot.startTime}`.localeCompare(`${b.slot.date} ${b.slot.startTime}`));
  const completed = bookings.filter((b) => b.status === "completed").sort((a, b) => `${b.slot.date} ${b.slot.startTime}`.localeCompare(`${a.slot.date} ${a.slot.startTime}`));
  const cancelled = bookings.filter((b) => b.status === "cancelled");

  const openSlot = (slot: SlotView) => {
    setSelectedSlot(slot);
    setNote(slot.myBooking?.note || "");
    setBookingDone(null);
    setSlotSheetOpen(true);
  };

  const handleIcs = (slot: SlotView) => {
    const content = buildIcs({ date: slot.date, startTime: slot.startTime, endTime: slot.endTime, venueName: slot.venueName, address: slot.venueAddress, classType: slot.classType, coachName: settings?.coachName || "羽毛球教练" });
    downloadText(`羽毛球私教-${slot.date}-${slot.startTime}.ics`, content);
    toast.success("日历文件已生成，课前 1 小时自动提醒");
  };

  const copyConfirm = async (slot: SlotView) => {
    const ok = await copyText(studentConfirmText({ date: slot.date, startTime: slot.startTime, endTime: slot.endTime, venueShortName: slot.venueShortName, classType: slot.classType, includesVenueFee: slot.includesVenueFee }));
    toast[ok ? "success" : "error"](ok ? "约课确认文案已复制，可直接粘贴到微信" : "复制失败，请长按文案手动复制");
  };

  const cancelHoursNow = settings?.cancelHours ?? 6;
  const selectedCancelHoursLeft = selectedSlot ? (new Date(`${selectedSlot.date}T${selectedSlot.startTime}:00+08:00`).getTime() - Date.now()) / 3600000 : Number.POSITIVE_INFINITY;
  const cancelWindowBlocked = Boolean(selectedSlot?.myBooking) && selectedCancelHoursLeft < cancelHoursNow;

  const tryCancel = (slot: SlotView) => {
    if (!slot.myBooking) return;
    const cancelHours = settings?.cancelHours ?? 6;
    const hoursLeft = (new Date(`${slot.date}T${slot.startTime}:00+08:00`).getTime() - Date.now()) / 3600000;
    if (hoursLeft < cancelHours) {
      toast.warning(`临近开课，开课前 ${cancelHours} 小时内不可自助取消。请直接微信联系教练协调。`, { duration: 5000 });
      return;
    }
    cancelMutation.mutate({ token, bookingId: slot.myBooking.id });
  };

  return (
    <div className="min-h-dvh bg-[#F5F7F8]">
      <header className="sticky top-0 z-30 border-b border-[#E5ECEA] bg-[#F8FAFC]/92 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
          <div className="flex min-w-0 items-center gap-3">
            <AppMark size={40} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate font-bold text-[#1C2523]">{student.name}</p>
                <span className="rounded-md bg-[#E6F4F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">{student.level}</span>
              </div>
              <p className="text-xs text-[#6E7A76]">{settings?.coachName || "私教"}的学员 · <button type="button" onClick={() => { setTab("schedule"); setLedgerOpen(true); }} className="font-num font-semibold text-[#0F766E] underline-offset-2 hover:underline">余 {student.credits} 课时</button></p>
            </div>
          </div>
          <button type="button" onClick={() => setAccountOpen(true)} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-[#DFE7E5] bg-white px-3 text-xs font-semibold text-[#43524E] transition hover:border-[#0F766E]/40 active:scale-95">
            <UsersRound className="h-3.5 w-3.5" />切换账号
          </button>
        </div>
      </header>

      <main className="app-bottom-space mx-auto max-w-4xl px-4 pt-4 sm:px-6" style={{ paddingBottom: "calc(12rem + env(safe-area-inset-bottom))" }}>
        {query.isError ? (
          <div className="mb-4 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span>云端同步暂时中断，显示最近一次数据</span>
            <button type="button" onClick={() => query.refetch()} className="flex min-h-11 items-center gap-1 font-semibold"><RefreshCw className="h-3.5 w-3.5" />重试</button>
          </div>
        ) : null}

        {tab === "book" ? (
          <div className="fade-up">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="font-num text-xs font-semibold tracking-widest text-[#0F766E]">COURT BOOKING</p>
                <h1 className="mt-1 text-2xl font-bold tracking-[-0.04em] text-[#171D1B]">预约一节好课</h1>
              </div>
              <div className="flex rounded-xl bg-[#E9EFEE] p-1 text-xs font-semibold">
                {[7, 14].map((n) => <button key={n} type="button" onClick={() => setDaysCount(n as 7 | 14)} className={cn("min-h-11 rounded-lg px-2.5 transition", daysCount === n ? "bg-white text-[#0F766E] shadow-sm" : "text-[#6B7773]")}>{n} 天</button>)}
              </div>
            </div>

            <div className="relative -mx-4">
            <div ref={dateScrollRef} onScroll={updateDateEdges} className="overflow-x-auto px-4 pb-2 no-scrollbar">
              <div className="flex min-w-max gap-2.5 px-1">
                {dateItems.map((item) => {
                  const active = item.date === selectedDate;
                  const isToday = item.date === today;
                  return (
                    <button
                      key={item.date}
                      type="button"
                      onClick={() => setSelectedDate(item.date)}
                      className={cn(
                        "flex h-[88px] w-[64px] flex-col items-center justify-between rounded-2xl border px-2 py-2.5 transition active:scale-95",
                        active ? "border-[#0F766E] bg-[#0F766E] text-white shadow-md shadow-[#0F766E]/15" : "border-[#E2EAE8] bg-white text-[#26322F]",
                      )}
                    >
                      <span className={cn("text-xs", active ? "text-white/85" : "text-[#6E7A76]")}>{isToday ? "今天" : weekdayText(item.date, true) === weekdayText(item.date) ? weekdayText(item.date) : `周${weekdayText(item.date, true)}`}</span>
                      <span className="font-num text-xl font-bold leading-none">{item.date.slice(-2)}</span>
                      <span className={cn("relative flex items-center gap-1 text-[10px]", active ? "text-[#D5EFEF]" : item.remain > 0 ? "text-[#0F766E]" : "text-[#969FA3]")}>
                        {item.hasMine ? <span className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-white" : "bg-[#2563EB]")} /> : null}
                        {item.remain > 0 ? `余 ${item.remain}` : item.total > 0 ? "已满" : "未排"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
              {dateEdges.left ? <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#F5F7F8] via-[#F5F7F8]/75 to-transparent" /> : null}
              {dateEdges.right ? <div aria-hidden="true" data-testid="date-right-fade" className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#F5F7F8] via-white/85 to-transparent" /> : null}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-[#EDF3F2] px-3.5 py-2.5 text-[11px] text-[#55645F]">
              <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#10B981]" />可预约</span>
              <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#BFC6CA]" />已约满</span>
              <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#2563EB]" />我的预约</span>
              <span className="ml-auto text-[#76837E]">开课前 {settings?.cancelHours ?? 6}h 可自助取消</span>
            </div>

            <div className="mt-5 space-y-5">
              {mineSlots.length ? (
                <section>
                  <SectionHeader title="我的预约" subtitle="点击查看球馆地址、日历与取消规则" />
                  <div className="space-y-3">{mineSlots.map((s) => <StudentSlotCard key={s.id} slot={s} onClick={() => openSlot(s)} />)}</div>
                </section>
              ) : null}

              <section>
                <SectionHeader title={selectedDate === today ? "今天可约时段" : `${shortDate(selectedDate)} 周${weekdayText(selectedDate, true)}`} right={<span className="text-xs text-[#6F7B77]">{openSlots.length} 个可选</span>} />
                {query.isLoading ? <SlotSkeleton /> : openSlots.length ? (
                  <div className="space-y-3">{openSlots.map((s) => <StudentSlotCard key={s.id} slot={s} onClick={() => openSlot(s)} />)}</div>
                ) : (
                  <EmptyState title={daySlots.length ? "这一天暂无剩余可约格" : "这一天教练还未排课"} hint="可切换其他日期，或点击教练分享链接预约新场次" />
                )}
              </section>

              {fullSlots.length ? (
                <section>
                  <SectionHeader title="已约满时段" subtitle="满员时段仍可查看相邻场次" />
                  <div className="space-y-3">{fullSlots.map((s) => <StudentSlotCard key={s.id} slot={s} onClick={() => openSlot(s)} />)}</div>
                </section>
              ) : null}

              {pastSlots.length ? (
                <div className="rounded-2xl border border-[#E4EAE8] bg-white/60">
                  <button type="button" onClick={() => setShowPast((v) => !v)} className="flex min-h-12 w-full items-center justify-between px-4 text-xs font-medium text-[#76817D]">
                    <span>今日已结束时段（{pastSlots.length}）</span><ChevronDown className={cn("h-4 w-4 transition", showPast && "rotate-180")} />
                  </button>
                  {showPast ? <div className="space-y-2 border-t border-[#EEF2F1] p-3 opacity-70">{pastSlots.map((s) => <StudentSlotCard key={s.id} slot={s} onClick={() => openSlot(s)} />)}</div> : null}
                </div>
              ) : null}

              {closedSlots.length ? (
                <div className="rounded-2xl border border-[#E4EAE8] bg-white/60">
                  <button type="button" onClick={() => setShowClosed((v) => !v)} className="flex min-h-12 w-full items-center justify-between px-4 text-xs font-medium text-[#76817D]">
                    <span>未开放时段（{closedSlots.length}，默认折叠）</span><ChevronDown className={cn("h-4 w-4 transition", showClosed && "rotate-180")} />
                  </button>
                  {showClosed ? (
                    <div className="divide-y divide-[#EEF2F1] border-t border-[#EEF2F1] px-4 py-1">
                      {closedSlots.map((s) => <div key={s.id} className="flex items-center justify-between py-3 text-sm text-[#9AA3A0]"><span className="font-num">{s.startTime}-{s.endTime}</span><span>未开放</span></div>)}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === "schedule" ? (
          <div className="fade-up space-y-5">
            <div>
              <p className="font-num text-xs font-semibold tracking-widest text-[#0F766E]">MY SCHEDULE</p>
              <h1 className="mt-1 text-2xl font-bold tracking-[-0.04em]">我的课表与课时</h1>
            </div>

            <section className="court-bg relative overflow-hidden rounded-[28px] p-6 text-white shadow-lg shadow-[#0F766E]/10">
              <div className="flex items-start justify-between">
                <div>
                  <p className="flex items-center gap-1.5 text-sm text-white/80"><WalletCards className="h-4 w-4" />当前剩余课时</p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-num text-6xl font-bold tracking-[-0.06em]">{student.credits}</span>
                    <span className="text-sm text-white/75">节</span>
                  </div>
                </div>
                <button type="button" onClick={() => setLedgerOpen((v) => !v)} className="flex min-h-11 items-center gap-1 rounded-xl bg-white/12 px-3 text-xs font-medium text-white transition hover:bg-white/20">
                  <History className="h-3.5 w-3.5" />{ledgerOpen ? "收起明细" : "课时明细"}
                </button>
              </div>
              <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/15 pt-3 text-[11px] text-white/70">
                <span>预约锁定 1 课时</span><span>完课自动核销不重复扣</span><span>规则内取消秒退回</span>
              </div>
            </section>

            {ledgerOpen ? (
              <section className="overflow-hidden rounded-[24px] bg-white">
                <div className="flex items-center justify-between border-b border-[#EDF1F0] px-4 py-3.5">
                  <h2 className="text-sm font-bold">课时变动流水</h2>
                  {settings?.wechatId ? <button type="button" onClick={() => { copyText(settings.wechatId); toast.success("教练微信号已复制"); }} className="flex min-h-11 items-center gap-1 text-xs font-medium text-[#0F766E]"><Copy className="h-3 w-3" />联系充值</button> : null}
                </div>
                {data?.ledger.length ? (
                  <div className="divide-y divide-[#F0F3F2]">
                    {data.ledger.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#28332F]">{ledgerLabel(item.type)}</p>
                          <p className="mt-0.5 truncate text-xs text-[#7B8582]">{item.note || "课时变动"} · {formatTimestamp(item.createdAt)}</p>
                        </div>
                        <div className="text-right">
                          <p className={cn("font-num text-base font-bold", item.delta > 0 ? "text-[#0F766E]" : "text-[#26332F]")}>{item.delta > 0 ? `+${item.delta}` : item.delta}</p>
                          <p className="font-num text-[10px] text-[#96A09D]">余 {item.balanceAfter}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="py-8 text-center text-sm text-[#7B8582]">暂无课时流水</p>}
              </section>
            ) : null}

            <div className="grid grid-cols-2 rounded-2xl bg-[#E9EFEE] p-1 text-sm font-semibold">
              <button type="button" onClick={() => setScheduleFilter("upcoming")} className={cn("min-h-11 rounded-xl transition", scheduleFilter === "upcoming" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#6B7773]")}>待上课 · {upcoming.length}</button>
              <button type="button" onClick={() => setScheduleFilter("completed")} className={cn("min-h-11 rounded-xl transition", scheduleFilter === "completed" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#6B7773]")}>已完成 · {completed.length}</button>
            </div>

            {scheduleFilter === "upcoming" ? (
              upcoming.length ? <div className="space-y-3">{upcoming.map((b) => <BookingListCard key={b.id} booking={b} mode="upcoming" onOpen={() => openSlot({ ...b.slot, myBooking: b })} onIcs={() => handleIcs(b.slot)} />)}</div> : <EmptyState title="还没有待上的课程" hint="去「约课」挑选一个适合你的球场时段" action={<button type="button" onClick={() => setTab("book")} className={primaryBtn}>立即约课</button>} />
            ) : (
              completed.length ? <div className="space-y-3">{completed.map((b) => <BookingListCard key={b.id} booking={b} mode="completed" onOpen={() => b.summaryId ? (setSummaryId(b.summaryId), setSummaryOpen(true)) : toast.info("教练正在整理本次训练总结")} onIcs={() => handleIcs(b.slot)} />)}</div> : <EmptyState title="暂无已完成课程" hint="上完课后，教练完成的总结会自动出现在这里" />
            )}

            {cancelled.length ? (
              <div className="pt-1">
                <button type="button" onClick={() => setShowCancelled((v) => !v)} className="flex min-h-11 items-center gap-1 text-xs text-[#7B8582]"><XCircle className="h-3.5 w-3.5" />已取消记录（{cancelled.length}）<ChevronDown className={cn("h-3.5 w-3.5 transition", showCancelled && "rotate-180")} /></button>
                {showCancelled ? <div className="space-y-2">{cancelled.map((b) => <div key={b.id} className="flex items-center justify-between rounded-2xl bg-white/70 px-4 py-3 text-xs text-[#8B9491]"><span>{b.slot.date} {b.slot.startTime} · {b.slot.venueShortName}</span><span>已取消</span></div>)}</div> : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === "summaries" ? (
          <div className="fade-up">
            <p className="font-num text-xs font-semibold tracking-widest text-[#0F766E]">TRAINING LOG</p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.04em]">训练总结</h1>
            <p className="mt-1 text-sm text-[#6E7A76]">按时间倒序记录每次训练的技术重点与教练反馈</p>

            <div className="mt-5 space-y-3.5">
              {query.isLoading ? <SlotSkeleton /> : data?.summaries.length ? data.summaries.map((s) => (
                <button key={s.id} type="button" onClick={() => { setSummaryId(s.id); setSummaryOpen(true); }} className="w-full rounded-[24px] border border-[#E2EAE8] bg-white p-5 text-left transition hover:border-[#9FD1C5] active:scale-[0.99]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E]"><NotebookPen className="h-4 w-4" />{s.date} · {s.startTime}</div>
                    <span className="text-xs text-[#89938F]">{s.venueName}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {s.tags.slice(0, 5).map((tag) => <span key={tag} className="rounded-md bg-[#E6F4F1] px-2 py-0.5 text-xs font-medium text-[#0F766E]">{tag}</span>)}
                  </div>
                  <p className="mt-3 line-clamp-2 text-[15px] leading-relaxed text-[#303B38]">{s.comment}</p>
                  {s.nextFocus ? <p className="mt-3 border-t border-[#F0F3F2] pt-3 text-xs text-[#56655F]"><span className="font-semibold text-[#0F766E]">下次重点：</span>{s.nextFocus}</p> : null}
                  <div className="mt-3 flex items-center justify-between text-xs font-semibold text-[#0F766E]"><span>{s.photoCount ? `含 ${s.photoCount} 张动作照片` : "查看完整复盘"}</span><ChevronRight className="h-4 w-4" /></div>
                </button>
              )) : <EmptyState title="还没有训练总结" hint="完成第一堂课后，教练发布的点评与技术标签会同步到这里" />}
            </div>
          </div>
        ) : null}
      </main>

      <BottomDock
        active={tab}
        onChange={setTab}
        items={[
          { key: "book", label: "约课", icon: CalendarDays },
          { key: "schedule", label: "我的课表", icon: CalendarCheck2, badge: upcoming.length || undefined },
          { key: "summaries", label: "训练总结", icon: BookOpenCheck },
        ]}
      />

      <AppSheet
        open={slotSheetOpen}
        onOpenChange={setSlotSheetOpen}
        title={selectedSlot?.myBooking ? "我的预约详情" : selectedSlot?.isFull ? "时段已约满" : bookingDone ? "预约成功" : "确认预约"}
        description={selectedSlot ? `${selectedSlot.date} 周${weekdayText(selectedSlot.date, true)} · ${selectedSlot.startTime}-${selectedSlot.endTime}` : undefined}
      >
        {selectedSlot ? (
          bookingDone ? (
            <div className="text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#D5EFEF] text-[#0F766E]"><Check className="h-8 w-8" /></div>
              <h3 className="mt-4 text-xl font-bold">这节私教课已为你留好</h3>
              <p className="mt-1 text-sm text-[#6A7672]">剩余可用课时 {bookingDone.credits} 节 · 其他手机端也已同步</p>
              <div className="mt-5 rounded-2xl bg-white p-4 text-left text-sm shadow-sm">
                <p className="font-semibold">{studentConfirmText(selectedSlot)}</p>
                <p className="mt-1 text-xs text-[#75807D]">{selectedSlot.venueAddress || selectedSlot.venueName}</p>
              </div>
              <div className="mt-5 space-y-2.5">
                <button type="button" onClick={() => handleIcs(selectedSlot)} className={cn(primaryBtn, "w-full")}><CalendarPlus className="h-4 w-4" />添加到手机日历（课前 1h 提醒）</button>
                <button type="button" onClick={() => copyConfirm(selectedSlot)} className={cn(secondaryBtn, "w-full")}><Copy className="h-4 w-4" />复制微信确认文案</button>
                <button type="button" onClick={() => { setSlotSheetOpen(false); setTab("schedule"); }} className="min-h-11 w-full text-sm font-medium text-[#6B7773]">去「我的课表」查看</button>
              </div>
            </div>
          ) : selectedSlot.myBooking ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#EFF6FF] p-4 text-[#1E40AF]">
                <p className="flex items-center gap-2 text-sm font-bold"><CalendarCheck2 className="h-4 w-4" />已预约 · 待上课</p>
                <p className="font-num mt-2 text-2xl font-bold">{selectedSlot.startTime} - {selectedSlot.endTime}</p>
                <p className="mt-1 text-xs text-blue-800/70">时长 {durationMinutes(selectedSlot.startTime, selectedSlot.endTime)} 分钟</p>
              </div>
              <div className="rounded-2xl bg-white p-4 text-sm">
                <InfoLine label="上课球馆" value={selectedSlot.venueName} />
                <InfoLine label="课型" value={classTypeLabel(selectedSlot.classType)} />
                {selectedSlot.plan ? <InfoLine label="本节重点" value={selectedSlot.plan} /> : null}
                <InfoLine label="场地费" value={selectedSlot.includesVenueFee ? "课时费已含场地费" : "不含场地费（需自理）"} />
                {selectedSlot.myBooking.note ? <InfoLine label="本次练习" value={selectedSlot.myBooking.note} /> : null}
              </div>
              <div className="rounded-2xl bg-white p-4">
                <p className="text-xs font-semibold text-[#6D7975]">球馆地址</p>
                <p className="mt-1 flex items-start gap-1.5 text-sm text-[#26332F]"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />{selectedSlot.venueAddress || selectedSlot.venueName}</p>
                <button type="button" onClick={() => { copyText(selectedSlot.venueAddress || selectedSlot.venueName); toast.success("球馆地址已复制"); }} className="mt-2 flex min-h-11 items-center gap-1 text-xs font-semibold text-[#0F766E]"><Copy className="h-3 w-3" />复制地址</button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" onClick={() => handleIcs(selectedSlot)} className={secondaryBtn}><CalendarPlus className="h-4 w-4" />写入日历</button>
                <button type="button" onClick={() => copyConfirm(selectedSlot)} className={secondaryBtn}><Copy className="h-4 w-4" />复制确认文案</button>
              </div>
              {cancelWindowBlocked ? (
                <div data-testid="cancel-window-blocked" className="space-y-3 rounded-2xl border border-amber-200 bg-[#FFFBEB] p-4">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                    <div>
                      <p className="text-sm font-bold text-[#92400E]">距开课不足 {cancelHoursNow} 小时，不可自助取消</p>
                      <p className="mt-1 text-xs leading-relaxed text-[#785A1E]">如需请假或调整时间，请直接微信联系 {settings?.coachName || "教练"} 协调；是否退课由教练确认后操作。</p>
                    </div>
                  </div>
                  {settings?.wechatId ? <p className="rounded-xl bg-white/85 px-3 py-2 text-center text-sm font-bold text-amber-950">教练微信号：{settings.wechatId}</p> : null}
                  <div className="space-y-2">
                    {settings?.wechatId ? (
                      <button type="button" onClick={() => { copyText(settings.wechatId || ""); toast.success("教练微信号已复制"); }} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white text-xs font-semibold text-amber-900"><Copy className="h-3.5 w-3.5" />一键复制教练微信号</button>
                    ) : null}
                    <button type="button" onClick={async () => { const text = `${settings?.coachName || "教练"}你好，我是学员 ${student.name}，原预约 ${selectedSlot.date} ${selectedSlot.startTime}-${selectedSlot.endTime}（${selectedSlot.venueShortName}）想请假协调，麻烦帮我看下怎么调整，谢谢！`; const ok = await copyText(text); toast[ok ? "success" : "error"](ok ? "请假协调话术已复制，去微信粘贴发送即可" : "复制失败，请手动复制"); }} className="min-h-11 w-full rounded-xl bg-[#D97706] px-3 text-xs font-bold text-white">一键复制请假协调话术</button>
                  </div>
                  <button type="button" disabled className="min-h-12 w-full cursor-not-allowed rounded-2xl border border-[#F2D2CE] bg-white/60 text-sm font-semibold text-[#C2413A]/45">临近开课不可自助取消</button>
                </div>
              ) : (
                <button type="button" onClick={() => tryCancel(selectedSlot)} disabled={cancelMutation.isPending} className="min-h-12 w-full rounded-2xl border border-[#F2D2CE] bg-white text-sm font-semibold text-[#C2413A] transition hover:bg-red-50 disabled:opacity-50">
                  {cancelMutation.isPending ? "正在取消…" : "自助取消预约（自动退回 1 课时）"}
                </button>
              )}
            </div>
          ) : selectedSlot.isFull ? (
            <div>
              <div className="rounded-2xl bg-[#ECEFF1] p-5 text-center">
                <Clock3 className="mx-auto h-8 w-8 text-[#8A949A]" />
                <p className="mt-2 font-semibold text-[#4C575D]">该时段名额已满（{selectedSlot.capacity}/{selectedSlot.capacity}）</p>
                <p className="mt-1 text-xs text-[#7D878C]">为保护学员隐私，已满时段不展示其他学员信息</p>
              </div>
              {openSlots.filter((s) => s.id !== selectedSlot.id).length ? (
                <div className="mt-5">
                  <p className="mb-2.5 text-xs font-semibold text-[#6E7A76]">当天还有这些空位</p>
                  <div className="space-y-2">
                    {openSlots.filter((s) => s.id !== selectedSlot.id).slice(0, 3).map((alt) => (
                      <button key={alt.id} type="button" onClick={() => openSlot(alt)} className="flex min-h-12 w-full items-center justify-between rounded-xl border border-[#DCE8E4] bg-white px-3.5 text-sm"><span className="font-num font-semibold">{alt.startTime}-{alt.endTime}</span><span className="text-xs text-[#0F766E]">{alt.venueShortName} · 余位 {alt.remainingCount}/{alt.capacity} →</span></button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : !slotIsFuture(selectedSlot) ? (
            <p className="rounded-2xl bg-white p-6 text-center text-sm text-[#6E7A76]">该时段已结束，无法预约。请选择未来日期。</p>
          ) : (
            <div className="space-y-4">
              <div className="rounded-[24px] bg-white p-4 shadow-sm">
                <div className="flex items-baseline justify-between">
                  <p className="font-num text-3xl font-bold tracking-tight text-[#161D1B]">{selectedSlot.startTime}<span className="mx-2 text-[#A3AEA9]">-</span>{selectedSlot.endTime}</p>
                  <span className="rounded-lg bg-[#D5EFEF] px-2.5 py-1 text-xs font-bold text-[#0B5D56]">{classTypeLabel(selectedSlot.classType)}</span>
                </div>
                <div className="mt-4 space-y-2 border-t border-[#EEF2F1] pt-3 text-sm">
                  <InfoLine label="球馆" value={`${selectedSlot.venueName}（${selectedSlot.venueShortName}）`} />
                  {selectedSlot.plan ? <InfoLine label="本节重点" value={selectedSlot.plan} /> : null}
                  <InfoLine label="场地费" value={selectedSlot.includesVenueFee ? "包含场地费" : "不含场地费"} />
                  <InfoLine label="剩余名额" value={`${selectedSlot.remainingCount} / ${selectedSlot.capacity} 人`} />
                </div>
              </div>
              <div>
                <label htmlFor="booking-note" className="mb-2 block text-sm font-semibold text-[#27322F]">本次想练什么（选填）</label>
                <textarea id="booking-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} rows={3} placeholder="例如：想重点纠正后场高远球发力，或练习双打接发" className="w-full rounded-2xl border border-[#D7E2DF] bg-white p-3.5 text-sm outline-none focus:border-[#0F766E]" />
              </div>
              {student.credits < 1 ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left" data-testid="insufficient-credits-box">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />剩余课时不足（当前 {student.credits} 课时）</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-amber-800">本次预约需 1 课时。请联系{settings?.coachName ? ` ${settings.coachName} ` : "教练"}微信充值，到账后即可预约本时段。</p>
                  {settings?.wechatId ? <p className="font-num mt-2 rounded-xl bg-white/80 px-3 py-2 text-center text-sm font-bold tracking-wide text-amber-950">教练微信号：{settings.wechatId}</p> : null}
                  <button
                    type="button"
                    onClick={async () => {
                      const text = settings?.wechatId || `${settings?.coachName || "教练"}，我是学员 ${student.name}（口令 ${student.passcode}），需要充值课时`;
                      const ok = await copyText(text);
                      if (ok) toast.success(settings?.wechatId ? "教练微信号已复制，去微信粘贴联系充值即可" : "充值联系信息已复制", { duration: 4000 });
                      else toast.error("复制失败，请手动记录上方信息");
                    }}
                    className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-amber-700 active:scale-[0.99]"
                  >
                    <MessageCircle className="h-4 w-4" />{settings?.wechatId ? "一键复制教练微信号去充值" : "一键复制充值联系信息"}
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#EEF7F4] px-4 py-3 text-xs leading-relaxed text-[#3E5B53]">
                  当前剩余 <strong className="font-num text-sm text-[#0F766E]">{student.credits}</strong> 课时，预约成功将锁定 1 课时。开课前 {settings?.cancelHours ?? 6} 小时以上取消自动退回。
                </div>
              )}
              <button
                type="button"
                disabled={bookMutation.isPending || student.credits < 1}
                onClick={() => { if (student.credits < 1 || bookMutation.isPending) return; bookMutation.mutate({ token, slotId: selectedSlot.id, note: note.trim() }); }}
                className={cn(primaryBtn, "w-full")}
              >
                {bookMutation.isPending ? "正在锁定时段与课时…" : student.credits < 1 ? "课时不足，暂不可预约" : "确认预约（锁定 1 课时）"}
              </button>
            </div>
          )
        ) : null}
      </AppSheet>

      <AppSheet open={accountOpen} onOpenChange={setAccountOpen} title="我的档案与账号" description={`专属口令 ${student.passcode} · 手机尾号 ${student.phoneLast4}`}>
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl bg-[#EAF5F2] px-4 py-3.5">
            <div><p className="text-xs text-[#527068]">我的专属口令</p><p className="font-num text-2xl font-bold tracking-widest text-[#0F766E]">{student.passcode}</p></div>
            <button type="button" onClick={() => { copyText(coachShareUrl(settings?.coachCode)); toast.success("教练约课主页链接已复制（不含个人口令，可放心分享）"); }} className={secondaryBtn}><Copy className="h-3.5 w-3.5" />复制约课链接</button>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold" htmlFor="profile-name">昵称</label>
            <input id="profile-name" value={profileName} onChange={(e) => setProfileName(e.target.value)} className="h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-sm outline-none focus:border-[#0F766E]" />
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-semibold">惯用手</span>
            <div className="flex flex-wrap gap-2">{HANDEDNESS.map((h) => <button key={h} type="button" onClick={() => setProfileHand(h)} className={cn("min-h-11 rounded-xl border px-3 text-xs", profileHand === h ? "border-[#0F766E] bg-[#E6F4F1] font-semibold text-[#0F766E]" : "border-[#E0E8E6] bg-white text-[#68746F]")}>{h}</button>)}</div>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold" htmlFor="profile-goal">训练目标</label>
            <input id="profile-goal" value={profileGoal} onChange={(e) => setProfileGoal(e.target.value)} className="h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-sm outline-none focus:border-[#0F766E]" />
          </div>
          <button type="button" disabled={updateProfile.isPending} onClick={() => updateProfile.mutate({ token, name: profileName.trim(), goal: profileGoal.trim(), handedness: profileHand })} className={cn(primaryBtn, "w-full")}>保存资料</button>
          <div className="grid grid-cols-2 gap-2.5 border-t border-[#E5ECEA] pt-4">
            <button type="button" onClick={onSwitchAccount} className={secondaryBtn}>切换学员账号</button>
            <button type="button" onClick={onSwitchToCoach} className={secondaryBtn}>我是教练入口</button>
          </div>
        </div>
      </AppSheet>

      <SummaryDetail summaryId={summaryId} token={token} open={summaryOpen} onOpenChange={setSummaryOpen} />
    </div>
  );
}

function slotIsFuture(slot: SlotView) {
  return new Date(`${slot.date}T${slot.endTime}:00+08:00`).getTime() > Date.now() - 15 * 60 * 1000;
}

function ledgerLabel(type: string) {
  if (type === "recharge") return "课时充值";
  if (type === "refund") return "取消退回";
  if (type === "adjust") return "教练课时调整";
  return "预约/完课扣课时";
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return <div className="flex items-start justify-between gap-4"><span className="shrink-0 text-xs text-[#7B8682]">{label}</span><span className="text-right text-sm font-medium text-[#26322F]">{value}</span></div>;
}

function StudentSlotCard({ slot, onClick }: { slot: SlotView; onClick: () => void }) {
  const mine = Boolean(slot.myBooking);
  const past = !slotIsFuture(slot);
  const full = slot.isFull && !mine;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-4 rounded-[22px] border p-4 text-left transition active:scale-[0.99]",
        mine ? "border-[#2563EB]/30 bg-[#EFF6FF] shadow-[0_4px_20px_rgba(37,99,235,0.06)]" : full ? "border-[#E3E7E9] bg-[#EFF1F2]" : past ? "border-[#E8ECEB] bg-white" : "border-[#DCE8E4] bg-white shadow-[0_2px_12px_rgba(20,60,50,0.03)] hover:border-[#93CFC1]",
      )}
    >
      <div className="w-[70px] shrink-0 border-r border-current/10 pr-3">
        <p className={cn("font-num text-xl font-bold leading-tight", mine ? "text-[#1D4ED8]" : full ? "text-[#8A949A]" : "text-[#161D1B]")}>{slot.startTime}</p>
        <p className="font-num mt-1 text-xs text-[#7A8581]">{slot.endTime} 止</p>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", mine ? "bg-blue-100 text-blue-800" : "bg-[#F1F5F4] text-[#3C4A46]")}>{slot.venueShortName}</span>
          <span className="text-xs font-medium text-[#586661]">{classTypeLabel(slot.classType)}</span>
        </div>
        <p className="mt-1.5 truncate text-xs text-[#7B8682]">
          {mine && slot.myBooking?.note ? `练习：${slot.myBooking.note}` : slot.includesVenueFee ? "含场地费 · " : ""}
          {mine ? "" : full ? `已约满 ${slot.capacity}/${slot.capacity}` : !past ? `余位 ${slot.remainingCount}/${slot.capacity}` : "已结束"}
        </p>
        {slot.plan ? <p className="mt-1 line-clamp-1 text-xs font-semibold text-[#0F766E]">重点：{slot.plan}</p> : null}
      </div>
      <span className={cn(
        "flex min-h-11 shrink-0 items-center rounded-xl px-3 text-xs font-bold",
        mine ? "bg-[#2563EB] text-white" : full ? "bg-[#E1E5E7] text-[#7E888D]" : past ? "bg-[#F0F3F2] text-[#8D9693]" : "bg-[#10B981]/14 text-[#0B7A63]",
      )}>
        {mine ? "查看" : full ? "已满" : past ? "已过" : "预约"}
      </span>
    </button>
  );
}

function BookingListCard({ booking, mode, onOpen, onIcs }: { booking: BookingRow; mode: "upcoming" | "completed"; onOpen: () => void; onIcs: () => void }) {
  const d = parseDate(booking.slot.date);
  return (
    <div className="rounded-[24px] border border-[#E2EAE8] bg-white p-4">
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-4 text-left">
        <div className={cn("flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl", mode === "upcoming" ? "bg-[#E6F4F1] text-[#0F766E]" : "bg-[#F1F4F3] text-[#55625E]")}>
          <span className="font-num text-xl font-bold leading-none">{d.getDate()}</span>
          <span className="mt-1 text-[10px]">{d.getMonth() + 1}月</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="font-num text-base font-bold text-[#1D2724]">{booking.slot.startTime}-{booking.slot.endTime}</p>
            <span className={cn("rounded-md px-2 py-0.5 text-[10px] font-semibold", mode === "upcoming" ? "bg-blue-50 text-blue-700" : "bg-[#EDF2F0] text-[#66736E]")}>{mode === "upcoming" ? "待上课" : "已完成"}</span>
          </div>
          <p className="mt-1 text-xs text-[#6E7B76]">{weekdayText(booking.slot.date)} · {booking.slot.venueName} · {classTypeLabel(booking.slot.classType)}</p>
          {booking.slot.plan ? <p className="mt-1 line-clamp-1 text-xs font-semibold text-[#0F766E]">本节重点：{booking.slot.plan}</p> : null}
          {booking.note ? <p className="mt-1.5 truncate text-xs text-[#8A9490]">备注：{booking.note}</p> : null}
        </div>
      </button>
      <div className="mt-3 flex justify-end gap-2 border-t border-[#F0F3F2] pt-2.5">
        {mode === "upcoming" ? (
          <>
            <button type="button" onClick={onIcs} className="flex min-h-11 items-center gap-1 rounded-xl px-3 text-xs font-medium text-[#4E5E58] hover:bg-[#F2F7F5]"><CalendarPlus className="h-3.5 w-3.5" />日历提醒</button>
            <button type="button" onClick={onOpen} className="min-h-11 rounded-xl bg-[#EDF7F4] px-3 text-xs font-semibold text-[#0F766E]">详情 / 取消</button>
          </>
        ) : (
          <button type="button" onClick={onOpen} className="min-h-11 rounded-xl bg-[#EDF7F4] px-3 text-xs font-semibold text-[#0F766E]">{booking.summaryId ? "查看训练总结" : "总结整理中"}</button>
        )}
      </div>
    </div>
  );
}

function SlotSkeleton() {
  return <div className="space-y-3">{[1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-[22px] bg-white/80" />)}</div>;
}
