"use client";

import Link from "next/link";
import { returnPath, withReturn } from "@/utils/navigation";
import { Suspense, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ensureUserProfile } from "@/utils/supabase/auth";
import { createClient } from "@/utils/supabase/client";

type Role = "listener" | "artist";
type MessageTone = "success" | "error" | "";

const roleOptions: { value: Role; label: string; description: string; hint: string }[] = [
  {
    value: "listener",
    label: "听众入口",
    description: "浏览已发布音乐，评分、评论，并创建自己的歌单。",
    hint: "Discover",
  },
  {
    value: "artist",
    label: "音乐人入口",
    description: "每个账号都能听歌和评分。登录后可随时开通音乐人身份，发布自己的作品。",
    hint: "Publish",
  },
];

const roleLabelMap: Record<Role, string> = {
  listener: "听众",
  artist: "音乐人",
};

function getAuthFailureMessage(error: unknown) {
  if (error instanceof Error) {
    return `认证服务连接失败：${error.message}`;
  }

  return "认证服务连接失败，请检查 Supabase 配置或稍后重试。";
}

function isEmailNotConfirmed(message: string) {
  return message.toLowerCase().includes("email not confirmed");
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function getInitialFeedback(params: URLSearchParams): { message: string; tone: MessageTone } {
  if (params.get("authError") === "1") {
    return { message: "邮件链接已失效或浏览器不匹配。请先尝试登录，或在原浏览器重新发送邮件。", tone: "error" };
  }

  if (params.get("passwordUpdated") === "1") {
    return { message: "密码已更新，请使用新密码登录。", tone: "success" };
  }

  return { message: "", tone: "" };
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}

function LoginForm() {
  const params = useSearchParams();
  const next = returnPath(params.get("next"));
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [initialFeedback] = useState(() => getInitialFeedback(params));
  const [role, setRole] = useState<Role>("listener");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(initialFeedback.message);
  const [messageTone, setMessageTone] = useState<MessageTone>(initialFeedback.tone);
  const [submitting, setIsSubmitting] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const isSubmitting = submitting || navigating;
  const [canResendConfirmation, setCanResendConfirmation] = useState(false);

  const setFeedback = (text: string, tone: MessageTone) => {
    setMessage(text);
    setMessageTone(tone);
  };

  const enterPlatform = (nextRole: Role) => {
    startNavigation(() => router.replace(next ?? (nextRole === "artist" ? "/upload" : "/")));
  };

  const getEmailRedirectTo = () => {
    return window.location.origin + withReturn("/auth/callback?type=signup", next ?? (role === "artist" ? "/upload" : "/"));
  };

  const getPasswordResetRedirectTo = () => {
    return window.location.origin + withReturn("/auth/callback?type=recovery", next);
  };

  const validateCredentials = (requirePassword: boolean) => {
    const normalizedEmail = email.trim();

    if (!isValidEmail(normalizedEmail)) {
      setFeedback("请输入有效的邮箱地址。", "error");
      return null;
    }

    if (requirePassword && password.length < 6) {
      setFeedback("密码至少需要 6 位。", "error");
      return null;
    }

    return normalizedEmail;
  };

  const handleSignUp = async () => {
    const normalizedEmail = validateCredentials(true);
    if (!normalizedEmail) {
      return;
    }

    setFeedback("", "");
    setCanResendConfirmation(false);
    setIsSubmitting(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: getEmailRedirectTo(),
        },
      });

      if (error) {
        setFeedback(error.status === 429 ? "请求过于频繁，请稍后再试。" : "暂时无法注册，请检查邮箱、密码及邮件服务。已有账号可直接登录。", "error");
        return;
      }

      if (data.session) {
        if (data.user) {
          await ensureUserProfile(supabase, data.user);
        }

        setFeedback(`注册成功，正在进入${roleLabelMap[role]}页面。`, "success");
        enterPlatform(role);
        return;
      }

      setCanResendConfirmation(true);
      setFeedback(
        "请查收注册验证邮件。已有账号可直接登录或找回密码。",
        "success"
      );
    } catch (error) {
      setFeedback(getAuthFailureMessage(error), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogin = async () => {
    const normalizedEmail = validateCredentials(true);
    if (!normalizedEmail) {
      return;
    }

    setFeedback("", "");
    setCanResendConfirmation(false);
    setIsSubmitting(true);

    try {
      if (role === "artist") router.prefetch("/upload");
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        if (isEmailNotConfirmed(error.message)) {
          setCanResendConfirmation(true);
          setFeedback("邮箱还没有验证。请先打开注册邮件完成验证，或点击下方按钮重发验证邮件。", "error");
          return;
        }

        setFeedback(`登录失败：${error.message}`, "error");
        return;
      }

      await ensureUserProfile(supabase, data.user);

      setFeedback("登录成功，正在进入平台。", "success");
      enterPlatform(role);
    } catch (error) {
      setFeedback(getAuthFailureMessage(error), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendPasswordReset = async () => {
    const normalizedEmail = validateCredentials(false);
    if (!normalizedEmail) {
      return;
    }

    setFeedback("", "");
    setIsSubmitting(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: getPasswordResetRedirectTo(),
      });

      setIsSubmitting(false);

      if (error) {
        setFeedback(`重置邮件发送失败：${error.message}`, "error");
        return;
      }

      setFeedback(`重置密码邮件已发送到 ${normalizedEmail}，请从邮件链接继续设置新密码。`, "success");
    } catch (error) {
      setIsSubmitting(false);
      setFeedback(getAuthFailureMessage(error), "error");
    }
  };

  const handleResendConfirmation = async () => {
    const normalizedEmail = validateCredentials(false);
    if (!normalizedEmail) {
      return;
    }

    setFeedback("", "");
    setIsSubmitting(true);

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: {
          emailRedirectTo: getEmailRedirectTo(),
        },
      });

      setIsSubmitting(false);

      if (error) {
        setFeedback(`验证邮件重发失败：${error.message}`, "error");
        return;
      }

      setCanResendConfirmation(true);
      setFeedback(`验证邮件已重新发送到 ${normalizedEmail}。`, "success");
    } catch (error) {
      setIsSubmitting(false);
      setFeedback(getAuthFailureMessage(error), "error");
    }
  };

  return (
    <>
      <main className="page-shell">
        <div className="ambient ambient-left" />
        <div className="ambient ambient-right" />
        <div className="grid-lines" aria-hidden="true" />

        <section className="auth-grid">
          <div className="intro-panel">
            <Link href="/" className="back-link">
              返回首页
            </Link>

            <div className="intro-surface">
              <p className="eyebrow">MUSICSEULE ACCESS</p>
              <h1 className="page-title">
                <span>以听众身份发现，</span>
                <br />
                <span>以音乐人身份分享。</span>
              </h1>

              <div className="intro-metrics">
                <div className="metric-card">
                  <span className="metric-label">入口模式</span>
                  <strong className="metric-value">{role === "artist" ? "ARTIST" : "LISTENER"}</strong>
                </div>
                <div className="metric-card">
                  <span className="metric-label">当前目标</span>
                  <strong className="metric-value">{role === "artist" ? "发布作品" : "浏览音乐"}</strong>
                </div>
              </div>
            </div>

            <div className="mode-list">
              {roleOptions.map((option) => {
                const isActive = role === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setRole(option.value)}
                    disabled={isSubmitting}
                    aria-pressed={isActive}
                    className={`mode-card ${isActive ? "mode-card-active" : ""}`}
                  >
                    <span className="mode-hint">{option.hint}</span>
                    <strong>{option.label}</strong>
                    <span>{option.description}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-panel">
            <div className="form-header">
              <p className="panel-label">ACCOUNT</p>
              <h2>{roleLabelMap[role]}登录 / 注册</h2>
              <p>开放注册。首次登录前，请打开邮件确认邮箱。</p>
            </div>

            <div className="field-block">
              <label className="field-label" htmlFor="email">
                邮箱
              </label>
              <input
                id="email"
                type="email"
                placeholder="请输入邮箱"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="field-input input"
                autoComplete="email"
                disabled={isSubmitting}
              />
            </div>

            <div className="field-block">
              <label className="field-label" htmlFor="password">
                密码
              </label>
              <input
                id="password"
                type="password"
                placeholder="请输入密码"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="field-input input"
                autoComplete="current-password"
                disabled={isSubmitting}
              />
            </div>

            <div className="action-group">
              <button
                type="button"
                onClick={handleLogin}
                className="primary-button btn btn-primary"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
              >
                {navigating ? "正在进入..." : submitting ? "处理中..." : "登录"}
              </button>

              <button
                type="button"
                onClick={handleSignUp}
                className="secondary-button btn btn-secondary"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
              >
                {submitting ? "处理中..." : "注册账号"}
              </button>
            </div>

            <div className="account-tools">
              <button
                type="button"
                onClick={handleSendPasswordReset}
                className="btn btn-ghost"
                disabled={isSubmitting}
              >
                忘记密码，发送重置邮件
              </button>
              <button
                type="button"
                onClick={handleResendConfirmation}
                className="btn btn-ghost"
                disabled={isSubmitting}
              >
                重发邮箱验证邮件
              </button>
            </div>

            <p className="support-copy">
              注册前请阅读 <Link href="/beta#rules">使用约定与隐私说明</Link>
              {" · "}<Link href="/beta">无法登录？反馈问题</Link>
            </p>

            {message && (
              <p
                className={`feedback ${messageTone === "error" ? "feedback-error" : "feedback-success"}`}
                aria-live="polite"
              >
                {message}
              </p>
            )}

            {canResendConfirmation && (
              <p className="helper-copy">如果没有收到邮件，请检查垃圾邮件箱，或稍等一分钟后再次重发。</p>
            )}
          </div>
        </section>
      </main>

      <style jsx>{`
        .page-shell {
          position: relative;
          overflow: hidden;
          min-height: 100vh;
          max-width: 1240px;
          margin: 0 auto;
          padding: 24px 20px 56px;
        }

        .ambient {
          position: absolute;
          border-radius: 999px;
          filter: blur(88px);
          opacity: 0.42;
          pointer-events: none;
          animation: drift 14s ease-in-out infinite;
        }

        .ambient-left {
          top: 40px;
          left: -80px;
          width: 260px;
          height: 260px;
          background: rgba(242, 108, 79, 0.3);
        }

        .ambient-right {
          right: -100px;
          bottom: 30px;
          width: 320px;
          height: 320px;
          background: rgba(32, 173, 181, 0.18);
          animation-delay: -4s;
        }

        .grid-lines {
          position: absolute;
          inset: 0;
          background-image:
            linear-gradient(rgba(24, 21, 17, 0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(24, 21, 17, 0.04) 1px, transparent 1px);
          background-size: 64px 64px;
          mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.3), transparent 70%);
          pointer-events: none;
        }

        .auth-grid {
          position: relative;
          display: grid;
          grid-template-columns: 1.1fr 0.9fr;
          gap: 22px;
          align-items: stretch;
        }

        .intro-panel,
        .form-panel {
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 251, 247, 0.84);
          box-shadow: 0 24px 56px rgba(31, 22, 18, 0.08);
          border-radius: 32px;
        }

        .intro-panel {
          padding: 28px;
        }

        .intro-surface {
          padding: 12px 4px 0;
        }

        .form-panel {
          padding: 32px;
          background: linear-gradient(180deg, rgba(255, 252, 248, 0.92), rgba(255, 247, 240, 0.9));
        }

        .back-link {
          display: inline-flex;
          margin-bottom: 18px;
          color: #7d3d2c;
          text-decoration: none;
          transition: transform 180ms ease;
        }

        .back-link:hover {
          transform: translateY(-1px);
        }

        .eyebrow,
        .panel-label,
        .metric-label,
        .mode-hint {
          color: #a24e37;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        .eyebrow,
        .panel-label {
          margin: 0 0 10px;
        }

        .page-title {
          margin: 0;
          color: #181511;
          font-size: clamp(40px, 6vw, 68px);
          line-height: 0.94;
          letter-spacing: -0.04em;
        }

        .page-copy,
        .form-header p {
          margin: 18px 0 0;
          color: #5e5851;
          line-height: 1.8;
          font-size: 16px;
        }

        .intro-metrics {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
          margin-top: 26px;
        }

        .metric-card {
          padding: 16px 18px;
          border-radius: 8px;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.9), rgba(247, 240, 232, 0.92));
          border: 1px solid rgba(28, 28, 28, 0.08);
        }

        .metric-label {
          display: block;
        }

        .metric-value {
          display: block;
          margin-top: 10px;
          color: #181511;
          font-size: 24px;
          line-height: 1.1;
        }

        .mode-list {
          display: grid;
          gap: 14px;
          margin-top: 28px;
        }

        .mode-card {
          display: block;
          width: 100%;
          padding: 18px 20px;
          border-radius: 8px;
          border: 1px solid rgba(28, 28, 28, 0.1);
          background: rgba(255, 255, 255, 0.78);
          color: #181511;
          text-align: left;
          cursor: pointer;
          transition: transform 180ms ease, border-color 180ms ease, box-shadow 180ms ease, background 180ms ease;
        }

        .mode-card:hover {
          transform: translateY(-2px);
        }

        .mode-card:disabled {
          cursor: wait;
          opacity: 0.72;
          transform: none;
        }

        .mode-card strong {
          display: block;
          margin-top: 10px;
          font-size: 22px;
          line-height: 1.1;
        }

        .mode-card span:last-child {
          display: block;
          margin-top: 8px;
          color: #625b53;
          line-height: 1.7;
        }

        .mode-card-active {
          border-color: rgba(242, 108, 79, 0.44);
          box-shadow: 0 18px 32px rgba(242, 108, 79, 0.12);
          background: linear-gradient(180deg, rgba(255, 238, 231, 0.96), rgba(255, 250, 246, 0.94));
        }

        .form-header h2 {
          margin: 0;
          color: #181511;
          font-size: 34px;
          letter-spacing: -0.02em;
        }

        .field-block {
          margin-top: 18px;
        }

        .field-label {
          display: block;
          margin-bottom: 8px;
          color: #433d37;
          font-size: 14px;
          font-weight: 600;
        }

        .field-input {
          width: 100%;
          min-height: 54px;
          padding: 0 16px;
          border-radius: 8px;
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.88);
          color: #181511;
          outline: none;
          transition: border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease;
        }

        .field-input:focus {
          border-color: rgba(242, 108, 79, 0.52);
          box-shadow: 0 0 0 4px rgba(242, 108, 79, 0.1);
          transform: translateY(-1px);
        }

        .field-input:disabled {
          cursor: wait;
          opacity: 0.68;
        }

        .action-group {
          display: grid;
          gap: 12px;
          margin-top: 24px;
        }

        .primary-button,
        .secondary-button {
          min-height: 52px;
          border-radius: 999px;
          cursor: pointer;
          transition: transform 180ms ease, box-shadow 180ms ease, opacity 180ms ease;
        }

        .primary-button {
          border: none;
          background: linear-gradient(135deg, #17110e 0%, #3c2920 100%);
          color: #fff7ef;
          box-shadow: 0 14px 28px rgba(23, 17, 14, 0.18);
        }

        .secondary-button {
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.84);
          color: #181511;
        }

        .primary-button:hover,
        .secondary-button:hover,
        .account-tools button:hover {
          transform: translateY(-1px);
        }

        .primary-button:disabled,
        .secondary-button:disabled,
        .account-tools button:disabled {
          cursor: wait;
          opacity: 0.76;
        }

        .account-tools {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-top: 14px;
        }

        .account-tools button {
          min-height: 44px;
          border-radius: 999px;
          border: 1px solid rgba(125, 61, 44, 0.18);
          background: rgba(255, 255, 255, 0.54);
          color: #7d3d2c;
          cursor: pointer;
          transition: transform 180ms ease, background 180ms ease;
        }

        .support-copy {
          margin-top: 18px;
          color: #6a625b;
          font-size: 14px;
        }

        .support-copy strong {
          color: #181511;
        }

        .feedback,
        .helper-copy {
          margin-top: 16px;
          padding: 14px 16px;
          border-radius: 8px;
          line-height: 1.7;
          border: 1px solid transparent;
        }

        .feedback-error {
          color: #b03d2f;
          background: rgba(243, 227, 222, 0.92);
          border-color: rgba(176, 61, 47, 0.12);
        }

        .feedback-success {
          color: #1f6a55;
          background: rgba(229, 241, 236, 0.96);
          border-color: rgba(31, 106, 85, 0.12);
        }

        .helper-copy {
          color: #6b5c53;
          background: rgba(255, 255, 255, 0.52);
          border-color: rgba(28, 28, 28, 0.08);
        }

        .page-shell {
          max-width: 1360px;
          padding: 28px 24px 72px;
        }

        .ambient-left {
          background: rgba(82, 227, 255, 0.18);
        }

        .ambient-right {
          background: rgba(183, 255, 74, 0.12);
        }

        .grid-lines {
          background-image:
            linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
          mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.46), transparent 74%);
        }

        .auth-grid {
          max-width: 1240px;
          margin: 0 auto;
          grid-template-columns: minmax(0, 1.05fr) minmax(420px, 0.95fr);
        }

        .intro-panel,
        .form-panel {
          border: 1px solid rgba(255, 255, 255, 0.11);
          background:
            radial-gradient(circle at 18% 0%, rgba(82, 227, 255, 0.11), transparent 32%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.26);
          color: #f6fff7;
          backdrop-filter: blur(22px);
        }

        .intro-panel {
          position: relative;
          overflow: hidden;
          min-height: 640px;
        }

        .intro-panel::after {
          content: "";
          position: absolute;
          right: -12%;
          bottom: -18%;
          width: 380px;
          height: 380px;
          border-radius: 999px;
          background: rgba(255, 93, 177, 0.11);
          filter: blur(74px);
          pointer-events: none;
        }

        .form-panel {
          border-radius: 24px;
        }

        .back-link {
          color: rgba(246, 255, 247, 0.72);
        }

        .eyebrow,
        .panel-label,
        .metric-label,
        .mode-hint {
          color: #b7ff4a;
        }

        .page-title,
        .form-header h2,
        .metric-value,
        .mode-card strong,
        .support-copy strong {
          color: #f6fff7;
        }

        .page-title {
          max-width: 15ch;
          font-size: clamp(32px, 4vw, 52px);
          letter-spacing: 0;
          line-height: 1.08;
        }

        .page-title span {
          display: inline-block;
          white-space: nowrap;
        }

        .page-copy,
        .form-header p,
        .mode-card span:last-child,
        .support-copy,
        .helper-copy {
          color: rgba(246, 255, 247, 0.62);
        }

        .metric-card,
        .mode-card,
        .field-input,
        .secondary-button,
        .account-tools button {
          border-color: rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          color: #f6fff7;
        }

        .mode-card {
          border-radius: 16px;
        }

        .mode-card-active {
          border-color: rgba(82, 227, 255, 0.42);
          background:
            radial-gradient(circle at 100% 0%, rgba(183, 255, 74, 0.12), transparent 36%),
            rgba(82, 227, 255, 0.09);
          box-shadow: 0 18px 42px rgba(82, 227, 255, 0.09);
        }

        .field-label {
          color: rgba(246, 255, 247, 0.78);
        }

        .field-input::placeholder {
          color: rgba(246, 255, 247, 0.34);
        }

        .field-input:focus {
          border-color: rgba(82, 227, 255, 0.55);
          box-shadow: 0 0 0 4px rgba(82, 227, 255, 0.1);
        }

        .primary-button {
          color: #06100b;
          background: linear-gradient(135deg, #b7ff4a, #52e3ff);
          box-shadow: 0 18px 36px rgba(82, 227, 255, 0.16);
        }

        .account-tools button {
          color: rgba(246, 255, 247, 0.76);
        }

        .feedback-error {
          color: #ffd3d7;
          background: rgba(255, 90, 102, 0.12);
          border-color: rgba(255, 90, 102, 0.2);
        }

        .feedback-success {
          color: #d9ff9a;
          background: rgba(183, 255, 74, 0.12);
          border-color: rgba(183, 255, 74, 0.2);
        }

        .helper-copy {
          background: rgba(255, 255, 255, 0.055);
          border-color: rgba(255, 255, 255, 0.1);
        }

        @keyframes drift {
          0%,
          100% {
            transform: translate3d(0, 0, 0);
          }
          50% {
            transform: translate3d(14px, -16px, 0);
          }
        }

        @media (max-width: 940px) {
          .auth-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 640px) {
          .page-shell {
            padding: 18px 14px 42px;
          }

          .intro-panel,
          .form-panel {
            padding: 22px;
            border-radius: 26px;
          }

          .intro-metrics,
          .account-tools {
            grid-template-columns: 1fr;
          }

          .page-title {
            font-size: clamp(28px, 8.4vw, 42px);
          }
        }
      `}</style>
    </>
  );
}
