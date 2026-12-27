import {
  base64ToArrayBuffer,
  failure,
  pageResp,
  rawResponse,
  redirectResponse,
  textResponse,
} from "./server/common/response.js";
import {
  basename,
  dirname,
  normalizePath,
} from "./internal/model/path.js";
import { linkFromDriverData } from "./internal/model/args.js";
import {
  SETTING_FLAG,
  SETTING_GROUP,
} from "./internal/model/setting.js";
import { driverInfoMap } from "./internal/driver/info.js";
import { createDriverRuntime } from "./internal/driver/registry.js";
import { normalizeAdditionCredentials } from "./internal/driver/common.js";
import { settingMeta } from "./internal/bootstrap/data/settings.js";
import { defaultState } from "./internal/bootstrap/data/state.js";
import { createVirtualFs } from "./internal/fs/virtual.js";
import { createWorkspaceAdapter } from "./internal/fs/workspace.js";
import {
  createSearchIndex,
  ensureSearchState,
} from "./internal/search/index.js";
import {
  loadState as loadStoredState,
  saveState as saveStoredState,
} from "./internal/state.js";
import { createFsHandlers } from "./server/handles/fs.js";
import { createAdminHandlers } from "./server/handles/admin.js";
import { createIndexHandlers } from "./server/handles/index.js";
import {
  createArchiveDownloadResponse,
  createArchiveHandlers,
} from "./server/handles/archive.js";
import { createPublicHandlers } from "./server/handles/public.js";
import {
  createStatusHandlers,
  createStatusPayload,
} from "./server/handles/status.js";
import {
  proxy,
  proxyReadOptions,
  shouldProxy,
} from "./server/common/proxy.js";
import { createRouter } from "./server/router.js";
import { createS3Server } from "./server/s3.js";
import { createWebDavServer } from "./server/webdav.js";

(function () {
  const now = () => new Date().toISOString();

  let state = defaultState(now);
  const { ensureDir } = createVirtualFs({
    getState: () => state,
    now,
  });

  const warn = (...args) => siyuan.logger.warn("[siyuan-cloud]", ...args);
  const activeCookies = [];
  let lastSessionCookie = "";
  const currentCookie = () => activeCookies[activeCookies.length - 1] || lastSessionCookie;
  const originalFetch = siyuan.client.fetch.bind(siyuan.client);
  const client = {
    fetch: (path, init = {}) => {
      const cookie = currentCookie();
      return originalFetch(path, {
        ...init,
        headers: cookie ? { ...(init.headers || {}), Cookie: cookie } : init.headers,
      });
    },
  };

  const pick = (value, lowerName, upperName) => {
    if (!value) return undefined;
    if (value[lowerName] !== undefined) return value[lowerName];
    if (value[upperName] !== undefined) return value[upperName];
    return undefined;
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

  const toObjResp = (entry) => ({
    name: entry.name,
    size: entry.size || 0,
    is_dir: !!entry.is_dir,
    modified: entry.modified,
    created: entry.created || entry.modified,
    sign: "",
    thumb: "",
    type: extensionType(entry.name, entry.is_dir),
    hashinfo: "",
    hash_info: {},
  });

  const relatedEntries = (path, entry) => {
    if (!entry || entry.is_dir) return [];
    const parent = state.entries[dirname(path)];
    if (!parent || !parent.children) return [];
    const stem = entry.name.replace(/\.[^.]+$/, "");
    return parent.children
      .map((childPath) => state.entries[childPath])
      .filter((item) => item && !item.is_dir && item.name !== entry.name && item.name.startsWith(stem));
  };

  const toFsGetResp = (entry, path) => ({
    ...toObjResp(entry),
    raw_url: entry.is_dir ? "" : "/plugin/private/siyuan-cloud/d" + normalizePath(path),
    readme: "",
    header: "",
    provider: "siyuan-storage",
    related: relatedEntries(path, entry).map(toObjResp),
  });

  const page = (items, req) => {
    const pageIndex = Math.max(1, Number(req.page || req.Page || 1));
    const perPage = Math.max(1, Number(req.per_page || req.perPage || req.PerPage || items.length || 1));
    const start = (pageIndex - 1) * perPage;
    return items.slice(start, start + perPage);
  };

  const {
    isWorkspacePath,
    workspaceGet,
    workspaceList,
    workspacePublicUrl,
    workspaceReadText,
  } = createWorkspaceAdapter({
    client,
    extensionType,
    failure,
    now,
    page,
    toObjResp,
  });

  const parseJson = async (request) => {
    const requestMeta = pick(request, "request", "Request");
    const body = pick(requestMeta, "body", "Body");
    if (!body) return {};
    if (body.data !== undefined && body.data !== null) {
      if (typeof body.data === "object") {
        if (typeof body.data.json === "function") {
          try {
            return await body.data.json();
          } catch (_) {
            // Fall through to text parsing.
          }
        }
        if (typeof body.data.text === "function") {
          const text = await body.data.text();
          if (!text || !String(text).trim()) return {};
          try {
            return JSON.parse(text);
          } catch (_) {
            return { content: text };
          }
        }
        return body.data;
      }
      if (typeof body.data === "string" && body.data.trim()) {
        try {
          return JSON.parse(body.data);
        } catch (_) {
          return { content: body.data };
        }
      }
    }
    if (body.form && typeof body.form === "object") {
      const values = body.form.values || body.form.Value || {};
      const files = body.form.files || body.form.File || {};
      const flattened = {};
      for (const key of Object.keys(values)) {
        const value = values[key];
        flattened[key] = Array.isArray(value) && value.length === 1 ? value[0] : value;
      }
      flattened.files = files;
      return flattened;
    }
    if (body.string && Array.isArray(body.string.values)) return { content: body.string.values.join("") };
    return {};
  };

  const queryValue = (request, key) => {
    const url = pick(request, "url", "URL");
    const queryMap = pick(url, "query", "Query");
    if (queryMap && typeof queryMap === "object") {
      const value = queryMap[key];
      return Array.isArray(value) ? String(value[0] || "") : String(value || "");
    }
    const query = queryMap || pick(url, "rawQuery", "RawQuery") || pick(url, "search", "Search") || "";
    const params = new URLSearchParams(query);
    return params.get(key) || "";
  };

  const decodePath = (path) => {
    try {
      return decodeURIComponent(path);
    } catch (_) {
      return path;
    }
  };

  const requestPath = (request) => {
    const context = pick(request, "context", "Context");
    const url = pick(request, "url", "URL");
    const fromContext = pick(context, "path", "Path");
    const fromUrl = pick(url, "path", "Path");
    const raw = fromContext || fromUrl || "/";
    return decodePath(raw.replace(/^\/plugin\/private\/[^/]+/, "") || "/");
  };

  const requestHeaders = (request) => {
    const meta = pick(request, "request", "Request");
    return pick(meta, "headers", "Headers") || {};
  };

  const requestHeader = (request, name) => {
    const target = String(name || "").toLowerCase();
    for (const [key, value] of Object.entries(requestHeaders(request))) {
      if (String(key).toLowerCase() !== target) continue;
      return Array.isArray(value) ? String(value[0] || "") : String(value || "");
    }
    return "";
  };

  const rawForwardHeaders = (headers = {}) => {
    const result = {};
    for (const [key, value] of Object.entries(headers || {})) {
      const normalized = String(key).toLowerCase();
      if (["accept-ranges", "content-range", "content-length", "etag", "last-modified", "cache-control"].includes(normalized)) {
        result[key] = Array.isArray(value) ? value.map(String) : [String(value)];
      }
    }
    return result;
  };

  const fileMime = (path) => {
    const ext = String(path || "").split(".").pop().toLowerCase();
    const types = {
      mp4: "video/mp4",
      m4v: "video/mp4",
      webm: "video/webm",
      mkv: "video/x-matroska",
      mov: "video/quicktime",
      mp3: "audio/mpeg",
      m4a: "audio/mp4",
      flac: "audio/flac",
      wav: "audio/wav",
      ogg: "audio/ogg",
    };
    return types[ext] || "application/octet-stream";
  };

  const downloadDisposition = (path) => {
    const name = encodeURIComponent(basename(path) || "download");
    return `attachment; filename="${name}"; filename*=UTF-8''${name}`;
  };

  const withDownloadDisposition = (response, filePath, enabled) => {
    if (!enabled) return response;
    response.headers = {
      ...(response.headers || {}),
      "Content-Disposition": [downloadDisposition(filePath)],
    };
    return response;
  };

  const saveState = async (domains) => {
    await saveStoredState(siyuan.storage, state, domains);
  };
  const saveConfigState = async () => saveState("config");
  const saveSearchState = async () => saveState("search");

  const findTargetStorage = (storage) => state.storages.find((item) => item.id === storage?.id)
    || state.storages.find((item) => item.mount_path === storage?.mount_path);

  const saveStorageAddition = async (storage, addition) => {
    const target = findTargetStorage(storage);
    if (!target) return;
    const normalized = normalizeAdditionCredentials({ ...(addition || {}) });
    target.addition = JSON.stringify(normalized);
    delete target.addition_json;
    target.status = "work";
    target.modified = now();
    await saveConfigState();
  };

  const saveStorageStatus = async (storage, status) => {
    const target = findTargetStorage(storage);
    if (!target) return;
    const nextStatus = String(status || "work");
    if (target.status === nextStatus) return;
    target.status = nextStatus;
    target.modified = now();
    await saveConfigState();
  };

  const driverRuntime = createDriverRuntime({
    client,
    getSettings: () => state.settings,
    saveStorageAddition,
    saveStorageStatus,
    workspaceGet,
    workspaceList,
    workspacePublicUrl,
    workspaceReadText,
  });

  const searchFs = {
    async get(path) {
      const normalized = normalizePath(path);
      if (normalized === "/") return { name: "", is_dir: true, size: 0 };
      if (isWorkspacePath(normalized)) {
        const result = await workspaceGet(normalized);
        if (result.error) return null;
        return result.data;
      }
      const mount = driverRuntime.resolve(state.storages, normalized);
      if (mount) {
        return mount.driver.get(mount.storage, mount.relPath, { skipLink: true });
      }
      const entry = state.entries[normalized];
      if (entry) return toObjResp(entry);
      const mountName = normalized === "/" ? "" : normalized.split("/").filter(Boolean)[0];
      if (
        normalized !== "/"
        && state.storages.some((storage) => !storage.disabled && normalizePath(storage.mount_path || "/").split("/").filter(Boolean)[0] === mountName)
      ) {
        return { name: basename(normalized), is_dir: true, size: 0 };
      }
      return null;
    },
    async list(path) {
      const normalized = normalizePath(path);
      if (isWorkspacePath(normalized)) {
        const result = await workspaceList(normalized, { page: 1, per_page: 100000 });
        if (result.error) return [];
        return result.data.content || [];
      }
      const mount = driverRuntime.resolve(state.storages, normalized);
      if (mount) {
        const data = await mount.driver.list(mount.storage, mount.relPath, { page: 1, per_page: 100000 });
        return data.content || [];
      }
      const entry = state.entries[normalized];
      const children = entry?.is_dir
        ? (entry.children || []).map((childPath) => state.entries[childPath]).filter(Boolean).map(toObjResp)
        : [];
      if (normalized === "/") {
        for (const mountEntry of driverRuntime.mountEntries(state.storages, now)) {
          if (!children.some((item) => item.name === mountEntry.name)) children.unshift(toObjResp(mountEntry));
        }
      }
      return children;
    },
  };

  const searchIndex = createSearchIndex({
    getObj: searchFs.get,
    getState: () => state,
    isIndexDisabled: (path) => {
      const normalized = normalizePath(path);
      return state.storages.some((storage) => {
        const mountPath = normalizePath(storage.mount_path || "/");
        return !!storage.disable_index && normalized !== "/" && (normalized === mountPath || normalized.startsWith(`${mountPath}/`));
      });
    },
    listObjs: searchFs.list,
    now,
    saveState: saveSearchState,
  });

  const loadState = async () => {
    const loaded = await loadStoredState({ now, storage: siyuan.storage });
    state = loaded.state;
    if (loaded.shouldSave) {
      await saveState();
    }
    ensureDir("/");
    ensureSearchState(state);
  };

  const settingItem = (key, value, index) => {
    const meta = settingMeta[key] || {};
    return {
      key,
      value: String(value ?? ""),
      help: meta.help || "",
      type: meta.type || "string",
      options: meta.options || "",
      group: meta.group ?? SETTING_GROUP.SINGLE,
      flag: meta.flag ?? SETTING_FLAG.PUBLIC,
      index: index || 0,
    };
  };

  const requestedGroups = (request) => {
    const raw = queryValue(request, "groups") || queryValue(request, "group");
    if (!raw) return null;
    const groups = raw
      .split(",")
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isFinite(item));
    return groups.length ? groups : null;
  };

  const listSettings = (request, source) => {
    const groups = request ? requestedGroups(request) : null;
    return Object.entries(source || state.settings)
      .map(([key, value], index) => settingItem(key, value, index))
      .filter((item) => !groups || groups.includes(item.group));
  };

  const pageSlice = (items, request) => {
    const pageIndex = Math.max(1, Number(queryValue(request, "page") || 1));
    const perPage = Math.max(1, Number(queryValue(request, "per_page") || queryValue(request, "perPage") || items.length || 1));
    const start = (pageIndex - 1) * perPage;
    return pageResp(items.slice(start, start + perPage), items.length);
  };

  const storageResp = (storage) => ({
    ...storage,
    mount_details: storage.mount_details || {
      total_space: 0,
      used_space: 0,
      free_space: 0,
    },
  });

  const downloadShouldProxy = (mount, filePath) => {
    const config = driverInfoMap()[mount?.storage?.driver]?.config || {};
    if (/^webdav$/i.test(String(mount?.storage?.driver || ""))) return true;
    return shouldProxy(mount?.storage, config, basename(filePath));
  };

  const readFileResponse = async (filePath, request, readOptions = {}) => {
    const asDownload = !!readOptions.directDownload;
    if (isWorkspacePath(filePath)) {
      const file = await workspaceReadText(filePath);
      if (!file.ok) return textResponse(file.text || "not found", file.status || 404);
      return withDownloadDisposition(textResponse(file.text, 200, file.contentType), filePath, asDownload);
    }
    const mount = driverRuntime.resolve(state.storages, filePath);
    if (mount && mount.driver.read) {
      try {
        const options = proxyReadOptions(request, filePath);
        if (asDownload && mount.driver.link && !downloadShouldProxy(mount, filePath)) {
          const data = await mount.driver.link(mount.storage, mount.relPath, options);
          return redirectResponse(linkFromDriverData(data).url);
        }
        const data = await mount.driver.read(mount.storage, mount.relPath, options);
        if (data.redirect) return redirectResponse(data.redirect);
        if (data.link) {
          const link = linkFromDriverData(data);
          if (asDownload && !downloadShouldProxy(mount, filePath)) return redirectResponse(link.url);
          return withDownloadDisposition(proxy(null, link, { request_header: options.requestHeaders }, !!mount.storage.proxy_range), filePath, asDownload);
        }
        if (String(data.bodyEncoding || "").startsWith("base64")) {
          const headers = rawForwardHeaders(data.headers);
          if (!headers["Accept-Ranges"] && !headers["accept-ranges"]) headers["Accept-Ranges"] = ["bytes"];
          return withDownloadDisposition(rawResponse(
            base64ToArrayBuffer(data.body || ""),
            data.status || 200,
            data.contentType || fileMime(filePath),
            headers,
          ), filePath, asDownload);
        }
        return withDownloadDisposition(textResponse(data.body || "", data.status || 200, data.contentType || "application/octet-stream"), filePath, asDownload);
      } catch (error) {
        return textResponse(error.message || "driver read failed", 502);
      }
    }
    const entry = state.entries[filePath];
    if (!entry || entry.is_dir) return textResponse("not found", 404);
    if (String(entry.body_encoding || "").startsWith("base64")) {
      return withDownloadDisposition(rawResponse(
        base64ToArrayBuffer(entry.content || ""),
        200,
        entry.mime || "application/octet-stream",
      ), filePath, asDownload);
    }
    return withDownloadDisposition(textResponse(entry.content || "", 200, entry.mime || "application/octet-stream"), filePath, asDownload);
  };

  const handleWebDav = createWebDavServer({
    driverRuntime,
    getState: () => state,
    isWorkspacePath,
    now,
    readFileResponse,
    requestPath,
    toObjResp,
    workspaceGet,
    workspaceList,
  });
  const handleS3 = createS3Server({
    driverRuntime,
    getState: () => state,
    readFileResponse,
    requestPath,
  });
  const archiveDownloadResponse = createArchiveDownloadResponse({
    client,
    driverRuntime,
    getState: () => state,
  });

  let handlers = {};
  handlers = {
    ...createStatusHandlers({
      client,
      getState: () => state,
      handlersRef: () => handlers,
    }),
    ...createIndexHandlers({
      parseJson,
      searchIndex,
      warn,
    }),
    ...createPublicHandlers({
      getState: () => state,
      handlersRef: () => handlers,
      settingItem,
    }),
    ...createAdminHandlers({
      driverRuntime,
      getState: () => state,
      listSettings,
      now,
      pageSlice,
      parseJson,
      queryValue,
      saveState: saveConfigState,
      settingItem,
      storageResp,
    }),
    ...createFsHandlers({
      driverRuntime,
      getState: () => state,
      isWorkspacePath,
      now,
      page,
      parseJson,
      searchIndex,
      toFsGetResp,
      toObjResp,
      workspaceGet,
      workspaceList,
    }),
    ...createArchiveHandlers({
      client,
      driverRuntime,
      getState: () => state,
      page,
      parseJson,
    }),
  };

  const route = createRouter({
    archiveDownloadResponse,
    getState: () => state,
    handleS3,
    handleWebDav,
    handlers,
    isWorkspacePath,
    pick,
    queryValue,
    readFileResponse,
    requestPath,
    warn,
    workspaceReadText,
  });

  siyuan.plugin.lifecycle.onload = async () => {
    await loadState();
    driverRuntime.syncAll(state.storages);
    await siyuan.rpc.bind("siyuan-cloud.status", async () => createStatusPayload({
      client,
      getState: () => state,
      handlersRef: () => handlers,
    }), "Return Siyuan Cloud read-only runtime status.");
  };

  siyuan.plugin.lifecycle.onunload = async () => {
    driverRuntime.stopAll();
    await saveState(["config", "runtime", "search"]);
    await warn("kernel plugin unloaded");
  };

  siyuan.server.private.http.handler = async (request) => {
    const cookie = Object.entries(pick(pick(request, "request", "Request"), "cookies", "Cookies") || {})
      .flatMap(([key, values]) => (Array.isArray(values) ? values : [values]).map((value) => `${key}=${value}`))
      .join("; ") || requestHeader(request, "Cookie");
    const token = cookie ? { cookie } : null;
    if (token) {
      activeCookies.push(token.cookie);
      lastSessionCookie = token.cookie;
    }
    try {
      return await route(request);
    } finally {
      if (token) {
        const index = activeCookies.lastIndexOf(token.cookie);
        if (index >= 0) activeCookies.splice(index, 1);
      }
    }
  };
})();
