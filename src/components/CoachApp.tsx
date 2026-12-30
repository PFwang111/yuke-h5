import { useEffect, useMemo, useState } from "react";
import { CalendarRange, ClipboardPenLine, LogOut, Settings2, UsersRound } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { AppMark, BottomDock } from "./AppPrimitives";
import { CoachBoard } from "./coach/CoachBoard";
import { CoachStudents } from "./coach/CoachStudents";
import { CoachSummaryTab } from "./coach/CoachSummaryTab";
import { CoachSettings } from "./coach/CoachSettings";

export function CoachApp({ token, onLogout }: { token: string; onLogout: () => void }) {
  const [tab, setTab] = useState<"board" | "students" | "summary" | "settings">("board");
  const [targetBookingId, setTargetBookingId] = useState<number | null>(null);
  const query = trpc.coach.bootstrap.useQuery(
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
      onLogout();
    }
  }, [query.error, onLogout]);
  const data = query.data;

  const summaryBadge = useMemo(() => {
    if (!data) return 0;
    const flat = data.slots.flatMap((s) => (s.bookings || []).map((b) => ({ b, s })));
    const summarySet = new Set(data.summaries.map((s) => s.bookingId));
    const need = flat.filter(({ b }) => b.status === "completed" && !summarySet.has(b.id)).length;
    const due = flat.filter(({ b, s }) => b.status === "booked" && new Date(`${s.date}T${s.endTime}:00+08:00`).getTime() < Date.now()).length;
    return need + due;
  }, [data]);

  return (
    <div className="min-h-dvh bg-[#F5F7F8]">
      <header className="sticky top-0 z-30 border-b border-[#E2EBE8] bg-[#F8FAFC]/92 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
          <div className="flex items-center gap-3">
            <AppMark size={40} />
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-[#18231F]">教练工作台</p>
                <span className="rounded-md bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-semibold text-white">管理端</span>
              </div>
              <p className="text-xs text-[#6F7B77]">{data?.settings.coachName || "羽毛球私教"}{data?.settings.coachCode ? <span className="font-num">（#{data.settings.coachCode}）</span> : null} · <span className="inline-flex items-center gap-1"><i className="inline-block h-1.5 w-1.5 rounded-full bg-[#10B981]" />云端已连接</span></p>
            </div>
          </div>
          <button type="button" onClick={onLogout} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-[#E0E8E6] bg-white px-3 text-xs font-semibold text-[#56645F] active:scale-95"><LogOut className="h-3.5 w-3.5" />退出</button>
        </div>
      </header>

      <main className="app-bottom-space mx-auto max-w-6xl px-4 pt-4 sm:px-6">
        {query.isLoading || !data ? (
          <div className="space-y-3 pt-2">{[1, 2, 3, 4].map((i) => <div key={i} className="h-28 animate-pulse rounded-[24px] bg-white" />)}</div>
        ) : (
          <>
            {tab === "board" ? <CoachBoard token={token} data={data} onGoSummary={(id) => { setTargetBookingId(id); setTab("summary"); }} onOpenTemplateSettings={() => setTab("settings")} /> : null}
            {tab === "students" ? <CoachStudents token={token} data={data} /> : null}
            {tab === "summary" ? <CoachSummaryTab token={token} data={data} initialBookingId={targetBookingId} onConsumeInitial={() => setTargetBookingId(null)} /> : null}
            {tab === "settings" ? <CoachSettings token={token} settings={data.settings} demoCounts={data.demoCounts} onLogout={onLogout} /> : null}
          </>
        )}
      </main>

      <BottomDock
        active={tab}
        onChange={setTab}
        items={[
          { key: "board", label: "排课看板", icon: CalendarRange },
          { key: "students", label: "学员课时", icon: UsersRound },
          { key: "summary", label: "写总结", icon: ClipboardPenLine, badge: summaryBadge || undefined },
          { key: "settings", label: "分享设置", icon: Settings2 },
        ]}
      />
    </div>
  );
}
