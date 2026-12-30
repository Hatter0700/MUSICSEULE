# MUSICSEULE

**为中国独立音乐，打开新的发现现场。**

在 MUSICSEULE，音乐人可以独立发布作品，听众可以从一首歌走进创作者的主页。推荐会为新作和低曝光作品留出位置，让还没有被流量看见的音乐，也有机会被认真听见。

## 首页调频，把推荐调成你想听的样子

想听刚发不久、还没多少人听过的歌？从「探索」切到「定制」，把新鲜度从 10% 拉到 **35%**。其余四项会按比例调整，推荐随之重排，你正在听的歌继续播放。

![定制调频示例，五项权重合计 100%，新鲜度调至 35% 后《绿洲的夜》排在第一位](docs/screenshots/tuning-custom.jpg)

**综合 · 探索**　同一批作品，在「综合」里先听到《缓慢的潮汐》。换到「探索」，首页还没向登录听众展示过的《下一个清晨》排到了第一位。

<p align="center">
  <a href="docs/screenshots/tuning-balanced.jpg"><img src="docs/screenshots/tuning-balanced.jpg" width="352" alt="综合模式，评分质量占 45%，首推《缓慢的潮汐》"></a>
  <a href="docs/screenshots/tuning-explore.jpg"><img src="docs/screenshots/tuning-explore.jpg" width="352" alt="探索模式，低曝光补偿和探索各占 30%，首推《下一个清晨》"></a>
</p>

**口碑 · 新作**　「口碑」把 36 位听众评出 9.8 分的《城市折线》推到前面。「新作」则让刚发布的《屋顶花园》先开场。

<p align="center">
  <a href="docs/screenshots/tuning-quality.jpg"><img src="docs/screenshots/tuning-quality.jpg" width="352" alt="口碑模式，评分质量占 65%，首推《城市折线》"></a>
  <a href="docs/screenshots/tuning-fresh.jpg"><img src="docs/screenshots/tuning-fresh.jpg" width="352" alt="新作模式，新鲜度占 55%，首推《屋顶花园》"></a>
</p>

> 以上五张截图来自 MUSICSEULE v0.3.0 开发版，使用同一组演示作品和数据。点击图片可查看大图。

## 产品一览

**[从封面开始探索。](docs/screenshots/discover.jpg)** 按歌名或音乐人 ID 找到作品，进入详情页试听，把喜欢的歌收进自己的歌单。

![作品列表：独立音乐封面、音乐人、评分与试听入口](docs/screenshots/library.jpg)

**从发布到发现。** 音乐人在工作台裁剪封面、填写创作简介，听众在手机上也能探索新作。

<p align="center">
  <a href="docs/screenshots/studio.jpg"><img src="docs/screenshots/studio.jpg" width="66%" alt="音乐人发布工作台与封面裁剪预览"></a>
  <a href="docs/screenshots/mobile.jpg"><img src="docs/screenshots/mobile.jpg" width="30%" alt="手机端发现首页与推荐引擎"></a>
</p>

> 截图来自本地生产构建。账号、作品、评分和播放量均为演示数据。

## 项目定位

MUSICSEULE 面向独立音乐人、普通听众和平台管理者，提供从作品发布、浏览播放、评分评论、歌单收藏到后台管理的完整基础流程。项目的核心目标是帮助小众独立音乐获得更稳定的初始曝光、更直接的听众反馈和更清晰的作品管理空间。

它不是单纯复刻一个播放器，而是尝试建立一个适合小众独立音乐生长的场域：音乐人可以低门槛发布和维护作品，听众可以主动发现、评价和收藏作品，平台则通过推荐机制为新作品、低曝光作品和高质量作品保留被看见的机会。

## 为什么这个项目值得做

中国并不缺少有表达欲和创造力的独立音乐人，但许多小众作品在发布后很难获得稳定的初始曝光、持续反馈和有效传播。主流音乐平台往往更容易放大已有热度、成熟版权内容和强运营资源，长尾独立音乐则容易被淹没。

MUSICSEULE 试图填补这一空白。它希望让作品发布不只停留在上传文件，而是形成一个创作者反馈闭环：作品被播放、被完整听完、被评分、被评论、被加入歌单，并进一步进入平台推荐流。

这个项目也关注更长期的文化价值。独立音乐市场拥有巨大的潜力，它承载着新的声音、新的审美和新的表达方式。让更多独立音乐被听见，有助于推动艺术交流、鼓励音乐创新，丰富国内听众的审美经验，并在更广的层面上提升社会整体的艺术氛围与文化素养。

## 项目愿景

MUSICSEULE 希望成为一个推动艺术交流、鼓励独立创作和连接小众音乐社群的基础平台。

平台希望服务三件事：

- 让小众独立音乐人拥有更可控的作品发布和管理入口。
- 让听众更容易遇见非头部、非模板化、具有真实表达的音乐。
- 通过评分、评论、歌单和推荐机制，促进作品反馈、艺术交流和音乐创新。

## 核心功能

- 音乐人注册、登录和作品上传。
- 音频与封面文件上传到 Supabase Storage。
- 作品标题、作者、简介、版权确认和发布状态管理。
- 首页公开作品流和推荐排序。
- 作品详情页播放、播放完成记录、评分、评论和相关作品展示。
- 完整听完后获得评分资格，降低无效评分对作品的影响。
- 普通用户和音乐人都可以创建、编辑和播放私人歌单。
- 音乐人可以查看、编辑、下架、重新发布和删除自己的作品。
- 管理员后台可查看平台数据，并在配置服务端密钥后管理作品状态和删除作品。
- Supabase Row Level Security 保护作品、评分、评论、歌单和管理能力。

## 推荐算法

平台通过 `track_recommendation_scores` 视图计算推荐分。推荐逻辑不是简单按照播放量排序，而是综合质量、互动、新鲜度和探索空间，尽量避免只奖励已经获得流量的作品。

推荐分主要由以下指标组成：

- `bayesian_quality_score`：基于评分均值和评分数量的贝叶斯质量分，减少少量极端评分对排序的影响。
- `engagement_score`：综合播放、评论和加入歌单等互动信号，衡量作品是否真正引发用户行为。
- `freshness_score`：给予新发布作品一定时间窗口，帮助新作品完成冷启动。
- `discovery_boost_score`：对高质量但低曝光的作品进行补偿，降低长尾作品被埋没的概率。
- `exploration_score`：鼓励平台保留探索空间，让用户有机会遇见非头部作品。

这一机制更适合小众独立音乐场景。它承认播放量重要，但不让播放量成为唯一标准；它鼓励高质量作品积累反馈，也给新作品和低曝光作品保留被发现的可能性。

## 角色与权限

- `guest`：未登录用户，可以浏览公开作品和播放音乐。
- `listener`：普通用户，可以完整听完后评分、发表评论、创建和管理歌单。
- `artist`：音乐人，可以上传、编辑、下架、重新发布和删除自己的作品。
- `admin`：管理员邮箱白名单用户，可以进入后台；配置 `SUPABASE_SERVICE_ROLE_KEY` 后可执行更完整的管理操作。

当前角色主要来自 Supabase 用户 metadata。后续更稳妥的方向是迁移到服务端可控的 `app_metadata` 或独立 `profiles` 表，避免用户可编辑 metadata 直接参与强权限判断。

## 技术栈

- Next.js 16.2.3
- React 19
- TypeScript
- Tailwind CSS 4
- Supabase Auth
- Supabase Database
- Supabase Storage
- Supabase Row Level Security

## 环境变量

在项目根目录创建 `.env.local`：

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ADMIN_EMAILS=
```

变量说明：

- `NEXT_PUBLIC_SUPABASE_URL`：Supabase 项目 URL，前端和服务端都会使用。
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`：Supabase anon key，用于客户端登录、查询和 RLS 受控操作。
- `SUPABASE_SERVICE_ROLE_KEY`：Supabase service role key，仅服务端使用。配置后后台可以读取全站数据并执行管理操作。
- `ADMIN_EMAILS`：管理员邮箱白名单，多个邮箱可用逗号分隔。

不要把 `.env.local` 提交到仓库。`SUPABASE_SERVICE_ROLE_KEY` 拥有绕过 RLS 的高权限，只能放在可信服务端环境。

## Supabase 初始化

项目的数据库结构和 RLS 策略位于：

```text
supabase/schema.sql
```

初始化步骤：

1. 创建 Supabase 项目。
2. 打开 Supabase SQL Editor。
3. 执行 `supabase/schema.sql`。
4. 确认生成 `track-assets` Storage bucket。
5. 配置 `.env.local` 中的 Supabase URL、anon key、service role key 和管理员邮箱。

`schema.sql` 会创建和配置：

- `tracks`：作品基础信息。
- `track_ratings`：用户评分。
- `track_listens`：完整听完记录。
- `track_play_events`：播放完成事件。
- `track_comments`：评论与审核字段。
- `playlists`：用户歌单。
- `playlist_tracks`：歌单歌曲关系。
- `track_impressions`：作品曝光记录。
- `track_play_stats`：播放统计视图。
- `track_recommendation_scores`：推荐分视图。
- `track-assets`：封面和音频文件 bucket。
- 多组 RLS policies：控制公开读取、用户私有数据、音乐人作品管理和评论歌单权限。

## 本地开发

安装依赖：

```bash
npm install
```

启动开发服务器：

```bash
npm run dev
```

默认访问：

```text
http://localhost:3000
```

常用命令：

```bash
npm run lint
npm run build
npm run start
```

## 国内可用性

项目已经移除 `next/font/google` 和 Google Fonts 依赖，改用系统字体栈：

- macOS / iOS：`PingFang SC`
- Windows：`Microsoft YaHei`
- Linux / Android：`Noto Sans CJK SC` 等系统字体

因此生产构建和页面渲染不会因为 Google Fonts、远程字体 CDN 或字体下载失败而阻塞。需要注意的是，Supabase 服务本身仍需要考虑国内网络连通性；如果面向国内正式部署，应评估后端服务、文件存储和访问链路的稳定性。

## 项目结构

```text
app/                    Next.js App Router 页面
app/admin/              管理员后台
app/login/              登录、注册、邮箱验证和密码重置入口
app/upload/             音乐人上传作品
app/my-tracks/          音乐人作品管理
app/tracks/[id]/        作品详情、播放、评分、评论和歌单入口
app/playlists/          用户歌单管理和播放
app/artists/[id]/       音乐人公开页
components/             页面组件和图标组件
utils/supabase/         Supabase 客户端、服务端和管理员工具
utils/track-assets.ts   音频和封面文件校验、路径处理
supabase/schema.sql     数据库、RLS、Storage 和推荐视图初始化脚本
public/                 静态资源和示例音频
```

## 已知限制与后续计划

- 将角色权限从 `user_metadata` 迁移到更安全的 `app_metadata` 或 `profiles` 表。
- 为播放、曝光和推荐信号增加防刷策略，避免推荐分被脚本操纵。
- 增强上传失败后的资源回滚，确保音频、封面和数据库写入保持一致。
- 完善评论审核、举报和管理流程。
- 将首页推荐和搜索改为服务端分页查询，减少一次性拉取全部数据的压力。
- 丰富音乐人公开主页，加入头像、简介、社交链接、代表作和数据概览。
- 增加基础测试，覆盖文件校验、权限守卫、推荐视图和上传清理逻辑。

## 项目状态

当前项目处于 MVP 完善阶段，已经具备独立音乐发布、发现、播放、评分、评论、歌单和后台管理的核心闭环。下一阶段重点是安全权限、推荐抗刷、上传一致性和面向真实用户的部署稳定性。
