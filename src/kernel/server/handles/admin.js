import {
  failure,
  jsonResponse,
  success,
} from "../common/response.js";
import { normalizePath } from "../../internal/model/path.js";
import { normalizeAdditionCredentials } from "../../internal/driver/common.js";
import { defaultSettings } from "../../internal/bootstrap/data/settings.js";
import {
  driverInfoMap,
  driverNames,
} from "../../internal/driver/info.js";

export const createAdminHandlers = ({
  driverRuntime,
  getState,
  listSettings,
  now,
  pageSlice,
  parseJson,
  queryValue,
  saveState,
  settingItem,
  storageResp,
}) => {
  const state = new Proxy({}, {
    get: (_, prop) => getState()[prop],
    set: (_, prop, value) => {
      getState()[prop] = value;
      return true;
    },
  });
  const LIVE_CREDENTIAL_KEYS = ["access_token", "refresh_token", "cookie", "token", "session_key", "session_secret", "family_session_key", "family_session_secret"];
  const storageAddition = (reqAddition, currentAddition = "{}") => {
    const current = normalizeAdditionCredentials(parseAddition(currentAddition));
    if (reqAddition === undefined) return JSON.stringify(current);
    const incoming = normalizeAdditionCredentials(parseAddition(reqAddition));
    for (const key of LIVE_CREDENTIAL_KEYS) {
      if (!incoming[key] && current[key]) incoming[key] = current[key];
    }
    return JSON.stringify(incoming);
  };
  const exportConfig = () => ({
    version: 1,
    exported_at: new Date().toISOString(),
    source: "siyuan-cloud",
    settings: { ...state.settings },
    storages: state.storages.map((storage) => ({ ...storage })),
  });
  const asArray = (value, fallback = []) => Array.isArray(value) ? value : fallback;
  const boolValue = (value, fallback = false) => {
    if (value === undefined || value === null || value === "") return fallback;
    return value === true || value === "true" || value === 1 || value === "1";
  };
  const parseAddition = (value) => {
    if (!value) return {};
    if (typeof value === "object") return value;
    try {
      return JSON.parse(String(value || "{}"));
    } catch (_) {
      return {};
    }
  };
  const driverConfig = (driver) => driverInfoMap()[driver]?.config || {};
  const verifyDataFromError = (error, driver, addition) => {
    const message = error?.message || "driver test failed";
    if (error?.verify) {
      return {
        driver,
        addition: error.addition || addition,
        verify: error.verify,
      };
    }
    const html = String(message.match(/need verify:\s*([\s\S]*)/i)?.[1] || "");
    const qrSrc = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] || "";
    const qrText = html.match(/<a[^>]+href=["']([^"']+)["']/i)?.[1] || "";
    const qrData = qrSrc.match(/base64,([^"')\s<]+)/i)?.[1] || html.match(/base64,([^"')\s<]+)/i)?.[1] || "";
    return {
      driver,
      addition,
      verify: html ? {
        html,
        qr_data: qrData,
        qr_src: qrSrc,
        qr_text: qrText,
        type: "qrcode",
      } : null,
    };
  };
  const proxyDefaults = (driver, source = {}) => {
    const config = driverConfig(driver);
    const addition = parseAddition(source.addition);
    const quarkWebProxy = driver === "Quark" && !boolValue(addition.use_transcoding_address);
    const preferProxy = boolValue(config.prefer_proxy) || quarkWebProxy;
    return {
      web_proxy: boolValue(source.web_proxy, preferProxy),
      webdav_policy: source.webdav_policy || (preferProxy ? "native_proxy" : "302_redirect"),
      proxy_range: boolValue(source.proxy_range),
      down_proxy_url: source.down_proxy_url || "",
      disable_proxy_sign: boolValue(source.disable_proxy_sign),
    };
  };
  const normalizeStorageForImport = (storage, index) => {
    const driver = storage.driver || "SiYuanWorkspace";
    return {
      id: Number(storage.id || index + 1),
      mount_path: normalizePath(storage.mount_path || storage.mountPath || "/"),
      order: Number(storage.order ?? 0),
      driver,
      cache_expiration: Number(storage.cache_expiration ?? 30),
      custom_cache_policies: storage.custom_cache_policies || "",
      status: storage.status || "work",
      addition: storageAddition(storage.addition),
      remark: storage.remark || "",
      modified: Number(storage.modified || now()),
      disabled: !!storage.disabled,
      disable_index: boolValue(storage.disable_index),
      ...proxyDefaults(driver, storage),
    };
  };
  const isLegacyKernelStorage = (storage) => storage?.driver === "SiYuanKernel";
  const mountPathExists = (mountPath, exceptId = 0) => {
    const target = normalizePath(mountPath || "/");
    return state.storages.some((item) => Number(item.id) !== Number(exceptId) && normalizePath(item.mount_path || "/") === target);
  };

  return {
    "GET /api/admin/storage/list": async (request) => jsonResponse(success(pageSlice(state.storages.map(storageResp), request))),
    "GET /api/admin/storage/get": async (request) => {
      const id = Number(queryValue(request, "id") || 1);
      return jsonResponse(success(storageResp(state.storages.find((item) => item.id === id) || state.storages[0])));
    },
    "POST /api/admin/storage/create": async (request) => {
      const req = await parseJson(request);
      const id = Math.max(0, ...state.storages.map((item) => item.id || 0)) + 1;
      const mountPath = normalizePath(req.mount_path || req.mountPath || `/mount-${id}`);
      if (mountPathExists(mountPath)) return jsonResponse(failure("mount path already exists", 409), 409);
      const driver = req.driver || "SiYuanWorkspace";
      const storage = {
        id,
        mount_path: mountPath,
        order: Number(req.order || 0),
        driver,
        cache_expiration: Number(req.cache_expiration ?? 30),
        custom_cache_policies: req.custom_cache_policies || "",
        status: req.status || "work",
        addition: storageAddition(req.addition),
        remark: req.remark || "",
        modified: now(),
        disabled: !!req.disabled,
        disable_index: boolValue(req.disable_index),
        ...proxyDefaults(driver, req),
      };
      state.storages.push(storage);
      await saveState();
      driverRuntime?.syncStorage?.(storage);
      return jsonResponse(success({ id }));
    },
    "POST /api/admin/storage/update": async (request) => {
      const req = await parseJson(request);
      const storage = state.storages.find((item) => item.id === Number(req.id));
      if (!storage) return jsonResponse(failure("storage not found", 404));
      const mountPath = normalizePath(req.mount_path || storage.mount_path);
      if (mountPathExists(mountPath, storage.id)) return jsonResponse(failure("mount path already exists", 409), 409);
      Object.assign(storage, {
        ...req,
        mount_path: mountPath,
        addition: storageAddition(req.addition, storage.addition),
        cache_expiration: Number(req.cache_expiration ?? storage.cache_expiration ?? 30),
        disabled: !!req.disabled,
        disable_index: boolValue(req.disable_index, storage.disable_index),
        modified: now(),
        ...proxyDefaults(req.driver || storage.driver, { ...storage, ...req }),
      });
      delete storage.addition_json;
      await saveState();
      driverRuntime?.syncStorage?.(storage);
      return jsonResponse(success());
    },
    "POST /api/admin/storage/delete": async (request) => {
      const req = await parseJson(request);
      const id = Number(queryValue(request, "id") || req.id);
      state.storages = state.storages.filter((item) => item.id !== id);
      driverRuntime?.dropStorage?.(id);
      await saveState();
      return jsonResponse(success());
    },
    "POST /api/admin/storage/enable": async (request) => {
      const req = await parseJson(request);
      const storage = state.storages.find((item) => item.id === Number(req.id));
      if (!storage) return jsonResponse(failure("storage not found", 404));
      storage.disabled = false;
      storage.status = "work";
      storage.modified = now();
      await saveState();
      driverRuntime?.syncStorage?.(storage);
      return jsonResponse(success());
    },
    "POST /api/admin/storage/disable": async (request) => {
      const req = await parseJson(request);
      const storage = state.storages.find((item) => item.id === Number(req.id));
      if (!storage) return jsonResponse(failure("storage not found", 404));
      storage.disabled = true;
      storage.status = "disabled";
      storage.modified = now();
      driverRuntime?.dropStorage?.(storage.id);
      await saveState();
      return jsonResponse(success());
    },
    "POST /api/admin/storage/load_all": async () => {
      driverRuntime?.syncAll?.(state.storages);
      const results = [];
      for (const storage of state.storages) {
        if (!storage.disabled && driverRuntime?.renewStorage) {
          results.push({ id: storage.id, ...(await driverRuntime.renewStorage(storage)) });
        }
      }
      return jsonResponse(success({ renewed: results }));
    },
    "GET /api/admin/config/export": async () => jsonResponse(success(exportConfig())),
    "POST /api/admin/config/import": async (request) => {
      const req = await parseJson(request);
      const payload = req?.config || req;
      const mode = req?.mode === "merge" ? "merge" : "replace";
      if (!payload || typeof payload !== "object") return jsonResponse(failure("config is required", 400));
      let settingsCount = 0;
      if (payload.settings && typeof payload.settings === "object") {
        settingsCount = Object.keys(payload.settings).length;
        state.settings = mode === "merge" ? { ...state.settings, ...payload.settings } : { ...defaultSettings(), ...payload.settings };
      }
      let importedStorages = 0;
      if (payload.storages) {
        const incoming = asArray(payload.storages)
          .map(normalizeStorageForImport)
          .filter((storage) => !isLegacyKernelStorage(storage));
        importedStorages = incoming.length;
        if (mode === "merge") {
          const next = state.storages.map((item) => ({ ...item }));
          let maxId = Math.max(0, ...next.map((item) => Number(item.id || 0)));
          for (const item of incoming) {
            const idx = next.findIndex((existing) => normalizePath(existing.mount_path || "/") === item.mount_path);
            if (idx >= 0) {
              next[idx] = { ...item, id: next[idx].id };
            } else {
              maxId += 1;
              next.push({ ...item, id: maxId });
            }
          }
          state.storages = next;
        } else {
          state.storages = incoming.map((item, idx) => ({ ...item, id: idx + 1 }));
        }
      }
      await saveState();
      driverRuntime?.syncAll?.(state.storages);
      return jsonResponse(success({
        mode,
        imported: importedStorages,
        settings: settingsCount,
        storages: state.storages.length,
      }));
    },
    "GET /api/admin/driver/names": async () => jsonResponse(success(driverNames())),
    "GET /api/admin/driver/list": async () => jsonResponse(success(driverInfoMap())),
    "GET /api/admin/driver/info": async (request) => {
      const driver = queryValue(request, "driver") || "SiYuanWorkspace";
      const info = driverInfoMap()[driver];
      if (!info) return jsonResponse(failure(`driver [${driver}] not found`, 404));
      return jsonResponse(success(info));
    },
    "POST /api/admin/driver/test": async (request) => {
      const req = await parseJson(request);
      const driver = req.driver || "SiYuanWorkspace";
      let addition;
      try {
        addition = typeof req.addition === "string" ? JSON.parse(req.addition || "{}") : (req.addition || {});
      } catch (error) {
        return jsonResponse(failure(error.message || "invalid addition JSON", 400));
      }
      if (!driverRuntime?.drivers?.[driver]) return jsonResponse(failure(`driver [${driver}] not found`, 404));
      if (!driverRuntime.drivers[driver].test) return jsonResponse(failure(`driver [${driver}] does not expose a test method yet`, 501));
      try {
        if (req.verify?.type === "sms") {
          if (!driverRuntime.drivers[driver].verify) return jsonResponse(failure(`driver [${driver}] does not expose a verify method yet`, 501));
          return jsonResponse(success(await driverRuntime.drivers[driver].verify({
            addition_json: addition,
            driver,
            mount_path: "/",
            settings: state.settings || {},
          }, req.verify)));
        }
        return jsonResponse(success(await driverRuntime.test(driver, addition, req.verify)));
      } catch (error) {
        return jsonResponse(failure(error.message || "driver test failed", 502, verifyDataFromError(error, driver, addition)));
      }
    },
    "GET /api/admin/setting/get": async (request) => {
      const key = queryValue(request, "key");
      const keys = queryValue(request, "keys");
      if (key) return jsonResponse(success(settingItem(key, state.settings[key] || "")));
      return jsonResponse(success(keys.split(",").filter(Boolean).map((item, index) => settingItem(item, state.settings[item] || "", index))));
    },
    "GET /api/admin/setting/list": async (request) => jsonResponse(success(listSettings(request))),
    "POST /api/admin/setting/default": async (request) => jsonResponse(success(listSettings(request, defaultSettings()))),
    "POST /api/admin/setting/save": async (request) => {
      const req = await parseJson(request);
      const items = Array.isArray(req) ? req : [req];
      for (const item of items) {
        if (item && item.key) state.settings[item.key] = String(item.value ?? "");
      }
      await saveState();
      return jsonResponse(success());
    },
    "POST /api/admin/setting/delete": async (request) => {
      const key = queryValue(request, "key") || (await parseJson(request)).key;
      if (key) delete state.settings[key];
      await saveState();
      return jsonResponse(success());
    },
  };
};
