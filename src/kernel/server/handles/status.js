import {
  CONFIG_FILE,
  OPENLIST_VERSION,
  RUNTIME_FILE,
  SEARCH_INDEX_FILE,
} from "../../internal/conf/const.js";
import { capabilitySummary, driverCapabilityMatrix } from "./public.js";
import { jsonResponse, success, textResponse } from "../common/response.js";

const ADAPTERS = [
  "siyuan-storage",
  "siyuan-workspace",
  "openlist",
  "alist_v3",
  "webdav",
  "s3",
  "115_cloud",
  "115_open",
  "115_share",
  "onedrive",
  "123pan",
  "baidu_netdisk",
  "aliyundrive_open",
  "189cloud",
  "189cloud_pc",
  "189cloud_tv",
  "quark",
  "uc",
  "quark_open",
  "quark_tv",
  "uc_tv",
  "github_releases",
  "wps",
];

const STAGES = [
  ["kernel", "done"],
  ["fs", "done"],
  ["search-index", "active"],
  ["archive", "done"],
  ["streaming-proxy", "done"],
  ["admin", "done"],
  ["real-adapter", "done"],
  ["webdav", "done"],
  ["s3", "done"],
];

const getSyncInfo = async (client) => {
  let syncignore = "";
  try {
    const response = await client.fetch("/api/file/getFile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: ".siyuan/syncignore" }),
    });
    if (response.ok) syncignore = await response.text();
  } catch (_) {
    syncignore = "";
  }
  const lines = syncignore
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  const storageBase = "/storage/petal/siyuan-cloud";
  const configPath = `${storageBase}/${CONFIG_FILE}`;
  const runtimePath = `${storageBase}/${RUNTIME_FILE}`;
  const searchIndexPath = `${storageBase}/${SEARCH_INDEX_FILE}`;
  const ignored = lines.some((line) => (
    line === "/storage/petal/**/*"
    || line === "/storage/petal/**"
    || line === "/storage/petal/siyuan-cloud/**/*"
    || line === "/storage/petal/siyuan-cloud/**"
    || line === configPath
    || line === runtimePath
    || line === searchIndexPath
  ));
  return {
    persistent: true,
    syncable_by_default: true,
    ignored_by_syncignore: ignored,
    state_file: configPath,
    config_file: configPath,
    runtime_file: runtimePath,
    search_index_file: searchIndexPath,
    source: "kernel/plugin/plugin.go + kernel/model/repository.go + kernel/model/sync.go",
  };
};

export const createStatusPayload = async ({
  client,
  getState,
  handlersRef,
}) => {
  const state = getState();
  const handlers = handlersRef();
  return {
    ok: true,
    mode: "read-only",
    version: OPENLIST_VERSION,
    entries: Object.keys(state.entries).length,
    storages: state.storages.length,
    adapters: [...ADAPTERS],
    storage: await getSyncInfo(client),
    routes: Object.keys(handlers).sort(),
    stages: STAGES.map(([key, status]) => ({ key, status })),
    capability_summary: capabilitySummary(),
    driver_capabilities: driverCapabilityMatrix(),
  };
};

export const createStatusHandlers = ({
  client,
  getState,
  handlersRef,
}) => {
  return {
    "GET /ping": async () => textResponse("pong"),
    "ANY /ping": async () => textResponse("pong"),
    "GET /siyuan-cloud/status": async () => jsonResponse(success(await createStatusPayload({ client, getState, handlersRef }))),
  };
};
