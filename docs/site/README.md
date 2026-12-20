# 思盘（SiPan）官网文档与媒体源目录

本目录是 **思盘（SiPan）** 在官网文档站（`docs.745201.xyz`）和小程序内嵌文档中的唯一数据源（Single Source of Truth）。

## 目录结构

- `sipan/`：思盘核心使用文档（`.mdx` + `meta.json`）
- `media/`：官网展示用截图与演示视频（统一推荐使用 `.webp` / 无声 H.264 `.mp4`）

## 同步方式

在官网仓库 `MyLicense/website` 执行构建或运行同步脚本时，会自动从本目录聚合文档与媒体素材：

```bash
node scripts/collect-docs.mjs
```
