# Development & Reference Docs

This folder holds development documentation, architecture notes, site docs, and optional local upstream reference checkouts for Siyuan Cloud / 思盘 (currently `v0.8.8`).

Upstream source checkouts under `docs/OpenList-main` (and optionally `docs/siyuan-master`) are ignored by Git.

## Core Development Docs (Current Source of Truth)

- `docs/AGENTS.md`: Agent/developer handoff guide — project goal, entry points, OpenList alignment rules, current runtime driver & frontend module inventory, and known audit priorities.
- `docs/kernel-architecture.md`: Current kernel + frontend architecture, OpenList module mapping, runtime boundaries, and verification commands.
- `docs/platform-roadmap.md`: Long-term product & platform boundary (OpenList-compatible base layer vs. SiYuan-native integration layer).
- `docs/openlist-alist-mounting.md`: OpenList/AList mounting guide, SiYuan v3.7.0 private-IP SSRF proxy limit, frontend direct shortcut (`openlist_direct.ts`), and reverse-proxy/tunnel setup.
- `docs/bazaar-review-checklist.md`: SiYuan Bazaar marketplace submission and maintainer review checklist.

## Site & User Docs

- `docs/site/sipan/`: User-facing documentation and driver guides (`.mdx`) plus compressed WebP screenshots under `docs/site/media/`.
- `docs/site/changelog/sipan.mdx`: User-facing changelog.

## Historical / Reference Notes

- `docs/kernel-plugin-notes.md`: SiYuan kernel plugin API findings, storage/sync notes, and route surface log.
- `docs/siyuan-cloud-migration-plan.md`: Historical batch-by-batch OpenList porting log.

## Upstream Reference Trees

- `docs/OpenList-main`: Local checkout of `OpenListTeam/OpenList` (`main`). Prefer copying route names, request/response fields, and handler control flow from this tree before inventing new behavior.
- `docs/siyuan-master` *(optional, not currently checked out)*: SiYuan source checkout (`siyuan-note/siyuan`, e.g. `v3.7.0-dev9+` with PR #17487 kernel plugins and PR #17748 streaming `body.proxy`).

### Key OpenList Reference Paths

- Router: `docs/OpenList-main/server/router.go`
- Common response/proxy: `docs/OpenList-main/server/common/common.go`, `proxy.go`
- Handlers: `docs/OpenList-main/server/handles/*`
- WebDAV / S3: `docs/OpenList-main/server/webdav.go`, `server/webdav/*`, `server/s3.go`, `server/s3/*`
- Archive: `docs/OpenList-main/server/handles/archive.go`, `internal/op/archive.go`, `internal/archive/*`
- Drivers: `docs/OpenList-main/drivers/*`

### Refresh / Clone Commands

```powershell
git -C docs/OpenList-main pull --ff-only
# Optional SiYuan source reference:
git clone --depth 1 --branch dev https://github.com/siyuan-note/siyuan.git docs/siyuan-master
```
