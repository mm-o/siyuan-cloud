import assert from "node:assert/strict";
import { zipSync } from "fflate";
import { signAwsV4 } from "../src/kernel/internal/driver/aws4.js";
import { createStorageCache, normalizeAdditionCredentials, withRefreshLock } from "../src/kernel/internal/driver/common.js";
import { createSearchIndex } from "../src/kernel/internal/search/index.js";
import { loadState, saveState } from "../src/kernel/internal/state.js";
import { proxy } from "../src/kernel/server/common/proxy.js";

const storageData = new Map();
const rpcHandlers = new Map();

const jsonBody = (payload) => ({
  ok: true,
  status: 200,
  statusText: "ok",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  async json() {
    return payload;
  },
  async text() {
    return JSON.stringify(payload);
  },
});

const workspaceFiles = {
  "data/notes/hello.md": "# Hello SiYuan\n",
};

const openListArchiveBytes = Buffer.from(zipSync({
  "docs/readme.txt": Buffer.from("hello from mounted zip", "utf8"),
}));

const forwardProxyHandler = async (req) => {
  const url = String(req.url || "");
  const method = String(req.method || "GET").toUpperCase();
  const payload = typeof req.payload === "string" ? (() => { try { return JSON.parse(req.payload); } catch { return {}; } })() : (req.payload || {});

  if (url === "https://openlist.example.test/api/fs/list") {
    return {
      status: 200,
      headers: { "Content-Type": ["application/json"] },
      body: JSON.stringify({
        code: 200,
        message: "success",
        data: {
          content: [
            { name: "movie.mp4", size: 1024, is_dir: false, modified: "2026-01-01T00:00:00Z" },
            { name: "bundle.zip", size: openListArchiveBytes.length, is_dir: false, modified: "2026-01-01T00:00:00Z" },
          ],
          total: 2,
          provider: "OpenList",
        },
      }),
    };
  }
  if (url === "https://openlist.example.test/api/fs/get") {
    const isZip = String(payload.path || "").endsWith(".zip");
    return {
      status: 200,
      headers: { "Content-Type": ["application/json"] },
      body: JSON.stringify({
        code: 200,
        message: "success",
        data: isZip
          ? {
              name: "bundle.zip",
              size: openListArchiveBytes.length,
              is_dir: false,
              modified: "2026-01-01T00:00:00Z",
              raw_url: "https://cdn.example.test/bundle.zip",
              provider: "OpenList",
            }
          : {
              name: "movie.mp4",
              size: 1024,
              is_dir: false,
              modified: "2026-01-01T00:00:00Z",
              raw_url: "https://cdn.example.test/movie.mp4",
              provider: "OpenList",
            },
      }),
    };
  }
  if (url === "https://openlist.example.test/api/fs/other") {
    return {
      status: 200,
      headers: { "Content-Type": ["application/json"] },
      body: JSON.stringify({
        code: 200,
        message: "success",
        data: { preview: true, method: payload.method, path: payload.path },
      }),
    };
  }
  if (url === "https://cdn.example.test/bundle.zip") {
    const headers = Object.assign({}, ...(req.headers || []));
    const range = headers.Range || headers.range || "";
    if (method === "HEAD") {
      return {
        status: 200,
        headers: { "Content-Length": [String(openListArchiveBytes.length)], "Accept-Ranges": ["bytes"] },
        body: "",
      };
    }
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    const start = match ? Number(match[1]) : 0;
    const end = match && match[2] ? Math.min(openListArchiveBytes.length - 1, Number(match[2])) : openListArchiveBytes.length - 1;
    const slice = openListArchiveBytes.subarray(start, end + 1);
    return {
      status: match ? 206 : 200,
      headers: {
        "Content-Length": [String(slice.length)],
        "Content-Range": [`bytes ${start}-${end}/${openListArchiveBytes.length}`],
      },
      body: slice.toString("base64"),
    };
  }
  return { status: 404, headers: {}, body: "not found" };
};

globalThis.siyuan = {
  logger: {
    info: async () => {},
    warn: async () => {},
    error: async () => {},
  },
  storage: {
    async get(path) {
      if (!storageData.has(path)) throw new Error("not found");
      const content = storageData.get(path);
      return {
        async text() { return content; },
        async json() { return JSON.parse(content); },
      };
    },
    async put(path, content) {
      storageData.set(path, String(content));
    },
  },
  client: {
    async fetch(path, init = {}) {
      const body = init.body ? JSON.parse(init.body) : {};
      if (path === "/api/file/getFile") {
        if (body.path === ".siyuan/syncignore") return { ok: true, status: 200, async text() { return ""; } };
        const content = workspaceFiles[body.path];
        if (content === undefined) return { ok: false, status: 404, async text() { return "not found"; } };
        return { ok: true, status: 200, headers: { "Content-Type": "text/markdown" }, async text() { return content; } };
      }
      if (path === "/api/file/readDir") {
        if (body.path === "/" || body.path === "") {
          return jsonBody({ code: 0, msg: "", data: [{ name: "data", isDir: true, updated: 1700000000 }] });
        }
        if (body.path === "data" || body.path === "/data") {
          return jsonBody({ code: 0, msg: "", data: [{ name: "notes", isDir: true, updated: 1700000000 }] });
        }
        if (body.path === "data/notes" || body.path === "/data/notes") {
          return jsonBody({ code: 0, msg: "", data: [{ name: "hello.md", isDir: false, size: 15, updated: 1700000000 }] });
        }
        return jsonBody({ code: 0, msg: "", data: [] });
      }
      if (path === "/api/network/forwardProxy") {
        const data = await forwardProxyHandler(body);
        return jsonBody({ code: 0, msg: "", data });
      }
      return jsonBody({ code: 0, msg: "", data: {} });
    },
  },
  rpc: {
    async bind(name, handler) {
      rpcHandlers.set(name, handler);
    },
  },
  plugin: { lifecycle: {} },
  server: { private: { http: {} } },
};

await import("../src/kernel/index.js");
await siyuan.plugin.lifecycle.onload();

// Direct calls without any Authorization header must work (SiYuan private route owns auth).
const call = async ({ body, headers = {}, method = "GET", path = "/", query = "" }) => {
  return siyuan.server.private.http.handler({
    context: { path: `/plugin/private/siyuan-cloud${path}` },
    url: { path: `/plugin/private/siyuan-cloud${path}`, query },
    request: {
      method,
      headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, Array.isArray(v) ? v : [String(v)]])),
      body: body !== undefined ? { data: typeof body === "string" ? body : JSON.stringify(body) } : undefined,
    },
  });
};

const json = async (opts) => {
  const response = await call(opts);
  const raw = response?.body?.data?.data ?? response?.body?.data ?? response?.body?.string?.values?.join("") ?? "";
  return typeof raw === "string" ? JSON.parse(raw) : raw;
};

const text = async (opts) => {
  const response = await call(opts);
  if (response?.body?.string?.values) return { response, text: response.body.string.values.join("") };
  if (response?.body?.raw?.data !== undefined) {
    const data = response.body.raw.data;
    return { response, text: typeof data === "string" ? data : Buffer.from(data).toString("utf8") };
  }
  const raw = response?.body?.data?.data ?? response?.body?.data ?? "";
  return { response, text: typeof raw === "string" ? raw : JSON.stringify(raw) };
};

// 1. Status, RPC, Public Discovery (read-only mode, no internal auth token)
const rpcStatus = await rpcHandlers.get("siyuan-cloud.status")();
assert.equal(rpcStatus.ok, true);
assert.equal(rpcStatus.mode, "read-only");

const ping = await text({ path: "/ping" });
assert.equal(ping.text, "pong");

const publicApi = await json({ path: "/api/public/api" });
assert.equal(publicApi.code, 200);
assert.equal(publicApi.data.mode, "read-only");
assert.equal(publicApi.data.driver_capabilities.OpenList.methods.list, "done");
assert.equal(publicApi.data.driver_capabilities.OpenList.methods.put, undefined);

// 2. Storage mounts directly usable without any login/token
const olMount = await json({
  body: {
    addition: JSON.stringify({ url: "https://openlist.example.test", root_folder_path: "/" }),
    driver: "OpenList",
    mount_path: "/remote",
  },
  method: "POST",
  path: "/api/admin/storage/create",
});
assert.equal(olMount.code, 200);

const wsMount = await json({
  body: {
    addition: JSON.stringify({ root_folder_path: "/" }),
    driver: "SiYuanWorkspace",
    mount_path: "/workspace",
  },
  method: "POST",
  path: "/api/admin/storage/create",
});
assert.equal(wsMount.code, 200);

// 3. Read-only FS: list, get, dirs, link, other, /p streaming proxy
const rootList = await json({ body: { path: "/" }, method: "POST", path: "/api/fs/list" });
assert.equal(rootList.code, 200);
assert.equal(rootList.data.write, false);
assert.ok(rootList.data.content.some((item) => item.name === "remote"));
assert.ok(rootList.data.content.some((item) => item.name === "workspace"));

const remoteList = await json({ body: { path: "/remote" }, method: "POST", path: "/api/fs/list" });
assert.equal(remoteList.code, 200);
assert.equal(remoteList.data.write, false);
assert.equal(remoteList.data.content.length, 2);

const remoteGet = await json({ body: { path: "/remote/movie.mp4" }, method: "POST", path: "/api/fs/get" });
assert.equal(remoteGet.code, 200);
assert.equal(remoteGet.data.raw_url, "https://cdn.example.test/movie.mp4");

const remoteOther = await json({
  body: { path: "/remote/movie.mp4", method: "video_preview", data: {} },
  method: "POST",
  path: "/api/fs/other",
});
assert.equal(remoteOther.code, 200);
assert.equal(remoteOther.data.preview, true);

const proxyMovie = await call({
  headers: { Range: "bytes=0-100" },
  method: "GET",
  path: "/p/remote/movie.mp4",
});
assert.equal(proxyMovie.body.proxy.url, "https://cdn.example.test/movie.mp4");
assert.deepEqual(proxyMovie.body.proxy.headers.Range, ["bytes=0-100"]);

const wsRead = await text({ path: "/d/workspace/data/notes/hello.md" });
assert.equal(wsRead.response.statusCode, 302);
assert.equal(wsRead.response.headers.Location[0], "/notes/hello.md");

// 4. Search index build + search
const indexStart = await json({ body: { paths: ["/remote"] }, method: "POST", path: "/api/admin/index/update" });
assert.equal(indexStart.code, 200);
for (let i = 0; i < 30; i += 1) {
  const prog = await json({ method: "GET", path: "/api/admin/index/progress" });
  if (prog.data?.is_done && !prog.data?.running) break;
  await new Promise((r) => setTimeout(r, 10));
}
const searchResp = await json({
  body: { parent: "/", keywords: "movie", page: 1, per_page: 20 },
  method: "POST",
  path: "/api/fs/search",
});
assert.equal(searchResp.code, 200);
assert.ok(searchResp.data.content.some((item) => item.name === "movie.mp4"));

// 5. Read-only Archive preview (mounted ZIP via Range reader + /ae extract)
const archiveMeta = await json({
  body: { path: "/remote/bundle.zip" },
  method: "POST",
  path: "/api/fs/archive/meta",
});
assert.equal(archiveMeta.code, 200);
assert.equal(archiveMeta.data.raw_url, "/plugin/private/siyuan-cloud/ae/remote/bundle.zip");

const archiveList = await json({
  body: { path: "/remote/bundle.zip", inner_path: "/docs" },
  method: "POST",
  path: "/api/fs/archive/list",
});
assert.equal(archiveList.code, 200);
assert.equal(archiveList.data.content[0].name, "readme.txt");

const archiveExtract = await text({
  path: "/ae/remote/bundle.zip",
  query: "inner=/docs/readme.txt",
});
assert.equal(archiveExtract.response.statusCode, 200);
assert.equal(archiveExtract.text, "hello from mounted zip");

// 6. Read-only WebDAV & S3 (including mounted cloud drives + 405 on writes)
const davRoot = await text({ headers: { Depth: "1" }, method: "PROPFIND", path: "/dav/" });
assert.equal(davRoot.response.statusCode, 207);
assert.match(davRoot.text, /remote/);
assert.match(davRoot.text, /workspace/);

const davRemote = await text({ headers: { Depth: "1" }, method: "PROPFIND", path: "/dav/remote" });
assert.equal(davRemote.response.statusCode, 207);
assert.match(davRemote.text, /movie\.mp4/);

const davPutDenied = await text({ body: "nope", method: "PUT", path: "/dav/nope.txt" });
assert.equal(davPutDenied.response.statusCode, 405);

const s3Root = await text({ method: "GET", path: "/s3/siyuan-cloud", query: "delimiter=/" });
assert.equal(s3Root.response.statusCode, 200);
assert.match(s3Root.text, /<Prefix>remote\/<\/Prefix>/);

const s3RemoteList = await text({ method: "GET", path: "/s3/siyuan-cloud", query: "prefix=remote/&delimiter=/" });
assert.equal(s3RemoteList.response.statusCode, 200);
assert.match(s3RemoteList.text, /<Key>remote\/movie\.mp4<\/Key>/);

const s3PutDenied = await text({ body: "nope", method: "PUT", path: "/s3/siyuan-cloud/nope.txt" });
assert.equal(s3PutDenied.response.statusCode, 405);

// S3 SigV4 read check
await json({
  body: [
    { key: "s3_access_key_id", value: "S3AK" },
    { key: "s3_secret_access_key", value: "S3SK" },
  ],
  method: "POST",
  path: "/api/admin/setting/save",
});
const s3Unsigned = await text({ method: "GET", path: "/s3" });
assert.equal(s3Unsigned.response.statusCode, 403);
const signedHeaders = signAwsV4({
  accessKeyId: "S3AK",
  secretAccessKey: "S3SK",
  method: "GET",
  url: "http://localhost/s3",
  region: "us-east-1",
  service: "s3",
});
const s3Signed = await text({ headers: { ...signedHeaders, Host: "localhost" }, method: "GET", path: "/s3" });
assert.equal(s3Signed.response.statusCode, 200);
assert.match(s3Signed.text, /<Name>siyuan-cloud<\/Name>/);

// 7. Verify removed write / user / auth / meta / task / share / torrent routes return 404
for (const [method, path] of [
  ["POST", "/api/auth/login"],
  ["GET", "/api/me"],
  ["GET", "/api/admin/user/list"],
  ["GET", "/api/admin/meta/list"],
  ["PUT", "/api/fs/put"],
  ["POST", "/api/fs/mkdir"],
  ["POST", "/api/fs/remove"],
  ["POST", "/api/fs/rename"],
  ["POST", "/api/fs/move"],
  ["POST", "/api/fs/copy"],
  ["POST", "/api/fs/archive/decompress"],
  ["GET", "/api/task/copy/done"],
  ["POST", "/api/share/list"],
  ["POST", "/api/fs/torrent/parse"],
  ["GET", "/sd/test"],
]) {
  const resp = await call({ method, path });
  assert.equal(resp.statusCode, 404, `expected 404 for removed route ${method} ${path}`);
}

// 8. Proxy header hygiene
{
  const proxied = proxy(null, {
    url: "https://dav.example.test/books/a.epub",
    header: { Authorization: "Basic abc" },
  }, {
    request_header: { "accept-encoding": "gzip, deflate, br", "user-agent": "UA", cookie: "session=1" },
  });
  const headers = proxied.body.proxy.headers;
  assert.deepEqual(headers["Accept-Encoding"], ["identity"]);
  assert.deepEqual(headers.Authorization, ["Basic abc"]);
  assert.deepEqual(headers["user-agent"], ["UA"]);
  assert.equal(headers.cookie, undefined);
}

// 9. Storage persistence, credential preservation, and single-flight refresh lock
{
  const normalized = normalizeAdditionCredentials({ AccessToken: "at-1", RefreshToken: "rt-1", Cookie: "c=1" });
  assert.deepEqual(normalized, { access_token: "at-1", refresh_token: "rt-1", cookie: "c=1" });

  let runs = 0;
  const storageObj = { id: 99, mount_path: "/lock-test", driver: "AliyundriveOpen" };
  const results = await Promise.all([
    withRefreshLock(storageObj, async () => { runs += 1; await new Promise((r) => setTimeout(r, 15)); return "tok"; }),
    withRefreshLock(storageObj, async () => { runs += 1; return "tok2"; }),
    withRefreshLock(storageObj, async () => { runs += 1; return "tok3"; }),
  ]);
  assert.equal(runs, 1);
  assert.deepEqual(results, ["tok", "tok", "tok"]);

  const created = await json({
    body: {
      mount_path: "/renew-test",
      driver: "AliyundriveOpen",
      addition: { AccessToken: "live-at", RefreshToken: "live-rt" },
    },
    method: "POST",
    path: "/api/admin/storage/create",
  });
  assert.equal(created.code, 200);
  const sid = created.data.id;

  // Updating remark with empty access_token must preserve live credentials
  const updated = await json({
    body: {
      id: sid,
      mount_path: "/renew-test",
      driver: "AliyundriveOpen",
      remark: "updated-remark",
      addition: { access_token: "", refresh_token: "live-rt" },
    },
    method: "POST",
    path: "/api/admin/storage/update",
  });
  assert.equal(updated.code, 200);

  const fetched = await json({ method: "GET", path: "/api/admin/storage/get", query: `id=${sid}` });
  const savedAddition = JSON.parse(fetched.data.addition);
  assert.equal(savedAddition.access_token, "live-at");
  assert.equal(savedAddition.refresh_token, "live-rt");
  assert.equal(savedAddition.AccessToken, undefined);

  const deleted = await json({ body: { id: sid }, method: "POST", path: "/api/admin/storage/delete" });
  assert.equal(deleted.code, 200);
}

// 10. Storage cache LRU capacity bound
{
  const cache = createStorageCache({ ttl: 60_000, maxEntries: 2 });
  const st = { id: 1, mount_path: "/c" };
  let calls = 0;
  assert.equal(await cache.list(st, "a", async () => (++calls, "A")), "A");
  assert.equal(await cache.list(st, "b", async () => (++calls, "B")), "B");
  // Touch "a" so "b" becomes least recently used
  assert.equal(await cache.list(st, "a", async () => (++calls, "A2")), "A");
  assert.equal(calls, 2);
  // Adding "c" evicts "b"
  assert.equal(await cache.list(st, "c", async () => (++calls, "C")), "C");
  assert.equal(await cache.list(st, "a", async () => (++calls, "A3")), "A");
  assert.equal(calls, 3);
  assert.equal(await cache.list(st, "b", async () => (++calls, "B2")), "B2");
  assert.equal(calls, 4);
}

// 11. Search index v2 compact codec, 2-gram ranking, and disable_index skip
{
  const mem = new Map();
  const mockStorage = {
    async get(p) {
      if (!mem.has(p)) throw new Error("not found");
      const raw = mem.get(p);
      return { async text() { return raw; }, async json() { return JSON.parse(raw); } };
    },
    async put(p, content) { mem.set(p, content); },
  };
  const idxState = {
    settings: { max_index_depth: 10 },
    storages: [],
    entries: {},
    search_nodes: [],
    dir_meta: {},
    index_progress: {},
  };
  const tree = {
    "/": [
      { name: "docs", is_dir: true, size: 0, modified: "2026-01-01T00:00:00Z" },
      { name: "skip", is_dir: true, size: 0, modified: "2026-01-01T00:00:00Z" },
    ],
    "/docs": [
      { name: "guide.md", is_dir: false, size: 100, modified: "2026-01-01T00:00:00Z" },
      { name: "guide-extra.md", is_dir: false, size: 200, modified: "2026-01-01T00:00:00Z" },
      { name: "my-guide.md", is_dir: false, size: 300, modified: "2026-01-01T00:00:00Z" },
    ],
    "/skip": [
      { name: "secret-guide.md", is_dir: false, size: 50, modified: "2026-01-01T00:00:00Z" },
    ],
  };
  const idx = createSearchIndex({
    getObj: async (p) => ({ name: p.split("/").pop() || "", is_dir: true, size: 0 }),
    listObjs: async (p) => tree[p] || [],
    getState: () => idxState,
    isIndexDisabled: (p) => p === "/skip" || p.startsWith("/skip/"),
    now: () => "2026-01-01T00:00:00Z",
    saveState: async () => saveState(mockStorage, idxState, "search"),
  });
  await idx.build({ clearFirst: true, incremental: false, count: true, paths: ["/"] });
  const hit = idx.search({ keywords: "guide", parent: "/", page: 1, per_page: 10 });
  assert.equal(hit.total, 3);
  assert.equal(hit.content[0].name, "guide.md");
  assert.ok(!hit.content.some((n) => n.name === "secret-guide.md"));

  // Reload from v2 compact persisted JSON
  await saveState(mockStorage, idxState, ["config", "search"]);
  const rawSearch = JSON.parse(mem.get("search-index.json"));
  assert.equal(rawSearch.version, 2);
  assert.ok(Array.isArray(rawSearch.dirs) && Array.isArray(rawSearch.rows));
  const reloaded = await loadState({ now: () => "2026-01-01T00:00:00Z", storage: mockStorage });
  assert.equal(reloaded.state.search_nodes.length, idxState.search_nodes.length);
}

// 12. Config merge import by mount_path preserves existing mounts
{
  const before = await json({ method: "GET", path: "/api/admin/storage/list" });
  const beforeCount = (before.data?.content || []).length;
  const imported = await json({
    body: {
      mode: "merge",
      config: {
        storages: [
          { mount_path: "/merge-check", driver: "SiYuanWorkspace", addition: "{}", disable_index: true },
        ],
      },
    },
    method: "POST",
    path: "/api/admin/config/import",
  });
  assert.equal(imported.code, 200);
  const after = await json({ method: "GET", path: "/api/admin/storage/list" });
  const merged = (after.data?.content || []).find((item) => item.mount_path === "/merge-check");
  assert.ok(merged && merged.disable_index === true);
  assert.equal((after.data?.content || []).length, beforeCount + 1);
  await json({ body: { id: merged.id }, method: "POST", path: "/api/admin/storage/delete" });
}

console.log("kernel route smoke ok");
