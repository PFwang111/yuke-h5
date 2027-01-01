import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppSheet, primaryBtn, secondaryBtn } from "@/components/AppPrimitives";
import { copyText } from "@/lib/appUtils";

/**
 * Copies text with honest success/failure feedback. When the browser or WeChat
 * WebView blocks programmatic clipboard writes, opens a selectable sheet so the
 * user can long-press to copy instead of getting a false "已复制" toast.
 */
export function useCopyWithFallback() {
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!fallbackText) return;
    const timer = setTimeout(() => {
      const el = areaRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.select();
      el.setSelectionRange(0, el.value.length);
    }, 180);
    return () => clearTimeout(timer);
  }, [fallbackText]);

  const copyWithFeedback = async (text: string, successMessage: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const ok = await copyText(text);
      if (ok) toast.success(successMessage);
      else setFallbackText(text);
    } finally {
      busyRef.current = false;
    }
  };

  const copyFallbackSheet = (
    <AppSheet
      open={Boolean(fallbackText)}
      onOpenChange={(v) => { if (!v) setFallbackText(null); }}
      title="请手动复制邀请内容"
      description="当前浏览器限制了自动写入剪贴板，下方内容已为你选中，请长按文字选择「复制」后粘贴到微信"
    >
      <textarea
        ref={areaRef}
        readOnly
        value={fallbackText || ""}
        aria-label="待复制邀请内容"
        className="h-40 w-full rounded-2xl border border-[#9AD3C5] bg-white p-3.5 text-sm leading-relaxed text-[#123C37] outline-none"
      />
      <div className="mt-3 space-y-2.5">
        <button
          type="button"
          onClick={async () => {
            if (!fallbackText) return;
            const ok = await copyText(fallbackText);
            if (ok) {
              setFallbackText(null);
              toast.success("已复制，去微信粘贴发送即可");
            } else {
              toast("请长按上方文本框，选择「全选」后再点「复制」");
            }
          }}
          className={`${primaryBtn} w-full`}
        >
          再试一次自动复制
        </button>
        <button type="button" onClick={() => setFallbackText(null)} className={`${secondaryBtn} w-full`}>关闭</button>
      </div>
    </AppSheet>
  );

  return { copyWithFeedback, copyFallbackSheet };
}
