import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plus, QrCode, Save, Share2, Trash2, Wand2, X } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { CLASS_TYPES, type ClassType, type PublicSettings, type Venue, type WeeklyTemplate } from "@contracts/app";
import { AppSheet, PosterModal, SectionHeader, primaryBtn, secondaryBtn } from "@/components/AppPrimitives";
import { copyText, defaultCapacity } from "@/lib/appUtils";
import { createCoachPoster } from "@/lib/poster";
import { cn } from "@/lib/utils";

export function CoachSettings({ token, settings, demoCounts, onLogout }: { token: string; settings: PublicSettings; demoCounts: { students: number; slots: number }; onLogout: () => void }) {
  const utils = trpc.useUtils();
  const [form, setForm] = useState<PublicSettings>(settings);
  const [dirty, setDirty] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterBusy, setPosterBusy] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [newVenueOpen, setNewVenueOpen] = useState(false);
  const [nvName, setNvName] = useState("");
  const [nvShort, setNvShort] = useState("");
  const [nvAddr, setNvAddr] = useState("");
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [newPwd2, setNewPwd2] = useState("");
  const [confirmDemo, setConfirmDemo] = useState(false);

  const homeUrl = `${window.location.origin}/?c=${encodeURIComponent(settings.coachCode)}`;

  useEffect(() => { if (!dirty) setForm(settings); }, [settings, dirty]);
  useEffect(() => {
    QRCode.toDataURL(homeUrl, { width: 240, margin: 1, color: { dark: "#0F766E", light: "#FFFFFF" } }).then(setQrUrl).catch(() => setQrUrl(""));
  }, [homeUrl]);

  const update = (patch: Partial<PublicSettings>) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };

  const saveMutation = trpc.coach.saveSettings.useMutation({
    onSuccess: () => { setDirty(false); utils.coach.bootstrap.invalidate(); toast.success("基础设置已保存并同步"); },
    onError: (e) => toast.error(e.message),
  });
  const generateWeek = trpc.coach.generateWeek.useMutation();
  const changePassword = trpc.coach.changePassword.useMutation({
    onSuccess: () => { setOldPwd(""); setNewPwd(""); setNewPwd2(""); toast.success("管理口令已修改，请牢记新口令"); },
    onError: (e) => toast.error(e.message),
  });
  const clearDemo = trpc.coach.clearDemo.useMutation({
    onSuccess: (res) => { setConfirmDemo(false); utils.coach.bootstrap.invalidate(); toast.success(`已清除 ${res.students} 名演示学员、${res.slots} 个演示时段及相关记录，正式数据未受影响`); },
    onError: (e) => toast.error(e.message),
  });

  const saveNow = async () => {
    try {
      await saveMutation.mutateAsync({ token, coachName: form.coachName.trim(), wechatId: form.wechatId.trim(), cancelHours: form.cancelHours, venues: form.venues, templates: form.templates, techTags: form.techTags });
      return true;
    } catch {
      return false;
    }
  };

  const generatePoster = async () => {
    setPosterBusy(true);
    try {
      const url = await createCoachPoster({ coachName: form.coachName, wechatId: form.wechatId, venues: form.venues, url: homeUrl });
      setPosterUrl(url);
      setPosterOpen(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "海报生成失败");
    } finally {
      setPosterBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="font-num text-xs font-semibold tracking-widest text-[#0F766E]">SHARE & SETTINGS</p>
        <h1 className="mt-1 text-2xl font-bold tracking-[-0.04em]">分享与设置</h1>
      </div>

      <section className="overflow-hidden rounded-[28px] bg-white shadow-[0_4px_20px_rgba(20,60,50,0.04)]">
        <div className="court-bg relative p-6 text-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-num text-xs tracking-widest text-[#D5EFEF]">COACH CARD</p>
              <h2 className="mt-2 text-2xl font-bold">{form.coachName}</h2>
              <p className="mt-1 text-sm text-white/80">{form.venues.slice(0, 2).map((v) => v.shortName).join(" / ")}</p>
              <p className="font-num mt-3 text-xs text-white/75">微信号：{form.wechatId}</p>
            </div>
            {qrUrl ? <img src={qrUrl} alt="当前应用约课二维码" className="h-24 w-24 rounded-2xl bg-white p-1.5" /> : null}
          </div>
        </div>
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between rounded-2xl bg-[#EAF5F2] px-3.5 py-2.5 text-xs text-[#31544B]">
            <span>我的教练编号（分享给学员）</span>
            <span className="font-num text-base font-bold tracking-widest text-[#0F766E]">{settings.coachCode}</span>
          </div>
          <p className="mb-3 text-xs text-[#6F7B77]">海报含教练称呼、常驻球馆、微信号与仅属于你的约课二维码（自动绑定你的编号），学员扫码进入后直接为你名下的学员。</p>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" disabled={posterBusy} onClick={generatePoster} className={cn(primaryBtn, "min-h-12 px-3 text-xs sm:text-sm")}>{posterBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}{posterBusy ? "生成中…" : "约课名片海报"}</button>
            <button type="button" onClick={() => { copyText(homeUrl); toast.success("约课主页链接已复制"); }} className={cn(secondaryBtn, "min-h-12 text-xs sm:text-sm")}><Copy className="h-4 w-4" />复制主页链接</button>
          </div>
        </div>
      </section>

      {dirty ? (
        <div className="sticky top-[68px] z-20 flex items-center justify-between rounded-2xl border border-[#BFE0D5] bg-[#EFF9F5]/95 px-4 py-2.5 text-xs text-[#0F766E] shadow-sm backdrop-blur">
          <span>设置有未保存的修改</span>
          <button type="button" onClick={saveNow} className="flex min-h-11 items-center gap-1 font-bold"><Save className="h-3.5 w-3.5" />立即保存</button>
        </div>
      ) : null}

      <section className="rounded-[26px] bg-white p-5">
        <SectionHeader title="基础配置" subtitle="取消时限会立即作用于所有学员端的自助取消" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="教练称呼"><input value={form.coachName} onChange={(e) => update({ coachName: e.target.value })} className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" /></Field>
          <Field label="微信号（展示在海报上）"><input value={form.wechatId} onChange={(e) => update({ wechatId: e.target.value })} className="font-num h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" /></Field>
        </div>
        <div className="mt-3">
          <Field label="开课前多少小时内不可自助取消（0-72 小时）">
            <div className="flex items-center gap-3">
              <input type="number" min={0} max={72} value={form.cancelHours} onChange={(e) => update({ cancelHours: Math.max(0, Math.min(72, Number(e.target.value))) })} className="font-num h-12 w-32 rounded-xl border border-[#D7E2DF] px-3 text-sm font-bold" />
              <div className="flex gap-1.5">{[3, 6, 12, 24].map((h) => <button key={h} type="button" onClick={() => update({ cancelHours: h })} className={cn("font-num min-h-11 rounded-lg px-2.5 text-xs font-semibold", form.cancelHours === h ? "bg-[#E6F4F1] text-[#0F766E]" : "bg-[#F2F5F4] text-[#71807B]")}>{h}h</button>)}</div>
            </div>
          </Field>
        </div>
      </section>

      <section className="rounded-[26px] bg-white p-5">
        <SectionHeader title="常用球馆列表" subtitle="时段和海报会自动使用球馆简称" right={<button type="button" onClick={() => setNewVenueOpen(true)} className="flex min-h-11 items-center gap-1 text-xs font-semibold text-[#0F766E]"><Plus className="h-3.5 w-3.5" />添加球馆</button>} />
        <div className="divide-y divide-[#EEF2F1]">
          {form.venues.map((v, idx) => (
            <div key={v.id} className="py-3 first:pt-0 last:pb-0">
              <div className="grid grid-cols-[1fr_110px] gap-2 sm:grid-cols-[1fr_150px_1fr]">
                <input value={v.name} onChange={(e) => updateVenue(idx, { name: e.target.value })} aria-label="球馆全称" className="h-11 rounded-xl border border-[#E0E8E6] px-3 text-xs font-semibold" />
                <input value={v.shortName} onChange={(e) => updateVenue(idx, { shortName: e.target.value })} aria-label="球馆简称" placeholder="简称" className="h-11 rounded-xl border border-[#E0E8E6] px-3 text-xs" />
                <input value={v.address} onChange={(e) => updateVenue(idx, { address: e.target.value })} aria-label="球馆详细地址" placeholder="详细地址（显示给学员）" className="col-span-2 h-11 rounded-xl border border-[#E0E8E6] px-3 text-xs sm:col-span-1" />
              </div>
              <div className="mt-1 flex justify-end">
                <button type="button" onClick={() => removeVenue(v)} className="flex min-h-11 items-center gap-1 px-2 text-[11px] text-[#9A7B77]"><Trash2 className="h-3 w-3" />移除</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[26px] bg-white p-5">
        <SectionHeader title="周排课模板" subtitle="设置每周固定档期后，可在排课看板一键铺开未来 7 天" right={<button type="button" onClick={addTemplate} className="flex min-h-11 items-center gap-1 text-xs font-semibold text-[#0F766E]"><Plus className="h-3.5 w-3.5" />新增档期</button>} />
        <div className="space-y-3">
          {form.templates.length ? form.templates.map((t) => (
            <div key={t.id} className="rounded-2xl border border-[#E5ECEA] bg-[#FAFCFB] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <select value={t.weekday} onChange={(e) => updateTemplate(t.id, { weekday: Number(e.target.value) })} aria-label="星期" className="h-10 rounded-xl border border-[#D7E2DF] bg-white px-2.5 text-xs font-semibold">
                    {[1, 2, 3, 4, 5, 6, 7].map((w) => <option key={w} value={w}>周{["", "一", "二", "三", "四", "五", "六", "日"][w]}</option>)}
                  </select>
                  <input type="time" value={t.startTime} onChange={(e) => updateTemplate(t.id, { startTime: e.target.value })} aria-label="开始时间" className="font-num h-10 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs" />
                  <span className="text-xs text-[#8E9894]">至</span>
                  <input type="time" value={t.endTime} onChange={(e) => updateTemplate(t.id, { endTime: e.target.value })} aria-label="结束时间" className="font-num h-10 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs" />
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex min-h-11 items-center gap-1 text-xs text-[#566761]"><input type="checkbox" checked={t.enabled} onChange={(e) => updateTemplate(t.id, { enabled: e.target.checked })} className="h-4 w-4 accent-[#0F766E]" />启用</label>
                  <button type="button" aria-label="删除该模板" onClick={() => update({ templates: form.templates.filter((x) => x.id !== t.id) })} className="flex h-11 w-11 items-center justify-center rounded-xl text-[#A27975]"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <select value={t.venueId} onChange={(e) => updateTemplate(t.id, { venueId: e.target.value })} className="h-10 min-w-0 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs">{form.venues.map((v) => <option key={v.id} value={v.id}>{v.shortName}</option>)}</select>
                <select value={t.classType} onChange={(e) => { const ct = e.target.value as ClassType; updateTemplate(t.id, { classType: ct, capacity: defaultCapacity(ct) }); }} className="h-10 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs">{CLASS_TYPES.map((ct) => <option key={ct} value={ct}>{ct}</option>)}</select>
                <label className="flex h-10 items-center gap-1 rounded-xl border border-[#D7E2DF] bg-white px-2 text-xs text-[#66736F]">上限<input type="number" min={1} max={12} value={t.capacity} onChange={(e) => updateTemplate(t.id, { capacity: Math.max(1, Number(e.target.value)) })} className="font-num w-full text-right font-bold text-[#24332E]" /></label>
              </div>
            </div>
          )) : <p className="rounded-2xl bg-[#F6F9F8] py-6 text-center text-xs text-[#87928E]">还没有周模板，点击右上角“新增档期”添加</p>}
        </div>
      </section>

      <section className="rounded-[26px] bg-white p-5">
        <SectionHeader title="快捷技术标签库" subtitle="写总结时一键勾选，也可在总结页临时新增" />
        <div className="flex flex-wrap gap-2">
          {form.techTags.map((tag) => (
            <span key={tag} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#EAF5F2] pl-3 pr-1 text-xs font-semibold text-[#0F766E]">
              {tag}<button type="button" aria-label={`删除标签${tag}`} onClick={() => update({ techTags: form.techTags.filter((t) => t !== tag) })} className="flex h-11 w-11 items-center justify-center text-[#4F8F82] hover:text-red-600"><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input value={newTag} onChange={(e) => setNewTag(e.target.value)} maxLength={20} placeholder="新增标签，如：反手高远" className="h-11 min-w-0 flex-1 rounded-xl border border-[#D7E2DF] px-3 text-xs" />
          <button type="button" onClick={() => { const t = newTag.trim(); if (!t) return; if (!form.techTags.includes(t)) update({ techTags: [...form.techTags, t] }); setNewTag(""); }} className={cn(secondaryBtn, "min-h-11 text-xs")}><Plus className="h-3.5 w-3.5" />添加</button>
        </div>
      </section>

      <div className="space-y-2.5">
        <button type="button" disabled={saveMutation.isPending} onClick={saveNow} className={cn(primaryBtn, "w-full")}><Save className="h-4 w-4" />{saveMutation.isPending ? "保存中…" : dirty ? "保存全部设置" : "保存当前设置"}</button>
        <button type="button" onClick={async () => {
          if (!(await saveNow())) return;
          try { const res = await generateWeek.mutateAsync({ token, days: 7 }); utils.coach.bootstrap.invalidate(); toast.success(`已保存模板并生成未来 7 天课表（新增 ${res.created} 个时段）`); } catch (e) { toast.error(e instanceof Error ? e.message : "生成课表失败"); }
        }} className={cn(secondaryBtn, "w-full")}><Wand2 className="h-4 w-4 text-[#0F766E]" />保存设置并立即生成未来 7 天课表</button>
      </div>

      <section className="rounded-[26px] bg-white p-5">
        <SectionHeader title="修改管理口令" subtitle="建议定期更换，至少 8 位字符，可混合字母与数字；修改后其他设备需重新登录" />
        <div className="space-y-2.5">
          <input type="password" value={oldPwd} onChange={(e) => setOldPwd(e.target.value)} placeholder="输入当前管理口令" className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" />
          <div className="grid grid-cols-2 gap-2.5">
            <input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="新口令（至少 8 位）" className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" />
            <input type="password" value={newPwd2} onChange={(e) => setNewPwd2(e.target.value)} placeholder="再次确认新口令" className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" />
          </div>
          <button type="button" disabled={changePassword.isPending} onClick={() => {
            if (newPwd.length < 8) return toast.error("新口令至少 8 位，建议字母加数字");
            if (newPwd !== newPwd2) return toast.error("两次输入的新口令不一致");
            changePassword.mutate({ token, oldPassword: oldPwd, newPassword: newPwd });
          }} className={cn(secondaryBtn, "w-full")}><KeyRound className="h-4 w-4" />确认修改管理口令</button>
        </div>
      </section>

      <section className="rounded-[26px] border border-[#ECE5D9] bg-[#FFFCF7] p-5">
        <SectionHeader title="演示数据管理" subtitle={`当前含 ${demoCounts.students} 名演示学员、${demoCounts.slots} 个演示时段`} />
        <p className="text-xs leading-relaxed text-[#786F61]">清空操作只会删除标记为“演示”的学员、时段及其关联预约、总结与课时流水；你自己新建的真实学员和课程不会被删除。清空后不会重复自动生成。</p>
        {demoCounts.students || demoCounts.slots ? (
          confirmDemo ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmDemo(false)} className={secondaryBtn}>再想想</button>
              <button type="button" disabled={clearDemo.isPending} onClick={() => clearDemo.mutate({ token })} className="min-h-11 rounded-2xl bg-red-600 px-3 text-xs font-bold text-white">确认清空演示数据</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDemo(true)} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white text-xs font-semibold text-red-600"><Trash2 className="h-4 w-4" />清空演示数据</button>
          )
        ) : <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]"><Check className="h-4 w-4" />演示数据已清空，当前全部是正式业务数据</p>}
      </section>

      <div className="pt-1 text-center">
        <button type="button" onClick={onLogout} className="min-h-12 px-6 text-sm font-medium text-[#7A8681]">退出教练管理端</button>
        <p className="mt-1 flex items-center justify-center gap-1 text-[11px] text-[#9AA39F]"><Share2 className="h-3 w-3" />云端数据库实时同步 · 关闭页面数据不丢失</p>
      </div>

      <AppSheet open={newVenueOpen} onOpenChange={setNewVenueOpen} title="添加常用球馆" description="球馆简称会紧凑地显示在预约时段格上">
        <div className="space-y-3">
          <Field label="球馆全称"><input value={nvName} onChange={(e) => setNvName(e.target.value)} placeholder="例如：望京羽球馆" className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" /></Field>
          <Field label="球馆简称"><input value={nvShort} onChange={(e) => setNvShort(e.target.value)} placeholder="例如：望京馆" maxLength={12} className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" /></Field>
          <Field label="详细地址"><input value={nvAddr} onChange={(e) => setNvAddr(e.target.value)} placeholder="街道门牌与场馆楼层（方便学员导航）" className="h-12 w-full rounded-xl border border-[#D7E2DF] px-3 text-sm" /></Field>
          <button type="button" onClick={() => {
            if (!nvName.trim() || !nvShort.trim()) return toast.error("请填写球馆全称和简称");
            const v: Venue = { id: `v${Date.now().toString(36)}`, name: nvName.trim(), shortName: nvShort.trim(), address: nvAddr.trim() };
            update({ venues: [...form.venues, v] });
            setNvName(""); setNvShort(""); setNvAddr(""); setNewVenueOpen(false);
          }} className={cn(primaryBtn, "w-full")}>加入球馆列表</button>
        </div>
      </AppSheet>

      <PosterModal dataUrl={posterUrl} open={posterOpen} onOpenChange={setPosterOpen} filename={`约课名片-${form.coachName}.png`} />
    </div>
  );

  function updateVenue(index: number, patch: Partial<Venue>) {
    update({ venues: form.venues.map((v, i) => (i === index ? { ...v, ...patch } : v)) });
  }
  function removeVenue(venue: Venue) {
    if (form.venues.length <= 1) return toast.error("至少保留一个常用球馆");
    if (form.templates.some((t) => t.venueId === venue.id)) return toast.error("该球馆仍被周模板引用，请先删除或修改对应周模板");
    update({ venues: form.venues.filter((v) => v.id !== venue.id) });
  }
  function addTemplate() {
    const t: WeeklyTemplate = { id: `t-${Date.now().toString(36)}`, weekday: 6, startTime: "10:00", endTime: "11:00", venueId: form.venues[0]?.id || "", classType: "1v1", capacity: 1, includesVenueFee: false, enabled: true };
    update({ templates: [...form.templates, t] });
  }
  function updateTemplate(id: string, patch: Partial<WeeklyTemplate>) {
    update({ templates: form.templates.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#55645F]">{label}</span>{children}</label>;
}
