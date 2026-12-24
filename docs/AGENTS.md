# AGENTS.md

> Updated for `siyuan-cloud` (思盘) `v0.8.8` — **Pure Read-Only Architecture**.

## Purpose

`siyuan-cloud` (思盘) is a standalone SiYuan plugin (based on `siyuan-note/plugin-sample-vite-vue`, separate from `siyuan-sireader`) that ports an **OpenList-compatible read-only file/cloud-drive capability layer** into SiYuan's kernel plugin runtime and integrates it natively into SiYuan's knowledge workflow.

## Core Principles (Hard Rules)

1. **极限精简原则（No Bloat / No Patches / Root-Cause Fix Only）**:
   - 不要留冗余代码、不要打临时补丁、不要为了兼容废弃功能留死路径；遇到架构或边界问题直接从根源改到位。
   - 删除功能时必须前后端、驱动、状态字段、测试、文档一并清干净。
2. **纯只读 & 零用户系统（Read-Only, Direct Mount）**:
   - 云盘写操作（上传/新建/重命名/移动/复制/删除/离线下载/压缩包解压写入/WebDAV 与 S3 写）、内置下载器/Motrix、任务系统、分享系统、磁力/种子工具、**用户/登录/JWT/Meta/2FA/SSH Key/SSO/WebAuthn 子系统**均已彻底移除。
   - `/plugin/private/siyuan-cloud/*` 本身受思源本体 `CheckAuth` + `CheckAdminRole` 保护，直接挂载即用，彻底杜绝内部 token 401 错配。
   - 新增驱动只需实现只读 + 认证方法：`list`、`get`、`link`/`read`、`test`/`verify`（以及可选 `other`/`details`）；刷新后的 token/cookie 统一通过 `storage.saveDriverStorage(updatedAddition)` 持久化。
3. **OpenList 读面兼容**:
   - 不启动 OpenList Go 二进制；在 `src/kernel/**` 用 JS 复刻 OpenList 只读路由与响应形状（`/api/fs/{list,get,get_by_id,dirs,search,link,other}`、`/api/fs/archive/{meta,list}`、`/p/*`、`/d/*`、`/ae/*`、`/dav/*`、`/s3/*`、`/api/admin/{storage,driver,setting,config,index}/*`、`/api/public/*`）。
4. **流式代理边界**:
   - `/d/<path>` 与 `/p/<path>` 必须走 `fs.Link -> common.Proxy -> body.proxy`。禁止在 goja 内拉取完整音视频正文。`/api/network/forwardProxy` 仅用于云盘 API、认证刷新、链接解析与小体积 Range 读取（如 ZIP EOCD）。
5. **安全基线**:
   - 不维护插件内部令牌或用户密码；私网安全由思源私有路由保障，S3 可选配置 `s3_access_key_id` / `s3_secret_access_key` 开启 AWS SigV4 校验。
   - Dock 状态页明确提示 `.siyuan/syncignore` 状态并提供一键复制 `/storage/petal/siyuan-cloud/**` 规则。
6. **Companion 契约 & 原生 UI**:
   - 对外通过 OpenList HTTP API、DOM `data-href` 和 `siyuan://plugins/siyuan-cloud/open?path=...` 协作，禁止硬编码其他插件的私有 `window.*` API。
   - UI 优先使用思源原生 `b3-*`、`block__icon`、`protyle-breadcrumb`、`fn__*` 和 `var(--b3-*)`。

## Entry Points & Key Modules

### Frontend (`src/`)
- Plugin lifecycle, `/思盘` slash picker, `siyuan://plugins/siyuan-cloud/open`, legacy `siyuan-cloud://` media rewrite: `src/index.ts`
- Vue bootstrap & token loader (`plugin.loadData('config.json')`): `src/main.ts`
- Vue controller (Tab / Dock / TopBar registration & `window._siyuan_cloud`): `src/App.vue`
- Dock panel (Files tree, Mounts, Users, Tools [Preview Modules / Index / Config / External Previews], Status/About): `src/components/Dock.vue` + `src/utils/dock.ts`
- Main read-only file browser custom tab (singleton, list + image masonry, search, drag-to-doc): `src/components/FileTab.vue`
- Unified 3-tier preview tab (Tier 1 companion 思播/思阅 & Viewer.js -> Tier 2 zero-dependency native text/PDF/media/archive Range browser -> Tier 3 single downloadable `Flyfish File Viewer` module with inline install & uninstall): `src/components/PreviewTab.vue` + `src/utils/preview_modules.ts`
- Dynamic file list custom block (`;;;siyuan-cloud/file-list`) & slash picker: `src/utils/file_block.ts`
- Shared read-only file actions & UI helpers: `src/utils/file_actions.ts`, `src/utils/file_ui.ts`
- OpenList frontend read-only API/request adapters: `src/utils/api.ts`, `src/utils/request.ts`, `src/utils/handle_resp.ts`, `src/utils/status.ts`
- Desktop-only read-only Local disk runtime (`window.require('fs')`): `src/utils/local_fs.ts`
- Local/LAN read-only OpenList/AList direct shortcut: `src/utils/openlist_direct.ts`
- Icons & generated Feishu doc links: `src/utils/icon.ts`, `src/utils/feishuDocs.generated.ts`

### Kernel (`src/kernel/`)
- Entry & lifecycle (`activeCookies` concurrency-safe stack + `lastSessionCookie`, RPC `siyuan-cloud.status`): `src/kernel/index.js`
- Build output: `dist/kernel.js` (~602 KB unminified IIFE). **禁止手改任何生成物 `kernel.js`。**
- Split persistence with per-domain serialized write queue + strong token rotation: `src/kernel/internal/state.js` (`config.json`, `runtime.json`, `search-index.json`)
- Router & read-only protocol servers: `src/kernel/server/router.js`, `src/kernel/server/webdav.js` (`OPTIONS/PROPFIND/GET/HEAD`), `src/kernel/server/s3.js` (`OPTIONS/GET/HEAD` + SigV4)
- Common response & streaming proxy: `src/kernel/server/common/response.js`, `src/kernel/server/common/proxy.js`
- Handlers: `src/kernel/server/handles/{admin,archive,auth,compat,fs,index,message,meta,public,scan,security,status}.js`
- Drivers: `src/kernel/internal/driver/registry.js` (19 driver folders, 25+ aliases; pure read-only)

## Development, Build & Release Workflow (Mandatory Checklist)

每次功能迭代、架构调整或发版必须严格执行以下步骤，缺一不可：

### 1. 代码开发与本地验证
```powershell
pnpm typecheck             # 前端 TypeScript 零报错门禁 (tsc --noEmit)
pnpm test:kernel           # 内核只读路由/驱动/鉴权/压缩包/WebDAV/S3 回归测试
pnpm test:preview-modules  # 预览模块测试
```
- 确认 `src/i18n/en_US.json` 与 `src/i18n/zh_CN.json` key 完全一致。

### 2. 构建到思源插件目录与真机验证（每次完成修改必做）
- **硬性要求**：每次完成代码修改后，**必须**执行生产构建并将最新 `dist/*` 同步到 `.env` 中 `VITE_SIYUAN_WORKSPACE_PATH` 指向的思源插件目录（如 `E:/Siyuan/data/plugins/siyuan-cloud`），确保用户在思源内重载插件即可直接看到最新效果。
- 生产构建、校验并同步到插件目录：
  ```powershell
  pnpm build               # 构建 dist/index.js + dist/kernel.js + package.zip
  node --check dist/kernel.js
  Copy-Item -Path "dist\*" -Destination "E:\Siyuan\data\plugins\siyuan-cloud" -Recurse -Force
  ```
- 本地开发实时监听（`.env` 配置 `VITE_SIYUAN_WORKSPACE_PATH` 或 `VITE_DEV_DIST_DIR`，见 `.env.example`）：
  ```powershell
  pnpm dev                 # 监听前端并输出到插件目录
  pnpm dev:kernel          # 监听 src/kernel 并输出 kernel.js 到 dev/插件目录
  ```

### 3. 文档站、说明文档与更新日志同步（每次可见变更必做）
- **插件说明文档**：同步更新 `README.md`、`README_zh_CN.md`、`plugin.json`（中英文 `description`）。
- **更新日志**：
  - `assets/docs/zh_CN/更新日志.md`
  - `assets/docs/en_US/CHANGELOG.md`
  - `docs/site/changelog/sipan.mdx`
- **文档站（`docs/site/sipan/` -> `https://docs.745201.xyz`）**：
  - 功能变更同步更新 `docs/site/sipan/{overview,quickstart,files-and-links,preview,data-and-sharing,api-and-troubleshooting}.mdx` 及 `meta.json`。
  - 驱动变更同步更新 `docs/site/sipan/drivers/*.mdx`。
  - UI 变更同步更新 `docs/site/media/*.webp` 压缩截图。
- **开发文档**：同步更新 `docs/AGENTS.md` 与 `docs/kernel-architecture.md`。

### 4. 发布命令
```powershell
pnpm release:patch         # 或 release:minor / release:major
```
