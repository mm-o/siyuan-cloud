import { failure, jsonResponse, success } from "../common/response.js";

export const createIndexHandlers = ({
  parseJson,
  searchIndex,
}) => {
  let activeRunId = 0;
  let indexRunning = false;
  let cancelCurrentRun = null;

  const runIndexBuild = async (buildOptions) => {
    if (indexRunning) return false;
    const runId = ++activeRunId;
    const isStale = () => runId !== activeRunId;
    let cancelListeners = [];
    indexRunning = true;
    cancelCurrentRun = () => {
      if (runId !== activeRunId) return;
      activeRunId += 1;
      indexRunning = false;
      const listeners = cancelListeners;
      cancelListeners = [];
      for (const fn of listeners) {
        try {
          fn();
        } catch (_) {}
      }
    };

    Promise.resolve().then(async () => {
      let lastProgressAt = 0;
      try {
        await searchIndex.build({
          ...buildOptions,
          shouldCancel: isStale,
          onCancel: (fn) => {
            if (isStale()) fn();
            else cancelListeners.push(fn);
          },
          onProgress: async ({ found, path, dirsScanned, elapsedMs }) => {
            if (isStale()) return;
            const time = Date.now();
            if (time - lastProgressAt < 400) return;
            lastProgressAt = time;
            if (isStale()) return;
            await searchIndex.writeProgress({
              obj_count: found,
              is_done: false,
              current_path: path || "",
              dirs_scanned: dirsScanned || 0,
              elapsed_ms: elapsedMs || 0,
              error: "",
            });
          },
        });
      } catch (error) {
        if (!isStale() && (error?.message || String(error)) !== "index canceled")
          console.warn("[siyuan-cloud] build index error", error?.message || String(error));
      } finally {
        if (!isStale()) {
          indexRunning = false;
          cancelCurrentRun = null;
          cancelListeners = [];
        }
      }
    });
    return true;
  };

  return {
    "POST /api/admin/index/build": async () => {
      if (!await runIndexBuild({ clearFirst: false, incremental: true, count: true, paths: ["/"] }))
        return jsonResponse(failure("index is running", 400), 400);
      return jsonResponse(success());
    },
    "POST /api/admin/index/update": async (request) => {
      const req = await parseJson(request);
      const paths = Array.isArray(req.paths) && req.paths.length ? req.paths : ["/"];
      if (!await runIndexBuild({ clearFirst: false, incremental: true, count: false, maxDepth: req.max_depth, paths }))
        return jsonResponse(failure("index is running", 400), 400);
      return jsonResponse(success());
    },
    "POST /api/admin/index/stop": async () => {
      const cur = searchIndex.getProgress();
      if (!indexRunning && cur.is_done !== false)
        return jsonResponse(success());
      const trigger = cancelCurrentRun;
      cancelCurrentRun = null;
      activeRunId += 1;
      indexRunning = false;
      trigger?.();
      await searchIndex.writeProgress({
        ...cur,
        is_done: true,
        current_path: "",
        error: "",
      });
      return jsonResponse(success());
    },
    "POST /api/admin/index/clear": async () => {
      if (indexRunning)
        return jsonResponse(failure("index is running", 400), 400);
      await searchIndex.clear({ persist: false });
      await searchIndex.writeProgress({
        error: "",
        is_done: true,
        last_done_time: null,
        obj_count: 0,
        current_path: "",
        dirs_scanned: 0,
        elapsed_ms: 0,
      });
      return jsonResponse(success());
    },
    "GET /api/admin/index/progress": async () => {
      const cur = searchIndex.getProgress();
      return jsonResponse(success({
        ...cur,
        is_done: indexRunning ? false : true,
        running: indexRunning,
      }));
    },
  };
};
