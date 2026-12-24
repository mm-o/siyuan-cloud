import { normalizePath } from "../../model/path.js";
import { persistAddition, withRefreshLock } from "../common.js";
import {
  forwardProxy,
  remoteJson,
} from "../http.js";

const trimAddress = (address) => String(address || "").replace(/\/+$/, "");

const addressOf = (addition) => {
  const address = trimAddress(addition.url || addition.address || addition.Address);
  return address.replace(/\/(?:admin|@manage)$/i, "");
};

const headersFor = (addition) => ({
  Authorization: addition.token || addition.Token || "",
});

const checkResp = (payload) => {
  if (payload.code && payload.code !== 200) throw new Error(payload.message || `OpenList code ${payload.code}`);
  return payload.data;
};

const absoluteUrl = (addition, rawUrl) => {
  const value = String(rawUrl || "");
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  const address = addressOf(addition);
  return `${address}${value.startsWith("/") ? "" : "/"}${value}`;
};

const withOpenListHint = async (operation) => {
  try {
    return await operation();
  } catch (error) {
    const message = error?.message || "";
    if (/ip address .*prohibited|prohibited/i.test(message)) {
      throw new Error("SiYuan v3.7.0 blocked this OpenList/AList upstream in /api/network/forwardProxy SSRF protection. Use an address the SiYuan kernel is allowed to dial, or expose OpenList/AList through a routed domain/reverse proxy. The API base URL should not include /admin.");
    }
    throw error;
  }
};

const login = (client, storage) => withRefreshLock(storage, async () => {
  const addition = storage.addition_json;
  if (!addition.username && !addition.Username) return;
  const payload = await withOpenListHint(() => remoteJson(
    client,
    `${addressOf(addition)}/api/auth/login`,
    {
      body: {
        username: addition.username || addition.Username || "",
        password: addition.password || addition.Password || "",
      },
      method: "POST",
      timeout: Number(addition.timeout || 30000),
    },
  ));
  addition.token = payload?.data?.token || "";
  await persistAddition(storage);
});

const objFrom = (item, path) => ({
  name: item.name,
  path,
  is_dir: !!item.is_dir,
  size: Number(item.size || 0),
  modified: item.modified || new Date().toISOString(),
  created: item.created || item.modified || new Date().toISOString(),
  thumb: item.thumb || "",
  sign: item.sign || "",
  type: item.type || 0,
  hashinfo: item.hashinfo || item.hash_info || "",
});

export const createOpenListDriver = ({ client }) => {
  const request = async (storage, apiPath, method, body, retry = false) => {
    const addition = storage.addition_json;
    const payload = await withOpenListHint(() => remoteJson(
      client,
      `${addressOf(addition)}/api${apiPath}`,
      {
        body,
        headers: headersFor(addition),
        method,
        timeout: Number(addition.timeout || 30000),
      },
    ));
    if ((payload.code === 401 || payload.code === 403) && !retry) {
      await login(client, storage);
      return request(storage, apiPath, method, body, true);
    }
    return checkResp(payload);
  };

  return {
    async list(storage, relPath, req) {
      const addition = storage.addition_json;
      const data = await request(storage, "/fs/list", "POST", {
        page: Number(req.page || 1),
        per_page: Number(req.per_page || req.perPage || 0),
        path: relPath,
        password: addition.meta_password || "",
        refresh: !!req.refresh,
      });
      return {
        content: (data.content || []).map((item) => objFrom(item, normalizePath(relPath + "/" + item.name))),
        total: Number(data.total || data.content?.length || 0),
        readme: data.readme || "",
        header: data.header || "",        provider: "OpenList",      };
    },
    async get(storage, relPath, options = {}) {
      const addition = storage.addition_json;
      const data = await request(storage, "/fs/get", "POST", {
        path: relPath,
        password: addition.meta_password || "",
      });
      return {
        ...objFrom(data, relPath),
        raw_url: options.skipLink ? "" : absoluteUrl(addition, data.raw_url || data.url || ""),
        readme: data.readme || "",
        header: data.header || "",
        provider: "OpenList",
        related: data.related || [],
      };
    },
    async read(storage, relPath, options = {}) {
      const data = await this.get(storage, relPath);
      const url = absoluteUrl(storage.addition_json, data.raw_url || data.url || "");
      if (!url) throw new Error("OpenList returned empty raw_url");
      return {
        link: {
          content_length: Number(data.size || 0),
          header: options.proxyHeaders || options.headers || {},
          method: "GET",
          url,
        },
      };
    },
    async other(storage, relPath, req = {}) {
      return request(storage, "/fs/other", "POST", {
        path: relPath,
        method: req.method || "",
        data: req.data === undefined ? null : req.data,
        password: storage.addition_json.meta_password || "",
      });
    },
    async test(storage) {
      const addition = storage.addition_json;
      await request(storage, "/fs/list", "POST", {
        page: 1,
        per_page: 1,
        path: addition.root_folder_path || addition.root_folder_id || "/",
        password: addition.meta_password || "",
        refresh: false,
      });
      return { ok: true };
    },
  };
};
