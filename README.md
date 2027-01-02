# MUSICSEULE

**v0.3.0 内测** · [音乐人主页与关注](docs/v0.3.0.md) · [香港部署、采购与验收](docs/v0.2.4.md) · [开放注册与邮件](docs/v0.2.3.md) · [产品迭代记录](CHANGELOG.md) · [MIT 许可证](LICENSE)

**为中国独立音乐，打开新的发现现场。**

在 MUSICSEULE，音乐人可以独立发布作品，听众可以从一首歌走进创作者的主页。推荐排序会为新作和低曝光作品加分，让还没有被流量看见的音乐，也有机会被认真听见。

![MUSICSEULE 发现首页与调频控制](docs/screenshots/discover.jpg)

## 产品一览

**从封面开始探索。** 按歌名或音乐人名找到作品，点击封面上的播放按钮试听，把喜欢的歌收进自己的歌单。

**从一首歌认识音乐人。** 打开音乐人主页，读自述、听自选作品。关注后，可在「我的关注」里找到他们的新歌。关注列表只有自己能看。

**了解听众反馈。** 进入“我的作品”，查看每首歌的有效播放、完整聆听、评分、评论、歌单收藏和登录曝光。

![音乐人工作台和单曲表现](docs/screenshots/creator-stats.png)

**从发布到发现。** 音乐人在工作台裁剪封面、填写创作简介，听众在手机上也能探索新作。

<p align="center">
  <a href="docs/screenshots/studio.jpg"><img src="docs/screenshots/studio.jpg" width="66%" alt="音乐人发布工作台与封面裁剪预览"></a>
  <a href="docs/screenshots/mobile.jpg"><img src="docs/screenshots/mobile.jpg" width="30%" alt="手机端发现首页与推荐引擎"></a>
</p>

> 截图来自本地生产构建。工作台使用临时测试账号和静音样本，其余画面使用演示数据。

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

- 注册后默认拥有听众能力，登录后可自助开通音乐人身份。
- 音频和封面保存在私有存储中。香港部署支持通过站点上传、播放和拖动进度，草稿和封禁作品继续按权限访问。
- 作品标题、作者、简介、版权确认和发布状态管理。
- 首页可切换综合、口碑、探索和新作四个预设，也可点[定制](docs/v0.2.2.md#定制调频)调整五项推荐权重。精选作品与推荐列表实时更新，当前播放不受影响。
- 按歌名或音乐人名搜索，登录后返回原作品、歌单或筛选结果。
- 全站共用一个播放器，支持跨页续播、自动切歌、调整队列、音量和播放模式。刷新后可从保存的位置手动继续。
- 登录用户听过当前音频至少 90% 后可以评分，作者不能给自己评分。
- 普通用户和音乐人都可以创建、编辑和播放私人歌单。
- 音乐人可以查看已发布作品的播放、完整聆听、评分、评论、收藏和曝光数据，按单曲表现排序。
- 支持编辑、下架、重新发布和删除自己的作品。
- 管理员可封禁作品、解封为草稿或删除作品。
- Supabase Row Level Security 保护作品、评分、评论、歌单和管理能力。

## 推荐算法

平台通过 `track_recommendation_scores` 视图计算推荐分。推荐逻辑不是简单按照播放量排序，而是综合质量、互动、新鲜度和探索空间，尽量避免只奖励已经获得流量的作品。

推荐分主要由以下指标组成：

- `bayesian_quality_score`：基于评分均值和评分数量的贝叶斯质量分，减少少量极端评分对排序的影响。
- `engagement_score`：综合完整聆听人数、可见评论人数和加入歌单人数，衡量作品是否真正引发用户行为。
- `freshness_score`：给予新发布作品一定时间窗口，帮助新作品完成冷启动。
- `discovery_boost_score`：对高质量但低曝光的作品进行补偿，降低长尾作品被埋没的概率。
- `exploration_score`：鼓励平台保留探索空间，让用户有机会遇见非头部作品。

推荐按登录用户的不同账号计算完整聆听，评论和歌单收藏也按账号去重。首页卡片至少 50% 进入可视区域并连续停留 1 秒才会上报曝光。游客可以贡献公开有效播放，游客行为和作者对自己作品的互动不参与推荐。首页第 4、9、14、19 位优先留给低曝光作品。详见[调频权重和候选规则](docs/v0.2.2.md#首页调频)。

## 角色与权限

- 游客可以浏览和播放已发布作品。
- 所有注册账号都能听歌、评论、创建私人歌单，符合聆听要求后可以给其他人的作品评分。
- 登录后打开账户菜单，选择“开通音乐人”即可自助开通。音乐人保留听众能力，也可以发布和管理自己的作品。
- 开放邮箱注册，首次登录前需验证邮箱。导航栏“内测反馈”提供问题反馈、隐私说明和版权投诉入口，游客也能提交。
- 管理员由服务端核对已确认邮箱和授权账号 UID。后台可处理反馈、封禁作品或解封为草稿。

数据库使用 `profiles.role` 判定发布权限，用户可编辑的 Auth metadata 不参与授权。评论作者只能修改符合条件的正文，审核字段由平台控制。

## 技术栈

- Next.js 16.5.3
- React 19
- TypeScript
- Tailwind CSS 4
- Supabase Auth
- Supabase Database
- Supabase Storage（默认）或阿里云中国香港私有 OSS
- Supabase Row Level Security

## 本地开发

建议使用 Node.js 24 和 npm。安装依赖并将 [.env.example](.env.example) 复制为 `.env.local`。

```bash
npm ci
```

| 环境变量 | 用途 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 项目 URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 浏览器与服务端共用的公开密钥 |
| `SUPABASE_SERVICE_ROLE_KEY` | **必填，仅服务端**。用于签发私有资源链接、校验播放、记录曝光和后台操作 |
| `ADMIN_USER_IDS` | 后台和内测验收需要，填 Supabase Auth 用户 UID，以逗号分隔。空值关闭后台，旧的邮箱名单不再授权 |
| `TRUSTED_CLIENT_IP_HEADER` | 可选，只能填写受信反向代理会覆盖的单一客户端 IP 请求头，默认留空 |
| `NEXT_PUBLIC_TRACK_STORAGE` | 默认 `supabase`。按[切换流程](docs/v0.2.4.md)启用 `oss`，改动后重新构建 |
| `OSS_BUCKET` | OSS 模式填中国香港私有桶名 |
| `OSS_AUTH_MODE` | 默认 `ecs` 使用实例角色和内网端点。其他云主机用 `ram` 通过 HTTPS 公网端点访问，可能产生 OSS 外网流量费 |
| `OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET` | 仅在 `ram` 模式由服务端运行环境注入。使用仅获[指定对象路径权限](deploy/oss-policy.json)的专用 RAM 用户，禁止使用主账号、提交密钥或添加 `NEXT_PUBLIC_` 前缀 |
| `MEDIA_READ_BACKUP` | 默认 `0`。仅在已核对迁移前私有副本后才临时设为 `1`，由服务端读取对应的 Supabase Storage 文件。不会切换上传目标。恢复 OSS 后设回 `0` 并重启服务 |
| `SUPABASE_REGION_LABEL` | 构建前填写项目实际所在地区，显示在内测隐私说明中 |

请勿提交 `.env.local`，也不要给服务端密钥添加 `NEXT_PUBLIC_` 前缀。更换公开变量后重新构建。

### Supabase 初始化

已有实例先备份，再按需补齐[主页迁移](supabase/migrations/20261228000100_artist_pages.sql)和[媒体迁移](supabase/migrations/20261228141709_oss_track_assets.sql)。两项迁移独立，已经执行的跳过。默认继续使用原存储。更早版本按下方顺序补齐历史迁移后再执行本次迁移。

1. 在新 Supabase 项目的 SQL Editor 执行 [supabase/schema.sql](supabase/schema.sql)。脚本包含事务，可以重复执行。
2. 确认 `track-assets` 是私有桶，配置 [Auth 的站点 URL、邮箱确认和发信服务](docs/v0.2.3.md#邮件链接)。
3. 执行 `npm run dev`，访问 [localhost:3000](http://localhost:3000)。通过账户菜单开通音乐人后上传自己拥有授权的音频。

**已有实例请先阅读[升级说明](docs/v0.2.0.md)**。这次升级会切换文件访问方式，并把旧版未经验证的数据与当前统计分开。应用和数据库需一起升级。

从 v0.2.2 升级时，先备份并执行[反馈表迁移](supabase/migrations/20261227000200_beta_feedback.sql)，然后按[升级步骤](docs/v0.2.3.md#升级与回退)切换管理员配置。仅运行 v0.2.0 的实例还需先执行[统计视图只读迁移](supabase/migrations/20261227000100_read_only_stats.sql)。`npm run check:supabase` 只读检查 `.env.local` 指向的实例，不会自动迁移。

### 验证

```bash
npm run lint
npx tsc --noEmit
npm test
npm run test:routes
npm run test:oss
npm run build
npm run test:browser
npm run start
```

`npm test` 使用内存 PostgreSQL 和 Node.js 内置 TypeScript 支持，建议使用 Node.js 24。接口测试使用本地模拟服务，请先关闭正在运行的开发服务器。浏览器测试需要已安装的 Edge，使用 Chrome 时可设置 `BROWSER_CHANNEL=chrome`。修改迁移后运行 `npm run schema` 更新初始化快照。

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
supabase/migrations/    版本化数据库迁移
proxy.ts                服务端会话刷新
tests/                  权限、接口和浏览器回归测试
public/                 静态资源
```

## 已知限制与后续计划

浏览器上报的播放区间不能证明有人在认真聆听。服务端通过实际文件时长、会话时间、去重和限流降低误计风险。首次播放需要解析文件时长。详见[统计口径和运行限制](docs/v0.2.0.md)。

- 目前首页在已加载的公开作品范围内排序，单次查询仍受项目行数上限约束。工作台汇总当前账号已加载的已发布作品。
- 后续版本将继续完善资料编辑、分享、举报审核、分页与自托管配置。

## 许可

项目代码采用 [MIT 许可证](LICENSE)。歌曲、封面、用户上传内容和第三方素材的权利归各自权利人所有，代码许可不授予这些内容的使用权。
