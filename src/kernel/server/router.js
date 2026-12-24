import { OPENLIST_VERSION } from "../internal/conf/const.js";
import { normalizePath } from "../internal/model/path.js";
import {
  failure,
  jsonResponse,
  success,
  textResponse,
} from "./common/response.js";

const privateBase = "/plugin/private/siyuan-cloud";

export const createRouter = ({
  archiveDownloadResponse,
  getState,
  handleWebDav,
  handleS3,
  handlers,
  isWorkspacePath,
  pick,
  queryValue,
  readFileResponse: externalReadFileResponse,
  requestPath,
  warn,
  workspaceReadText,
}) => {
  const fallbackReadFileResponse = async (filePath) => {
    const state = getState();
    if (isWorkspacePath(filePath)) {
      const file = await workspaceReadText(filePath);
      if (!file.ok) return textResponse(file.text || "not found", file.status || 404);
      return textResponse(file.text, 200, file.contentType);
    }
    const entry = state.entries[filePath];
    if (!entry || entry.is_dir) return textResponse("not found", 404);
    return textResponse(entry.content || "", 200, entry.mime || "application/octet-stream");
  };
  const readFileResponse = externalReadFileResponse || fallbackReadFileResponse;

  const dispatch = async (request) => {
    const requestMeta = pick(request, "request", "Request");
    const method = String(pick(requestMeta, "method", "Method") || "GET").toUpperCase();
    const path = requestPath(request);
    const key = method + " " + path;
    const anyKey = "ANY " + path;
    const handler = handlers[key] || handlers[anyKey];
    if (handler) return handler(request);
    if (path === "/" || path === "/@manage") {
      return jsonResponse(success({
        name: "Siyuan Cloud",
        version: OPENLIST_VERSION,
        mode: "read-only",
        message: "OpenList read-only compatibility layer is running.",
        private_base: privateBase,
        routes: Object.keys(handlers).sort(),
      }));
    }
    if (path === "/dav" || path.startsWith("/dav/")) {
      return handleWebDav(request);
    }
    if (path === "/s3" || path.startsWith("/s3/")) {
      return handleS3(request);
    }
    if (path.startsWith("/d/") || path.startsWith("/p/")) {
      return readFileResponse(normalizePath(path.replace(/^\/[dp]/, "")), request, { directDownload: path.startsWith("/d/") });
    }
    if ((path.startsWith("/ae/") || path.startsWith("/ad/") || path.startsWith("/ap/")) && archiveDownloadResponse) {
      const archivePath = normalizePath(path.replace(/^\/a[edp]/, ""));
      return archiveDownloadResponse({
        archivePath,
        download: queryValue(request, "download") === "1",
        innerPath: queryValue(request, "inner"),
        pass: queryValue(request, "pass"),
      });
    }
    return jsonResponse(failure("route not implemented: " + key, 404), 404);
  };

  return async (request) => {
    try {
      return await dispatch(request);
    } catch (error) {
      await warn("request failed", String(error && error.stack || error));
      return jsonResponse(failure(String(error && error.message || error), 500), 500);
    }
  };
};
