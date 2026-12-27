# AGENTS.md

> Updated for `siyuan-cloud` (思盘) `v0.8.8` (`cd0cdb5+`) — **Pure Read-Only Architecture**.

## Purpose

`siyuan-cloud` (思盘) is a standalone SiYuan plugin (based on `siyuan-note/plugin-sample-vite-vue`, separate from `siyuan-sireader`) that ports an **OpenList-compatible read-only file/cloud-drive capability layer** into SiYuan's kernel plugin runtime (`dist/kernel.js`) and integrates it natively into SiYuan's knowledge workflow.

## Core Principles (Hard Rules)

1. **极限精简原则（No Bloat / No Patches / Root-Cause Fix Only）**:
   - 不留冗余代码、不打临时补丁、不保留废弃功能的死路径；遇到架构或交互问题从根源重构到位。
   - 删除功能时前后端、驱动、状态字段、国际化键、CSS 与文档同步清零（保持 `0` 死键、`0` 死样式）。
2. **纯只读 & 零用户系统（Read-Only, Direct Mount）**:
   - 已彻底移除云盘写操作、下载器/Motrix、任务系统、分享系统、磁力/种子、用户/登录/JWT/2FA/SSH Key/SSO/WebAuthn 与飞书同步。
   - `/plugin/private/siyuan-cloud/*` 由思源本体 `CheckAuth` + `CheckAdminRole` 保护，直接挂载即用，无插件内部 token。
   - 新增驱动仅实现只读 + 认证续期：`list`、`get`、`link`/`read`、`test`/`verify`、`renew`（及可选 `other`/`details`）；刷新后的凭证统一通过 `storage.saveDriverStorage(updatedAddition)` + `withRefreshLock` 单飞持久化。
3. **OpenList 读面兼容**:
   - 不启动 OpenList Go 二进制；在 `src/kernel/**` 用 JS 实现只读路由与响应形状（`/api/fs/{list,get,get_by_id,dirs,search,link,other}`、`/api/fs/archive/{meta,list}`、`/p/*`、`/d/*`、`/ae/*`、`/dav/*`、`/s3/*`、`/api/admin/{storage,driver,setting,config,index}/*`、`/api/public/*`）。
4. **流式代理边界**:
   - `/d/<path>` 与 `/p/<path>` 统一走 `fs.Link -> common.Proxy -> body.proxy`（思源内核流式透传，支持 Range）。禁止在 goja 内拉取完整音视频正文。
   - `/api/network/forwardProxy` 仅用于云盘 API、认证刷新、链接解析与小体积 Range 读取（如 ZIP EOCD）。
5. **UI 与视觉统一规范**:
   - 优先使用思源原生主题变量 `var(--b3-*)` 及原生组件（`b3-text-field`、`b3-select`、`b3-switch`、`b3-button`、`b3-chip`、`Dialog`、`confirm`、`Menu`）。
   - **图标统一**：全站使用 `src/utils/icon.ts` 统一的 `1.8px` Lucide 线性图标，禁止混用原始文本符号（`↑/↓/+`）或不同笔触图标。
   - **布局与对齐**：主工作台采用全宽 `16px` 统一左右轨道；控件高度统一 `28px`，图标严格垂直居中。
   - **动效体系**：统一使用 `src/index.scss` 定义的 `--ol-ease` / `--ol-t-fast(120ms)` / `--ol-t-base(160ms)` / `--ol-t-slow(220ms)`、`.ol-panel`、`.ol-fade`、`.ol-list`、`.ol-shimmer` 流光骨架与 `.ol-chev-ico` 旋转，并适配 `prefers-reduced-motion`。
6. **Companion 契约**:
   - 与思播、思阅等伴生插件通过 OpenList HTTP API、DOM `data-href`（`/p/<path>`）和 `siyuan://plugins/siyuan-cloud/open?path=...` 协作，不硬编码其他插件的私有 `window.*` API。
   - 思阅/思播/思源已覆盖的格式在下载的扩展预览模块中默认停用，避免重复抢占。

## Entry Points & Key Modules

### Frontend (`src/`)
- `src/index.ts`: 插件生命周期、`/思盘` 斜杠选择器、`siyuan://plugins/siyuan-cloud/open`、旧 `siyuan-cloud://` 媒体改写。
- `src/main.ts` & `src/App.vue`: Vue 引导、单例文件管理 Tab / Dock / 顶栏注册、`window._siyuan_cloud` 桥接。
- `src/components/FileTab.vue`: 主工作台（可收起左侧导航栏、网盘直达、收藏目录置顶、前进/后退历史与滚动位置记忆、全宽贴齐表格列表 + 文件夹横条 & 最短列自适应瀑布流 + 36 项渐进加载、键盘导航、搜索、筛选、多选批量复制链接/拖入文档、流光骨架与切页动效）。
- `src/components/CloudMountsPanel.vue` & `src/components/MountForm.vue` & `src/utils/mounts.ts` & `src/utils/mount_dialog.ts`: 网盘管理网格卡片（支持全部续期与骨架加载）与思源原生 `Dialog` 统一挂载表单（独立 `useMountList`/`useMountForm`，扫码登录、短信二次验证、单挂载索引开关、折叠可选字段、密钥显隐）。
- `src/components/CloudSettingsPanel.vue`: 标签化设置中心（**搜索索引** / **外部打开** / **预览引擎** / **备份与迁移** / **系统与文档** 5 个独立标签页，记忆选中态并支持外部直达指定标签页）。
- `src/components/Dock.vue` & `src/utils/dock.ts`: 侧边栏轻量文件树、网盘列表、快捷工具直达主工作台设置页与内核状态页。
- `src/components/PreviewTab.vue` & `src/utils/preview_modules.ts`: 3 层统一预览引擎（统一极简工作台顶栏：复制文档链接/外部打开/思盘定位/下载/文本换行与复制；Tier 1 思播/思阅/Viewer.js -> Tier 2 零依赖原生文本/PDF/媒体/ZIP·TAR Range 浏览与右键复制链接 -> Tier 3 按需下载上游 `Flyfish File Viewer`，内置与扩展渲染器统一按项开关）。
- `src/utils/external_open.ts`: 外部打开规则引擎（100% 兼容 OpenList `external_previews` JSON，内置 PotPlayer/IINA/VLC/Infuse/Browser 预设，接入文件右键菜单）。
- `src/utils/config_backup.ts`: 可视化配置备份导入导出（下载 `.json` / 复制 JSON / 拖放文件或剪贴板解析预览 / 合并或覆盖导入）。
- `src/utils/file_actions.ts` & `src/utils/file_ui.ts`: 共享右键菜单（含外部打开）、Markdown 链接生成、拖入文档、懒加载图片 Viewer。
- `src/utils/file_block.ts`: `/思盘` 斜杠选择器与 `;;;siyuan-cloud/file-list` 动态目录块。
- `src/utils/api.ts`, `src/utils/request.ts`, `src/utils/handle_resp.ts`, `src/utils/status.ts`: OpenList 读面 API 与请求封装。
- `src/utils/local_fs.ts`: 桌面端 Electron `fs` 本地只读驱动。
- `src/utils/openlist_direct.ts`: 本机/内网 OpenList/AList 前端直连快捷路径。
- `src/utils/icon.ts` & `src/index.scss`: 统一线性 SVG 图标库与全局样式/动效令牌。

### Kernel (`src/kernel/`)
- `src/kernel/index.js`: 内核入口、`activeCookies` 并发安全栈、定时后台 token 续期、RPC `siyuan-cloud.status`。
- 构建产物：`dist/kernel.js`（~555 KB unminified IIFE）。**禁止手改任何生成物。**
- `src/kernel/internal/state.js`: 按域拆分与串行写队列（`config.json`、`runtime.json`、`search-index.json`）；索引采用 **v2 紧凑字典压缩格式**（无缩进 + `dirs[]` 去重 + `dir_meta` 目录指纹 + 短元组 `rows`）。
- `src/kernel/internal/search/index.js`: **并发搜索索引引擎**（全局 8 并发 / 单网盘 4 并发轮转工作池、429 退避重试、基于 `dir_meta` 目录修改时间指纹的增量复用、浏览即同步 `syncDir` 防抖落盘、内存 2-gram 倒排索引 + 相关性排序）。
- `src/kernel/server/router.js`, `webdav.js`（只读）, `s3.js`（只读 + 可选 SigV4）。
- `src/kernel/server/handles/{admin,archive,fs,index,public,status}.js`: 6 个精简只读/管理 handler（`index.js` 采用运行代际令牌 `activeRunId` + `onCancel` 即时中断；`admin.js` 支持按 `mount_path` 真正合并导入配置）。
- `src/kernel/internal/driver/registry.js` & `info.js`（O(1) 缓存）: 19 个驱动目录、25+ 别名，全部纯只读并支持 `withRefreshLock` 单飞续期。

## Development, Build & Release Workflow (Mandatory Checklist)

### 1. 代码开发与门禁验证
```powershell
pnpm typecheck             # TypeScript 零报错门禁 (tsc --noEmit)
pnpm test:kernel           # 内核路由/驱动/压缩包/WebDAV/S3 回归测试
pnpm test:preview-modules  # 预览模块测试
```
- 确认 `src/i18n/zh_CN.json` 与 `src/i18n/en_US.json` 键位 100% 一致且无死键。

### 2. 构建并同步到思源插件目录（每次完成修改必做）
- **硬性要求**：每次完成代码修改后，必须执行生产构建并将 `dist\*` 同步到 `.env` 中 `VITE_SIYUAN_WORKSPACE_PATH` 指向的思源插件目录（如 `E:\Siyuan\data\plugins\siyuan-cloud`）：
  ```powershell
  pnpm build
  node --check dist/kernel.js
  Copy-Item -Path "dist\*" -Destination "E:\Siyuan\data\plugins\siyuan-cloud" -Recurse -Force
  ```
- 本地热更新开发：
  ```powershell
  pnpm dev                 # 监听前端
  pnpm dev:kernel          # 监听内核
  ```

### 3. 文档站、说明文档与更新日志同步（发版前 / 可见变更必做）
- **插件说明**：`README.md`、`README_zh_CN.md`、`plugin.json`。
- **更新日志**：`assets/docs/zh_CN/更新日志.md`、`assets/docs/en_US/CHANGELOG.md`、`docs/site/changelog/sipan.mdx`。
- **文档站（`docs/site/sipan/` -> `https://docs.745201.xyz`）**：同步更新相关 `.mdx` 与 `docs/site/media/*.webp` 截图。
- **开发文档**：同步更新 `docs/AGENTS.md`、`docs/kernel-architecture.md` 与 `docs/ROADMAP.md`。

### 4. 发布命令（仅在用户明确要求发版时执行）
```powershell
pnpm release:patch         # 或 release:minor / release:major
```
