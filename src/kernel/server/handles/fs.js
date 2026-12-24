import {
  failure,
  jsonResponse,
  pageResp,
  success,
} from "../common/response.js";
import { normalizePath } from "../../internal/model/path.js";
import { linkFromDriverData } from "../../internal/model/args.js";
import { driverInfoMap } from "../../internal/driver/info.js";

export const createFsHandlers = ({
  driverRuntime,
  getState,
  isWorkspacePath,
  now,
  page,
  parseJson,
  searchIndex,
  toFsGetResp,
  toObjResp,
  workspaceGet,
  workspaceList,
}) => {
  const state = new Proxy({}, {
    get: (_, prop) => getState()[prop],
    set: (_, prop, value) => {
      getState()[prop] = value;
      return true;
    },
  });

  const boolValue = (value, fallback = false) => {
    if (value === undefined || value === null || value === "") return fallback;
    return value === true || value === "true" || value === 1 || value === "1";
  };

  const storageShouldProxy = (storage) => {
    const config = driverInfoMap()[storage?.driver]?.config || {};
    return boolValue(config.only_proxy) || boolValue(storage?.web_proxy, boolValue(config.prefer_proxy));
  };

  const proxyRawUrl = (path) => `/plugin/private/siyuan-cloud/p${normalizePath(path)}`;
  const rawUrlForStorage = (storage, path, linkUrl = "") => storageShouldProxy(storage) ? proxyRawUrl(path) : linkUrl;

  const requestMeta = (request) => request?.request || request?.Request || {};
  const requestHeaders = (request) => requestMeta(request)?.headers || requestMeta(request)?.Headers || {};
  const requestHeader = (request, name) => {
    const target = String(name || "").toLowerCase();
    for (const [key, value] of Object.entries(requestHeaders(request))) {
      if (String(key).toLowerCase() !== target) continue;
      return Array.isArray(value) ? String(value[0] || "") : String(value || "");
    }
    return "";
  };

  const extensionType = (name, isDir) => {
    if (isDir) return 1;
    const ext = String(name).toLowerCase().split(".").pop() || "";
    if (["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "avif"].includes(ext)) return 2;
    if (["mp4", "mkv", "mov", "avi", "webm", "m4v"].includes(ext)) return 3;
    if (["mp3", "flac", "wav", "ogg", "m4a"].includes(ext)) return 4;
    if (["zip", "7z", "rar", "tar", "gz", "bz2"].includes(ext)) return 5;
    if (["pdf", "epub", "txt", "md", "json", "yaml", "yml", "csv", "log"].includes(ext)) return 6;
    return 0;
  };

  const driverObjResp = (item = {}) => ({
    name: String(item.name || ""),
    size: Number(item.size || 0),
    is_dir: !!item.is_dir,
    modified: item.modified || now(),
    created: item.created || item.modified || now(),
    sign: String(item.sign || ""),
    thumb: String(item.thumb || ""),
    type: item.type ?? extensionType(item.name, item.is_dir),
    hashinfo: item.hashinfo || "",
    hash_info: item.hash_info || {},
  });

  const driverListResp = (data = {}) => ({
    content: (data.content || []).map(driverObjResp),
    total: Number(data.total ?? (data.content || []).length),
    readme: data.readme || "",
    header: data.header || "",
    write: false,
    write_content_bypass: false,
    provider: data.provider || "unknown",
    direct_upload_tools: [],
  });

  const driverGetResp = (data = {}, rawUrl = "") => ({
    ...driverObjResp(data),
    raw_url: rawUrl || data.raw_url || "",
    media_type: data.media_type || "",
    readme: data.readme || "",
    header: data.header || "",
    provider: data.provider || "unknown",
    related: (data.related || []).map(driverObjResp),
  });

  return {
    "ANY /api/fs/list": async (request) => {
      const req = await parseJson(request);
      const path = normalizePath(req.path);
      if (isWorkspacePath(path)) {
        const result = await workspaceList(path, req);
        if (result.error) return jsonResponse(result.error);
        return jsonResponse(success({ ...result.data, write: false }));
      }
      const mount = driverRuntime.resolve(state.storages, path);
      if (mount) {
        try {
          const data = await mount.driver.list(mount.storage, mount.relPath, req);
          return jsonResponse(success(driverListResp(data)));
        } catch (error) {
          return jsonResponse(failure(error.message || "driver list failed", 502, {
            driver: mount.storage.driver,
            mount_path: mount.storage.mount_path,
          }));
        }
      }
      const entry = state.entries[path];
      if (!entry || !entry.is_dir) return jsonResponse(failure("directory not found", 404));
      const children = entry.children
        .map((childPath) => state.entries[childPath])
        .filter(Boolean)
        .map(toObjResp);
      if (path === "/") {
        for (const mountEntry of driverRuntime.mountEntries(state.storages, now)) {
          if (!children.some((item) => item.name === mountEntry.name)) children.unshift(toObjResp(mountEntry));
        }
      }
      const content = page(children, req);
      return jsonResponse(success({
        content,
        total: children.length,
        readme: "",
        header: "",
        write: false,
        write_content_bypass: false,
        provider: "siyuan-storage",
        direct_upload_tools: [],
      }));
    },
    "ANY /api/fs/get": async (request) => {
      const req = await parseJson(request);
      const path = normalizePath(req.path);
      if (isWorkspacePath(path)) {
        const result = await workspaceGet(path);
        if (result.error) return jsonResponse(result.error);
        return jsonResponse(success(result.data));
      }
      const mount = driverRuntime.resolve(state.storages, path);
      if (mount) {
        try {
          const shouldProxy = storageShouldProxy(mount.storage);
          const data = await mount.driver.get(mount.storage, mount.relPath, { skipLink: shouldProxy, withMediaType: true });
          const rawUrl = data && !data.is_dir && shouldProxy && mount.storage.driver !== "SiYuanWorkspace"
            ? rawUrlForStorage(mount.storage, path)
            : data.raw_url || "";
          return jsonResponse(success(driverGetResp(data, rawUrl)));
        } catch (error) {
          return jsonResponse(failure(error.message || "driver get failed", 502, {
            driver: mount.storage.driver,
            mount_path: mount.storage.mount_path,
          }));
        }
      }
      const entry = state.entries[path];
      if (!entry) return jsonResponse(failure("object not found", 404));
      return jsonResponse(success(toFsGetResp(entry, path)));
    },
    "ANY /api/fs/get_by_id": async (request) => {
      const req = await parseJson(request);
      const protocol = String(req.protocol || req.source || "").replace(/:.*$/, "").toLowerCase();
      const fileId = String(req.file_id || req.fileId || req.id || "").trim();
      if (!protocol || !fileId) return jsonResponse(failure("protocol and file_id are required", 400));
      const resolved = await driverRuntime.resolveById(state.storages, protocol, fileId);
      if (!resolved || resolved.error) return jsonResponse(failure(resolved?.error || "file not found", 404));
      const data = resolved.data || {};
      return jsonResponse(success({
        ...driverObjResp(data),
        id: fileId,
        raw_url: data.raw_url || data.url || "",
        url: data.url || data.raw_url || "",
        media_type: data.media_type || "",
        provider: resolved.storage.driver,
      }));
    },
    "ANY /api/fs/dirs": async (request) => {
      const req = await parseJson(request);
      const path = normalizePath(req.path);
      if (isWorkspacePath(path)) {
        const result = await workspaceList(path, req);
        if (result.error) return jsonResponse(result.error);
        return jsonResponse(success(result.data.content.filter((item) => item.is_dir).map((item) => ({
          name: item.name,
          modified: item.modified,
        }))));
      }
      const mount = driverRuntime.resolve(state.storages, path);
      if (mount) {
        try {
          const data = await mount.driver.list(mount.storage, mount.relPath, req);
          return jsonResponse(success((data.content || [])
            .filter((item) => item.is_dir)
            .map((item) => ({
              name: item.name,
              modified: item.modified || now(),
            }))));
        } catch (error) {
          return jsonResponse(failure(error.message || "driver dirs failed", 502, {
            driver: mount.storage.driver,
            mount_path: mount.storage.mount_path,
          }));
        }
      }
      const entry = state.entries[path];
      if (!entry || !entry.is_dir) return jsonResponse(failure("directory not found", 404));
      const dirs = entry.children
        .map((childPath) => state.entries[childPath])
        .filter((item) => item && item.is_dir)
        .map((item) => ({ name: item.name, modified: item.modified }));
      return jsonResponse(success(dirs));
    },
    "ANY /api/fs/search": async (request) => {
      const req = await parseJson(request);
      const parent = normalizePath(req.parent || req.path || "/");
      const pageIndex = Number(req.page || 0);
      const perPage = Number(req.per_page || req.perPage || 0);
      if (!Number.isFinite(pageIndex) || pageIndex < 1) return jsonResponse(failure("page can't < 1", 400));
      if (!Number.isFinite(perPage) || perPage < 1) return jsonResponse(failure("per_page can't < 1", 400));
      const result = searchIndex.search({
        keywords: req.keywords || req.keyword || "",
        page: pageIndex,
        parent,
        per_page: perPage,
        scope: req.scope || 0,
      });
      return jsonResponse(success(pageResp(result.content.map((node) => ({
        parent: node.parent,
        name: node.name,
        is_dir: node.is_dir,
        size: node.size,
        type: extensionType(node.name, node.is_dir),
      })), result.total)));
    },
    "POST /api/fs/link": async (request) => {
      const req = await parseJson(request);
      const path = normalizePath(req.path);
      if (isWorkspacePath(path)) {
        const result = await workspaceGet(path);
        if (result.error) return jsonResponse(result.error);
        return jsonResponse(success({ url: "/plugin/private/siyuan-cloud/d" + path }));
      }
      const mount = driverRuntime.resolve(state.storages, path);
      if (mount && (mount.driver.link || mount.driver.read)) {
        try {
          const readOptions = {
            requestHeaders: requestHeaders(request),
            userAgent: requestHeader(request, "User-Agent"),
          };
          const obj = await mount.driver.get?.(mount.storage, mount.relPath, { skipLink: true });
          const data = mount.driver.link
            ? await mount.driver.link(mount.storage, mount.relPath, readOptions)
            : await mount.driver.read(mount.storage, mount.relPath, readOptions);
          const link = linkFromDriverData(data);
          const contentLength = Number(link.content_length || obj?.size || 0);
          return jsonResponse(success({
            url: link.url,
            header: link.header,
            method: link.method,
            content_length: contentLength,
            raw_url: rawUrlForStorage(mount.storage, path, link.url),
            provider: mount.storage.driver,
          }));
        } catch (error) {
          return jsonResponse(failure(error.message || "driver link failed", 502, {
            driver: mount.storage.driver,
            mount_path: mount.storage.mount_path,
          }));
        }
      }
      if (!state.entries[path]) return jsonResponse(failure("object not found", 404));
      return jsonResponse(success({ url: "/plugin/private/siyuan-cloud/d" + path }));
    },
    "ANY /api/fs/other": async (request) => {
      const req = await parseJson(request);
      const path = normalizePath(req.path || "/");
      const mount = driverRuntime.resolve(state.storages, path);
      if (!mount || !mount.driver.other) return jsonResponse(failure("not implement", 500));
      try {
        const data = await mount.driver.other(mount.storage, mount.relPath, {
          data: req.data,
          method: req.method || "",
        });
        return jsonResponse(success(data));
      } catch (error) {
        return jsonResponse(failure(error.message || "not implement", 500));
      }
    },
  };
};
