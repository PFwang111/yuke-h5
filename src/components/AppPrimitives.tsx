import type { ReactNode } from "react";
import { Download, Loader2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { downloadDataUrl } from "@/lib/appUtils";

export function AppMark({ size = 36, inverse = false }: { size?: number; inverse?: boolean }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-xl", inverse ? "bg-white/15 text-white" : "bg-[#0F766E] text-white")}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" width={size * 0.66} height={size * 0.66} fill="none">
        <path d="M8 5h16l-4.2 13h-7.6L8 5Z" fill="currentColor" opacity=".94" />
        <path d="M12 6l2.5 11M20 6l-2.5 11M16 6v12" stroke={inverse ? "#0F766E" : "#0F766E"} strokeWidth="1.2" />
        <rect x="11" y="18" width="10" height="2.6" rx="1" fill="#B7F2DA" />
        <path d="M11.5 21h9c0 3-2 4.5-4.5 4.5S11.5 24 11.5 21Z" fill="#F3C77A" />
      </svg>
    </span>
  );
}

export function AppSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "sheet-enter fixed inset-x-0 bottom-0 top-auto left-0 max-h-[92dvh] w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-t-[28px] border-0 bg-[#F8FAFC] p-0 shadow-2xl outline-none duration-200",
          "sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px]",
          wide ? "sm:max-w-[720px]" : "sm:max-w-[540px]",
        )}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#E6ECEB] bg-[#F8FAFC]/95 px-5 pb-4 pt-4 backdrop-blur-xl">
          <div className="min-w-0 pt-1">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D5DEDC] sm:hidden" />
            <DialogTitle className="pr-10 text-lg font-bold tracking-[-0.02em] text-[#181B1F]">{title}</DialogTitle>
            {description ? <DialogDescription className="mt-1 text-xs leading-relaxed text-[#66727A]">{description}</DialogDescription> : null}
          </div>
          <DialogPrimitiveClose />
        </div>
        <div className="px-5 pt-4 pb-[max(3.5rem,calc(3rem+env(safe-area-inset-bottom)))]">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

function DialogPrimitiveClose() {
  return (
    <DialogCloseButton />
  );
}

import { DialogClose } from "@/components/ui/dialog";
function DialogCloseButton() {
  return (
    <DialogClose className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#EDF1F2] text-[#465057] transition hover:bg-[#E1E8E7] active:scale-95" aria-label="关闭">
      <X className="h-5 w-5" />
    </DialogClose>
  );
}

export function PosterModal({
  dataUrl,
  open,
  onOpenChange,
  filename = "羽课海报.png",
}: {
  dataUrl: string | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  filename?: string;
}) {
  return (
    <AppSheet open={open} onOpenChange={onOpenChange} title="图片已生成" description="微信内可直接长按图片，保存到相册或转发给好友" wide>
      <div className="mx-auto max-w-[420px]">
        {dataUrl ? (
          <img src={dataUrl} alt="羽课生成的分享长图" className="w-full rounded-2xl border border-[#DCE6E3] bg-white shadow-sm" />
        ) : (
          <div className="flex h-64 items-center justify-center text-sm text-[#66727A]"><Loader2 className="mr-2 h-5 w-5 animate-spin" />正在绘制图片…</div>
        )}
        <p className="mt-4 text-center text-sm font-semibold text-[#0F766E]">长按图片保存或转发给好友</p>
        {dataUrl ? (
          <button
            type="button"
            onClick={() => downloadDataUrl(filename, dataUrl)}
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#C9DAD6] bg-white text-sm font-semibold text-[#1E3D37] transition active:scale-[0.99]"
          >
            <Download className="h-4 w-4" />下载图片（电脑端适用）
          </button>
        ) : null}
      </div>
    </AppSheet>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="rounded-[24px] border border-dashed border-[#CEDAD7] bg-white/70 px-6 py-10 text-center">
      <div className="mx-auto mb-4 h-12 w-20 rounded-lg border-2 border-[#B8D4CC] relative">
        <span className="absolute inset-x-0 top-1/2 h-[1.5px] bg-[#B8D4CC]" />
      </div>
      <p className="font-semibold text-[#2A3533]">{title}</p>
      {hint ? <p className="mx-auto mt-1.5 max-w-xs text-sm text-[#6D787E]">{hint}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function LoadingScreen() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F5F7F8]">
      <div className="text-center">
        <AppMark size={56} />
        <p className="mt-4 font-semibold text-[#183B35]">正在同步球场课表…</p>
        <p className="mt-1 text-xs text-[#74807E]">云端课时与预约实时连接中</p>
      </div>
    </div>
  );
}

export function SectionHeader({ title, right, subtitle }: { title: string; right?: ReactNode; subtitle?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[#181B1F]">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-[#6D787E]">{subtitle}</p> : null}
      </div>
      {right}
    </div>
  );
}

export const primaryBtn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#0F766E] px-5 text-[15px] font-semibold text-white transition hover:bg-[#0B665F] active:scale-[0.985] disabled:opacity-50";
export const secondaryBtn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[#D5E1DE] bg-white px-4 text-sm font-semibold text-[#263C37] transition hover:bg-[#F3F8F6] active:scale-[0.985] disabled:opacity-50";

export function BottomDock<T extends string>({
  items,
  active,
  onChange,
}: {
  items: Array<{ key: T; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }>;
  active: T;
  onChange: (key: T) => void;
}) {
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[680px] px-0" aria-label="底部主导航" style={{ bottom: "calc(3.5rem + env(safe-area-inset-bottom))" }}>
      <div className="pointer-events-auto flex items-center justify-around rounded-[24px] border border-[#E0E8E6] bg-white/96 px-2 py-1.5 shadow-[0_8px_30px_rgba(20,50,45,0.12)] backdrop-blur-xl sm:rounded-full sm:px-3 sm:py-2 sm:shadow-[0_12px_40px_rgba(20,50,45,0.14)]">
        {items.map((item) => {
          const Icon = item.icon;
          const selected = item.key === active;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.key)}
              aria-current={selected ? "page" : undefined}
              className={cn(
                "relative flex min-h-[54px] min-w-[68px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] transition active:scale-95 sm:min-w-0",
                selected ? "font-semibold text-[#0F766E]" : "font-medium text-[#6F7B77] hover:text-[#263B36]",
              )}
            >
              <span className={cn("relative flex items-center justify-center rounded-full px-3 py-0.5 transition", selected && "bg-[#D5EFEF]")}>
                <Icon className="h-5 w-5" />
                {item.badge ? <span className="font-num absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D97706] px-1 text-[9px] font-bold text-white">{item.badge > 99 ? "99+" : item.badge}</span> : null}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
