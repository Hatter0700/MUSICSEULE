"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { returnPath, withReturn } from "@/utils/navigation";
import styles from "../../beta/page.module.css";

// Optional cross-device email templates keep the token in a fragment, out of server logs.
// A link preview must not consume the one-time token.
export default function VerifyEmail() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function verify() {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const type = params.get("type");
    const token = params.get("token_hash");
    const next = returnPath(params.get("next"));
    if (!token || (type !== "signup" && type !== "recovery")) {
      setError("邮件链接不完整，请重新发送。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { data, error } = await createClient().auth.verifyOtp({ type, token_hash: token });
      if (!error && data.session) {
        window.location.replace(type === "recovery" ? withReturn("/reset-password", next) : next ?? "/");
        return;
      }
      setError("链接无效、已使用或已过期，请重新发送。");
    } catch {
      setError("连接失败，请检查网络后重试。");
    }
    setBusy(false);
  }
  return <main className={styles.page}>
    <h1>确认邮箱</h1>
    <div className={styles.form}>
      <p>如果是你本人刚刚注册或申请重置密码，请继续验证。验证成功后将登录邮件对应的账号。</p>
      <button className="btn btn-primary" onClick={verify} disabled={busy}>{busy ? "验证中…" : "验证并继续"}</button>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <Link href="/login">返回登录页</Link>
    </div>
  </main>;
}
