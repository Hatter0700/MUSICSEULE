# MUSICSEULE 阿里云内测准备清单

> 下文保留 v0.2.3 的直接访问 Supabase Storage 方案。v0.2.4 香港 ECS、私有 OSS 和亚太 Supabase 请使用[方案 B 采购与上线步骤](v0.2.4.md)。

适用于约 30–50 人的首轮测试。先保留现有 Supabase 项目，用一台服务器运行 Next.js。下列规格是采购建议，尚未做公网容量测试。

## 下单前决定地域

| 选择 | 适合的情况 | 需要准备 |
|---|---|---|
| 中国香港 | 想先验证访问体验，尽快开始小范围测试 | 优先短租，实测目标城市的网络。按阿里云的服务器地域规则，香港节点无需办理中国内地服务器接入的 ICP 备案。 |
| 中国内地 | 准备长期面向内地用户，已有备案条件 | 先核对主体、域名和服务内容。选择可备案实例，按阿里云要求完成备案或接入。常规 ECS 备案要求包年包月累计至少 3 个月并购买公网带宽。 |

以上地域规则见[阿里云备案服务器要求](https://help.aliyun.com/zh/icp-filing/basic-icp-service/user-guide/icp-filing-server-access-information-check)。域名接入、音乐发布与个人数据处理各有不同要求。开放前请结合实际运营主体核实内容授权、隐私说明与跨境数据处理安排。

**先测网络，再决定是否长期租用。** 当前 Supabase 项目在爱尔兰。网页由阿里云提供，浏览器仍会访问 Supabase 登录、查作品、上传和读取音频。播放器取得短时签名地址后直接加载音频。第一次播放还可能需要应用服务器读取文件解析时长。只给 ECS 加带宽无法保证首播速度。

## 采购与账号准备

- [ ] 一个可管理 DNS 的域名，预留内测站点如 `beta.example.com`，发信子域如 `mail.example.com`。只给站点配置指向公网 IP 的解析。发信子域按邮件服务商的验证要求配置。
- [ ] 一台 Linux ECS，建议 x86_64、Ubuntu 24.04 LTS、2 核 4 GB、40 GB 系统盘、公网 IPv4。带宽可从 5 Mbps 起步。若预算很紧，可在其他机器构建后再评估更低规格。现阶段按需考虑升级，暂缓另购 RDS、OSS、CDN 和负载均衡。
- [ ] 配置 SSH 密钥、受限管理来源和 HTTPS 证书。公网只提供 80、443，SSH 仅允许管理网络，Next.js 只监听本机 3000。[阿里云安全组检查](https://help.aliyun.com/zh/ecs/user-guide/safety-set-of-rules-to-detect)
- [ ] 发信服务可用阿里云邮件推送或其他支持 SMTP 的服务。按控制台验证域名、配置 SPF 和 DKIM，创建发信地址和 SMTP 凭据。另备可以接收投诉回复的联系邮箱。[阿里云 SMTP 设置](https://help.aliyun.com/zh/direct-mail/sender-address-faqs) · [DKIM 设置](https://help.aliyun.com/zh/direct-mail/what-is-dkim-and-how-to-configure-dkim-records)
- [ ] 在阿里云和 Supabase 各自设置用量或预算提醒。核对实例续费、公网流量、邮件发送量和 Supabase 存储及下载流量。举例，20 人每天各听 10 首、每首实际传输 8 MB，30 天约 48 GB，未计入重播、封面、上传和时长解析。

## 配好服务器以后

1. 使用单独的非 root 应用账号安装 Node.js 24、npm 和 Git。按 [README](../README.md#本地开发) 配置环境变量，在构建前写入受限的环境文件。不要向聊天、GitHub 或截图粘贴密钥。
2. 按 [v0.2.3 升级步骤](v0.2.3.md#升级与回退) 核对数据库与管理员 UID。测试库已经执行反馈表迁移。选择已验收的代码提交，执行 `npm ci`、`npm run check:supabase`、`npm run build`。
3. 用 systemd 等方式守护 `npm run start -- -H 127.0.0.1 -p 3000`。反向代理转发真实 Host 和 HTTPS 协议，保留 Cookie。认证、后台、媒体和信号接口不做共享缓存。访问日志省略查询字符串、Cookie 和请求体，保留状态码、耗时与错误编号。
4. 在 Supabase Auth 配置内测站点的 HTTPS Site URL、[允许的回跳地址](https://supabase.com/docs/guides/auth/redirect-urls)和[自定义 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)。开放邮箱注册并要求确认邮箱。不要在正式项目沿用本地 Site URL 或宽泛的域名通配符。
5. 用两个不同外部邮箱实收注册、重发、找回密码邮件，验证链接只能使用一次。检查手机打开邮件、过期链接提示和登录返回作品页。跨设备邮件模板见 [v0.2.3](v0.2.3.md#邮件链接)。
6. 从目标城市的 Wi-Fi 和手机网络实测首次播放、切歌、锁屏、耳机控制、播放后评分、上传、下架与投诉。观察页面、数据库和音频三个环节的延迟和错误。若多数等待发生在音频或数据库请求上，先评估后端地域，再决定是否扩容。

正式对外开放前还需确认可恢复的项目备份、反馈值班人、隐私联系人和一批已获授权的作品。首批可以只把链接分享给熟悉的听众，开放注册意味着链接转发后其他人也能注册。
