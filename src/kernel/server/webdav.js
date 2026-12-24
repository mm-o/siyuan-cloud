import { basename, normalizePath } from "../internal/model/path.js";
import { textResponse } from "./common/response.js";

const escapeXml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const webdavPath = (path) => normalizePath(path.replace(/^\/dav\/?/, "/"));

const propResponse = ({ href, item }) => {
  const collection = item.is_dir ? "<D:resourcetype><D:collection/></D:resourcetype>" : "<D:resourcetype/>";
  const length = item.is_dir ? "" : `<D:getcontentlength>${Number(item.size || 0)}</D:getcontentlength>`;
  return [
    "<D:response>",
    `<D:href>${escapeXml(href)}</D:href>`,
    "<D:propstat><D:prop>",
    `<D:displayname>${escapeXml(item.name || "")}</D:displayname>`,
    collection,
    length,
    `<D:getlastmodified>${escapeXml(new Date(item.modified || Date.now()).toUTCString())}</D:getlastmodified>`,
    "</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>",
    "</D:response>",
  ].join("");
};

export const createWebDavServer = ({
  driverRuntime,
  getState,
  isWorkspacePath,
  now = () => new Date().toISOString(),
  readFileResponse,
  requestPath,
  toObjResp,
  workspaceGet,
  workspaceList,
}) => {
  const mountChildEntries = (dirPath) => {
    const state = getState();
    if (!driverRuntime) return [];
    const normalized = normalizePath(dirPath);
    if (normalized === "/") return driverRuntime.mountEntries(state.storages, now);
    const prefix = `${normalized}/`;
    const seen = new Set();
    return (state.storages || [])
      .filter((storage) => !storage.disabled && driverRuntime.canHandle(storage))
      .map((storage) => normalizePath(storage.mount_path || "/"))
      .filter((mountPath) => mountPath.startsWith(prefix))
      .map((mountPath) => mountPath.slice(prefix.length).split("/").filter(Boolean)[0])
      .filter((name) => {
        if (!name || seen.has(name)) return false;
        seen.add(name);
        return true;
      })
      .map((name) => ({
        name,
        path: normalizePath(`${normalized}/${name}`),
        is_dir: true,
        size: 0,
        modified: now(),
        created: now(),
      }));
  };

  const listVirtual = (path) => {
    const state = getState();
    const entry = state.entries[path];
    const items = entry?.is_dir
      ? entry.children.map((childPath) => state.entries[childPath]).filter(Boolean)
      : [];
    const mountChildren = mountChildEntries(path);
    if (!entry && !mountChildren.length) return null;
    const merged = [...items];
    for (const child of mountChildren) {
      if (!merged.some((item) => item.name === child.name)) merged.unshift(child);
    }
    if (path === "/" && !merged.some((item) => item.name === "@workspace")) {
      merged.unshift({
        name: "@workspace",
        is_dir: true,
        size: 0,
        modified: now(),
        created: now(),
      });
    }
    return { entry: entry || { name: basename(path), is_dir: true, size: 0, modified: now() }, items: merged };
  };

  const getVirtual = (path) => {
    const state = getState();
    if (path === "/") {
      return { name: "", is_dir: true, size: 0, modified: now() };
    }
    if (state.entries[path]) return state.entries[path];
    if (mountChildEntries(path).length) {
      return { name: basename(path), is_dir: true, size: 0, modified: now() };
    }
    return null;
  };

  const propfind = async (request, path) => {
    const fsPath = webdavPath(path);
    const state = getState();
    let current;
    let children = [];
    const depth = String(request.headers?.depth || request.headers?.Depth || "1");
    if (isWorkspacePath(fsPath)) {
      const got = await workspaceGet(fsPath);
      if (got.error) return textResponse("", got.error.code || 404);
      current = got.data;
      if (current.is_dir && depth !== "0") {
        const listed = await workspaceList(fsPath, { page: 1, per_page: 100000 });
        if (!listed.error) children = listed.data.content || [];
      }
    } else {
      const mount = driverRuntime?.resolve(state.storages, fsPath);
      if (mount) {
        try {
          current = mount.driver.get
            ? await mount.driver.get(mount.storage, mount.relPath, { skipLink: true })
            : null;
        } catch (_) {
          current = null;
        }
        if (!current && mount.relPath === "/") {
          current = { name: basename(fsPath), is_dir: true, size: 0, modified: now() };
        }
        if (current?.is_dir && depth !== "0" && mount.driver.list) {
          const listed = await mount.driver.list(mount.storage, mount.relPath, { page: 1, per_page: 100000 });
          children = listed?.content || [];
        }
      } else {
        current = getVirtual(fsPath);
        const listed = listVirtual(fsPath);
        if (listed) children = listed.items.map(toObjResp);
      }
    }
    if (!current) return textResponse("", 404);

    const hrefBase = "/dav" + (fsPath === "/" ? "/" : fsPath);
    const responses = [propResponse({ href: hrefBase, item: current })];
    if (current.is_dir && depth !== "0") {
      for (const child of children) {
        responses.push(propResponse({
          href: normalizePath(hrefBase + "/" + child.name) + (child.is_dir ? "/" : ""),
          item: child,
        }));
      }
    }
    return textResponse(`<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">${responses.join("")}</D:multistatus>`, 207, "application/xml; charset=utf-8");
  };

  return async (request) => {
    const requestMeta = request.request || request.Request || {};
    const method = String(requestMeta.method || requestMeta.Method || "GET").toUpperCase();
    const path = requestPath(request);
    if (method === "OPTIONS") {
      return {
        ...textResponse("", 204),
        headers: {
          Allow: ["OPTIONS, GET, HEAD, PROPFIND"],
          DAV: ["1"],
        },
      };
    }
    if (method === "PROPFIND") return propfind(requestMeta, path);
    if (method === "GET" || method === "HEAD") return readFileResponse(webdavPath(path), request);
    return textResponse("read-only mode: WebDAV write operations are disabled", 405);
  };
};
