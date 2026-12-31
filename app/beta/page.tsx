import Link from "next/link";
import { FeedbackForm } from "./feedback-form";
import styles from "./page.module.css";

export const metadata = { title: "内测反馈与使用规则 · MUSICSEULE" };

export default function Beta() {
  return (
    <main className={styles.page}>
      <div className={styles.top}><Link href="/">← 返回发现</Link><span>内测 · v0.3.0</span></div>
      <h1>内测反馈</h1>
      <div className={styles.grid}>
        <FeedbackForm />
        <article id="rules">
          <h2>使用约定</h2>
          <p>欢迎试听。注册需验证邮箱。请妥善保管账号，尊重其他听众和音乐人，避免刷量、骚扰、冒名和发布违法内容。管理员可隐藏违规评论或封禁作品。</p>
          <h2>版权与投诉</h2>
          <p>请只上传有权发布的音乐、封面、头像和背景图。你保留作品权利，允许平台为提供服务存储、展示和播放作品。未经授权，请勿转载或另作商用。</p>
          <p>如需投诉，请选“版权与内容投诉”，提供作品链接、问题说明和权利依据。建议留下邮箱以便补充材料。</p>
          <h2>隐私与数据</h2>
          <p>我们通过 Supabase 处理账号、作品信息、音乐人主页及图片、关注、评论、评分、歌单和反馈。{process.env.SUPABASE_REGION_LABEL && <>项目位于{process.env.SUPABASE_REGION_LABEL}。</>}
            {process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss"
              ? "音频和封面存放在阿里云中国香港的私有对象存储中，通过本站提供访问。迁移前的文件在 Supabase 保留私有备份。"
              : "音频和封面存放在 Supabase 私有存储中。"}
            已发布作品、评论、评分及汇总数据可供他人查看。私人歌单和关注列表仅本人可见。登录后提交反馈会关联账号。</p>
          <p>音乐人主页保存后，名称、图片、自述、城市、风格、外部链接及推荐语会公开。只填写你愿意分享的内容。可在「我的主页」中编辑或撤下资料，已发布作品及原署名会保留。</p>
          <p>为提供播放、推荐和防刷服务，我们记录播放区间、曝光与互动，使用会话 Cookie 和为期一天的访客标识。本浏览器保存调频设置、队列和进度。</p>
          <p>可在作品管理中下架作品。如需更正资料、删除数据或注销账号，请选“账号与隐私”并提供联系邮箱。管理员会先核实身份。</p>
        </article>
      </div>
    </main>
  );
}
