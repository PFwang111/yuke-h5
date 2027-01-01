import { useEffect, useState } from "react";
import { Toaster } from "sonner";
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
  const inviteMode = Boolean(urlPasscode && /^\d{4}$/.test(urlPasscode));

  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(!inviteMode);
  const [summaryTarget, setSummaryTarget] = useState<number | null>(urlSummary);
  const [savedToken, setSavedToken] = useState(() => readSavedToken());
  const [legacyCoachCode, setLegacyCoachCode] = useState<string | null>(null);
  const [forceCoachGate, setForceCoachGate] = useState(isCoachPath && !inviteMode);

  const meQuery = trpc.auth.me.useQuery(
    { token: savedToken || "" },
    { enabled: Boolean(savedToken && !inviteMode), retry: false, staleTime: 5 * 60 * 1000 },
  );
  const legacyQuery = trpc.auth.legacyPasscodeCoach.useQuery(
    { code: urlPasscode || "" },
    { enabled: Boolean(inviteMode && !urlCoachCode), retry: false, staleTime: Infinity },
  );
  const logoutMutation = trpc.auth.logout.useMutation();

  useEffect(() => {
    if (urlPasscode) {
      // Strip passcode from address bar immediately; keep it in memory to prefill the one-tap join card.
      window.history.replaceState({}, "", urlCoachCode ? `/?c=${encodeURIComponent(urlCoachCode)}` : "/");
      setBooting(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (legacyQuery.data?.coachCode) setLegacyCoachCode(legacyQuery.data.coachCode);
  }, [legacyQuery.data]);

  useEffect(() => {
    if (inviteMode) {
      setBooting(false);
      return;
    }
    if (!savedToken) setBooting(false);
  }, [inviteMode, savedToken]);

  useEffect(() => {
    if (!savedToken || inviteMode) return;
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
  }, [savedToken, inviteMode, meQuery.data, meQuery.isError, isCoachPath]);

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
          initialCoachCode={urlCoachCode || legacyCoachCode}
          initialPasscode={inviteMode ? urlPasscode : null}
          initialStudentIntent={inviteMode}
          hasSavedSession={Boolean(savedToken)}
          openCoachInitially={forceCoachGate && !inviteMode}
          onStudentAuth={(data) => { resetAppCache(); setSavedToken(null); saveToken(data.token, "student"); setForceCoachGate(false); setSession({ role: "student", token: data.token, student: data.student }); window.history.replaceState({}, "", "/"); }}
          onCoachAuth={(token) => { resetAppCache(); setSavedToken(null); saveToken(token, "coach"); setSession({ role: "coach", token }); window.history.replaceState({}, "", "/coach"); }}
        />
      )}
      <Toaster position="top-center" richColors toastOptions={{ style: { borderRadius: "16px", fontSize: "13px", maxWidth: "92vw" } }} />
    </>
  );
}
