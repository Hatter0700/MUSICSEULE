"use client";

import Link from "next/link";
import { useEffect } from "react";
import styles from "./beta/page.module.css";

export default function PageError({ error, unstable_retry }: {
  error: Error & { digest?: string }; unstable_retry: () => void;
}) {
  useEffect(() => {
    // Keep query strings, tokens and user input out of the diagnostic.
    console.error("MUSICSEULE render failed", error.digest ?? "client");
  }, [error]);
  return <main className={styles.page}>
    <h1>页面暂时无法显示</h1>
    <div className={styles.form}>
      <p>请稍后再试。如果问题持续出现，可以把出错时间和操作步骤发给我们。</p>
      {error.digest && <small>错误编号 {error.digest}</small>}
      <button className="btn btn-primary" onClick={unstable_retry}>重新加载</button>
      <Link href="/beta">反馈问题</Link>
      <Link href="/">返回发现</Link>
    </div>
  </main>;
}
