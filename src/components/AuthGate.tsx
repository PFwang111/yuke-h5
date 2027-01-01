import { useEffect, useRef, useState } from "react";
import { ArrowRight, CalendarCheck2, Check, ChevronLeft, ClipboardList, Eye, EyeOff, LockKeyhole, ShieldCheck, Sparkles, UserRound, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { HANDEDNESS, LEVELS, type StudentProfile } from "@contracts/app";
import { AppMark, AppSheet, primaryBtn, secondaryBtn } from "./AppPrimitives";
import { cn } from "@/lib/utils";
import { useCopyWithFallback } from "@/lib/useCopyWithFallback";

function PasscodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  return (
    <div className="flex items-center justify-between gap-2.5" onPaste={(e) => {
      e.preventDefault();
      const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4);
      if (pasted) {
        onChange(pasted);
        setTimeout(() => refs.current[Math.min(3, pasted.length - 1)]?.focus(), 0);
      }
    }}>
      {[0, 1, 2, 3].map((i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={value[i] || ""}
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label={`第 ${i + 1} 位口令`}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "");
            if (digits.length === 0) {
              onChange(value.slice(0, i) + value.slice(i + 1));
              if (i > 0) refs.current[i - 1]?.focus();
              return;
            }
            if (digits.length > 1) {
              const chunk = digits.slice(0, 4);
              const merged = i === 0 ? chunk : (value.slice(0, i) + chunk).slice(0, 4);
              onChange(merged);
              const focusIdx = i === 0 ? Math.min(3, chunk.length) : Math.min(3, i + chunk.length);
              refs.current[focusIdx]?.focus();
              return;
            }
            const merged = (value.slice(0, i) + digits + value.slice(i + 1)).slice(0, 4);
            onChange(merged);
            refs.current[Math.min(3, i + 1)]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !value[i] && i > 0) refs.current[i - 1]?.focus();
            if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            if (e.key === "ArrowRight" && i < 3) refs.current[i + 1]?.focus();
          }}
          className="font-num h-16 w-full max-w-[72px] rounded-2xl border border-[#D7E2DF] bg-white text-center text-2xl font-bold text-[#123C37] shadow-[0_1px_2px_rgba(15,118,110,0.04)] transition focus:border-[#0F766E] focus:outline-none focus:ring-4 focus:ring-[#0F766E]/10"
        />
      ))}
    </div>
  );
}

type EntryRole = "choose" | "student" | "coach";

export function AuthGate({
  initialCoachCode,
  initialPasscode,
  hasSavedSession = false,
  onStudentAuth,
  onCoachAuth,
  openCoachInitially = false,
  initialStudentIntent = false,
}: {
  initialCoachCode?: string | null;
  initialPasscode?: string | null;
  hasSavedSession?: boolean;
  initialStudentIntent?: boolean;
  onStudentAuth: (data: { token: string; student: StudentProfile }) => void;
  onCoachAuth: (token: string) => void;
  openCoachInitially?: boolean;
}) {
  const validInitialPass = initialPasscode && /^\d{4}$/.test(initialPasscode) ? initialPasscode : "";
  const isInviteFlow = Boolean(validInitialPass);
  const { copyWithFeedback, copyFallbackSheet } = useCopyWithFallback();
  const [role, setRole] = useState<EntryRole>(openCoachInitially && !isInviteFlow ? "coach" : (initialStudentIntent || isInviteFlow) ? "student" : "choose");
  const [activeCode, setActiveCode] = useState<string | null>(initialCoachCode || null);
  const [manualCode, setManualCode] = useState("");
  const [coachManualError, setCoachManualError] = useState("");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [code, setCode] = useState(validInitialPass);
  const [coachMode, setCoachMode] = useState<"login" | "create">("login");
  const [coachCode, setCoachCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [cName, setCName] = useState("");
  const [cInvite, setCInvite] = useState("");
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const [invMaxUses, setInvMaxUses] = useState(1);
  const [invDays, setInvDays] = useState(7);
  const [invNote, setInvNote] = useState("");
  const [newInviteCode, setNewInviteCode] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPwd, setResetPwd] = useState("");
  const [delCode, setDelCode] = useState("");
  const [confirmDelCode, setConfirmDelCode] = useState("");

  const [name, setName] = useState("");
  const [phoneLast4, setPhoneLast4] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("入门");
  const [handedness, setHandedness] = useState<(typeof HANDEDNESS)[number]>("右手持拍");
  const [goal, setGoal] = useState("");
  const [newProfile, setNewProfile] = useState<{ token: string; student: StudentProfile } | null>(null);
  const [newCoach, setNewCoach] = useState<{ token: string; code: string; name: string } | null>(null);

  const utils = trpc.useUtils();
  const regPolicy = trpc.auth.registrationPolicy.useQuery(undefined, { staleTime: 10_000 });
  const isOpenReg = (regPolicy.data?.mode ?? "open") === "open";
  const coachList = trpc.auth.coachList.useQuery(undefined, { staleTime: 30_000, retry: 3, retryDelay: (n) => Math.min(n * 800, 2500) });
  const coachPublic = trpc.auth.coachPublic.useQuery(
    { code: activeCode || "" },
    { enabled: Boolean(activeCode), retry: (count, err) => ((err as { data?: { code?: string } })?.data?.code === "NOT_FOUND" ? false : count < 3), retryDelay: (n) => Math.min(n * 800, 2500) },
  );

  useEffect(() => {
    if (openCoachInitially) {
      setRole("coach");
      setCoachMode("login");
    }
  }, [openCoachInitially]);

  useEffect(() => {
    if (initialCoachCode) setActiveCode(initialCoachCode);
  }, [initialCoachCode]);

  useEffect(() => {
    if (validInitialPass) {
      setRole("student");
      setMode("login");
      setCode(validInitialPass);
    }
  }, [validInitialPass]);

  useEffect(() => {
    if (initialCoachCode && window.location.search.includes("c=")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [initialCoachCode]);

  const loginStudent = trpc.auth.loginStudent.useMutation({
    onSuccess: (data) => onStudentAuth({ token: data.token, student: data.student }),
    onError: (e) => toast.error(e.message),
  });
  const registerStudent = trpc.auth.registerStudent.useMutation({
    onSuccess: (data) => setNewProfile({ token: data.token, student: data.student }),
    onError: (e) => toast.error(e.message),
  });
  const loginCoach = trpc.auth.loginCoach.useMutation({
    onSuccess: (data) => onCoachAuth(data.token),
    onError: (e) => toast.error(e.message),
  });
  const registerCoach = trpc.auth.registerCoach.useMutation({
    onSuccess: (data) => setNewCoach({ token: data.token, code: data.code, name: data.settings.coachName }),
    onError: (e) => toast.error(e.message),
  });
  const invitesQuery = trpc.admin.listInvites.useQuery({ adminKey }, { enabled: false, retry: false });
  const createInvite = trpc.admin.createInvite.useMutation({
    onSuccess: (res) => {
      setNewInviteCode(res.code);
      invitesQuery.refetch();
      toast.success("邀请码已生成");
    },
    onError: (e) => toast.error(e.message),
  });
  const revokeInvite = trpc.admin.revokeInvite.useMutation({
    onSuccess: () => { invitesQuery.refetch(); toast.success("邀请码已作废"); },
    onError: (e) => toast.error(e.message),
  });
  const resetCoachPwd = trpc.admin.resetCoachPassword.useMutation({
    onSuccess: (res) => { setResetCode(""); setResetPwd(""); toast.success(`已重置 ${res.coachName} 的管理口令`); },
    onError: (e) => toast.error(e.message),
  });
  const setRegMode = trpc.admin.setCoachRegMode.useMutation({
    onSuccess: (res) => { utils.auth.registrationPolicy.invalidate(); toast.success(res.mode === "open" ? "已切换为开放自主注册（无需邀请码）" : "已切换为邀请码注册制"); },
    onError: (e) => toast.error(e.message),
  });
  const deleteWorkspace = trpc.auth.deleteCoachWorkspace.useMutation({
    onSuccess: () => { setDelCode(""); setConfirmDelCode(""); coachList.refetch(); toast.success("该教练工作台及关联数据已删除"); },
    onError: (e) => toast.error(e.message),
  });

  const selectCoach = (c: string) => {
    setActiveCode(c);
    setMode("login");
    setCode("");
    setCoachManualError("");
  };

  const enterManualCoach = () => {
    if (manualCode.length !== 4) return;
    const exists = (coachList.data || []).some((c) => c.code === manualCode);
    if (!exists) {
      setCoachManualError("编号不存在，请与教练核对");
      return;
    }
    selectCoach(manualCode);
  };

  const coachInfo = coachPublic.data;

  return (
    <div className="min-h-dvh bg-[#F5F7F8] pb-10">
      <div className="mx-auto max-w-[560px]">
        <header className={cn(
          "court-bg relative overflow-hidden text-white",
          isInviteFlow ? "rounded-b-[26px] px-6 pb-5 pt-[max(1.1rem,env(safe-area-inset-top))]" : "rounded-b-[34px] px-6 pb-8 pt-[max(1.6rem,env(safe-area-inset-top))]",
        )}>
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border border-white/15" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AppMark inverse size={isInviteFlow ? 34 : 42} />
              <div>
                <p className="text-lg font-bold tracking-[-0.02em]">羽课</p>
                <p className="font-num text-[10px] tracking-[0.18em] text-white/70">COURT · LESSON · LOG</p>
              </div>
            </div>
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs text-white/90">私教专属约课</span>
          </div>
          {isInviteFlow ? (
            <p className="mt-4 text-sm font-medium text-white/90">
              {coachInfo ? `${coachInfo.coachName} 邀请你加入课表` : "教练邀请你加入专属课表"}
            </p>
          ) : (
            <>
              <h1 className="mt-8 text-[30px] font-bold leading-tight tracking-[-0.04em]">好课有约，<br />每一拍都有迹可循。</h1>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/80">
                {role === "student" && activeCode && coachInfo
                  ? `${coachInfo.coachName} · ${coachInfo.venues.map((v) => v.shortName).join(" / ")}`
                  : "羽毛球私教约课、课时与训练复盘同步"}
              </p>
            </>
          )}
        </header>

        <main className="px-4 pt-5 sm:px-6">
          {/* Step 1: Choose identity */}
          {role === "choose" ? (
            <div className="rounded-[28px] bg-white p-5 shadow-[0_10px_35px_rgba(20,50,45,0.05)] sm:p-6">
              <p className="text-lg font-bold text-[#152E29]">请选择你的身份</p>
              <p className="mt-1 text-xs leading-relaxed text-[#74807C]">首次使用完成一次绑定或注册，之后在这台设备上打开会自动进入，无需重复操作。</p>

              <div className="mt-5 space-y-3">
                <button
                  type="button"
                  onClick={() => setRole("student")}
                  className="group flex min-h-[96px] w-full items-center gap-4 rounded-3xl border-2 border-[#CDE9E2] bg-gradient-to-r from-[#EDF8F4] to-[#F7FCFA] p-4 text-left transition active:scale-[0.99] hover:border-[#0F766E]"
                >
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#0F766E] text-white shadow-sm"><CalendarCheck2 className="h-7 w-7" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold text-[#123C37]">我是学员</span>
                    <span className="mt-1 block text-xs leading-relaxed text-[#557067]">约课 · 查剩余课时 · 看训练总结<br />{activeCode ? `进入 ${coachInfo?.coachName || "专属教练"} 的约课台` : "选择教练后口令绑定或首次注册"}</span>
                  </span>
                  <ArrowRight className="h-5 w-5 shrink-0 text-[#0F766E]" />
                </button>

                <button
                  type="button"
                  onClick={() => { setRole("coach"); setCoachMode("login"); }}
                  className="flex min-h-[96px] w-full items-center gap-4 rounded-3xl border-2 border-[#E3E9E7] bg-white p-4 text-left transition active:scale-[0.99] hover:border-[#0F766E]"
                >
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#1E3A34] text-white shadow-sm"><ClipboardList className="h-7 w-7" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold text-[#1E3833]">我是教练</span>
                    <span className="mt-1 block text-xs leading-relaxed text-[#6E7B77]">排课 · 学员管理 · 写训练复盘<br />教练登录，或凭邀请码注册新工作台</span>
                  </span>
                  <ArrowRight className="h-5 w-5 shrink-0 text-[#7A8A85]" />
                </button>
              </div>

              <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[#7B8682]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0F766E]" />本机一次验证 · 下次打开自动免密进入
              </div>
            </div>
          ) : null}

          {/* Step 2A: Student flow */}
          {role === "student" ? (
            <div className="rounded-[28px] bg-white p-5 shadow-[0_10px_35px_rgba(20,50,45,0.05)] sm:p-6">
              <button
                type="button"
                onClick={() => { if (activeCode) { setActiveCode(null); setManualCode(""); setCode(""); } else { setRole("choose"); } }}
                className="mb-4 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[#5B6864] hover:text-[#0F766E]"
              >
                <ChevronLeft className="h-4 w-4" />{activeCode ? "切换教练" : "重新选择身份"}
              </button>

              {!activeCode ? (
                <div>
                  <p className="text-base font-semibold text-[#202927]">选择你的教练</p>
                  <p className="mt-1 text-xs text-[#74807C]">课表与课时归属对应教练，不同教练之间互不可见</p>
                  <div className="mt-4 space-y-2.5">
                    {(coachList.data || []).map((c) => (
                      <button key={c.code} type="button" onClick={() => selectCoach(c.code)} className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl border border-[#DFEAE7] bg-[#F7FBFA] px-4 text-left transition hover:border-[#9AD3C5] active:scale-[0.99]">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0F766E] text-white"><UserRound className="h-5 w-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-[#1E3833]">{c.name}</span>
                          <span className="mt-0.5 block text-xs text-[#6E7B77]">{c.studentCount > 0 ? `学员 ${c.studentCount} 名` : "新入驻教练"}</span>
                        </span>
                        <span className="font-num shrink-0 text-xs text-[#0F766E]">#{c.code}</span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#9AA9A4]" />
                      </button>
                    ))}
                    {!coachList.data && !coachList.isError ? (
                      <div className="space-y-2.5">{[0, 1].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-[#F0F4F3]" />)}</div>
                    ) : null}
                  </div>
                  <div className="mt-5 border-t border-[#EDF1F0] pt-4">
                    <label className="mb-2 block text-xs font-medium text-[#7A8581]" htmlFor="coach-code-input">或输入教练发给你的 4 位教练编号</label>
                    <div className="flex gap-2">
                      <input id="coach-code-input" value={manualCode} onChange={(e) => { setManualCode(e.target.value.replace(/\D/g, "").slice(0, 4)); setCoachManualError(""); }} onKeyDown={(e) => { if (e.key === "Enter") enterManualCoach(); }} inputMode="numeric" maxLength={4} placeholder="4 位编号" className={cn("code-input font-num h-12 min-w-0 flex-1 rounded-2xl border border-[#D7E2DF] bg-[#FAFCFB] px-4 text-center text-lg font-bold placeholder:text-sm placeholder:font-normal outline-none focus:border-[#0F766E]", manualCode ? "tracking-[0.2em]" : "tracking-normal")} />
                      <button type="button" disabled={manualCode.length !== 4} onClick={enterManualCoach} className={cn(primaryBtn, "shrink-0 px-5")}>下一步<ArrowRight className="h-4 w-4" /></button>
                    </div>
                    {coachManualError ? <p className="mt-2 text-xs text-red-600">{coachManualError}</p> : null}
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-4 flex items-center gap-2.5 rounded-2xl bg-[#EAF5F2] px-4 py-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F766E] text-white"><UserRound className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#17352F]">{coachInfo ? `${coachInfo.coachName} 的约课台` : "正在加载教练信息…"}</p>
                      <p className="font-num text-xs text-[#557067]">教练编号 #{activeCode}</p>
                    </div>
                    <button type="button" onClick={() => { setActiveCode(null); setManualCode(""); setCode(""); }} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-[#0F766E]">更换教练</button>
                  </div>

                  <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F0F4F3] p-1">
                    <button type="button" onClick={() => setMode("login")} className={cn("min-h-11 rounded-xl text-sm font-semibold transition", mode === "login" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#68736F]")}>口令绑定本机</button>
                    <button type="button" onClick={() => setMode("register")} className={cn("min-h-11 rounded-xl text-sm font-semibold transition", mode === "register" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#68736F]")}>首次注册</button>
                  </div>

                  {mode === "login" ? (
                    <div className="pt-5">
                      {isInviteFlow ? (
                        <div data-testid="invite-join-banner" className="mb-5 rounded-2xl border border-[#B7E2DC] bg-[#EFF9F5] p-4">
                          <p className="text-xs font-bold text-[#0F766E]">专属约课邀请</p>
                          <p className="mt-1 text-lg font-bold tracking-tight text-[#123C37]">加入{coachInfo ? `「${coachInfo.coachName}」` : "教练"}的课表</p>
                          <p className="mt-2 text-xs leading-relaxed text-[#48675E]">
                            学员口令 <span className="font-num rounded bg-white px-1.5 py-0.5 text-sm font-bold text-[#0F766E]">{validInitialPass}</span> 已自动带入，点击下方「一键加入课表」即可绑定，无需手动输入。
                          </p>
                          {hasSavedSession ? (
                            <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">本机当前已有登录状态，加入后将切换到这位学员的课表；如需找回原账号可凭口令重新登录。</p>
                          ) : null}
                        </div>
                      ) : (
                        <>
                          <p className="text-base font-semibold text-[#202927]">输入教练发给你的 4 位专属口令</p>
                          <p className="mt-1 text-xs text-[#74807C]">已在教练处建档的学员适用；只需验证这一次，之后本机免密直达</p>
                        </>
                      )}
                      <div className="mt-4">
                        <PasscodeBoxes value={code} onChange={setCode} />
                      </div>
                      <button
                        type="button"
                        data-testid={isInviteFlow ? "invite-join-submit" : undefined}
                        disabled={code.length !== 4 || loginStudent.isPending}
                        onClick={() => loginStudent.mutate({ code, coachCode: activeCode || undefined })}
                        className={cn(primaryBtn, "mt-5 w-full")}
                      >
                        {loginStudent.isPending ? (isInviteFlow ? "正在加入课表…" : "正在绑定…") : isInviteFlow ? "一键加入课表，开始约课" : "验证并绑定本机，进入课表"}<ArrowRight className="h-4 w-4" />
                      </button>

                      {!isInviteFlow && coachInfo?.demoStudents.length ? (
                        <div className="mt-6 border-t border-[#EDF1F0] pt-4">
                          <p className="mb-2.5 text-xs font-medium text-[#7A8581]">演示学员一键体验（可在教练端一键清空）</p>
                          <div className="grid grid-cols-2 gap-2.5">
                            {coachInfo.demoStudents.map((demo) => (
                              <button key={demo.passcode} type="button" onClick={() => loginStudent.mutate({ code: demo.passcode })} className="min-h-[64px] rounded-2xl border border-[#DFEAE7] bg-[#F7FBFA] px-3 text-left transition hover:border-[#9AD3C5] active:scale-[0.99]">
                                <span className="block text-sm font-semibold text-[#1E3833]">{demo.name} <span className="font-num text-xs text-[#0F766E]">#{demo.passcode}</span></span>
                                <span className="mt-0.5 block text-xs text-[#6E7B77]">{demo.level} · 余 {demo.credits} · 点击体验</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-3.5 pt-5">
                      <p className="text-xs leading-relaxed text-[#6E7B77]">适合还没建档的第一次上课学员。注册一次即在本机自动绑定，并生成你的专属口令（换手机可凭口令找回）。</p>
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold text-[#27322F]" htmlFor="reg-name">姓名或昵称 <span className="text-red-500">*</span></label>
                        <input id="reg-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：小羽" className="h-12 w-full rounded-2xl border border-[#D7E2DF] bg-[#FAFCFB] px-4 text-base outline-none focus:border-[#0F766E]" />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold text-[#27322F]" htmlFor="reg-phone">手机号后 4 位 <span className="text-red-500">*</span></label>
                        <input id="reg-phone" value={phoneLast4} onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="用于教练核对身份，不收集完整号码" maxLength={4} className="font-num h-12 w-full rounded-2xl border border-[#D7E2DF] bg-[#FAFCFB] px-4 text-base outline-none focus:border-[#0F766E]" />
                      </div>
                      <div>
                        <button type="button" onClick={() => setMoreOpen((v) => !v)} className="inline-flex min-h-11 items-center text-xs font-semibold text-[#0F766E]">
                          {moreOpen ? "收起选填资料" : "选填：球龄水平 / 惯用手 / 训练目标"}
                        </button>
                        {moreOpen ? (
                          <div className="mt-2 space-y-4 rounded-2xl bg-[#F7FBFA] p-4">
                            <div>
                              <span className="mb-2 block text-sm font-semibold text-[#27322F]">球龄水平</span>
                              <div className="grid grid-cols-4 gap-2">
                                {LEVELS.map((item) => <button key={item} type="button" onClick={() => setLevel(item)} className={cn("min-h-11 rounded-xl border text-sm font-medium transition", level === item ? "border-[#0F766E] bg-[#D5EFEF] text-[#0B5D56]" : "border-[#E1E8E6] bg-white text-[#5F6B67]")}>{item}</button>)}
                              </div>
                            </div>
                            <div>
                              <span className="mb-2 block text-sm font-semibold text-[#27322F]">惯用手</span>
                              <div className="flex flex-wrap gap-2">
                                {HANDEDNESS.map((item) => <button key={item} type="button" onClick={() => setHandedness(item)} className={cn("min-h-11 rounded-xl border px-3 text-sm transition", handedness === item ? "border-[#0F766E] bg-[#F0FAF7] font-semibold text-[#0F766E]" : "border-[#E1E8E6] bg-white text-[#5F6B67]")}>{item}</button>)}
                              </div>
                            </div>
                            <div>
                              <label className="mb-1.5 block text-sm font-semibold text-[#27322F]" htmlFor="reg-goal">训练目标</label>
                              <input id="reg-goal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="例如：高远球发力、双打轮转、减脂运动" maxLength={120} className="h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-sm outline-none focus:border-[#0F766E]" />
                            </div>
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        disabled={registerStudent.isPending || !name.trim() || phoneLast4.length !== 4}
                        onClick={() => {
                          if (!name.trim()) return toast.error("请填写姓名或昵称");
                          if (phoneLast4.length !== 4) return toast.error("请填写手机号后 4 位");
                          registerStudent.mutate({ coachCode: activeCode, name: name.trim(), phoneLast4, level, handedness, goal: goal.trim() });
                        }}
                        className={cn(primaryBtn, "w-full")}
                      >
                        <UserRoundPlus className="h-4 w-4" />{registerStudent.isPending ? "正在建立档案…" : "完成注册并绑定本机"}
                      </button>
                      <p className="text-center text-xs text-[#87938F]">如果教练已经给你建过档案，请切换「口令绑定本机」，不要重复注册</p>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : null}

          {/* Step 2B: Coach flow */}
          {role === "coach" ? (
            <div className="rounded-[28px] bg-white p-5 shadow-[0_10px_35px_rgba(20,50,45,0.05)] sm:p-6">
              <button type="button" onClick={() => setRole("choose")} className="mb-4 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[#5B6864] hover:text-[#0F766E]">
                <ChevronLeft className="h-4 w-4" />重新选择身份
              </button>
              <p className="mb-4 text-xs leading-relaxed text-[#6E7B77]">{coachMode === "login" ? "登录成功后将在这台设备上保持登录，下次打开直达教练工作台。" : isOpenReg ? "首次使用教练端可直接自助注册，无需邀请码；注册一次即绑定本机。" : "首次使用教练端可凭平台邀请码注册；注册一次即绑定本机。"}</p>
              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F0F4F3] p-1">
                <button type="button" onClick={() => { setCoachMode("login"); setPassword(""); }} className={cn("min-h-11 rounded-xl text-sm font-semibold transition", coachMode === "login" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#68736F]")}>教练登录</button>
                <button type="button" onClick={() => { setCoachMode("create"); setPassword(""); }} className={cn("min-h-11 rounded-xl text-sm font-semibold transition", coachMode === "create" ? "bg-white text-[#0F766E] shadow-sm" : "text-[#68736F]")}>教练注册</button>
              </div>

              {coachMode === "login" ? (
                <div className="pt-4">
                  <label className="mb-2 block text-sm font-semibold" htmlFor="coach-code">教练编号（4 位数字）</label>
                  <input id="coach-code" value={coachCode} onChange={(e) => setCoachCode(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" maxLength={4} placeholder="4 位教练编号" className={cn("code-input font-num mb-3 h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-center text-lg font-bold outline-none focus:border-[#0F766E]", coachCode ? "tracking-[0.3em]" : "tracking-normal")} />
                  <label className="mb-2 block text-sm font-semibold" htmlFor="coach-pwd">管理口令</label>
                  <div className="relative">
                    <input id="coach-pwd" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && coachCode.length === 4 && password.length >= 6) loginCoach.mutate({ code: coachCode, password }); }} placeholder="请输入管理口令" className="font-num h-13 w-full rounded-2xl border border-[#D7E2DF] bg-white py-3 pl-4 pr-12 text-lg outline-none focus:border-[#0F766E]" />
                    <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "隐藏口令" : "显示口令"} className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-[#6C7874]">
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#7B8682]">连续输错口令会临时锁定；忘记口令请联系平台管理员重置。</p>
                  <button type="button" disabled={coachCode.length !== 4 || password.length < 6 || loginCoach.isPending} onClick={() => loginCoach.mutate({ code: coachCode, password })} className={cn(primaryBtn, "mt-5 w-full")}>
                    {loginCoach.isPending ? "正在验证…" : "登录并绑定本机"}<ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-3 pt-4">
                  <div className={cn("rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed", isOpenReg ? "bg-[#E6F4F2] text-[#14554E]" : "bg-[#FFF8E8] text-[#7A5B12]")}>
                    {isOpenReg ? "当前开放教练自主注册：无需邀请码，填写教练称呼和口令即可直接开通。" : "当前为邀请码注册制：须持有平台管理员发放的邀请码才能注册。"}
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-semibold" htmlFor="c-name">教练称呼 <span className="text-red-500">*</span></label>
                    <input id="c-name" value={cName} onChange={(e) => setCName(e.target.value)} placeholder="例如：王文峰教练" maxLength={60} className="h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-base outline-none focus:border-[#0F766E]" />
                  </div>
                  {!isOpenReg ? (
                    <div>
                      <label className="mb-2 block text-sm font-semibold" htmlFor="c-invite">注册邀请码 <span className="text-red-500">*</span></label>
                      <input id="c-invite" value={cInvite} onChange={(e) => setCInvite(e.target.value.toUpperCase().slice(0, 12))} placeholder="例如 ABCD-EFGH（向平台管理员索取）" autoCapitalize="characters" className="font-num h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-base tracking-wider outline-none focus:border-[#0F766E]" />
                    </div>
                  ) : null}
                  <div>
                    <label className="mb-2 block text-sm font-semibold" htmlFor="c-pwd">设置管理口令（至少 8 位） <span className="text-red-500">*</span></label>
                    <input id="c-pwd" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="建议 8~16 位字母与数字组合" maxLength={32} className="font-num h-12 w-full rounded-2xl border border-[#D7E2DF] bg-white px-4 text-lg outline-none focus:border-[#0F766E]" />
                  </div>
                  <p className="text-xs leading-relaxed text-[#7B8682]">创建后系统分配专属 4 位教练编号，各教练的学员、课表、课时完全隔离。为防止恶意刷号，同一网络每小时最多新建 3 个工作台。</p>
                  <button type="button" disabled={!cName.trim() || (!isOpenReg && !cInvite.trim()) || password.length < 8 || registerCoach.isPending || regPolicy.isLoading} onClick={() => registerCoach.mutate({ name: cName.trim(), invite: isOpenReg ? "" : cInvite.trim(), password })} className={cn(primaryBtn, "w-full")}>
                    {registerCoach.isPending ? "正在创建…" : isOpenReg ? "立即注册并开通工作台" : "完成注册并进入工作台"}<ArrowRight className="h-4 w-4" />
                  </button>


                  <div className="border-t border-dashed border-[#DDE5E3] pt-3 text-center">
                    <button type="button" onClick={() => setAdminOpen((v) => !v)} className="inline-flex min-h-11 items-center px-3 text-xs font-medium text-[#7B8682]">
                      {adminOpen ? "收起平台管理工具" : "平台管理员工具（邀请码 / 口令重置）"}
                    </button>
                  </div>

                  {adminOpen ? (
                    <div className="space-y-3 rounded-2xl border border-[#D7E2DF] bg-[#F6FAF9] p-3.5 text-left">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold">平台管理员密钥（ADMIN_KEY）</label>
                        <input type="password" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} placeholder="输入管理员密钥后验证" className="h-11 w-full rounded-xl border border-[#D7E2DF] bg-white px-3 text-sm" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-xs text-[#5B6864]">可用次数
                          <input type="number" min={1} max={100} value={invMaxUses} onChange={(e) => setInvMaxUses(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className="mt-1 h-10 w-full rounded-xl border border-[#D7E2DF] bg-white px-2 text-center text-sm font-bold" />
                        </label>
                        <label className="text-xs text-[#5B6864]">有效天数（0=永久）
                          <input type="number" min={0} max={365} value={invDays} onChange={(e) => setInvDays(Math.max(0, Math.min(365, Number(e.target.value) || 0)))} className="mt-1 h-10 w-full rounded-xl border border-[#D7E2DF] bg-white px-2 text-center text-sm font-bold" />
                        </label>
                      </div>
                      <input value={invNote} onChange={(e) => setInvNote(e.target.value)} maxLength={120} placeholder="备注（可选，例如：给李老师）" className="h-11 w-full rounded-xl border border-[#D7E2DF] bg-white px-3 text-xs" />
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" disabled={!adminKey || createInvite.isPending} onClick={() => createInvite.mutate({ adminKey, maxUses: invMaxUses, validDays: invDays, note: invNote })} className={cn(primaryBtn, "!min-h-11 text-xs")}>
                          {createInvite.isPending ? "生成中…" : "生成邀请码"}
                        </button>
                        <button type="button" disabled={!adminKey || invitesQuery.isFetching} onClick={() => invitesQuery.refetch().then((r) => { if (r.error) toast.error(r.error.message); })} className={cn(secondaryBtn, "!min-h-11 text-xs")}>
                          {invitesQuery.isFetching ? "加载中…" : "查看已有邀请码"}
                        </button>
                      </div>
                      {newInviteCode ? (
                        <div className="rounded-xl border border-[#B7E2DC] bg-[#E6F4F2] p-3 text-center">
                          <p className="text-[11px] text-[#3C6B63]">新邀请码（点下方按钮复制发给教练）</p>
                          <p className="font-num mt-1 text-xl font-bold tracking-widest text-[#0F766E]">{newInviteCode}</p>
                          <button type="button" onClick={() => { void copyWithFeedback(newInviteCode, "邀请码已复制"); }} className={cn(secondaryBtn, "!mt-2 !min-h-11 w-full text-xs")}>复制邀请码</button>
                        </div>
                      ) : null}

                      {invitesQuery.data && invitesQuery.data.length > 0 ? (
                        <div className="max-h-56 space-y-2 overflow-y-auto">
                          {invitesQuery.data.map((inv) => {
                            const label = inv.status === "active" ? "有效" : inv.status === "exhausted" ? "已用完" : inv.status === "expired" ? "已过期" : "已作废";
                            return (
                              <div key={inv.id} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs">
                                <div>
                                  <p className="font-num font-bold tracking-wider text-[#123C37]">{inv.code} <span className={cn("ml-1 font-normal", inv.status === "active" ? "text-[#0F766E]" : "text-[#9AA5A1]")}>{label}</span></p>
                                  <p className="mt-0.5 text-[10px] text-[#7B8682]">已用 {inv.usedCount}/{inv.maxUses}{inv.note ? ` · ${inv.note}` : ""}{inv.expiresAt ? ` · ${new Date(inv.expiresAt).toLocaleDateString("zh-CN")}到期` : " · 长期有效"}</p>
                                </div>
                                {inv.status === "active" ? (
                                  <button type="button" disabled={revokeInvite.isPending} onClick={() => revokeInvite.mutate({ adminKey, id: inv.id })} className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-red-600">作废</button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      <div className="border-t border-dashed border-[#DDE5E3] pt-3">
                        <p className="mb-2 text-xs font-semibold">教练注册方式（当前：{isOpenReg ? "开放自主注册" : "邀请码注册制"}）</p>
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" disabled={!adminKey || setRegMode.isPending || isOpenReg} onClick={() => setRegMode.mutate({ adminKey, mode: "open" })} className={cn("min-h-11 rounded-xl border text-xs font-semibold transition", isOpenReg ? "border-[#0F766E] bg-[#D5EFEF] text-[#0F766E]" : "border-[#D7E2DF] bg-white text-[#56645F]")}>开放自主注册</button>
                          <button type="button" disabled={!adminKey || setRegMode.isPending || !isOpenReg} onClick={() => setRegMode.mutate({ adminKey, mode: "invite" })} className={cn("min-h-11 rounded-xl border text-xs font-semibold transition", !isOpenReg ? "border-[#0F766E] bg-[#D5EFEF] text-[#0F766E]" : "border-[#D7E2DF] bg-white text-[#56645F]")}>邀请码注册制</button>
                        </div>
                        {!isOpenReg ? <p className="mt-1.5 text-[11px] leading-relaxed text-[#7B8682]">邀请制下用上方「生成邀请码」生成单次码发给教练即可。</p> : null}
                      </div>

                      <div className="border-t border-dashed border-[#DDE5E3] pt-3">
                        <p className="mb-2 text-xs font-semibold">清理 / 注销教练工作台（不可恢复）</p>
                        <div className="grid grid-cols-3 gap-2">
                          <input value={delCode} onChange={(e) => { setDelCode(e.target.value.replace(/\D/g, "").slice(0, 4)); setConfirmDelCode(""); }} inputMode="numeric" placeholder="教练编号" className="h-10 rounded-xl border border-[#D7E2DF] bg-white px-2 text-center text-xs" />
                          {confirmDelCode && delCode === confirmDelCode ? (
                            <button type="button" disabled={!adminKey || deleteWorkspace.isPending} onClick={() => deleteWorkspace.mutate({ adminKey, code: delCode })} className="col-span-2 min-h-10 rounded-xl bg-red-600 px-2 text-xs font-bold text-white">确认永久删除 {delCode}</button>
                          ) : (
                            <button type="button" disabled={!adminKey || delCode.length !== 4} onClick={() => setConfirmDelCode(delCode)} className="col-span-2 min-h-10 rounded-xl border border-red-200 bg-white px-2 text-xs font-semibold text-red-600">删除该教练及其全部数据</button>
                          )}
                        </div>
                        <p className="mt-1.5 text-[11px] text-[#7B8682]">仅用于清理违规或测试账号，需点两次确认；主账号 8000 受保护不可删除。</p>
                      </div>

                      <div className="border-t border-dashed border-[#DDE5E3] pt-3">
                        <p className="mb-2 text-xs font-semibold">重置教练管理口令</p>
                        <div className="grid grid-cols-3 gap-2">
                          <input value={resetCode} onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="编号" className="h-10 rounded-xl border border-[#D7E2DF] bg-white px-2 text-center text-xs" />
                          <input value={resetPwd} onChange={(e) => setResetPwd(e.target.value)} placeholder="新口令(≥8位)" className="col-span-2 h-10 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs" />
                        </div>
                        <button type="button" disabled={!adminKey || resetCode.length !== 4 || resetPwd.length < 8 || resetCoachPwd.isPending} onClick={() => resetCoachPwd.mutate({ adminKey, code: resetCode, newPassword: resetPwd })} className={cn(secondaryBtn, "!mt-2 !min-h-11 w-full text-xs")}>重置该教练口令</button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}

          <div className="mt-5 px-2 text-center text-xs text-[#7A8581]">
            <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3.5 w-3.5 text-[#0F766E]" />云端同步 · 课时明细可追溯</span>
          </div>
        </main>
      </div>

      <AppSheet open={Boolean(newProfile)} onOpenChange={() => {}} title="注册完成，已绑定本机" description="本机下次打开会直接进入课表；专属口令请保存好，换手机时用得上">
        {newProfile ? (
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#D5EFEF] text-[#0F766E]"><Sparkles className="h-7 w-7" /></div>
            <p className="mt-4 text-sm text-[#66736E]">{newProfile.student.name}，你的 4 位专属口令</p>
            <p className="font-num mt-2 text-5xl font-bold tracking-[0.22em] text-[#0F766E]">{newProfile.student.passcode}</p>
            <div className="mt-5 rounded-2xl bg-[#F1F7F5] p-4 text-left text-xs leading-relaxed text-[#48625C]">
              <p className="flex items-center gap-1.5 font-semibold"><Check className="h-3.5 w-3.5" />本机已绑定并自动登录，下次打开直达课表</p>
              <p className="mt-1.5">当前课时为 0，可浏览开放时段；首次约课前请教练为你充值课时。</p>
            </div>
            <button type="button" onClick={() => onStudentAuth(newProfile)} className={cn(primaryBtn, "mt-5 w-full")}>进入我的课表</button>
            <button type="button" onClick={() => { void copyWithFeedback(newProfile.student.passcode, "口令已复制"); }} className={cn(secondaryBtn, "mt-2.5 w-full")}>复制我的专属口令</button>
          </div>
        ) : null}
      </AppSheet>

      <AppSheet open={Boolean(newCoach)} onOpenChange={() => {}} title="教练工作台已创建" description="请牢记你的 4 位教练编号，换设备登录时需要它和口令一起使用">
        {newCoach ? (
          <div className="text-center">
            <p className="text-sm text-[#66736E]">{newCoach.name}，你的教练编号</p>
            <p className="font-num mt-2 text-5xl font-bold tracking-[0.22em] text-[#0F766E]">#{newCoach.code}</p>
            <div className="mt-5 rounded-2xl bg-[#F1F7F5] p-4 text-left text-xs leading-relaxed text-[#48625C]">
              <p className="flex items-center gap-1.5 font-semibold"><Check className="h-3.5 w-3.5" />本机已登录并保持，下次打开直达教练工作台</p>
              <p className="mt-1.5">可在「设置」中生成专属邀请海报分享给学员；各教练数据互不可见。</p>
            </div>
            <button type="button" onClick={() => onCoachAuth(newCoach.token)} className={cn(primaryBtn, "mt-5 w-full")}>进入我的教练工作台</button>
            <button type="button" onClick={() => { void copyWithFeedback(newCoach.code, "教练编号已复制"); }} className={cn(secondaryBtn, "mt-2.5 w-full")}>复制教练编号</button>
          </div>
        ) : null}
      </AppSheet>
      {copyFallbackSheet}
    </div>
  );
}
