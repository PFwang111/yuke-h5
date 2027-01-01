import { useEffect, useState } from "react";
import { ChevronRight, Copy, CreditCard, KeyRound, Pencil, Plus, Search, Trash2, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { HANDEDNESS, LEVELS, type CoachBootstrap, type StudentProfile } from "@contracts/app";
import { AppSheet, EmptyState, primaryBtn, secondaryBtn } from "@/components/AppPrimitives";
import { coachShareUrl, formatTimestamp, studentInviteMessage, studentInviteUrl } from "@/lib/appUtils";
import { useCopyWithFallback } from "@/lib/useCopyWithFallback";
import { SummaryDetail } from "@/components/SummaryDetail";
import { cn } from "@/lib/utils";

type StudentItem = CoachBootstrap["students"][number];

export function CoachStudents({ token, data }: { token: string; data: CoachBootstrap }) {
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<string>("全部");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [formTarget, setFormTarget] = useState<{ student: StudentProfile | null } | null>(null);
  const [summaryId, setSummaryId] = useState<number | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const filtered = data.students.filter((s) => {
    const q = search.trim();
    const matchSearch = !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.passcode.includes(q) || (s.phoneLast4 || "").includes(q);
    return matchSearch && (levelFilter === "全部" || s.level === levelFilter);
  });
  const totalCredits = data.students.reduce((sum, s) => sum + s.credits, 0);
  const currentStudent = data.students.find((s) => s.id === detailId) || null;

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="font-num text-xs font-semibold tracking-widest text-[#0F766E]">STUDENTS & CREDITS</p>
          <h1 className="mt-1 text-2xl font-bold tracking-[-0.04em]">学员与课时</h1>
          <p className="mt-1 text-xs text-[#6F7B77]">共 {data.students.length} 名学员 · 剩余课时合计 {totalCredits} 节</p>
        </div>
        <button type="button" onClick={() => setFormTarget({ student: null })} className={cn(primaryBtn, "min-h-11 px-4 text-xs sm:text-sm")}><UserRoundPlus className="h-4 w-4" />新建学员</button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#84908B]" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索学员姓名、手机尾号或口令" className="h-12 w-full rounded-2xl border border-[#DEE8E5] bg-white pl-11 pr-4 text-sm outline-none focus:border-[#0F766E]" />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {["全部", ...LEVELS].map((l) => <button key={l} type="button" onClick={() => setLevelFilter(l)} className={cn("min-h-11 shrink-0 rounded-xl px-3.5 text-xs font-semibold transition", levelFilter === l ? "bg-[#0F766E] text-white" : "bg-white text-[#687570]")}>{l}</button>)}
      </div>

      {filtered.length ? (
        <div className="divide-y divide-[#EDF1F0] overflow-hidden rounded-[26px] bg-white">
          {filtered.map((s) => (
            <button key={s.id} type="button" onClick={() => setDetailId(s.id)} className="flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-[#F8FBFA] active:bg-[#F1F7F5]">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#1E2B28]">{s.name}</span>
                  <span className="rounded-md bg-[#EEF4F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#52655E]">{s.level}</span>
                  {s.isDemo ? <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">演示</span> : null}
                </div>
                <p className="mt-1 truncate text-xs text-[#7A8681]">{s.handedness} · 尾号 {s.phoneLast4}{s.goal ? ` · ${s.goal}` : ""}</p>
                <p className="mt-1 text-[11px] text-[#95A09C]">最近上课：{s.lastLessonAt || "暂无记录"} · 未来 {s.activeFutureCount} 节</p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn("font-num text-2xl font-bold leading-none", s.credits > 0 ? "text-[#0F766E]" : "text-[#B45309]")}>{s.credits}</p>
                <p className="mt-1 text-[10px] text-[#88938F]">剩余课时</p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#B3BCB8]" />
            </button>
          ))}
        </div>
      ) : <EmptyState title="没有找到匹配学员" hint="换个关键词，或直接新建一位学员档案" />}

      {currentStudent ? (
        <StudentDetailSheet
          token={token}
          student={currentStudent}
          coachCode={data.settings.coachCode}
          coachName={data.settings.coachName}
          onClose={() => setDetailId(null)}
          onEdit={() => { const target = currentStudent; setDetailId(null); setFormTarget({ student: target }); }}
          onOpenSummary={(id) => { setSummaryId(id); setSummaryOpen(true); }}
        />
      ) : null}

      {formTarget ? <StudentFormSheet token={token} initial={formTarget.student} coachCode={data.settings.coachCode} coachName={data.settings.coachName} onClose={() => setFormTarget(null)} /> : null}
      <SummaryDetail summaryId={summaryId} token={token} open={summaryOpen} onOpenChange={setSummaryOpen} />
    </div>
  );
}

function StudentDetailSheet({ token, student, coachCode, coachName, onClose, onEdit, onOpenSummary }: { token: string; student: StudentItem; coachCode: string; coachName: string; onClose: () => void; onEdit: () => void; onOpenSummary: (id: number) => void }) {
  const utils = trpc.useUtils();
  const [delta, setDelta] = useState(10);
  const [note, setNote] = useState("微信转账充值");
  const [subTab, setSubTab] = useState<"ledger" | "summaries">("summaries");
  const [confirmReset, setConfirmReset] = useState(false);
  const [newPass, setNewPass] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const detailQuery = trpc.coach.studentDetail.useQuery({ token, studentId: student.id }, { refetchInterval: 15_000 });
  const adjust = trpc.coach.adjustCredits.useMutation({
    onSuccess: (res) => { toast.success(`课时已更新，当前剩余 ${res.credits} 节`); utils.coach.bootstrap.invalidate(); detailQuery.refetch(); setNote(""); },
    onError: (e) => toast.error(e.message),
  });
  const resetPass = trpc.coach.resetStudentPasscode.useMutation({
    onSuccess: (res) => { setNewPass(res.passcode); setConfirmReset(false); utils.coach.bootstrap.invalidate(); toast.success("已生成新口令，旧口令失效"); },
    onError: (e) => toast.error(e.message),
  });
  const deleteStudent = trpc.coach.deleteStudent.useMutation({
    onSuccess: () => { toast.success("学员及其档案已删除"); utils.coach.bootstrap.invalidate(); onClose(); },
    onError: (e) => toast.error(e.message),
  });

  const code = newPass || student.passcode;
  const { copyWithFeedback, copyFallbackSheet } = useCopyWithFallback();

  return (
    <>
    <AppSheet open onOpenChange={(v) => { if (!v) onClose(); }} title={`${student.name} · 学员档案`} description={`${student.level} · ${student.handedness} · 手机号尾号 ${student.phoneLast4}`} wide>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-2xl bg-[#E7F5F0] px-4 py-3">
          <div><p className="text-[11px] text-[#517068]">专属口令</p><p className="font-num text-xl font-bold tracking-widest text-[#0F766E]">{code}</p></div>
          <button type="button" data-testid="detail-copy-invite-link" onClick={() => { void copyWithFeedback(studentInviteUrl(coachCode, code), `已复制 ${student.name} 的专属邀请链接`); }} className={cn(secondaryBtn, "min-h-11 px-3 text-xs")}><Copy className="h-3.5 w-3.5" />复制专属链接</button>
        </div>

        <div className="space-y-1">
          <button type="button" data-testid="detail-copy-invite-msg" onClick={() => { void copyWithFeedback(studentInviteMessage({ studentName: student.name, coachName, coachCode, passcode: code }), "邀请文案已复制（含一键加入链接），去微信粘贴发送"); }} className={cn(primaryBtn, "w-full !min-h-11 text-xs")}><Copy className="h-3.5 w-3.5" />一键复制邀请文案（微信直接发给学员）</button>
          <p className="text-center text-[11px] text-[#7A8681]">专属链接带口令，学员点开一键加入；请只发给本人</p>
        </div>
        <button type="button" onClick={() => { void copyWithFeedback(coachShareUrl(coachCode), "公开主页链接已复制（不含口令，可放心转发）"); }} className="flex min-h-11 w-full items-center justify-center text-xs font-medium text-[#6B7873]">仅复制公开主页链接（不含口令）</button>

        <div className="grid grid-cols-3 divide-x divide-white rounded-2xl bg-white p-4 text-center shadow-sm">
          <div><p className="font-num text-2xl font-bold text-[#0F766E]">{student.credits}</p><p className="text-[11px] text-[#7B8783]">剩余课时</p></div>
          <div><p className="font-num text-2xl font-bold text-[#1F2D29]">{student.activeFutureCount}</p><p className="text-[11px] text-[#7B8783]">未来预约</p></div>
          <div><p className="font-num text-2xl font-bold text-[#1F2D29]">{detailQuery.data?.summaries.length ?? 0}</p><p className="text-[11px] text-[#7B8783]">训练总结</p></div>
        </div>

        <section className="rounded-[24px] bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold"><CreditCard className="h-4 w-4 text-[#0F766E]" />一键充 / 扣课时</h3>
            <button type="button" onClick={onEdit} className="flex min-h-11 items-center gap-1 text-xs font-semibold text-[#0F766E]"><Pencil className="h-3.5 w-3.5" />编辑资料</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {[{ d: 10, n: "微信转账充值" }, { d: 5, n: "充值 5 节小课包" }, { d: 1, n: "单次充值 1 课时" }, { d: -1, n: "手动核减 1 课时" }].map((item) => (
              <button key={item.d} type="button" onClick={() => { setDelta(item.d); setNote(item.n); }} className={cn("font-num min-h-11 rounded-xl border px-3 text-xs font-bold", delta === item.d ? "border-[#0F766E] bg-[#E6F4F1] text-[#0F766E]" : "border-[#E0E8E6] text-[#5C6B66]")}>{item.d > 0 ? `+${item.d}` : item.d}</button>
            ))}
            <input type="number" value={delta} onChange={(e) => setDelta(Number(e.target.value))} aria-label="自定义调整数量" className="font-num h-10 w-20 rounded-xl border border-[#D7E2DF] px-2 text-center text-xs font-bold" />
          </div>
          <div className="mt-2.5 flex gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="备注（必填），例如：微信转账 2000 元" className="h-11 min-w-0 flex-1 rounded-xl border border-[#D7E2DF] px-3 text-xs outline-none focus:border-[#0F766E]" />
            <button type="button" disabled={adjust.isPending || !delta || !note.trim()} onClick={() => adjust.mutate({ token, studentId: student.id, delta, note: note.trim() })} className={cn(primaryBtn, "min-h-11 px-4 text-xs")}>确认入账</button>
          </div>
        </section>

        {student.goal ? <p className="rounded-2xl bg-white px-4 py-3 text-xs text-[#586963]"><strong className="text-[#263A34]">训练目标：</strong>{student.goal}</p> : null}

        <div className="grid grid-cols-2 rounded-xl bg-[#E8EFED] p-1 text-xs font-semibold">
          <button type="button" onClick={() => setSubTab("summaries")} className={cn("min-h-11 rounded-lg", subTab === "summaries" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#6B7873]")}>历史训练总结</button>
          <button type="button" onClick={() => setSubTab("ledger")} className={cn("min-h-11 rounded-lg", subTab === "ledger" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#6B7873]")}>课时流水</button>
        </div>

        {subTab === "summaries" ? (
          <div className="space-y-2.5">
            {detailQuery.data?.summaries.length ? detailQuery.data.summaries.map((s) => (
              <button key={s.id} type="button" onClick={() => onOpenSummary(s.id)} className="w-full rounded-2xl bg-white p-4 text-left">
                <div className="flex items-center justify-between text-xs"><span className="font-semibold text-[#0F766E]">{s.date} {s.startTime}</span><ChevronRight className="h-4 w-4 text-[#A1ABA7]" /></div>
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#4D5C56]">{s.comment}</p>
              </button>
            )) : <p className="rounded-2xl bg-white py-8 text-center text-xs text-[#89948F]">暂无历史总结，课前回顾时可先查看下方课时流水</p>}
          </div>
        ) : (
          <div className="divide-y divide-[#EEF2F1] overflow-hidden rounded-2xl bg-white">
            {detailQuery.data?.ledger.length ? detailQuery.data.ledger.map((l) => (
              <div key={l.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div><p className="font-medium text-[#34433E]">{l.note}</p><p className="mt-0.5 text-[10px] text-[#8E9894]">{formatTimestamp(l.createdAt)} · 余额 {l.balanceAfter}</p></div>
                <span className={cn("font-num text-sm font-bold", l.delta > 0 ? "text-[#0F766E]" : "text-[#3C4945]")}>{l.delta > 0 ? `+${l.delta}` : l.delta}</span>
              </div>
            )) : <p className="py-8 text-center text-xs text-[#89948F]">暂无流水</p>}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3EBE8] pt-3 text-xs">
          {confirmReset ? (
            <button type="button" onClick={() => resetPass.mutate({ token, studentId: student.id })} className="min-h-11 font-semibold text-amber-700">确认重置（旧口令立即失效）</button>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)} className="flex min-h-11 items-center gap-1 text-[#6B7873]"><KeyRound className="h-3.5 w-3.5" />重置专属口令</button>
          )}
          {confirmDelete ? (
            <button type="button" onClick={() => deleteStudent.mutate({ token, studentId: student.id })} className="min-h-11 font-semibold text-red-600">再次点击确认删除全部记录</button>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="flex min-h-11 items-center gap-1 text-[#9B6A66]"><Trash2 className="h-3.5 w-3.5" />删除学员</button>
          )}
        </div>
      </div>
    </AppSheet>
    {copyFallbackSheet}
    </>
  );
}

function StudentFormSheet({ token, initial, coachCode, coachName, onClose }: { token: string; initial: StudentProfile | null; coachCode: string; coachName: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [name, setName] = useState(initial?.name || "");
  const [phoneLast4, setPhoneLast4] = useState(initial?.phoneLast4 || "");
  const [level, setLevel] = useState<(typeof LEVELS)[number]>((initial?.level as (typeof LEVELS)[number]) || "入门");
  const [handedness, setHandedness] = useState<(typeof HANDEDNESS)[number]>(HANDEDNESS.includes(initial?.handedness as (typeof HANDEDNESS)[number]) ? initial!.handedness as (typeof HANDEDNESS)[number] : "右手持拍");
  const [goal, setGoal] = useState(initial?.goal || "");
  const [initialCredits, setInitialCredits] = useState(initial ? 0 : 10);
  const [created, setCreated] = useState<StudentProfile | null>(null);
  const { copyWithFeedback, copyFallbackSheet } = useCopyWithFallback();

  useEffect(() => { setName(initial?.name || ""); }, [initial]);

  const save = trpc.coach.saveStudent.useMutation({
    onSuccess: (res) => {
      utils.coach.bootstrap.invalidate();
      if (res.created) setCreated(res.student);
      else { toast.success("学员资料已更新"); onClose(); }
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <>
    <AppSheet open onOpenChange={(v) => { if (!v) onClose(); }} title={initial ? "编辑学员资料" : "新建学员档案"} description={initial ? "口令保持不变，如需更换可在档案页重置" : "保存后自动生成唯一 4 位专属口令与一键加入链接"}>
      {created ? (
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#D5EFEF] text-[#0F766E]"><Plus className="h-7 w-7" /></div>
          <h3 className="mt-4 text-lg font-bold">{created.name} 已建档成功</h3>
          <p className="mt-1 text-xs text-[#6E7B76]">专属口令 · 换设备也可凭口令进入</p>
          <p className="font-num mt-2 text-5xl font-bold tracking-[0.2em] text-[#0F766E]">{created.passcode}</p>
          <div className="mt-4 space-y-2.5">
            <div>
              <button type="button" data-testid="copy-invite-link" onClick={() => { void copyWithFeedback(studentInviteUrl(coachCode, created.passcode), "专属邀请链接已复制，直接粘贴到微信发给学员即可"); }} className={cn(primaryBtn, "w-full")}><Copy className="h-4 w-4" />复制专属邀请链接</button>
              <p className="mt-1.5 text-[11px] text-[#6E7B76]">链接已带专属口令，学员点开点一下即可加入你的课表</p>
            </div>
            <button type="button" data-testid="copy-invite-msg" onClick={() => { void copyWithFeedback(studentInviteMessage({ studentName: created.name, coachName, coachCode, passcode: created.passcode }), "邀请文案已复制（含链接与口令说明）"); }} className={cn(secondaryBtn, "w-full text-xs")}>复制邀请文案（含口令和说明）</button>
            <button type="button" onClick={() => { void copyWithFeedback(coachShareUrl(coachCode), "公开主页链接已复制（不含口令）"); }} className="min-h-11 w-full text-xs font-medium text-[#6E7B76]">仅复制公开主页链接（不含口令）</button>
            <button type="button" onClick={onClose} className={cn(secondaryBtn, "w-full")}>完成</button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold">学员姓名</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="真实姓名或昵称" className="h-12 w-full rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm" /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold">手机号后 4 位</span><input value={phoneLast4} onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="4 位数字" className="font-num h-12 w-full rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm" /></label>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold">球龄水平</span>
            <div className="grid grid-cols-4 gap-2">{LEVELS.map((l) => <button key={l} type="button" onClick={() => setLevel(l)} className={cn("min-h-11 rounded-xl border text-xs font-medium", level === l ? "border-[#0F766E] bg-[#E6F4F1] text-[#0F766E]" : "border-[#E0E8E6] bg-white text-[#64716D]")}>{l}</button>)}</div>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold">惯用手</span>
            <div className="flex flex-wrap gap-2">{HANDEDNESS.map((h) => <button key={h} type="button" onClick={() => setHandedness(h)} className={cn("min-h-11 rounded-xl border px-3 text-xs", handedness === h ? "border-[#0F766E] bg-[#E6F4F1] font-semibold text-[#0F766E]" : "border-[#E0E8E6] bg-white text-[#64716D]")}>{h}</button>)}</div>
          </div>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold">训练目标</span><input value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={120} placeholder="例如：提高反手过渡、备战业余比赛" className="h-12 w-full rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm" /></label>
          {!initial ? <label className="block"><span className="mb-1.5 block text-xs font-semibold">初始课时（自动写入充值流水）</span><input type="number" min={0} max={500} value={initialCredits} onChange={(e) => setInitialCredits(Math.max(0, Number(e.target.value)))} className="font-num h-12 w-full rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm" /></label> : null}
          <button type="button" disabled={save.isPending} onClick={() => {
            if (!name.trim()) return toast.error("请填写学员姓名");
            if (!/^\d{4}$/.test(phoneLast4)) return toast.error("手机号后 4 位需为 4 位数字");
            save.mutate({ token, id: initial?.id, name: name.trim(), phoneLast4, level, handedness, goal: goal.trim(), initialCredits: initial ? 0 : initialCredits });
          }} className={cn(primaryBtn, "w-full")}>{save.isPending ? "保存中…" : initial ? "保存修改" : "创建档案并生成口令"}</button>
        </div>
      )}
    </AppSheet>
    {copyFallbackSheet}
    </>
  );
}
