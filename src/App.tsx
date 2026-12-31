import { useEffect, useState } from "react";
import { Toaster, toast } from "sonner";
import { resetAppCache, trpc } from "@/providers/trpc";
import type { StudentProfile } from "@contracts/app";
import { AuthGate } from "@/components/AuthGate";
import { StudentApp } from "@/components/StudentApp";
import { CoachApp } from "@/components/CoachApp";
import { LoadingScreen } from "@/components/AppPrimitives";

const SESSION_KEY = "yuke_session_v1";

type Session = { role: "student" | "coach"; token: string; student?: StudentProfile };

function readSavedToken() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string };
    return typeof parsed.token === "string" ? parsed.token : null;
  } catch {
    return null;
  }
}

function saveToken(token: string, role: string) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, role }));
}

export default function App() {
  const initialSearch = new URLSearchParams(window.location.search);
  const [urlPasscode] = useState(() => initialSearch.get("u"));
  const [urlCoachCode] = useState(() => initialSearch.get("c"));
  const [urlSummary] = useState(() => Number(initialSearch.get("summary")) || null);
  const isCoachPath = window.location.pathname.startsWith("/coach");

  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [summaryTarget, setSummaryTarget] = useState<number | null>(urlSummary);
  const [savedToken, setSavedToken] = useState(() => readSavedToken());
  const [legacyCoachCode, setLegacyCoachCode] = useState<string | null>(null);
  const [forceCoachGate, setForceCoachGate] = useState(isCoachPath && !urlPasscode);

  const meQuery = trpc.auth.me.useQuery(
    { token: savedToken || "" },
    { enabled: Boolean(savedToken), retry: false, staleTime: 5 * 60 * 1000 },
  );
  const legacyQuery = trpc.auth.legacyPasscodeCoach.useQuery(
    { code: urlPasscode || "" },
    { enabled: Boolean(urlPasscode && /^\d{4}$/.test(urlPasscode)) && !savedToken, retry: false, staleTime: Infinity },
  );
  const logoutMutation = trpc.auth.logout.useMutation();

  useEffect(() => {
    if (urlPasscode) {
      // Strip passcode from URL immediately so it never stays in history or gets forwarded again.
      window.history.replaceState({}, "", urlCoachCode ? `/?c=${encodeURIComponent(urlCoachCode)}` : "/");
      if (!savedToken) {
        toast("安全升级：口令链接已改为验证一次进入", {
          description: "为保护你的课时安全，打开口令链接不再直接登录。输入 4 位专属口令验证后，本机以后免密直达。",
          duration: 6500,
        });
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (legacyQuery.data?.coachCode) setLegacyCoachCode(legacyQuery.data.coachCode);
  }, [legacyQuery.data]);

  useEffect(() => {
    if (urlPasscode && !savedToken && /^\d{4}$/.test(urlPasscode)) {
      if (!legacyQuery.isLoading || legacyQuery.isError) setBooting(false);
      return;
    }
    if (!savedToken) setBooting(false);
  }, [urlPasscode, savedToken, legacyQuery.isLoading, legacyQuery.isError]);

  useEffect(() => {
    if (!savedToken) return;
    if (meQuery.data) {
      if (meQuery.data.role === "coach") {
        setSession({ role: "coach", token: savedToken });
      } else if (meQuery.data.student && !isCoachPath) {
        setSession({ role: "student", token: savedToken, student: meQuery.data.student });
      } else {
        localStorage.removeItem(SESSION_KEY);
        setForceCoachGate(true);
      }
      setBooting(false);
    } else if (meQuery.isError) {
      localStorage.removeItem(SESSION_KEY);
      setBooting(false);
    }
  }, [savedToken, meQuery.data, meQuery.isError, isCoachPath]);

  const clearSession = () => {
    const oldToken = session?.token || savedToken;
    if (oldToken) logoutMutation.mutate({ token: oldToken });
    setSavedToken(null);
    resetAppCache();
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setSummaryTarget(null);
  };

  if (booting) return <LoadingScreen />;

  return (
    <>
      {session?.role === "student" && session.student ? (
        <StudentApp
          token={session.token}
          initialStudent={session.student}
          initialSummaryId={summaryTarget}
          onSwitchAccount={() => { clearSession(); setForceCoachGate(false); }}
          onSwitchToCoach={() => { clearSession(); setForceCoachGate(true); if (window.location.pathname !== "/coach") window.history.replaceState({}, "", "/coach"); }}
        />
      ) : session?.role === "coach" ? (
        <CoachApp token={session.token} onLogout={() => { clearSession(); setForceCoachGate(true); }} />
      ) : (
        <AuthGate
          initialCoachCode={legacyCoachCode || urlCoachCode}
          initialStudentIntent={Boolean(urlPasscode && !savedToken)}
          openCoachInitially={forceCoachGate}
          onStudentAuth={(data) => { resetAppCache(); setSavedToken(null); saveToken(data.token, "student"); setForceCoachGate(false); setSession({ role: "student", token: data.token, student: data.student }); if (window.location.pathname !== "/") window.history.replaceState({}, "", "/"); }}
          onCoachAuth={(token) => { resetAppCache(); setSavedToken(null); saveToken(token, "coach"); setSession({ role: "coach", token }); if (window.location.pathname !== "/coach") window.history.replaceState({}, "", "/coach"); }}
        />
      )}
      <Toaster position="top-center" richColors toastOptions={{ style: { borderRadius: "16px", fontSize: "13px", maxWidth: "92vw" } }} />
    </>
  );
}
