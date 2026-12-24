import {
  CONFIG_FILE,
  LEGACY_STATE_FILE,
  RUNTIME_FILE,
  SEARCH_INDEX_FILE,
} from "./conf/const.js";
import { defaultSettings } from "./bootstrap/data/settings.js";
import { defaultState } from "./bootstrap/data/state.js";

const lastWritten = new Map();
const writeQueues = new Map();

const enqueueWrite = (path, run) => {
  const prev = writeQueues.get(path) || Promise.resolve();
  const next = prev.catch(() => {}).then(run);
  writeQueues.set(path, next);
  return next;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const storageRateLimitDelay = (error) => {
  const message = String(error?.message || error || "");
  if (!/TooManyRequests|Requests?/i.test(message)) return 0;
  const match = message.match(/(\d{3,6})/);
  return Math.max(1000, Number(match?.[1] || 3000) + 200);
};

const storageCall = async (run) => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const delay = storageRateLimitDelay(error);
      if (!delay || attempt === 2) throw error;
      await sleep(delay);
    }
  }
  return null;
};

const readJson = async (storage, path) => {
  try {
    const file = await storageCall(() => storage.get(path));
    if (file?.text) {
      const content = await file.text();
      lastWritten.set(path, content);
      return JSON.parse(content);
    }
    const value = await file.json();
    lastWritten.set(path, JSON.stringify(value, null, 2));
    return value;
  } catch (_) {
    return null;
  }
};

const writeJson = (storage, path, getValue, compact = false) => enqueueWrite(path, async () => {
  const value = typeof getValue === "function" ? getValue() : getValue;
  const content = compact ? JSON.stringify(value) : JSON.stringify(value, null, 2);
  if (lastWritten.get(path) === content) return;
  await storageCall(() => storage.put(path, content));
  lastWritten.set(path, content);
});

const parseJsonObject = (value) => {
  try {
    return value ? JSON.parse(value) : {};
  } catch (_) {
    return {};
  }
};

const pickConfigState = (state) => ({
  version: 1,
  settings: state.settings || {},
  storages: state.storages || [],
});

const pickRuntimeState = (state) => ({
  version: 1,
  entries: state.entries || {},
});

const encodeSearchState = (state) => {
  const dirs = [];
  const dirIndex = new Map();
  const rows = [];
  for (const node of state.search_nodes || []) {
    if (!node?.name) continue;
    const parent = node.parent || "/";
    let idx = dirIndex.get(parent);
    if (idx === undefined) {
      idx = dirs.length;
      dirIndex.set(parent, idx);
      dirs.push(parent);
    }
    rows.push([idx, node.name, node.is_dir ? 1 : 0, Number(node.size || 0)]);
  }
  return {
    version: 2,
    index_progress: state.index_progress || {},
    dir_meta: state.dir_meta || {},
    dirs,
    rows,
  };
};

const decodeSearchNodes = (raw) => {
  if (!raw || typeof raw !== "object") return [];
  if (Array.isArray(raw.dirs) && Array.isArray(raw.rows)) {
    const dirs = raw.dirs;
    const nodes = new Array(raw.rows.length);
    let out = 0;
    for (let i = 0; i < raw.rows.length; i++) {
      const row = raw.rows[i];
      if (!Array.isArray(row) || !row[1]) continue;
      nodes[out++] = {
        parent: dirs[row[0]] || "/",
        name: String(row[1]),
        is_dir: !!row[2],
        size: Number(row[3] || 0),
      };
    }
    nodes.length = out;
    return nodes;
  }
  return Array.isArray(raw.search_nodes) ? raw.search_nodes : [];
};

const normalizeStorages = (storages) => (Array.isArray(storages) ? storages : [])
  .filter((storage) => storage?.driver !== "SiYuanKernel");

const normalizeDomains = (domains) => {
  if (!domains) return ["config", "runtime", "search"];
  if (typeof domains === "string") return [domains];
  if (Array.isArray(domains)) return domains;
  return ["config", "runtime", "search"];
};

export const saveState = async (storage, state, domains) => {
  const items = new Set(normalizeDomains(domains));
  if (items.has("config")) await writeJson(storage, CONFIG_FILE, () => pickConfigState(state));
  if (items.has("runtime")) await writeJson(storage, RUNTIME_FILE, () => pickRuntimeState(state));
  if (items.has("search")) await writeJson(storage, SEARCH_INDEX_FILE, () => encodeSearchState(state), true);
};

export const loadConfigState = async ({ storage }) => {
  const config = await readJson(storage, CONFIG_FILE);
  if (!config) return null;
  return {
    settings: { ...defaultSettings(), ...(config.settings || {}) },
    storages: normalizeStorages(config.storages),
  };
};

export const loadState = async ({ now, storage }) => {
  try {
    const config = await loadConfigState({ storage });
    const runtime = await readJson(storage, RUNTIME_FILE);
    const search = await readJson(storage, SEARCH_INDEX_FILE);
    const legacyState = !config && !runtime && !search ? await readJson(storage, LEGACY_STATE_FILE) : null;
    const loaded = legacyState || (
      config || runtime || search
        ? {
            ...(runtime || {}),
            ...(config || {}),
            ...(search || {}),
          }
        : null
    );
    if (loaded && (loaded.entries || loaded.storages || loaded.settings)) {
      return {
        shouldSave: !!legacyState,
        state: {
          ...defaultState(now),
          ...loaded,
          settings: { ...defaultSettings(), ...(loaded.settings || {}) },
          storages: normalizeStorages(loaded.storages),
          index_progress: loaded.index_progress || parseJsonObject(loaded.settings?.index_progress),
          dir_meta: loaded.dir_meta && typeof loaded.dir_meta === "object" ? loaded.dir_meta : {},
          search_nodes: decodeSearchNodes(loaded),
        },
      };
    }
  } catch (_) {
    // Fall through to a fresh state.
  }
  return {
    shouldSave: true,
    state: defaultState(now),
  };
};
