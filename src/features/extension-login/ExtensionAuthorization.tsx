import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  Clock,
  Loader2,
  Lock,
  LogIn,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LanguageSwitcher } from "../../components/LanguageSwitcher";
import { ThemeToggle } from "../../components/ThemeToggle";
import { getAccountSession, type AccountSession } from "../auth/api";
import { getSessionToken, setSessionToken } from "../auth/session";
import { useResendCountdown, retrySeconds } from "../auth/hooks";
import { ApiError } from "../../lib/api";
import { getLocale } from "../../paraglide/runtime.js";
import * as m from "../../paraglide/messages.js";
import {
  decideExtensionLogin,
  extensionErrorMessage,
  reviewExtensionLogin,
  type ExtensionReview,
} from "./api";

type BridgeTone =
  "ready" | "auth" | "loading" | "approved" | "denied" | "error";

function isAuthFailure(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 401 ||
      (error.status === 403 && !error.code.startsWith("EXTENSION_LOGIN_")) ||
      error.code === "EXTENSION_LOGIN_APPROVAL_INVALID")
  );
}

function accountInitial(email: string): string {
  const ch = email.trim().charAt(0);
  return ch ? ch.toUpperCase() : "L";
}

function formatExpiry(expiresAt: string): string {
  const date = new Date(expiresAt);
  try {
    return new Intl.DateTimeFormat(getLocale(), {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toLocaleString(getLocale());
  }
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function ConnectionBridge({ tone }: { tone: BridgeTone }) {
  return (
    <div className={`ext-bridge is-${tone}`} aria-hidden="true">
      <div className="ext-bridge-node ext-bridge-brand">
        <img src="/images/lateron-app-icon.png" alt="" width={52} height={52} />
      </div>

      <div className="ext-bridge-track">
        <span className="ext-bridge-rail" />
        <span className="ext-bridge-badge">
          {tone === "loading" ? (
            <Loader2 size={13} className="is-spinning" />
          ) : tone === "approved" ? (
            <Check size={14} strokeWidth={2.5} />
          ) : tone === "denied" ? (
            <X size={14} strokeWidth={2.5} />
          ) : tone === "error" ? (
            <AlertCircle size={14} />
          ) : tone === "auth" ? (
            <Lock size={13} />
          ) : (
            <ArrowLeftRight size={13} />
          )}
        </span>
        <span className="ext-bridge-rail" />
      </div>

      <div className="ext-bridge-node ext-bridge-client">
        <Puzzle size={22} strokeWidth={1.75} />
      </div>
    </div>
  );
}

function ExtensionAuthLayout({
  tone,
  title,
  subtitle,
  headRole,
  busy = false,
  children,
}: {
  tone: BridgeTone;
  title: string;
  subtitle?: string;
  headRole?: "status";
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="ext-auth-page">
      <main className="ext-auth-stage">
        <section className="ext-auth-card" aria-busy={busy}>
          <ConnectionBridge tone={tone} />
          <header className="ext-auth-head" role={headRole}>
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </header>
          <div className="ext-auth-body">{children}</div>
        </section>
      </main>

      <footer className="ext-auth-dock">
        <LanguageSwitcher placement="up" />
        <ThemeToggle />
      </footer>
    </div>
  );
}

function LoadingDetailsSkeleton({ label }: { label: string }) {
  return (
    <>
      <div className="ext-details" aria-hidden="true">
        <div className="ext-skeleton-row">
          <span className="skeleton-line" style={{ width: 68 }} />
          <span className="skeleton-line" style={{ width: 156 }} />
        </div>
        <div className="ext-skeleton-row">
          <span className="skeleton-line" style={{ width: 64 }} />
          <span className="skeleton-line" style={{ width: 128 }} />
        </div>
        <div className="ext-skeleton-row">
          <span className="skeleton-line" style={{ width: 60 }} />
          <span className="skeleton-line" style={{ width: 112 }} />
        </div>
      </div>
      <p className="ext-loading-status" role="status">
        <Loader2 size={14} className="is-spinning" aria-hidden="true" />
        <span>{label}</span>
      </p>
    </>
  );
}

export function ExtensionAuthorizationFallback() {
  return (
    <ExtensionAuthLayout
      tone="loading"
      title={m.extension_title()}
      subtitle={m.extension_subtitle()}
      busy
    >
      <LoadingDetailsSkeleton label={m.account_loading()} />
    </ExtensionAuthLayout>
  );
}

export function ExtensionAuthorization({
  userCode,
  token,
}: {
  userCode?: string;
  token: string | null;
}) {
  const [session, setSession] = useState<AccountSession>();
  const [review, setReview] = useState<ExtensionReview>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [pendingDecision, setPendingDecision] = useState<
    "approve" | "deny" | null
  >(null);
  const [expired, setExpired] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  const running = useRef(false);
  const countdown = useResendCountdown();

  function isCurrent(request: AbortController) {
    return (
      !request.signal.aborted &&
      controller.current === request &&
      getSessionToken() === token
    );
  }

  async function load() {
    if (!userCode || !token) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    running.current = true;
    setBusy(true);
    setPendingDecision(null);
    setError(undefined);
    setReview(undefined);
    setSession(undefined);
    try {
      const account = await getAccountSession(request.signal);
      if (!isCurrent(request)) return;
      setSession(account);
      const data = await reviewExtensionLogin(userCode, request.signal);
      if (!isCurrent(request)) return;
      setReview(data);
    } catch (failure) {
      if (isCurrent(request)) {
        if (isAuthFailure(failure)) setSession(undefined);
        setError(failure);
        countdown.start(retrySeconds(failure));
      }
    } finally {
      if (isCurrent(request)) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [userCode, token]);

  useEffect(() => {
    if (!review) {
      setExpired(false);
      setRemainingMs(null);
      return;
    }
    const deadline = Date.parse(review.expiresAt);
    const update = () => {
      const left = deadline - Date.now();
      setExpired(left <= 0);
      setRemainingMs(left > 0 ? left : 0);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [review]);

  async function decide(decision: "approve" | "deny") {
    if (
      !userCode ||
      !token ||
      running.current ||
      busy ||
      error ||
      !session ||
      review?.status !== "pending" ||
      Date.parse(review.expiresAt) <= Date.now() ||
      countdown.remaining ||
      getSessionToken() !== token
    )
      return;
    // 决定只由按钮触发；失败后必须重新查看状态，刷新绝不重发决定。
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    running.current = true;
    setPendingDecision(decision);
    setBusy(true);
    try {
      const status = await decideExtensionLogin(
        userCode,
        decision,
        request.signal,
      );
      if (isCurrent(request)) setReview({ ...review, status });
    } catch (failure) {
      if (isCurrent(request)) {
        if (isAuthFailure(failure)) setSession(undefined);
        setError(failure);
        setReview(undefined);
        countdown.start(retrySeconds(failure));
      }
    } finally {
      if (isCurrent(request)) {
        running.current = false;
        setBusy(false);
        setPendingDecision(null);
      }
    }
  }

  const done = review && review.status !== "pending";
  const authError = isAuthFailure(error);

  let tone: BridgeTone = "ready";
  let title = m.extension_title();
  let subtitle: string | undefined = m.extension_subtitle();

  if (!userCode) {
    tone = "error";
    title = m.extension_invalid_title();
    subtitle = undefined;
  } else if (!token || authError) {
    tone = authError ? "error" : "auth";
    subtitle = authError ? m.extension_subtitle() : m.extension_auth();
  } else if (busy && !review) {
    tone = "loading";
  } else if (error != null) {
    tone = "error";
  } else if (review?.status === "approved") {
    tone = "approved";
    title = m.extension_approved_title();
    subtitle = m.extension_return();
  } else if (review?.status === "denied") {
    tone = "denied";
    title = m.extension_denied_title();
    subtitle = m.extension_return();
  } else if (expired) {
    tone = "error";
  } else if (busy) {
    tone = "loading";
  }

  const showCountdown =
    !done &&
    !expired &&
    remainingMs != null &&
    remainingMs > 0 &&
    remainingMs < 3_600_000;
  const urgentCountdown = showCountdown && remainingMs < 60_000;

  return (
    <ExtensionAuthLayout
      tone={tone}
      title={title}
      subtitle={subtitle}
      headRole={done ? "status" : undefined}
      busy={busy}
    >
      {!userCode ? (
        <>
          <div className="ext-callout ext-callout-danger" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{m.extension_invalid()}</span>
          </div>
          <div className="ext-actions">
            <Link className="cta-secondary ext-btn-full" to="/">
              {m.library_open()}
            </Link>
          </div>
        </>
      ) : !token || authError ? (
        <>
          {authError && (
            <div className="ext-callout ext-callout-danger" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{extensionErrorMessage(error)}</span>
            </div>
          )}
          <div className="ext-actions">
            <Link
              className="cta-primary ext-btn-full"
              to="/login"
              search={{ extensionCode: userCode }}
              onClick={() => {
                if (authError && token === getSessionToken())
                  setSessionToken(null);
              }}
            >
              <LogIn size={16} aria-hidden="true" />
              <span>{m.extension_login()}</span>
            </Link>
          </div>
          {!authError && (
            <p className="ext-security-hint">{m.extension_subtitle()}</p>
          )}
        </>
      ) : busy && !review ? (
        <LoadingDetailsSkeleton label={m.extension_loading()} />
      ) : error != null ? (
        <>
          {session && (
            <dl className="ext-details">
              <div className="ext-detail-row">
                <dt className="ext-detail-label">
                  <UserRound size={14} aria-hidden="true" />
                  <span>{m.extension_label_account()}</span>
                </dt>
                <dd className="ext-detail-value" title={session.user.email}>
                  <span className="ext-detail-avatar" aria-hidden="true">
                    {accountInitial(session.user.email)}
                  </span>
                  <span>{session.user.email}</span>
                </dd>
              </div>
            </dl>
          )}
          <div className="ext-callout ext-callout-danger" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{extensionErrorMessage(error)}</span>
          </div>
          <div className="ext-actions">
            <button
              type="button"
              className="cta-secondary ext-btn-full"
              disabled={busy || countdown.remaining > 0}
              onClick={() => void load()}
            >
              <RefreshCw
                size={15}
                className={busy ? "is-spinning" : ""}
                aria-hidden="true"
              />
              <span>
                {countdown.remaining
                  ? m.auth_retry_in({ seconds: countdown.remaining })
                  : m.account_reload()}
              </span>
            </button>
          </div>
        </>
      ) : review && session ? (
        <>
          <dl className="ext-details">
            <div className="ext-detail-row">
              <dt className="ext-detail-label">
                <UserRound size={14} aria-hidden="true" />
                <span>{m.extension_label_account()}</span>
              </dt>
              <dd className="ext-detail-value" title={session.user.email}>
                <span className="ext-detail-avatar" aria-hidden="true">
                  {accountInitial(session.user.email)}
                </span>
                <span>{session.user.email}</span>
              </dd>
            </div>

            <div className="ext-detail-row">
              <dt className="ext-detail-label">
                <Puzzle size={14} aria-hidden="true" />
                <span>{m.extension_label_client()}</span>
              </dt>
              <dd className="ext-detail-value">{review.clientName}</dd>
            </div>

            {!done && (
              <div className="ext-detail-row">
                <dt className="ext-detail-label">
                  <Clock size={14} aria-hidden="true" />
                  <span>{m.extension_label_expiry()}</span>
                </dt>
                <dd className="ext-detail-value">
                  <span>{formatExpiry(review.expiresAt)}</span>
                  {expired ? (
                    <span className="ext-countdown-pill is-expired">
                      {m.extension_status_expired()}
                    </span>
                  ) : showCountdown ? (
                    <span
                      className={`ext-countdown-pill ${
                        urgentCountdown ? "is-urgent" : ""
                      }`}
                    >
                      {formatRemaining(remainingMs)}
                    </span>
                  ) : null}
                </dd>
              </div>
            )}
          </dl>

          {done ? (
            <div className="ext-actions">
              <Link className="cta-secondary ext-btn-full" to="/">
                {m.library_open()}
              </Link>
            </div>
          ) : (
            <>
              {expired && (
                <div className="ext-callout ext-callout-danger" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{m.extension_expired()}</span>
                </div>
              )}
              <div className="ext-actions">
                <button
                  type="button"
                  className="cta-primary ext-btn-full"
                  disabled={
                    busy || expired || !!error || countdown.remaining > 0
                  }
                  onClick={() => void decide("approve")}
                >
                  {busy && pendingDecision === "approve" ? (
                    <>
                      <Loader2
                        size={16}
                        className="is-spinning"
                        aria-hidden="true"
                      />
                      <span>{m.extension_approving()}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={16} aria-hidden="true" />
                      <span>{m.extension_allow()}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="cta-secondary ext-btn-full ext-btn-refuse"
                  disabled={
                    busy || expired || !!error || countdown.remaining > 0
                  }
                  onClick={() => void decide("deny")}
                >
                  {busy && pendingDecision === "deny" ? (
                    <>
                      <Loader2
                        size={16}
                        className="is-spinning"
                        aria-hidden="true"
                      />
                      <span>{m.extension_refusing()}</span>
                    </>
                  ) : (
                    <span>{m.extension_refuse()}</span>
                  )}
                </button>
              </div>
            </>
          )}
        </>
      ) : null}
    </ExtensionAuthLayout>
  );
}
