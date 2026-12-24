import { normalizePath } from "../model/path.js";
import { normalizeAdditionCredentials, withRefreshLock } from "./common.js";
import { create115Driver } from "./115/driver.js";
import { create115OpenDriver } from "./115_open/driver.js";
import { create115ShareDriver } from "./115_share/driver.js";
import { create123PanDriver } from "./123/driver.js";
import { create189CloudDriver } from "./189/driver.js";
import { create189CloudTVDriver } from "./189_tv/driver.js";
import { create189CloudPCDriver } from "./189pc/driver.js";
import { createAliyundriveOpenDriver } from "./aliyundrive_open/driver.js";
import { createBaiduNetdiskDriver } from "./baidu_netdisk/driver.js";
import { createGitHubReleasesDriver } from "./github_releases/driver.js";
import { createOneDriveDriver } from "./onedrive/driver.js";
import { createOpenListDriver } from "./openlist/driver.js";
import { createQuarkOpenDriver } from "./quark_open/driver.js";
import { createQuarkDriver } from "./quark_uc/driver.js";
import { createQuarkUCTVDriver } from "./quark_uc_tv/driver.js";
import { createS3Driver } from "./s3/driver.js";
import { createSiYuanWorkspaceDriver } from "./siyuan_workspace/driver.js";
import { createWebDavDriver } from "./webdav/driver.js";
import { createWpsDriver } from "./wps/driver.js";

const parseAddition = (storage) => {
  if (storage.addition_json) return normalizeAdditionCredentials({ ...storage.addition_json });
  try {
    return normalizeAdditionCredentials(JSON.parse(storage.addition || "{}"));
  } catch (_) {
    return {};
  }
};

const relPathForMount = (mountPath, path) => {
  const mount = normalizePath(mountPath);
  const current = normalizePath(path);
  if (mount === "/") return current;
  const rest = current === mount ? "" : current.slice(mount.length);
  return normalizePath(rest || "/");
};

export const createDriverRuntime = ({
  client,
  getSettings,
  saveStorageAddition,
  saveStorageStatus,
  workspaceGet,
  workspaceList,
  workspacePublicUrl,
  workspaceReadText,
}) => {
  const drivers = {
    SiYuanWorkspace: createSiYuanWorkspaceDriver({ workspaceGet, workspaceList, workspacePublicUrl, workspaceReadText }),
    OpenList: createOpenListDriver({ client }),
    AListV3: createOpenListDriver({ client }),
    "AList V3": createOpenListDriver({ client }),
    S3: createS3Driver({ client }),
    Doge: createS3Driver({ client }),
    WebDav: createWebDavDriver({ client }),
    "115 Cloud": create115Driver({ client }),
    "115": create115Driver({ client }),
    "115 Open": create115OpenDriver({ client }),
    "115Open": create115OpenDriver({ client }),
    "115 Share": create115ShareDriver({ client }),
    "115Share": create115ShareDriver({ client }),
    Onedrive: createOneDriveDriver({ client }),
    OneDrive: createOneDriveDriver({ client }),
    "123Pan": create123PanDriver({ client }),
    "123": create123PanDriver({ client }),
    BaiduNetdisk: createBaiduNetdiskDriver({ client }),
    BaiduNetDisk: createBaiduNetdiskDriver({ client }),
    "GitHub Releases": createGitHubReleasesDriver({ client }),
    AliyundriveOpen: createAliyundriveOpenDriver({ client }),
    AliyunDriveOpen: createAliyundriveOpenDriver({ client }),
    "189Cloud": create189CloudDriver({ client }),
    "189CloudPC": create189CloudPCDriver({ client }),
    "189CloudTV": create189CloudTVDriver({ client }),
    Quark: createQuarkDriver({ client }),
    UC: createQuarkDriver({ client }),
    QuarkOpen: createQuarkOpenDriver({ client }),
    QuarkTV: createQuarkUCTVDriver({ client }),
    UCTV: createQuarkUCTVDriver({ client }),
    WPS: createWpsDriver({ client }),
  };

  const runtimeStorage = (storage) => {
    const addition = parseAddition(storage);
    return {
      ...storage,
      addition_json: addition,
      mount_path: normalizePath(storage.mount_path || "/"),
      settings: getSettings ? getSettings() : {},
      saveDriverStorage: async (updatedAddition = addition) => {
        if (saveStorageAddition) await saveStorageAddition(storage, updatedAddition);
      },
    };
  };

  const renewTimers = new Map();

  const stopTimer = (storageId) => {
    const timer = renewTimers.get(storageId);
    if (timer) {
      clearInterval(timer);
      renewTimers.delete(storageId);
    }
  };

  const renewOne = async (storage) => {
    if (!storage || storage.disabled) return { skipped: true };
    const driver = drivers[storage.driver];
    if (!driver?.renew?.run) return { skipped: true };
    const current = runtimeStorage(storage);
    try {
      await withRefreshLock(current, () => driver.renew.run(current));
      if (saveStorageStatus) await saveStorageStatus(storage, "work");
      return { ok: true };
    } catch (error) {
      const message = error?.message || "renew failed";
      if (saveStorageStatus) await saveStorageStatus(storage, message);
      return { ok: false, error: message };
    }
  };

  const syncStorage = (storage) => {
    if (!storage?.id) return;
    stopTimer(storage.id);
    if (storage.disabled) return;
    const intervalMs = Number(drivers[storage.driver]?.renew?.intervalMs || 0);
    if (intervalMs <= 0) return;
    const timer = setInterval(() => {
      renewOne(storage).catch(() => {});
    }, intervalMs);
    timer?.unref?.();
    renewTimers.set(storage.id, timer);
  };

  const runtime = {
    drivers,
    canHandle(storage) {
      return !!drivers[storage?.driver];
    },
    dropStorage(storageId) {
      stopTimer(storageId);
    },
    renewStorage: renewOne,
    syncStorage,
    syncAll(storages) {
      const activeIds = new Set();
      for (const storage of storages || []) {
        if (!storage?.id) continue;
        activeIds.add(storage.id);
        syncStorage(storage);
      }
      for (const id of [...renewTimers.keys()]) {
        if (!activeIds.has(id)) stopTimer(id);
      }
    },
    stopAll() {
      for (const id of [...renewTimers.keys()]) stopTimer(id);
    },
    mountEntries(storages, now) {
      const seen = new Set();
      return (storages || [])
        .filter((storage) => !storage.disabled && normalizePath(storage.mount_path || "/") !== "/")
        .map((storage) => normalizePath(storage.mount_path))
        .map((mountPath) => mountPath.split("/").filter(Boolean)[0])
        .filter((name) => {
          if (!name || seen.has(name)) return false;
          seen.add(name);
          return true;
        })
        .map((name) => ({
          name,
          path: `/${name}`,
          is_dir: true,
          size: 0,
          modified: now(),
          created: now(),
          provider: "mount",
        }));
    },
    resolve(storages, path) {
      const current = normalizePath(path || "/");
      const candidates = (storages || [])
        .filter((storage) => !storage.disabled && runtime.canHandle(storage))
        .map(runtimeStorage)
        .filter((storage) => storage.mount_path !== "/" && (current === storage.mount_path || current.startsWith(storage.mount_path + "/")))
        .sort((a, b) => b.mount_path.length - a.mount_path.length);
      const storage = candidates[0];
      if (!storage) return null;
      return {
        storage,
        driver: drivers[storage.driver],
        relPath: relPathForMount(storage.mount_path, current),
      };
    },
    async resolveById(storages, protocol, fileId) {
      const aliases = {
        quarktv: ["QuarkTV", "UCTV", "Quark", "UC", "QuarkOpen"],
        quark: ["Quark", "UC", "QuarkOpen", "QuarkTV", "UCTV"],
        alipan: ["AliyundriveOpen", "AliyunDriveOpen"],
        aliyun: ["AliyundriveOpen", "AliyunDriveOpen"],
      };
      const names = aliases[String(protocol || "").toLowerCase()] || [];
      for (const name of names) {
        const driver = drivers[name];
        const candidates = (storages || []).filter((storage) => !storage.disabled && storage.driver === name);
        for (const storage of candidates) {
          const current = runtimeStorage(storage);
          if (driver?.getById) {
            try {
              return { storage: current, data: await driver.getById(current, String(fileId || "")) };
            } catch {
              // Try the next configured account or provider.
            }
          }
        }
      }
      return { error: "file not found" };
    },
    async test(driverName, addition, verify) {
      const driver = drivers[driverName];
      if (!driver?.test) throw new Error(`driver [${driverName}] does not expose a test method`);
      return driver.test({
        addition_json: normalizeAdditionCredentials({ ...(addition || {}) }),
        driver: driverName,
        mount_path: "/",
        settings: getSettings ? getSettings() : {},
      }, verify);
    },
  };

  return runtime;
};
