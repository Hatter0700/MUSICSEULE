"use client";
import { withReturn } from "@/utils/navigation";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

type MessageTone = "success" | "error" | "";

function getAuthFailureMessage(error: unknown) {
  if (error instanceof Error) {
    return `认证服务连接失败：${error.message}`;
  }

  return "认证服务连接失败，请稍后重试。";
}

export default function ResetPasswordPage() {
  return <Suspense><ResetPasswordForm /></Suspense>;
}

function ResetPasswordForm() {
  const next = useSearchParams().get("next");
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("正在验证重置链接...");
  const [messageTone, setMessageTone] = useState<MessageTone>("");
  const [isReady, setIsReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const setFeedback = (text: string, tone: MessageTone) => {
    setMessage(text);
    setMessageTone(tone);
  };

  useEffect(() => {
    let hasRecoverySignal = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        hasRecoverySignal = true;
        setIsReady(true);
        setFeedback("验证通过，请设置你的新密码。", "success");
        return;
      }

      if (session) {
        setIsReady(true);
        if (!hasRecoverySignal) {
          setFeedback("已检测到有效登录状态，可以设置新密码。", "success");
        }
      }
    });

    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase.auth.getSession();

      if (error) {
        setFeedback(`重置链接验证失败：${error.message}`, "error");
        setIsReady(false);
        return;
      }

      if (!data.session) {
        setFeedback("重置链接无效或已过期。请回到登录页重新发送重置密码邮件。", "error");
        setIsReady(false);
      }
    }, 900);

    return () => {
      window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [supabase]);

  const handleUpdatePassword = async () => {
    setFeedback("", "");

    if (password.length < 6) {
      setFeedback("新密码至少需要 6 位。", "error");
      return;
    }

    if (password !== confirmPassword) {
      setFeedback("两次输入的新密码不一致。", "error");
      return;
    }

    setIsSubmitting(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) {
        setIsSubmitting(false);
        setFeedback(`密码更新失败：${error.message}`, "error");
        return;
      }

      await supabase.auth.signOut();
      setFeedback("密码已更新，即将返回登录页。", "success");
      window.setTimeout(() => {
        router.replace(withReturn("/login?passwordUpdated=1", next));
        router.refresh();
      }, 800);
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

        <section className="reset-panel">
          <Link href={withReturn("/login", next)} className="back-link">
            返回登录页
          </Link>

          <p className="eyebrow">PASSWORD RESET</p>
          <h1>设置新密码</h1>
          <p className="page-copy">如果你是从重置邮件进入这里，验证通过后就可以为账号设置新的登录密码。</p>

          <div className="field-block">
            <label className="field-label" htmlFor="new-password">
              新密码
            </label>
            <input
              id="new-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="field-input"
              placeholder="至少 6 位"
              autoComplete="new-password"
              disabled={!isReady || isSubmitting}
            />
          </div>

          <div className="field-block">
            <label className="field-label" htmlFor="confirm-password">
              确认新密码
            </label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="field-input"
              placeholder="再次输入新密码"
              autoComplete="new-password"
              disabled={!isReady || isSubmitting}
            />
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={handleUpdatePassword}
            disabled={!isReady || isSubmitting}
          >
            {isSubmitting ? "正在更新..." : "更新密码"}
          </button>

          {message && (
            <p className={`feedback ${messageTone === "error" ? "feedback-error" : "feedback-success"}`}>
              {message}
            </p>
          )}
        </section>
      </main>

      <style jsx>{`
        .page-shell {
          position: relative;
          overflow: hidden;
          min-height: 100vh;
          max-width: 960px;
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
          left: -90px;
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

        .reset-panel {
          position: relative;
          max-width: 560px;
          margin: 72px auto 0;
          padding: 32px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          border-radius: 32px;
          background: linear-gradient(180deg, rgba(255, 252, 248, 0.94), rgba(255, 247, 240, 0.9));
          box-shadow: 0 24px 56px rgba(31, 22, 18, 0.08);
        }

        .back-link {
          display: inline-flex;
          margin-bottom: 18px;
          color: #7d3d2c;
          text-decoration: none;
        }

        .eyebrow {
          margin: 0 0 10px;
          color: #a24e37;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        h1 {
          margin: 0;
          color: #181511;
          font-size: clamp(38px, 7vw, 58px);
          line-height: 0.98;
          letter-spacing: -0.04em;
        }

        .page-copy {
          margin: 18px 0 0;
          color: #5e5851;
          line-height: 1.8;
          font-size: 16px;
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
          cursor: not-allowed;
          opacity: 0.7;
        }

        .primary-button {
          width: 100%;
          min-height: 52px;
          margin-top: 24px;
          border: none;
          border-radius: 999px;
          background: linear-gradient(135deg, #17110e 0%, #3c2920 100%);
          color: #fff7ef;
          box-shadow: 0 14px 28px rgba(23, 17, 14, 0.18);
          cursor: pointer;
          transition: transform 180ms ease, opacity 180ms ease;
        }

        .primary-button:hover {
          transform: translateY(-1px);
        }

        .primary-button:disabled {
          cursor: wait;
          opacity: 0.76;
        }

        .feedback {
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

        .reset-panel {
          border: 1px solid rgba(255, 255, 255, 0.11);
          border-radius: 24px;
          background:
            radial-gradient(circle at 18% 0%, rgba(82, 227, 255, 0.12), transparent 32%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.26);
          color: #f6fff7;
          backdrop-filter: blur(22px);
        }

        .back-link {
          color: #52e3ff;
        }

        .eyebrow {
          color: #b7ff4a;
        }

        h1 {
          color: #f6fff7;
          letter-spacing: 0;
          line-height: 1.04;
        }

        .page-copy {
          color: rgba(246, 255, 247, 0.62);
        }

        .field-label {
          color: rgba(246, 255, 247, 0.78);
        }

        .field-input {
          border-color: rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          color: #f6fff7;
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

        @keyframes drift {
          0%,
          100% {
            transform: translate3d(0, 0, 0);
          }
          50% {
            transform: translate3d(14px, -16px, 0);
          }
        }

        @media (max-width: 640px) {
          .page-shell {
            padding: 18px 14px 42px;
          }

          .reset-panel {
            margin-top: 36px;
            padding: 22px;
            border-radius: 26px;
          }
        }
      `}</style>
    </>
  );
}
