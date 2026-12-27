import {
  basename,
  dirname,
  normalizePath,
} from "../model/path.js";

const GLOBAL_CONCURRENCY = 8;
const PER_MOUNT_CONCURRENCY = 4;

const progress = (
  objCount = 0,
  isDone = true,
  error = "",
  lastDoneTime = null,
  currentPath = "",
  dirsScanned = 0,
  elapsedMs = 0,
) => ({
  obj_count: Number(objCount || 0),
  is_done: !!isDone,
  last_done_time: lastDoneTime,
  error: error || "",
  current_path: String(currentPath || ""),
  dirs_scanned: Number(dirsScanned || 0),
  elapsed_ms: Number(elapsedMs || 0),
});

const whereInParent = (node, parent) => {
  const normalized = normalizePath(parent || "/");
  if (normalized === "/") return true;
  return node.parent === normalized || node.parent.startsWith(`${normalized}/`);
};

const nodePath = (node) => normalizePath(`${node.parent}/${node.name}`);

const parseIgnorePaths = (value) => String(value || "")
  .split("\n")
  .map((item) => normalizePath(item.trim()))
  .filter((item) => item && item !== "/");

const isIgnoredPath = (path, ignorePaths) => ignorePaths.some((item) => path.startsWith(item));

const mountKeyOf = (path) => {
  const clean = normalizePath(path || "/");
  if (clean === "/") return "/";
  const idx = clean.indexOf("/", 1);
  return idx === -1 ? clean : clean.slice(0, idx);
};

const normalizeNode = (node) => ({
  parent: normalizePath(node.parent || "/"),
  name: String(node.name || ""),
  is_dir: !!node.is_dir,
  size: Number(node.size || 0),
});

const rankNode = (lowerName, keywords, fullQuery) => {
  if (!keywords.length) return 2;
  if (lowerName === fullQuery) return 0;
  const dot = lowerName.lastIndexOf(".");
  if (dot > 0 && lowerName.slice(0, dot) === fullQuery) return 0;
  if (lowerName.startsWith(keywords[0])) return 1;
  return 2;
};

const extractBigrams = (str) => {
  const grams = new Set();
  for (let i = 0; i + 1 < str.length; i++) {
    grams.add(str.slice(i, i + 2));
  }
  return grams;
};

const isRateLimitError = (error) => {
  const msg = String(error?.message || error || "").toLowerCase();
  return msg.includes("429") || msg.includes("too many") || msg.includes("rate limit") || msg.includes("frequent");
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const ensureSearchState = (state) => {
  if (!Array.isArray(state.search_nodes)) state.search_nodes = [];
  state.search_nodes = state.search_nodes.map(normalizeNode).filter((node) => node.name);
  if (!state.dir_meta || typeof state.dir_meta !== "object") state.dir_meta = {};
  if (!state.index_progress) state.index_progress = progress();
};

export const createSearchIndex = ({
  getObj,
  getState,
  isIndexDisabled,
  listObjs,
  now,
  saveState,
}) => {
  let compiledCache = null;
  let passiveSaveTimer = null;

  const invalidateCache = () => {
    compiledCache = null;
  };

  const schedulePassiveSave = () => {
    if (passiveSaveTimer) clearTimeout(passiveSaveTimer);
    passiveSaveTimer = setTimeout(() => {
      passiveSaveTimer = null;
      void saveState?.().catch?.(() => {});
    }, 5000);
  };

  const getCompiledIndex = () => {
    const nodes = getState().search_nodes || [];
    if (compiledCache && compiledCache.source === nodes && compiledCache.length === nodes.length) {
      return compiledCache;
    }
    const lowerNames = new Array(nodes.length);
    const bigrams = new Map();
    for (let i = 0; i < nodes.length; i++) {
      const lower = String(nodes[i].name || "").toLowerCase();
      lowerNames[i] = lower;
      if (lower.length >= 2) {
        const seenGrams = new Set();
        for (let j = 0; j + 1 < lower.length; j++) {
          const gram = lower.slice(j, j + 2);
          if (seenGrams.has(gram)) continue;
          seenGrams.add(gram);
          let list = bigrams.get(gram);
          if (!list) {
            list = [];
            bigrams.set(gram, list);
          }
          list.push(i);
        }
      }
    }
    compiledCache = { source: nodes, length: nodes.length, lowerNames, bigrams };
    return compiledCache;
  };

  const getProgress = () => {
    ensureSearchState(getState());
    return { ...progress(), ...(getState().index_progress || {}) };
  };

  const writeProgress = async (value) => {
    const next = { ...progress(), ...(value || {}) };
    getState().index_progress = next;
    if (next.is_done)
      await saveState();
  };

  const clear = async ({ persist = true } = {}) => {
    ensureSearchState(getState());
    getState().search_nodes = [];
    getState().dir_meta = {};
    invalidateCache();
    if (persist) await saveState();
  };

  const buildStateNodes = (paths, maxDepth) => {
    const state = getState();
    const roots = (Array.isArray(paths) && paths.length ? paths : ["/"]).map(normalizePath);
    const ignorePaths = parseIgnorePaths(state.settings?.ignore_paths);
    const depthLimit = Math.max(1, Number(maxDepth || state.settings?.max_index_depth || 20));
    return Object.values(state.entries || {})
      .filter((entry) => entry && entry.path && entry.path !== "/")
      .filter((entry) => !isIgnoredPath(normalizePath(entry.path), ignorePaths))
      .filter((entry) => !isIndexDisabled?.(normalizePath(entry.path)))
      .filter((entry) => roots.some((root) => entry.path === root || entry.path.startsWith(`${root === "/" ? "" : root}/`)))
      .filter((entry) => {
        const root = roots.find((item) => entry.path === item || entry.path.startsWith(`${item === "/" ? "" : item}/`)) || "/";
        const rel = entry.path.slice(root === "/" ? 1 : root.length + 1);
        return rel.split("/").filter(Boolean).length <= depthLimit;
      })
      .map((entry) => normalizeNode({
        parent: dirname(entry.path),
        name: entry.name || basename(entry.path),
        is_dir: entry.is_dir,
        size: entry.size,
      }));
  };

  const walkNodesConcurrent = async (paths, maxDepth, shouldCancel, onProgress, onCancel, { incremental = false } = {}) => {
    if (!getObj || !listObjs) return buildStateNodes(paths, maxDepth);
    const state = getState();
    const roots = (Array.isArray(paths) && paths.length ? paths : ["/"]).map(normalizePath);
    const ignorePaths = parseIgnorePaths(state.settings?.ignore_paths);
    const depthLimit = Math.max(1, Number(maxDepth || state.settings?.max_index_depth || 20));
    const prevDirMeta = incremental && state.dir_meta ? state.dir_meta : {};
    const existingByParent = new Map();
    if (incremental) {
      for (const node of state.search_nodes || []) {
        let bucket = existingByParent.get(node.parent);
        if (!bucket) {
          bucket = [];
          existingByParent.set(node.parent, bucket);
        }
        bucket.push(node);
      }
    }

    const collectCachedSubtree = (dirPath, outNodes, nextDirMeta) => {
      const stack = [dirPath];
      while (stack.length) {
        const cur = stack.pop();
        if (prevDirMeta[cur]) nextDirMeta[cur] = prevDirMeta[cur];
        const kids = existingByParent.get(cur);
        if (!kids) continue;
        for (const kid of kids) {
          outNodes.push(kid);
          if (kid.is_dir) stack.push(nodePath(kid));
        }
      }
    };

    const nodes = [];
    const nextDirMeta = {};
    const seen = new Set();
    const startedAt = Date.now();
    let dirsScanned = 0;
    let canceled = false;

    // Per-mount round-robin queues so multiple drives scan concurrently without starving each other
    const queuesByMount = new Map();
    const mountOrder = [];
    const activePerMount = new Map();
    let totalQueued = 0;
    let totalActive = 0;
    let roundRobinCursor = 0;

    const enqueue = (task) => {
      const key = mountKeyOf(task.path);
      let q = queuesByMount.get(key);
      if (!q) {
        q = [];
        queuesByMount.set(key, q);
        mountOrder.push(key);
      }
      q.push(task);
      totalQueued++;
    };

    const dequeue = () => {
      const mountCount = mountOrder.length;
      for (let i = 0; i < mountCount; i++) {
        const idx = (roundRobinCursor + i) % mountCount;
        const key = mountOrder[idx];
        const q = queuesByMount.get(key);
        if (!q || !q.length) continue;
        const active = activePerMount.get(key) || 0;
        if (active >= PER_MOUNT_CONCURRENCY) continue;
        roundRobinCursor = (idx + 1) % mountCount;
        totalQueued--;
        return { key, task: q.shift() };
      }
      return null;
    };

    const listDirWithRetry = async (dirPath) => {
      try {
        return await listObjs(dirPath);
      } catch (error) {
        if (shouldCancel?.()) throw new Error("index canceled");
        if (isRateLimitError(error)) {
          await sleep(800);
          if (shouldCancel?.()) throw new Error("index canceled");
          try {
            return await listObjs(dirPath);
          } catch (_) {
            return [];
          }
        }
        return [];
      }
    };

    // Seed roots cleanly without redundant getObj calls on "/"
    for (const root of roots) {
      if (shouldCancel?.()) throw new Error("index canceled");
      if (seen.has(root) || isIgnoredPath(root, ignorePaths) || isIndexDisabled?.(root)) continue;
      seen.add(root);
      if (root === "/") {
        enqueue({ path: "/", depth: 0 });
        continue;
      }
      const obj = await getObj(root);
      if (!obj) continue;
      const rootMod = String(obj.modified || "");
      nodes.push(normalizeNode({
        parent: dirname(root),
        name: obj.name || basename(root),
        is_dir: obj.is_dir,
        size: obj.size,
      }));
      if (obj.is_dir && depthLimit > 0) {
        if (incremental && rootMod && prevDirMeta[root] === rootMod && existingByParent.has(root)) {
          nextDirMeta[root] = rootMod;
          collectCachedSubtree(root, nodes, nextDirMeta);
        } else {
          if (rootMod) nextDirMeta[root] = rootMod;
          enqueue({ path: root, depth: 0 });
        }
      }
    }

    await new Promise((resolve, reject) => {
      const abortNow = () => {
        if (canceled) return;
        canceled = true;
        reject(new Error("index canceled"));
      };
      onCancel?.(abortNow);

      const pump = () => {
        if (canceled) return;
        if (shouldCancel?.()) {
          abortNow();
          return;
        }
        while (totalActive < GLOBAL_CONCURRENCY) {
          const picked = dequeue();
          if (!picked) break;
          const { key, task } = picked;
          totalActive++;
          activePerMount.set(key, (activePerMount.get(key) || 0) + 1);
          runTask(task).then(
            () => {
              totalActive--;
              activePerMount.set(key, Math.max(0, (activePerMount.get(key) || 1) - 1));
              if (!canceled) pump();
            },
            (err) => {
              totalActive--;
              activePerMount.set(key, Math.max(0, (activePerMount.get(key) || 1) - 1));
              if (!canceled) {
                canceled = true;
                reject(err);
              }
            },
          );
        }
        if (totalActive === 0 && totalQueued === 0 && !canceled) {
          resolve();
        }
      };

      const runTask = async ({ path: normalized, depth }) => {
        if (canceled || shouldCancel?.()) throw new Error("index canceled");
        dirsScanned++;
        const children = await listDirWithRetry(normalized);
        if (canceled || shouldCancel?.()) throw new Error("index canceled");
        for (const child of children || []) {
          if (!child?.name) continue;
          const childPath = normalizePath(`${normalized}/${child.name}`);
          if (seen.has(childPath) || depth + 1 > depthLimit) continue;
          if (isIgnoredPath(childPath, ignorePaths) || isIndexDisabled?.(childPath)) continue;
          seen.add(childPath);
          nodes.push(normalizeNode({
            parent: normalized,
            name: child.name,
            is_dir: !!child.is_dir,
            size: child.size,
          }));
          if (child.is_dir && depth + 1 < depthLimit) {
            const childMod = String(child.modified || "");
            if (incremental && childMod && prevDirMeta[childPath] === childMod && existingByParent.has(childPath)) {
              nextDirMeta[childPath] = childMod;
              collectCachedSubtree(childPath, nodes, nextDirMeta);
            } else {
              if (childMod) nextDirMeta[childPath] = childMod;
              enqueue({ path: childPath, depth: depth + 1 });
            }
          }
        }
        if (canceled || shouldCancel?.()) throw new Error("index canceled");
        await onProgress?.({
          found: nodes.length,
          path: normalized,
          dirsScanned,
          elapsedMs: Date.now() - startedAt,
        });
      };

      pump();
    });

    return { nodes, nextDirMeta, dirsScanned, elapsedMs: Date.now() - startedAt };
  };

  const build = async ({ clearFirst = false, incremental = true, paths = ["/"], maxDepth, count = true, shouldCancel, onCancel, onProgress } = {}) => {
    ensureSearchState(getState());
    if (shouldCancel?.()) return;
    const prevCount = getState().search_nodes.length;
    await writeProgress(progress(clearFirst ? 0 : prevCount, false, "", null, paths[0] || "/", 0, 0));
    if (clearFirst) {
      getState().search_nodes = [];
      getState().dir_meta = {};
      invalidateCache();
    }
    let result;
    try {
      if (shouldCancel?.()) throw new Error("index canceled");
      const raw = await walkNodesConcurrent(paths, maxDepth, shouldCancel, onProgress, onCancel, { incremental: incremental && !clearFirst });
      result = Array.isArray(raw) ? { nodes: raw, nextDirMeta: {}, dirsScanned: 0, elapsedMs: 0 } : raw;
      if (shouldCancel?.()) throw new Error("index canceled");
    } catch (error) {
      if (!shouldCancel?.()) {
        await writeProgress(progress(getState().search_nodes.length, true, error?.message || String(error), now(), "", 0, 0));
      }
      throw error;
    }
    if (shouldCancel?.()) return;
    if (!clearFirst) {
      for (const path of paths) {
        await del(path, { persist: false });
      }
    }
    getState().search_nodes.push(...result.nodes);
    getState().dir_meta = { ...(getState().dir_meta || {}), ...(result.nextDirMeta || {}) };
    invalidateCache();
    const doneAt = now();
    const totalCount = count ? result.nodes.length : getState().search_nodes.length;
    await writeProgress(progress(totalCount, true, "", doneAt, "", result.dirsScanned, result.elapsedMs));
    await saveState();
  };

  const del = async (path, { persist = true } = {}) => {
    ensureSearchState(getState());
    const normalized = normalizePath(path || "/");
    getState().search_nodes = getState().search_nodes.filter((node) => {
      const current = nodePath(node);
      return current !== normalized && !whereInParent(node, normalized);
    });
    if (normalized === "/") {
      getState().dir_meta = {};
    } else if (getState().dir_meta) {
      for (const key of Object.keys(getState().dir_meta)) {
        if (key === normalized || key.startsWith(`${normalized}/`)) {
          delete getState().dir_meta[key];
        }
      }
    }
    invalidateCache();
    if (persist) await saveState();
  };

  const search = (req) => {
    ensureSearchState(getState());
    const parent = normalizePath(req.parent || "/");
    const keywords = String(req.keywords || "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const fullQuery = keywords.join(" ");
    const scope = Number(req.scope || 0);
    const page = Math.max(1, Number(req.page || 1));
    const perPage = Math.max(1, Number(req.per_page || req.perPage || 30));

    const nodes = getState().search_nodes;
    const { lowerNames, bigrams } = getCompiledIndex();

    // Use bigram inverted index intersection when any keyword has length >= 2
    let candidateIndices = null;
    for (const kw of keywords) {
      if (kw.length < 2) continue;
      for (const gram of extractBigrams(kw)) {
        const posting = bigrams.get(gram);
        if (!posting || !posting.length) {
          return { content: [], total: 0 };
        }
        if (candidateIndices === null) {
          candidateIndices = posting;
        } else {
          // Intersect two sorted posting arrays in O(n + m)
          const next = [];
          let i = 0;
          let j = 0;
          while (i < candidateIndices.length && j < posting.length) {
            const a = candidateIndices[i];
            const b = posting[j];
            if (a === b) {
              next.push(a);
              i++;
              j++;
            } else if (a < b) {
              i++;
            } else {
              j++;
            }
          }
          candidateIndices = next;
          if (!candidateIndices.length) return { content: [], total: 0 };
        }
      }
    }

    const matched = [];
    const checkIndex = (idx) => {
      const node = nodes[idx];
      if (!whereInParent(node, parent)) return;
      if (scope !== 0 && (scope === 1 ? !node.is_dir : node.is_dir)) return;
      const lower = lowerNames[idx];
      if (keywords.length && !keywords.every((kw) => lower.includes(kw))) return;
      matched.push({ node, lower, rank: rankNode(lower, keywords, fullQuery) });
    };

    if (candidateIndices !== null) {
      for (let i = 0; i < candidateIndices.length; i++) checkIndex(candidateIndices[i]);
    } else {
      for (let i = 0; i < nodes.length; i++) checkIndex(i);
    }

    matched.sort((left, right) => {
      if (left.rank !== right.rank) return left.rank - right.rank;
      if (left.node.is_dir !== right.node.is_dir) return left.node.is_dir ? -1 : 1;
      return left.node.name.localeCompare(right.node.name);
    });

    const start = (page - 1) * perPage;
    return {
      content: matched.slice(start, start + perPage).map((item) => item.node),
      total: matched.length,
    };
  };

  const syncDir = (parentPath, children) => {
    if (!Array.isArray(children)) return;
    const state = getState();
    ensureSearchState(state);
    if (state.index_progress && state.index_progress.is_done === false) return;
    const normalized = normalizePath(parentPath || "/");
    const ignorePaths = parseIgnorePaths(state.settings?.ignore_paths);
    if (normalized !== "/" && (isIgnoredPath(normalized, ignorePaths) || isIndexDisabled?.(normalized))) return;

    const fresh = [];
    const liveDirs = new Set();
    for (const item of children) {
      if (!item?.name) continue;
      const childPath = normalizePath(`${normalized}/${item.name}`);
      if (isIgnoredPath(childPath, ignorePaths) || isIndexDisabled?.(childPath)) continue;
      const node = normalizeNode({
        parent: normalized,
        name: item.name,
        is_dir: !!item.is_dir,
        size: item.size,
      });
      fresh.push(node);
      if (node.is_dir) liveDirs.add(childPath);
    }

    const removedDirs = [];
    const kept = [];
    for (const node of state.search_nodes) {
      if (node.parent === normalized) {
        if (node.is_dir) {
          const oldPath = nodePath(node);
          if (!liveDirs.has(oldPath)) removedDirs.push(oldPath);
        }
        continue;
      }
      kept.push(node);
    }

    const nextNodes = removedDirs.length
      ? kept.filter((node) => !removedDirs.some((dir) => whereInParent(node, dir)))
      : kept;
    nextNodes.push(...fresh);
    state.search_nodes = nextNodes;
    state.index_progress = {
      ...progress(),
      ...(state.index_progress || {}),
      obj_count: nextNodes.length,
      is_done: true,
    };
    invalidateCache();
    schedulePassiveSave();
  };

  return {
    build,
    clear,
    del,
    getProgress,
    search,
    syncDir,
    writeProgress,
  };
};
