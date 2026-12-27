# 内核与前端架构（v0.8.8 · 纯只读重构版）

思源加载插件包目录里的 `kernel.js`。源码入口为 `src/kernel/index.js`，构建产物由 Vite 输出到 `dist/kernel.js` 与 `dist/index.js` / `dist/index.css`。

```text
src/kernel/**/*.js    -> scripts/build-kernel.mjs (Vite IIFE) -> dist/kernel.js (~555 KB unminified)
src/**/*.{ts,vue,scss} -> vite.config.ts                      -> dist/index.js + dist/index.css
```

## OpenList 对齐映射

| 本插件目录 | OpenList 参考 | 职责 |
| --- | --- | --- |
| `src/kernel/server/common` | `server/common` | `success/failure` 封装、分页响应、JSON/text/raw/proxy 响应 |
| `src/kernel/server/handles` | `server/handles` | `admin`、`archive`、`fs`、`index`、`public`、`status` 6 个精简 handler |
| `src/kernel/server/router.js` | `server/router.go` | 私有路由表、`/d/*`、`/p/*`、`/ae/*`、`/dav/*`、`/s3/*` |
| `src/kernel/server/webdav.js` | `server/webdav*` | 只读 WebDAV（`OPTIONS/PROPFIND/GET/HEAD`） |
| `src/kernel/server/s3.js` | `server/s3*` | 只读 S3（`OPTIONS/GET/HEAD`，可选 AK/SK AWS SigV4 校验） |
| `src/kernel/internal/conf` | `internal/conf` | 存储路径与常量定义 |
| `src/kernel/internal/model` | `internal/model` | `path`、`args`、`setting` 模型辅助 |
| `src/kernel/internal/fs` | `internal/fs` | 虚拟 FS、思源工作空间只读适配、压缩包 Range 解析（含静态 GBK 表） |
| `src/kernel/internal/search` | `internal/search` | 并发增量搜索索引引擎 + 2-gram 倒排检索 |
| `src/kernel/internal/driver` | `internal/driver` / `drivers/*` | O(1) 驱动信息缓存、挂载运行时、19 个只读云盘驱动目录 |
| `src/kernel/internal/bootstrap/data` | `internal/bootstrap/data` | 默认 settings / state |

## 请求流与安全边界

```text
SiYuan frontend / companion plugins
  -> /plugin/private/siyuan-cloud/* (思源本体 CheckAuth + CheckAdminRole 保护)
  -> src/kernel/server/router.js
  -> src/kernel/server/handles/*
  -> src/kernel/internal/{fs,search,driver}
  -> siyuan.storage / SiYuan API / forwardProxy / body.proxy
```

- **零内部用户系统**：不维护插件独立用户表、密码、JWT、2FA 或内部 token，彻底避免 401 错配；私网访问由思源原生鉴权保障。
- **流式代理边界**：`/d/<path>` 与 `/p/<path>` 走 `fs.Link -> common.Proxy -> body.proxy`，保留 `Range`/`If-Range` 并由思源内核直接流式转发，禁止在 goja 中拉取完整音视频正文。
- **`forwardProxy` 边界**：仅用于云盘 API、认证刷新、链接解析与小体积 Range 读取（如 ZIP EOCD），无 body 的 GET/HEAD 请求不附加多余 `contentType`/`payload` 字段。

## 搜索索引架构（内核并发 + 增量引擎）

- **并发建库工作池**（`src/kernel/internal/search/index.js`）：全局 8 并发、单网盘 4 并发轮转队列，多网盘并行扫盘互不阻塞，遇 429 自动退避重试。
- **增量重建与目录指纹跳过**：持久化记录 `dir_meta[dirPath] = modified`；全库增量重建或按网盘更新时，若目录 `modified` 未变化且已有子树缓存，直接复用整棵子树并跳过远端列目录请求。
- **浏览即同步（Passive Sync）**：`/api/fs/list` 返回完整目录列表时自动调用 `searchIndex.syncDir(path, content)` 增量合并内存索引，并以 5 秒防抖后台落盘。
- **即时停止**：`src/kernel/server/handles/index.js` 使用单调递增的运行代际令牌 `activeRunId` + `onCancel` 回调，点击停止立即中断工作池并拒绝旧任务的在途回写。
- **亚毫秒检索**：内存按需编译小写名与 **2-gram 倒排表**，关键词检索对有序倒排列表做 $O(n+m)$ 归并求交，按精确匹配 > 前缀匹配 > 包含匹配（同级目录优先）排序。
- **v2 紧凑字典持久化**（`src/kernel/internal/state.js`）：`search-index.json` 采用无缩进 JSON + 目录去重 `dirs[]` + 短元组 `rows: [dirIdx, name, isDir, size]` + `dir_meta`，体积缩小 70%~80%，向下兼容 v1。

## 驱动与账号续期

存储挂载按最长 `mount_path` 分派（`driverRuntime.resolve`）。当前内置 **19 个内核驱动目录**（25+ 别名）：
- `SiYuanWorkspace`、`OpenList`/`AList`/`AListV3`、`WebDav`、`S3`/`Doge`、`GitHub Releases`
- `115 Cloud`、`115 Open`、`115 Share`、`123Pan`、`BaiduNetdisk`、`AliyundriveOpen`、`OneDrive`
- `189Cloud`、`189CloudPC`、`189CloudTV`、`Quark`、`UC`、`QuarkOpen`、`QuarkTV`、`UCTV`、`WPS`
- 桌面端前端独占驱动：`Local`（`src/utils/local_fs.ts`，Electron `window.require('fs')` 只读访问）。

账号续期与缓存规范：
- 所有 14 个带账号凭证的驱动统一支持 `renew` 方法与 `withRefreshLock` 单飞锁（`src/kernel/internal/driver/common.js`），避免多路 Range 请求并发刷新耗尽 `refresh_token`。
- 内核后台定时续期，同时支持前端「网盘管理 → 全部续期」（`POST /api/admin/storage/load_all`）。
- 刷新后的凭证通过 `saveDriverStorage` 立即持久化到 `config.json`；`storage/update` 自动保留未下发或留空的在用凭证，防止编辑挂载时意外覆盖。
- 驱动内存缓存 `createStorageCache`（`src/kernel/internal/driver/common.js`）采用 TTL + LRU 容量上限（默认 `500` 条），避免长驻内存增长。
- 挂载支持单盘 `disable_index` 开关，全量重建索引时可跳过超大网盘而保留浏览即同步。

## 压缩包只读浏览

- `/api/fs/archive/{meta,list}` 与 `/ae/*` 支持 ZIP（stored/deflate，含 `src/kernel/internal/fs/gbk.js` 静态 GBK 文件名解码）、tar、tgz/tar.gz。
- 远端云盘 ZIP 通过 `parseZipArchiveAsync` 仅做 Range 读取（EOCD + central directory + 目标 entry），不拉取整包；加密 ZIP 明确返回检测状态，不做破解。

## 前端架构与设计语言

- **主工作台（`FileTab.vue`）**：单例自定义 Tab；左侧可折叠网盘导航栏 + 收藏目录置顶 + 全宽 `16px` 统一轨道顶栏（前进/后退历史与滚动位置记忆、统一 `1.8px` Lucide 图标、分段列表/瀑布流切换器）+ 表格列表 & 最短列自适应瀑布流（36 项渐进加载）+ 键盘导航（`↑/↓`/`Enter`/`Space`/`Backspace`/`/`/`Ctrl+F`/`Alt+←/→`/`Esc`）+ 多选批量操作条（批量复制 Markdown 链接 / 批量拖入文档）。
- **网盘管理与弹窗挂载（`CloudMountsPanel.vue` + `MountForm.vue` + `mounts.ts`）**：独立 `useMountList` / `useMountForm` 单一事实源，彻底解耦 `useDock`；卡片网格 + 思源原生 `Dialog` 统一表单（扫码轮询、短信二次验证、单挂载索引开关、折叠可选字段、密钥显隐）。
- **轻量侧边栏（`Dock.vue` + `dock.ts`）**：回归轻量文件树、网盘快捷列表与内核状态；工具项一键直达主工作台对应设置标签页，零重复状态维护。
- **标签化设置中心（`CloudSettingsPanel.vue`）**：拆分为 **搜索索引 / 外部打开 / 预览引擎 / 备份与迁移 / 系统与文档** 5 个独立标签页，支持外部传入 `initialTab` 直达：
  - **外部打开（`external_open.ts`）**：100% 兼容 OpenList `external_previews` JSON，可视化规则管理 + 5 个常用播放器预设，已接入文件 Tab、侧边栏与预览页顶栏。
  - **备份与迁移（`config_backup.ts`）**：支持导出 `.json` 文件 / 复制 JSON，拖放文件或从剪贴板解析后展示可视化预览卡片，支持 **合并导入（按 `mount_path`）** 与 **覆盖导入**。
  - **预览引擎（`PreviewTab.vue` + `preview_modules.ts`）**：统一极简顶栏（复制思源链接 / 外部打开 / 在思盘中定位 / 下载 / 文本换行与复制），内置原生渲染器与按需下载的 `Flyfish File Viewer` 统一按项启用/停用，思播/思阅/思源已覆盖格式默认关闭。
- **长期演进路线**：详见 [docs/ROADMAP.md](./ROADMAP.md)。
- **全局动效与加载体验（`index.scss`）**：借鉴思播克制流畅的交互节奏，统一 `--ol-ease` / `--ol-t-fast` / `--ol-t-base` / `--ol-t-slow`、`ol-panel` 切页过渡、`ol-fade`、`ol-list`、`ol-shimmer` 同构流光骨架与 `prefers-reduced-motion` 适配。

## 持久化与同步

- 内核数据存于 `/storage/petal/siyuan-cloud/`：
  - `config.json`：挂载配置与插件设置（`settings`、`storages`）。
  - `runtime.json`：虚拟 FS 节点。
  - `search-index.json`：v2 紧凑字典压缩搜索索引与 `dir_meta`。
- 思源默认同步 `data/storage/petal/<plugin>`；设置页系统标签明确展示 `.siyuan/syncignore` 状态并提供一键复制 `/storage/petal/siyuan-cloud/**`。

## 验证命令

```powershell
pnpm typecheck
pnpm test:kernel
pnpm test:preview-modules
pnpm build
node --check dist/kernel.js
Copy-Item -Path "dist\*" -Destination "E:\Siyuan\data\plugins\siyuan-cloud" -Recurse -Force
```
