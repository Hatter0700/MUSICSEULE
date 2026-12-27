"use client";

import { useState } from "react";
import { categories, parseFeedback } from "@/utils/feedback";
import styles from "./page.module.css";

export function FeedbackForm() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  return (
    <form method="post" className={styles.form} onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const form = event.currentTarget;
      const data = parseFeedback(Object.fromEntries(new FormData(form)));
      setSuccess(false);
      if (!data) {
        setMessage("请至少填写 5 个字，并检查联系邮箱。");
        return;
      }
      setMessage("");
      setBusy(true);
      try {
        const response = await fetch("/api/feedback", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
        });
        if (response.status === 429) {
          setMessage("提交较频繁，请稍等一分钟再试。");
        } else if (response.ok) {
          form.reset();
          setSuccess(true);
          setMessage("反馈已送到管理员后台，谢谢你帮助改进 MUSICSEULE。");
        } else throw new Error();
      } catch {
        setMessage("暂时无法确认提交结果，内容已保留，请稍后重试。");
      } finally {
        setBusy(false);
      }
    }}>
      <label>反馈类型
        <select name="category" className="input" disabled={busy}>
          {Object.entries(categories).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <label>详细说明
        <textarea name="message" className="input" rows={6} minLength={5} maxLength={1500} required disabled={busy}
          placeholder="请描述遇到的问题或期待的改进。涉及具体作品时，请附上作品页链接。" />
      </label>
      <label>联系邮箱（选填）
        <input className="input" name="contact" type="email" maxLength={254} disabled={busy} placeholder="方便管理员联系你" />
      </label>
      <small>无需登录。反馈仅供管理员处理，请勿提交密码、验证码或证件照片。</small>
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "正在提交…" : "提交反馈"}</button>
      {message && <p role="status" className={success ? styles.ok : styles.error}>{message}</p>}
    </form>
  );
}
