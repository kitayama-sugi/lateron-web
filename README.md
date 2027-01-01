# Lateron Web

`https://app.lateron.app` 是独立的浏览器客户端。公开官网位于 `../lateron-website`，通过保留 `/zh` 或 `/en` 的链接进入网页版。会话和本机缓存由浏览器按来源隔离，切换域名后需要重新登录。旧来源下的本机数据不会自动转移。

## 开发与验证

使用 Node.js 24、Bun 1.4.4。应用基于 TanStack Start、React、Paraglide 和 Vite，构建会生成静态页面并执行类型检查。

```sh
bun install --frozen-lockfile
bun run dev
bun run test
bun run build
bun run check:static
bun scripts/check-library.ts
```

开发地址是 `http://localhost:3001`，官网使用 3000。开发与 `bun run preview` 的 `/api` 默认代理到 `http://127.0.0.1:8787`，与 Bun API 默认 `API_PORT` 一致。可复制 `.env.example` 为 `.env.local`，设置 `WEB_API_PROXY`（仅 HTTP(S) origin，不含 `/api`、密码或查询参数）；旧的 `WEBSITE_API_PROXY` 在未设置新变量时仍有效。Vite 会读取当前 mode 的 `.env` 文件，环境变量优先。

浏览器 API base 固定为同源 `/api`，没有 `VITE_API_BASE_URL` 开关；生产 API 地址由反向代理配置，避免把 Bearer、密码或授权操作发往错误来源。不要把服务端密钥放入任何 `VITE_*` 变量。仅在开发时，`VITE_LIBRARY_PREVIEW=1 bun run dev` 可让未登录用户查看示例内容库。浏览器回归脚本使用本地构建和模拟数据，默认启动 `google-chrome`，可通过 `CHROME_BIN` 指定路径。

登录页的「免登录体验阅读与白板」链接进入 `/zh/preview` 或 `/en/preview`。YouTube 和哔哩哔哩示例使用本地视频，可搜索双语字幕、记时间点、截帧、保存生词，或切到「正文」划线。在白板中可继续整理示例材料。

记忆与学习白板示例可直接打开 `http://localhost:3001/zh/preview?example=memory&view=whiteboard`，无需账号或 API 服务。示例使用本地 12 秒视频和示例 AI 回答，不请求真实平台或付费模型。白板顶部可切换示例；卡片标题栏负责拖动，正文仍可选词，选中边框可分别调整宽高。组件库提供模板、内容块及组合编辑；内容块可以拆成独立卡片或移入其他组合，并保留原组合中的来源和时间戳。游客改动仅保存在当前浏览器的预览空间，不修改真实收藏。

「视频截帧」按时间展示已有图片片段，可回听、拖入画布或批量添加；批量添加不移动已有卡片，收起后恢复也保留尺寸和位置。记忆示例的 0/4/8 秒图片从本地演示视频提取。阅读页可直接截取本地视频的画面。支持区域捕获的浏览器可在授权当前标签页后截取官方播放器，也可手动选择图片。阅读页添加的截帧保存在当前浏览器的这条收藏中，白板的「截帧笔记」模板也支持手动填写图片地址和时间点。列表支持在卡片内编辑，侧栏仍用于布局、样式和组件组合。缩放只改变视口，自己的存储快照会复用内容引用，停止缩放后恢复完整视觉效果。

滚轮行为按内容分流：短卡片和图片可直接缩放画布；有实际滚动空间的长内容，以及鼠标下正在编辑的输入框，保留普通滚轮给内容，滚到边界也不会切成缩放。Ctrl/⌘＋滚轮和触控板捏合可在卡片内容上缩放，同时保留编辑焦点。组件库、截帧条仍滚动自身；播放器保留平台／浏览器原有交互，不接管跨域 iframe 内部滚轮。

测试服务器构建使用 `VITE_WEBSITE_ORIGIN=https://whispera.ink bun run build`，使条款/隐私/定价链接返回测试官网；未设置则生产构建仍指向 `https://lateron.app`。只允许不含凭据、路径、查询和片段的 HTTPS origin（开发模式额外允许回环 HTTP）。这个变量不改变同源 API，也不用于存放任何密钥。

## 内容同步

网页版与插件共用 Bun API 的全新空库，不依赖 Dart 服务，不迁移旧内容。快照、正文缓存和按账号保存的文章 AI 对话与旧库隔离，不删除旧记录，也不重置会话、客户端 UUID 或偏好。

以下路径均相对于 `/api/v1/account/library/sync`，请求携带本人 Bearer、`x-folinel-sync-version: 1` 和 `x-folinel-sync-client: <UUID>`。JSON 成功响应为 `{ data: 原有结果 }`。

- `POST /exchange` 首次使用 `{ reader: true }` 获取快照，后续携带 `{ reader: true, version }`。未变更返回 `{ data: { version } }`，客户端复用本会话内已校验快照；新会话不沿用版本。空库完整响应包含 `articles: []`。使用 `{ operation: ... }` 写入文章、批注、阅读进度或分类变更。
- `POST /body/get` 使用 `{ key }` 按需读取 Markdown 正文。
- `GET /events` 订阅 SSE。首次连接和重连时，服务端立即发送 `event: update`、`data: 1`，由同一刷新逻辑合并通知并补拉快照，不在建连时额外触发。

阅读器 AI 当前为用户自配 OpenAI-compatible / Anthropic 服务，浏览器直连，要求服务商允许 CORS；模型、测试与对话请求不会携带浏览器 cookie，也不会跟随可能泄漏 API Key 的重定向。请填写最终 API base URL（不含凭据、query 或 fragment）。AI 配置与对话按已验证账号保存在本机，Key 仅发送到用户指定服务商、不上传到 Lateron 服务端，也不扣 Lateron 点数；本机历史尚未接入跨设备问答同步。

## 视频选集

YouTube 和哔哩哔哩用于字幕学习：插件只保存标题、来源、字幕时间轴及句子收藏，阅读器一律使用平台官方嵌入播放器，不使用旧记录中的视频直链。字幕正文保留在阅读内容中，可选词翻译、划线或记录笔记；收藏句子的「回听原句」可在官方播放器跳转到起始时间。B 站多 P 和番剧分别使用官方参数 `p`、`episodeId`，回听使用 `t`。其他平台的媒体播放不变。

选集使用当前记录顶层的 `playlist` 和官方播放器，不需要插件取流。字幕正文属于保存时的那一集，不会冒充新集字幕；在对应详情页收藏或更新可保存该集字幕。已保存字幕可离线阅读，官方视频播放需要联网，源站的禁止嵌入、登录、会员和地域限制仍然有效，遇到限制可打开原站。

## 页面与会话

- `/` 为内容库，`/?read=文章ID` 打开阅读器。常规登录或注册完成后进入内容库；从文章、`/account`、`/checkout` 或插件授权页进入时，登录后返回对应目标。找回密码后须重新登录。回跳仅接受已定义的目标与参数，不接收外部 URL。
- `/account` 管理会员、兑换码、点数与账号安全。应用使用 Better Auth 的 `set-auth-token` 响应头建立会话。密码和验证码不持久化，退出或会话失效时清理私有查询缓存。
- `/extension-authorize?user_code=...` 显示授权请求。用户明确允许后，插件通过 API 领取独立会话。网页版不会把自己的登录凭据交给插件。
- `/checkout?plan=pro` 和 `/checkout?plan=credits&pack=medium` 分别展示会员和点数包，点数包支持 `small`、`medium`、`large`。价格与固定购买链接来自 `/api/v1/pricing`。链接可以是 HTTPS 地址或网页版站内路径，后者须单独提供对应页面。未配置时显示暂未开放。当前没有下单、支付回调或自动发放权益。

## 发布

只发布最新构建的 `dist/client/` 内容到 `/srv/lateron/web`，无需启动 Node SSR 或发布 `dist/server`。`bun run check:static` 检查全部 24 个无前缀/中文/英文路由及 HTML 直接引用的静态资源，构建缺页时停止发布。`vite preview` 仅用于本地检查，不作为生产服务器。

反向代理由 `../lateron-server/deploy/Caddyfile` 管理，重装服务器时必须核对实际配置而不是依赖旧机器状态：

- 本轮重部署先用测试域名 `read.whispera.ink`、`whispera.ink`、`api.whispera.ink`；正式域名 `lateron.app` 系列待上线时再配套切换。官网构建的 `WEBSITE_APP_ORIGIN`、本应用的 `VITE_WEBSITE_ORIGIN`、Better Auth trusted origins 和插件授权页须属于同一环境。开发代理的 Origin 改写不应用到生产。
- `/api`、`/api/*` 先进入 API 处理器，原样保留路径、Authorization、sync headers 和 `set-auth-token` 响应头；API 错误绝不能回退成 HTML。SSE 禁止缓存/缓冲，允许长连接和重连。
- 静态路由优先查找 `{path}/index.html`，然后查找真实文件。SPA 回退（如启用）仅处理浏览器页面导航，排除 `/api/*`、`/assets/*` 和 `/images/*`；丢失的 JS/CSS 必须返回 404 而非 HTML。已有全部公开路由均预渲染，无需依赖兜底首页才能刷新登录或授权页。
- HTML 使用 `Cache-Control: no-cache` 每次重验证；哈希 `/assets/*` 可用 `public, max-age=31536000, immutable`，不要给固定文件名的图片/HTML 长期 immutable。HTML 仅为无私人数据的静态壳；账号和同步 API 仍 no-store。网页版设置 `Referrer-Policy: no-referrer`、`X-Robots-Tag: noindex, nofollow`、`X-Content-Type-Options: nosniff`。
- 原子切换完整构建目录；不要先清空在线目录再逐文件上传。短期保留上一版哈希资源，避免已打开的阅读器加载旧懒加载 chunk 时 404。发布前后都保留回滚目录。

新服务器验收：

1. `bun run test && bun run build && bun run check:static`；可用 Chrome 时再运行 `bun scripts/check-library.ts`。
2. 直接访问并刷新 `/zh`、`/en/account`、`/en/login?next=account`、`/zh/extension-authorize?user_code=...`，确认页面保留路径和参数，未登录只显示登录入口。
3. 同源 `GET /api/v1/pricing` 应返回 `{ data: ... }` JSON；未登录 `POST /api/v1/account/library/sync/exchange`（带 sync version 1、body `{ "reader": true }`）应返回 401 JSON，不是 SPA 200。
4. 测试账号登录须收到 `set-auth-token`；插件授权须明确点击允许后才能领取独立会话。验证两窗口同步、断网重连、空库、退出后不再显示私有内容。不要把测试凭据或响应 token 记录到部署日志。
5. 用不存在的 `/assets/missing.js` 验证 404；用实际哈希资源验证 MIME/cache header；确认 SSE `Content-Type: text/event-stream` 并能及时收到 `event: update`。
## 视频收藏与白板

YouTube 和哔哩哔哩收藏只接受 `video.version === 1` 且平台、规范来源地址与条目匹配的记录。章节只取 `video.chapters`，字幕只取同一来源的顶层 `subtitleResult`，时间笔记由 `sentences[].kind` 标识。旧视频从同步快照中跳过，不迁移或改写，不影响普通文章。

打开 `?read=<条目 ID>` 默认进入阅读页。已接入的 YouTube 和哔哩哔哩视频在桌面并排显示字幕和播放器，在手机上方显示可折叠的播放器。其他社交平台的视频帖和普通图文使用居中正文。右上角的白板入口和 `view=whiteboard` 链接均可打开白板。阅读正文的滚动进度不会覆盖视频播放进度。

白板直接读取当前收藏的封面、章节、时间笔记、摘录、生词和已保存的视频导读或回答，不依赖 `onBoard`。整条字幕轨道留在字幕抽屉，目录不生成其他集的卡片。拖动、收起和连线沿用当前浏览器按账号和条目隔离的布局，不修改源记录。

## Reader video regression tests

`bun run test:browser` runs the real reader/player with local synthetic video
and audio fixtures. Install Chromium with `bunx playwright install chromium`
if it is not already available. Tests cover format switches, delayed split
audio, seek/rate preservation, bounded backup attempts, restoration of the last
working format, and explanations for formats rejected during collection.
These tests do not establish access to live YouTube CDN URLs.
