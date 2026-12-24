import { normalizePath } from "../internal/model/path.js";
import {
  hmacSha256,
  sha256Hex,
} from "../internal/driver/aws4.js";
import { textResponse } from "./common/response.js";

const DEFAULT_BUCKET = "siyuan-cloud";
const DEFAULT_REGION = "us-east-1";

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const encodeRfc3986 = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const escapeXml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const xmlResponse = (xml, statusCode = 200) => textResponse(xml, statusCode, "application/xml; charset=utf-8");

const s3PathParts = (path) => {
  const clean = path.replace(/^\/s3\/?/, "").replace(/^\/+/, "");
  const [bucket, ...objectParts] = clean.split("/").filter(Boolean);
  return {
    bucket: bucket || "",
    object: objectParts.join("/"),
  };
};

const requestBodyText = async (requestMeta) => {
  const body = requestMeta.body || requestMeta.Body || {};
  if (body.data !== undefined && body.data !== null) {
    if (typeof body.data === "string") return body.data;
    if (typeof body.data.text === "function") return body.data.text();
    if (body.data instanceof ArrayBuffer) return String.fromCharCode(...new Uint8Array(body.data));
    if (typeof body.data === "object") return JSON.stringify(body.data);
  }
  if (body.string && Array.isArray(body.string.values)) return body.string.values.join("");
  return "";
};

const headerValue = (requestMeta, name) => {
  const headers = requestMeta.headers || requestMeta.Headers || {};
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() !== lower) continue;
    if (Array.isArray(value)) return value[0] || "";
    return String(value || "");
  }
  return "";
};

const objectPath = (bucket, object) => normalizePath(`${normalizePath(bucket.path || "/")}/${String(object || "").replace(/^\/+/, "")}`);

const parseBuckets = (settings = {}) => {
  try {
    const buckets = JSON.parse(settings.s3_buckets || "[]");
    if (Array.isArray(buckets) && buckets.length) {
      return buckets
        .filter((item) => item && item.name)
        .map((item) => ({
          name: String(item.name),
          path: normalizePath(item.path || "/"),
        }));
    }
  } catch (_) {
    // Keep the compatibility default if the setting is malformed.
  }
  return [{ name: DEFAULT_BUCKET, path: "/" }];
};

const s3Credential = (settings = {}) => {
  const accessKeyId = String(settings.s3_access_key_id || "");
  const secretAccessKey = String(settings.s3_secret_access_key || "");
  if (!accessKeyId && !secretAccessKey) return null;
  return { accessKeyId, secretAccessKey };
};

const parseAuthParams = (authorization) => {
  const match = String(authorization || "").match(/^AWS4-HMAC-SHA256\s+(.+)$/);
  if (!match) return null;
  const result = {};
  for (const part of match[1].split(",")) {
    const [key, ...rest] = part.trim().split("=");
    if (key) result[key] = rest.join("=");
  }
  return result.Credential && result.SignedHeaders && result.Signature ? result : null;
};

const canonicalQuery = (params, skipSignature = false) => [...params.entries()]
  .filter(([key]) => !(skipSignature && key === "X-Amz-Signature"))
  .sort(([a, av], [b, bv]) => a === b ? av.localeCompare(bv) : a.localeCompare(b))
  .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
  .join("&");

const signedHeaderValue = (requestMeta, name) => {
  if (name === "host") return headerValue(requestMeta, "Host") || "localhost";
  return headerValue(requestMeta, name);
};

const signingKey = (secretAccessKey, date, region, service) => {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, date);
  const kRegion = hmacSha256(kDate, region || DEFAULT_REGION);
  const kService = hmacSha256(kRegion, service || "s3");
  return hmacSha256(kService, "aws4_request");
};

const expectedSignature = ({ bodyText, credential, dateTime, method, params, path, payloadHash, requestMeta, secretAccessKey, signedHeaders, skipQuerySignature = false }) => {
  const headers = signedHeaders.split(";").filter(Boolean).map((item) => item.toLowerCase()).sort();
  const canonicalHeaders = headers.map((name) => `${name}:${String(signedHeaderValue(requestMeta, name) || "").trim()}\n`).join("");
  const canonicalRequest = [
    method,
    path || "/",
    canonicalQuery(params, skipQuerySignature),
    canonicalHeaders,
    headers.join(";"),
    payloadHash || sha256Hex(bodyText || ""),
  ].join("\n");
  const [, date, region, service, terminal] = credential.split("/");
  if (!date || terminal !== "aws4_request") return "";
  const scope = `${date}/${region || DEFAULT_REGION}/${service || "s3"}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    dateTime,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  return hex(hmacSha256(signingKey(secretAccessKey, date, region, service), stringToSign));
};

const listBucketsXml = (buckets) => xmlResponse([
  `<?xml version="1.0" encoding="UTF-8"?>`,
  `<ListAllMyBucketsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">`,
  `<Owner><ID>siyuan-cloud</ID><DisplayName>Siyuan Cloud</DisplayName></Owner>`,
  `<Buckets>`,
  ...buckets.map((bucket) => `<Bucket><Name>${escapeXml(bucket.name)}</Name><CreationDate>${new Date().toISOString()}</CreationDate></Bucket>`),
  `</Buckets>`,
  `</ListAllMyBucketsResult>`,
].join(""));

const errorXml = (code, message, statusCode) => xmlResponse([
  `<?xml version="1.0" encoding="UTF-8"?>`,
  `<Error><Code>${escapeXml(code)}</Code><Message>${escapeXml(message)}</Message></Error>`,
].join(""), statusCode);

export const createS3Server = ({
  driverRuntime,
  getState,
  readFileResponse,
  requestPath,
}) => {
  const authHeader = (requestMeta) => headerValue(requestMeta, "Authorization");

  const verifyS3Auth = async (requestMeta, method, path, params) => {
    const credential = s3Credential(getState().settings || {});
    if (!credential) return null;
    const bodyText = await requestBodyText(requestMeta);
    const queryCredential = params.get("X-Amz-Credential");
    if (params.get("X-Amz-Algorithm") === "AWS4-HMAC-SHA256" && queryCredential) {
      const accessKeyId = queryCredential.split("/")[0] || "";
      if (accessKeyId !== credential.accessKeyId) return errorXml("InvalidAccessKeyId", "invalid access key id", 403);
      const signature = expectedSignature({
        bodyText,
        credential: queryCredential,
        dateTime: params.get("X-Amz-Date") || "",
        method,
        params,
        path,
        payloadHash: params.get("X-Amz-Content-Sha256") || "UNSIGNED-PAYLOAD",
        requestMeta,
        secretAccessKey: credential.secretAccessKey,
        signedHeaders: params.get("X-Amz-SignedHeaders") || "host",
        skipQuerySignature: true,
      });
      return signature && signature === params.get("X-Amz-Signature")
        ? null
        : errorXml("SignatureDoesNotMatch", "signature does not match", 403);
    }
    const auth = parseAuthParams(authHeader(requestMeta));
    if (!auth) return errorXml("AccessDenied", "access denied", 403);
    const accessKeyId = auth.Credential.split("/")[0] || "";
    if (accessKeyId !== credential.accessKeyId) return errorXml("InvalidAccessKeyId", "invalid access key id", 403);
    const payloadHeader = headerValue(requestMeta, "x-amz-content-sha256");
    const signature = expectedSignature({
      bodyText,
      credential: auth.Credential,
      dateTime: headerValue(requestMeta, "x-amz-date"),
      method,
      params,
      path,
      payloadHash: payloadHeader === "UNSIGNED-PAYLOAD" ? "UNSIGNED-PAYLOAD" : (payloadHeader || sha256Hex(bodyText || "")),
      requestMeta,
      secretAccessKey: credential.secretAccessKey,
      signedHeaders: auth.SignedHeaders,
    });
    return signature && signature === auth.Signature
      ? null
      : errorXml("SignatureDoesNotMatch", "signature does not match", 403);
  };

  const listBucketXml = async (bucket, options) => {
    const state = getState();
    const normalizedPrefix = String(options.prefix || "").replace(/^\/+/, "");
    const delimiter = options.delimiter || "";
    const maxKeys = Math.max(1, Number(options.maxKeys || 1000));
    const allObjects = Object.values(state.entries)
      .filter((entry) => entry.path !== "/" && !entry.is_dir)
      .filter((entry) => bucket.path === "/" || entry.path === bucket.path || entry.path.startsWith(`${bucket.path}/`))
      .map((entry) => ({
        key: bucket.path === "/" ? entry.path.replace(/^\//, "") : entry.path.slice(bucket.path.length).replace(/^\/+/, ""),
        entry,
      }))
      .filter((item) => !normalizedPrefix || item.key.startsWith(normalizedPrefix));
    const commonPrefixes = new Set();
    const contents = [];
    if (driverRuntime) {
      const prefixDir = normalizedPrefix.includes("/")
        ? normalizedPrefix.slice(0, normalizedPrefix.lastIndexOf("/") + 1)
        : "";
      const targetDir = objectPath(bucket, prefixDir);
      const mount = driverRuntime.resolve(state.storages, targetDir);
      if (mount?.driver?.list) {
        try {
          const listed = await mount.driver.list(mount.storage, mount.relPath, { page: 1, per_page: maxKeys });
          for (const item of listed?.content || []) {
            const fullPath = normalizePath(`${targetDir}/${item.name}`);
            const key = bucket.path === "/" ? fullPath.replace(/^\//, "") : fullPath.slice(bucket.path.length).replace(/^\/+/, "");
            if (normalizedPrefix && !key.startsWith(normalizedPrefix)) continue;
            if (item.is_dir) {
              if (delimiter) commonPrefixes.add(`${key}${delimiter}`);
            } else if (!allObjects.some((existing) => existing.key === key)) {
              allObjects.push({ key, entry: item });
            }
          }
        } catch (_) {
          // Keep virtual listing if mounted driver list fails.
        }
      } else if (bucket.path === "/" && !prefixDir && delimiter) {
        for (const entry of driverRuntime.mountEntries(state.storages, () => new Date().toISOString())) {
          const key = `${entry.name}${delimiter}`;
          if (!normalizedPrefix || key.startsWith(normalizedPrefix)) commonPrefixes.add(key);
        }
      }
    }
    allObjects.sort((a, b) => a.key.localeCompare(b.key));
    for (const item of allObjects) {
      const rest = item.key.slice(normalizedPrefix.length);
      if (delimiter && rest.includes(delimiter)) {
        commonPrefixes.add(normalizedPrefix + rest.slice(0, rest.indexOf(delimiter) + delimiter.length));
        continue;
      }
      contents.push(item);
    }
    const contentXml = contents
      .slice(0, maxKeys)
      .map(({ key, entry }) => [
        `<Contents>`,
        `<Key>${escapeXml(key)}</Key>`,
        `<LastModified>${escapeXml(entry.modified || new Date().toISOString())}</LastModified>`,
        `<ETag>"${escapeXml(String(entry.size || 0))}"</ETag>`,
        `<Size>${Number(entry.size || 0)}</Size>`,
        `<StorageClass>STANDARD</StorageClass>`,
        `</Contents>`,
      ].join(""))
      .join("");
    const prefixXml = [...commonPrefixes]
      .sort((a, b) => a.localeCompare(b))
      .slice(0, maxKeys)
      .map((prefix) => `<CommonPrefixes><Prefix>${escapeXml(prefix)}</Prefix></CommonPrefixes>`)
      .join("");
    return xmlResponse([
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">`,
      `<Name>${escapeXml(bucket.name)}</Name>`,
      `<Prefix>${escapeXml(normalizedPrefix)}</Prefix>`,
      `<Delimiter>${escapeXml(delimiter)}</Delimiter>`,
      `<Marker></Marker><MaxKeys>${maxKeys}</MaxKeys><IsTruncated>false</IsTruncated>`,
      contentXml,
      prefixXml,
      `</ListBucketResult>`,
    ].join(""));
  };

  const objectResponse = (entry, headOnly = false) => {
    const response = textResponse(headOnly ? "" : entry.content || "", 200, entry.mime || "application/octet-stream");
    response.headers["Content-Length"] = [String(entry.size || 0)];
    response.headers.ETag = [`"${entry.size || 0}"`];
    response.headers["Last-Modified"] = [new Date(entry.modified || Date.now()).toUTCString()];
    return response;
  };

  return async (request) => {
    const requestMeta = request.request || request.Request || {};
    const method = String(requestMeta.method || requestMeta.Method || "GET").toUpperCase();
    const path = requestPath(request);
    const { bucket, object } = s3PathParts(path);
    const requestUrl = request.url || request.URL || {};
    const query = requestUrl.query || requestUrl.Query || "";
    const params = new URLSearchParams(query);
    const authError = await verifyS3Auth(requestMeta, method, path, params);
    if (authError) return authError;

    if (method === "OPTIONS") {
      const response = textResponse("", 204);
      response.headers.Allow = ["OPTIONS, GET, HEAD"];
      return response;
    }

    if (method !== "GET" && method !== "HEAD") {
      return errorXml("MethodNotAllowed", "read-only mode: S3 write operations are disabled", 405);
    }

    const buckets = parseBuckets(getState().settings || {});
    if (!bucket) return listBucketsXml(buckets);
    const bucketInfo = buckets.find((item) => item.name === bucket);
    if (!bucketInfo) return errorXml("NoSuchBucket", "bucket does not exist", 404);

    if (!object) {
      return await listBucketXml(bucketInfo, {
        delimiter: params.get("delimiter") || "",
        maxKeys: params.get("max-keys") || params.get("maxKeys") || 1000,
        prefix: params.get("prefix") || "",
      });
    }

    const fsPath = objectPath(bucketInfo, object);
    const state = getState();
    const entry = state.entries[fsPath];
    if (!entry || entry.is_dir) {
      const mount = driverRuntime?.resolve(state.storages, fsPath);
      if (mount) {
        if (method === "HEAD" && mount.driver?.get) {
          try {
            const obj = await mount.driver.get(mount.storage, mount.relPath, { skipLink: true });
            if (!obj || obj.is_dir) return errorXml("NoSuchKey", "object does not exist", 404);
            return objectResponse(obj, true);
          } catch (_) {
            return errorXml("NoSuchKey", "object does not exist", 404);
          }
        }
        if (readFileResponse) {
          const response = await readFileResponse(fsPath, request);
          if (response?.statusCode === 404) return errorXml("NoSuchKey", "object does not exist", 404);
          return response;
        }
      }
      return errorXml("NoSuchKey", "object does not exist", 404);
    }
    return objectResponse(entry, method === "HEAD");
  };
};
