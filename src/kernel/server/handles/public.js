import { OPENLIST_VERSION } from "../../internal/conf/const.js";
import { driverNames } from "../../internal/driver/info.js";
import { acceptedArchiveExtensions } from "../../internal/fs/archive.js";
import { SETTING_FLAG } from "../../internal/model/setting.js";
import { jsonResponse, success } from "../common/response.js";

const STATUS = {
  DONE: "done",
  PARTIAL: "partial",
  PLACEHOLDER: "placeholder",
  UNSUPPORTED: "unsupported",
};

export const CAPABILITY_ITEMS = [
  { key: "openlist.http-api", status: STATUS.DONE, area: "base", summary: "OpenList-style read-only route table and response envelope." },
  { key: "openlist.fs", status: STATUS.DONE, area: "fs", summary: "Read-only list/get/dirs/link/search/other routes are wired for virtual FS, workspace, and runtime mounts." },
  { key: "openlist.admin", status: STATUS.DONE, area: "admin", summary: "Settings, storages, config import/export, and driver metadata routes are available." },
  { key: "openlist.public", status: STATUS.DONE, area: "public", summary: "Public discovery routes expose routes, settings, archive extensions, and capability metadata." },
  { key: "openlist.webdav", status: STATUS.DONE, area: "protocol", summary: "Read-only WebDAV surface (OPTIONS/PROPFIND/GET/HEAD) covering virtual FS, workspace, and mounted drives." },
  { key: "openlist.s3", status: STATUS.DONE, area: "protocol", summary: "Read-only S3 surface (OPTIONS/GET/HEAD) with SigV4 checks covering virtual FS and mounted drives." },
  { key: "openlist.search.local-index", status: STATUS.PARTIAL, area: "search", summary: "Local persisted search_nodes index, OpenList-style build/update/stop/clear/progress routes, and search route are available.", next: "Keep full OpenList search backend matrix as a later migration." },
  { key: "openlist.fs.archive.zip-list", status: STATUS.DONE, area: "archive", summary: "ZIP meta/list supports virtual files and mounted range readers." },
  { key: "openlist.fs.archive.zip-extract-stored", status: STATUS.DONE, area: "archive", summary: "ZIP stored entries can be extracted for preview." },
  { key: "openlist.fs.archive.zip-extract-deflate", status: STATUS.DONE, area: "archive", summary: "ZIP deflate entries can be extracted for preview." },
  { key: "openlist.fs.archive.zip-encrypted-detect", status: STATUS.DONE, area: "archive", summary: "Encrypted ZIP entries are detected and fail with an explicit 501 boundary." },
  { key: "openlist.fs.archive.zip-decrypt", status: STATUS.UNSUPPORTED, area: "archive", summary: "Encrypted ZIP decryption is not implemented." },
  { key: "openlist.fs.archive.tar-list", status: STATUS.DONE, area: "archive", summary: "tar meta/list is available." },
  { key: "openlist.fs.archive.tar-extract", status: STATUS.DONE, area: "archive", summary: "tar entry extract is available." },
  { key: "openlist.fs.archive.tgz-list", status: STATUS.DONE, area: "archive", summary: "tgz/tar.gz meta/list is available." },
  { key: "openlist.fs.archive.tgz-extract", status: STATUS.DONE, area: "archive", summary: "tgz/tar.gz entry extract is available." },
  { key: "openlist.fs.archive.driver-paths", status: STATUS.DONE, area: "archive", summary: "/ae, /ad, and /ap archive path extraction routes are available." },
  { key: "openlist.fs.archive.entry-range", status: STATUS.PLACEHOLDER, area: "archive", summary: "Archive entry extraction is not a seekable media Range proxy yet.", next: "Implement archive entry Range responses before treating archive videos like normal /p playback." },
];

const CAPABILITIES = CAPABILITY_ITEMS
  .filter((item) => item.status !== STATUS.UNSUPPORTED)
  .map((item) => item.key);

const METHOD_NAMES = [
  "list",
  "get",
  "link",
  "read",
  "other",
  "details",
];

const methodRow = (methods, note = "") => ({
  methods: Object.fromEntries(METHOD_NAMES.map((name) => [name, methods[name] || STATUS.UNSUPPORTED])),
  note,
});

const baseRead = {
  list: STATUS.DONE,
  get: STATUS.DONE,
  link: STATUS.DONE,
  read: STATUS.DONE,
};

const DRIVER_CAPABILITIES = {
  SiYuanWorkspace: methodRow({ ...baseRead }, "Read-only SiYuan workspace adapter."),
  Local: methodRow({ list: STATUS.DONE, get: STATUS.DONE, read: STATUS.DONE }, "Desktop frontend Electron read-only runtime; kernel HTTP does not proxy local disks."),
  WebDav: methodRow({ ...baseRead }, "Read-only WebDAV driver."),
  OpenList: methodRow({ ...baseRead, other: STATUS.DONE }, "Upstream OpenList/AList read-only proxy driver."),
  AListV3: methodRow({ ...baseRead, other: STATUS.DONE }, "Upstream OpenList/AList read-only proxy driver."),
  "AList V3": methodRow({ ...baseRead, other: STATUS.DONE }, "Alias for AListV3."),
  S3: methodRow({ ...baseRead }, "Read-only S3/Doge driver."),
  Doge: methodRow({ ...baseRead }, "S3-compatible Doge read-only driver."),
  "115 Cloud": methodRow({ ...baseRead, details: STATUS.DONE }, "115 Cloud read-only list/get/link/details driver."),
  "115 Open": methodRow({ ...baseRead, details: STATUS.DONE }, "115 Open read-only list/get/link/details driver."),
  "115 Share": methodRow({ ...baseRead }, "115 Share read-only driver."),
  "123Pan": methodRow({ ...baseRead }, "123Pan read-only driver."),
  "189Cloud": methodRow({ ...baseRead }, "189Cloud read-only driver."),
  "189CloudPC": methodRow({ ...baseRead }, "189CloudPC read-only driver with QR login and family-cloud support."),
  "189CloudTV": methodRow({ ...baseRead }, "189CloudTV read-only driver with QR login and family-cloud support."),
  AliyundriveOpen: methodRow({ ...baseRead, other: STATUS.DONE }, "AliyundriveOpen read-only driver with video_preview other()."),
  BaiduNetdisk: methodRow({ ...baseRead }, "BaiduNetdisk read-only driver."),
  "GitHub Releases": methodRow({ ...baseRead }, "GitHub Releases read-only release asset driver."),
  Onedrive: methodRow({ ...baseRead, details: STATUS.DONE }, "OneDrive read-only driver."),
  OneDrive: methodRow({ ...baseRead, details: STATUS.DONE }, "Alias for Onedrive."),
  Quark: methodRow({ ...baseRead, details: STATUS.DONE }, "Quark read-only driver."),
  UC: methodRow({ ...baseRead, details: STATUS.DONE }, "UC read-only driver."),
  QuarkOpen: methodRow({ ...baseRead }, "QuarkOpen read-only driver."),
  QuarkTV: methodRow({ ...baseRead }, "QuarkTV read-only driver."),
  UCTV: methodRow({ ...baseRead }, "UCTV read-only driver."),
  WPS: methodRow({ ...baseRead, details: STATUS.DONE }, "WPS read-only driver."),
};

export const capabilityMatrix = () => CAPABILITY_ITEMS.map((item) => ({ ...item }));

export const capabilitySummary = () => CAPABILITY_ITEMS.reduce((acc, item) => {
  acc[item.status] = (acc[item.status] || 0) + 1;
  return acc;
}, {});

export const driverCapabilityMatrix = () => Object.fromEntries(driverNames().map((name) => {
  const row = DRIVER_CAPABILITIES[name] || methodRow({}, "Driver is exposed without a completed method matrix.");
  return [name, { ...row, methods: { ...row.methods } }];
}));

const ENDPOINTS = {
  api: "/plugin/private/siyuan-cloud/api",
  download: "/plugin/private/siyuan-cloud/d/{path}",
  proxy: "/plugin/private/siyuan-cloud/p/{path}",
  webdav: "/plugin/private/siyuan-cloud/dav",
  s3: "/plugin/private/siyuan-cloud/s3",
  archive_extract: "/plugin/private/siyuan-cloud/ae/{archive_path}?inner={entry_path}",
};

export const createPublicHandlers = ({
  getState,
  handlersRef,
  settingItem,
}) => {
  const publicSettings = () => {
    const result = {};
    for (const [key, value] of Object.entries(getState().settings)) {
      const item = settingItem(key, value, 0);
      if (item.flag !== SETTING_FLAG.PRIVATE) result[key] = item.value;
    }
    result.version = OPENLIST_VERSION;
    return result;
  };

  const routeEntries = () => Object.keys(handlersRef ? handlersRef() : {})
    .sort()
    .map((route) => {
      const [method, ...pathParts] = route.split(" ");
      return { method, path: pathParts.join(" ") };
    });

  const apiIndex = () => ({
    name: "Siyuan Cloud",
    upstream: "OpenList",
    mode: "read-only",
    version: OPENLIST_VERSION,
    base_url: "/plugin/private/siyuan-cloud",
    api_base: "/plugin/private/siyuan-cloud/api",
    envelope: { code: 200, message: "success", data: null },
    endpoints: ENDPOINTS,
    capabilities: CAPABILITIES,
    capability_summary: capabilitySummary(),
    capability_matrix: capabilityMatrix(),
    driver_capabilities: driverCapabilityMatrix(),
    routes: routeEntries(),
  });

  return {
    "ANY /api/public/api": async () => jsonResponse(success(apiIndex())),
    "ANY /api/public/routes": async () => jsonResponse(success(apiIndex())),
    "ANY /api/public/settings": async () => jsonResponse(success(publicSettings())),
    "ANY /api/public/archive_extensions": async () => jsonResponse(success(acceptedArchiveExtensions())),
  };
};
