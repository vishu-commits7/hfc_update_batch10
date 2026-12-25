import React, { useState, useEffect } from "react";
import { Loader2, Mail, Lock, User as UserIcon, ArrowLeft, CheckCircle2, Eye, EyeOff, AlertCircle } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../core/firebase";
import { signUp, logIn, logInWithGoogle, logInAsGuest, resetPassword, friendlyAuthError } from "../../core/useAuth";
import { track } from "../../core/track";
import { EV } from "../../core/analyticsEvents";
import { getAuthGate } from "../../core/flags";
import { useT, tSplit } from "../../i18n";
import { ContentPolicySheet } from "../safety/ContentPolicy";
import LanguageSwitch from "../../shared/LanguageSwitch";

interface AuthScreenProps {
  onBack: () => void;
  onAuthed: () => void;
  /** Login-first: hides Back and guest access. */
  required?: boolean;
}

type Mode = "login" | "signup" | "reset";

function AuthScreenInner({ onBack, onAuthed, required = false }: AuthScreenProps) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPolicy, setShowPolicy] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  // funnel: how many people see this screen, tap a sign-in method, and finish. `gate` says which gate mode they were in.
  useEffect(() => { track(EV.signinShown, { gate: required ? getAuthGate() : "optional" }); }, [required]);

  // Automatically advance if already authenticated or returning from mobile Google redirect
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) {
        onAuthed();
      }
    });
    return unsub;
  }, [onAuthed]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        track(EV.signinStarted, { method: "email" });
        await logIn(email.trim(), password);
        track(EV.signinCompleted, { method: "email" });
        onAuthed();
      } else if (mode === "signup") {
        if (!displayName.trim()) throw new Error(t("auth.err.alias"));
        track(EV.signinStarted, { method: "email" });
        await signUp(email.trim(), password, displayName.trim());
        track(EV.signinCompleted, { method: "email" });
        onAuthed();
      } else {
        await resetPassword(email.trim());
        setResetSent(true);
      }
    } catch (err) {
      setError(err instanceof Error && !("code" in err) ? err.message : friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleBusy(true);
    track(EV.signinStarted, { method: "google" });

    // The native account picker can legitimately stay open for a while.
    const timeoutTimer = setTimeout(() => {
      setGoogleBusy(false);
      setError(t("auth.err.slow"));
    }, 120000);

    try {
      const user = await logInWithGoogle();
      clearTimeout(timeoutTimer);
      if (user) {
        track(EV.signinCompleted, { method: "google" });
        onAuthed();
      }
    } catch (err: any) {
      clearTimeout(timeoutTimer);
      console.warn("Google sign-in attempt failed:", err);
      const friendly = friendlyAuthError(err);
      setError(friendly);
    } finally {
      clearTimeout(timeoutTimer);
      setGoogleBusy(false);
    }
  };

  const handleGuestSignIn = async () => {
    setError(null);
    setGuestBusy(true);
    track(EV.signinStarted, { method: "guest" });
    try {
      await logInAsGuest();
      track(EV.signinCompleted, { method: "guest" });
      onAuthed();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setGuestBusy(false);
    }
  };

  const isStorageBlocked = !!error && (error === t("auth.err.storage") || error === t("auth.err.popup"));
  const isAlreadyExists = !!error && error === t("auth.err.exists");

  return (
    <div
      className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-between overflow-x-hidden px-5 text-ink animate-fade-in"
      style={{
        paddingTop: "max(0.75rem, calc(env(safe-area-inset-top, 0px) + 8px))",
        paddingBottom: "max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 16px))",
      }}
    >
      {/* Single balanced header row */}
      <div className="flex items-center justify-between">
        {required ? (
          <div className="flex items-center gap-2">
            <img src="/app-logo.jpg" alt="Apex Pulse" className="h-8 w-8 rounded-xl border border-line object-cover" />
            <span className="font-display text-sm font-bold tracking-tight text-ink">
              APEX <span className="text-volt">PULSE</span>
            </span>
          </div>
        ) : (
          <button
            onClick={onBack}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-carbon text-ink-2 transition hover:border-line-strong hover:text-ink active:scale-[0.98]"
            aria-label={t("common.back")}
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>
        )}
        <LanguageSwitch />
      </div>

      {/* Centered streamlined auth container */}
      <div className="mt-6 mb-auto py-2 sm:my-auto sm:rounded-[28px] sm:border sm:border-line sm:bg-carbon sm:p-7 sm:shadow-sm">
        <div className="mb-5">
          {!required && (
            <img src="/app-logo.jpg" alt="Apex Pulse" className="mb-3 h-11 w-11 rounded-2xl border border-line object-cover" />
          )}
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            {mode === "login" ? t("auth.signIn") : mode === "signup" ? t("auth.create") : t("auth.forgot")}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            {mode === "login" && t("auth.sub.login")}
            {mode === "signup" && t("auth.sub.signup")}
            {mode === "reset" && t("auth.sub.reset")}
          </p>
        </div>

        {/* 1-Tap Google Sign-In */}
        {mode !== "reset" && (
          <div className="mb-4">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleBusy || busy || guestBusy}
              className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl border border-line-strong bg-carbon px-4 text-sm font-semibold text-ink transition hover:border-volt/50 active:scale-[0.98] disabled:opacity-50 sm:bg-graphite"
            >
              {googleBusy ? (
                <Loader2 className="h-4 w-4 animate-spin text-volt" strokeWidth={1.5} />
              ) : (
                <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
              )}
              <span>{t("auth.google")}</span>
            </button>

            <div className="relative my-4 flex items-center justify-center">
              <div className="w-full border-t border-line" />
              <span className="absolute bg-void px-3 text-[11px] font-medium lowercase text-ink-3 sm:bg-carbon">
                or
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-2xl border border-gold/30 bg-gold/10 p-3 text-xs text-ink">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} />
              <div className="flex-1">
                <p className="font-semibold">{error}</p>
                {isAlreadyExists && (
                  <button
                    type="button"
                    onClick={() => { setMode("login"); setError(null); }}
                    className="mt-2 inline-flex min-h-[34px] items-center rounded-lg bg-volt px-3 text-[11px] font-bold text-void"
                  >
                    {t("auth.switchToSignIn")}
                  </button>
                )}
                {isStorageBlocked && !required && (
                  <button
                    type="button"
                    onClick={handleGuestSignIn}
                    className="mt-2 inline-flex min-h-[34px] items-center rounded-lg bg-gold px-2.5 text-[11px] font-bold text-void"
                  >
                    {t("auth.guestInstead")}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {resetSent ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald/30 bg-emerald/10 p-5 text-center">
            <CheckCircle2 className="h-7 w-7 text-emerald" strokeWidth={1.5} />
            <p className="text-sm font-semibold text-ink">
              {tSplit("auth.resetSent", "email")[0]}<span className="text-volt underline">{email}</span>{tSplit("auth.resetSent", "email")[1]}
            </p>
            <button
              onClick={() => { setMode("login"); setResetSent(false); }}
              className="min-h-[36px] text-xs font-semibold text-volt underline"
            >
              {t("auth.backToSignIn")}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {mode === "signup" && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                  {t("auth.athleteName")}
                </span>
                <div className="flex min-h-[46px] items-center gap-2.5 rounded-2xl border border-line bg-carbon px-3.5 transition focus-within:border-volt sm:bg-graphite">
                  <UserIcon className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.5} />
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t("auth.athletePlaceholder")}
                    className="w-full bg-transparent py-2 text-sm text-ink placeholder-ink-3 outline-none"
                    required
                  />
                </div>
              </label>
            )}

            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                {t("auth.email")}
              </span>
              <div className="flex min-h-[46px] items-center gap-2.5 rounded-2xl border border-line bg-carbon px-3.5 transition focus-within:border-volt sm:bg-graphite">
                <Mail className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.5} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="athlete@gmail.com"
                  className="w-full bg-transparent py-2 text-sm text-ink placeholder-ink-3 outline-none"
                  required
                />
              </div>
            </label>

            {mode !== "reset" && (
              <label className="block">
                <span className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                  <span>{t("auth.password")}</span>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => { setMode("reset"); setError(null); }}
                      className="normal-case font-medium text-ink-2 transition hover:text-ink"
                    >
                      {t("auth.forgot")}
                    </button>
                  )}
                </span>
                <div className="flex min-h-[46px] items-center gap-2.5 rounded-2xl border border-line bg-carbon pl-3.5 pr-1 transition focus-within:border-volt sm:bg-graphite">
                  <Lock className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.5} />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("auth.passwordPlaceholder")}
                    className="w-full bg-transparent py-2 text-sm text-ink placeholder-ink-3 outline-none"
                    required
                    minLength={6}
                  />
                  <button
                    aria-label={showPassword ? t("auth.hidePw") : t("auth.showPw")}
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center text-ink-3 hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" strokeWidth={1.5} /> : <Eye className="h-4 w-4" strokeWidth={1.5} />}
                  </button>
                </div>
              </label>
            )}

            <button
              type="submit"
              disabled={busy || googleBusy || guestBusy}
              className="mt-1 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-volt py-3 text-sm font-bold text-void transition active:scale-[0.98] disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />}
              {mode === "login" ? t("auth.signIn") : mode === "signup" ? t("auth.create") : t("auth.sendReset")}
            </button>

            {mode === "signup" && (
              <p className="text-center text-[11px] leading-relaxed text-ink-3">
                {tSplit("auth.policyLine", "link")[0]}
                <button type="button" onClick={() => setShowPolicy(true)} className="font-semibold text-ink underline underline-offset-2">
                  {t("policy.title")}
                </button>
                {tSplit("auth.policyLine", "link")[1]}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Single clean mode-switch footer */}
      <div className="space-y-2 pt-2 text-center">
        {mode === "login" && (
          <button
            type="button"
            onClick={() => { setMode("signup"); setError(null); }}
            className="min-h-[36px] text-xs font-semibold text-ink-2 transition hover:text-ink"
          >
            New athlete? <span className="font-bold text-volt">{t("auth.create")}</span>
          </button>
        )}
        {mode === "signup" && (
          <button
            type="button"
            onClick={() => { setMode("login"); setError(null); }}
            className="min-h-[36px] text-xs font-semibold text-volt transition"
          >
            {t("auth.haveAccount")}
          </button>
        )}
        {mode === "reset" && (
          <button
            type="button"
            onClick={() => { setMode("login"); setError(null); }}
            className="min-h-[36px] text-xs font-semibold text-volt transition"
          >
            {t("auth.backToSignIn")}
          </button>
        )}

        {!required && (
          <div>
            <button
              type="button"
              onClick={handleGuestSignIn}
              disabled={busy || googleBusy || guestBusy}
              className="min-h-[34px] text-xs font-medium text-ink-3 transition hover:text-ink disabled:opacity-50"
            >
              {guestBusy ? "…" : t("auth.guest")}
            </button>
          </div>
        )}
      </div>

      {showPolicy && <ContentPolicySheet onClose={() => setShowPolicy(false)} />}
    </div>
  );
}

const AuthScreen = React.memo(AuthScreenInner);
export default AuthScreen;
