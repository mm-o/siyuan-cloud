import assert from "node:assert/strict";
import { putSiyuanFile, setSiyuanAppId } from "../src/utils/request.ts";
import {
  formatExternalOpenUrl,
  isSafeExternalTemplate,
  launchExternalOpen,
  matchExternalOpenRules,
  parseExternalOpenRules,
  serializeExternalOpenRules,
} from "../src/utils/external_open.ts";
import { parseConfigBackup } from "../src/utils/config_backup.ts";
import {
  BUILTIN_PREVIEW_RENDERERS,
  DEFAULT_DISABLED_EXTENSION_RENDERERS,
  activeNativePreviewMode,
  fetchLatestPreviewModuleVersion,
  getPreviewModuleStatus,
  installPreviewModule,
  invalidatePreviewModuleCache,
  isPreviewRendererEnabled,
  nativePreviewModeForName,
  previewModuleAssetInstallPath,
  previewModulePublicUrl,
  resolveExtensionPreviewState,
  rewritePreviewModuleScript,
  togglePreviewRenderer,
  uninstallPreviewModule,
} from "../src/utils/preview_modules.ts";

// Mock localStorage for unified renderer enable/disable tests
const storageMap = new Map();
globalThis.localStorage = {
  getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: k => storageMap.delete(k),
  clear: () => storageMap.clear(),
};

// 1. Native zero-dependency preview routing (text, pdf, video, audio, archive)
assert.equal(nativePreviewModeForName("notes.md"), "text");
assert.equal(nativePreviewModeForName("config.json"), "text");
assert.equal(nativePreviewModeForName("book.pdf"), "pdf");
assert.equal(nativePreviewModeForName("clip.mp4"), "video");
assert.equal(nativePreviewModeForName("song.flac"), "audio");
assert.equal(nativePreviewModeForName("pack.zip"), "archive");
assert.equal(nativePreviewModeForName("backup.tar.gz"), "archive");
assert.equal(nativePreviewModeForName("demo.docx"), null);
assert.equal(nativePreviewModeForName("photo.png"), null);

// 1b. Built-in & extension renderer unified enable/disable routing
assert.equal(BUILTIN_PREVIEW_RENDERERS.length, 5);
assert.equal(activeNativePreviewMode("book.pdf"), "pdf");
assert.equal(togglePreviewRenderer("builtin", "pdf"), false);
assert.equal(activeNativePreviewMode("book.pdf"), null);
assert.equal(togglePreviewRenderer("builtin", "pdf"), true);
assert.equal(activeNativePreviewMode("book.pdf"), "pdf");

const fakeInstalledStatus = {
  key: "file-viewer",
  name: "Flyfish File Viewer",
  packageName: "@file-viewer/web",
  installed: true,
  installing: false,
  version: "3.4.3",
  source: "jsDelivr / npm",
  renderers: [
    { id: "file-viewer-renderer-word", exts: ["docx"] },
    { id: "file-viewer-renderer-pdf", exts: ["pdf"] },
    { id: "file-viewer-renderer-epub", exts: ["epub"] },
    { id: "file-viewer-renderer-media", exts: ["mp4"] },
    { id: "file-viewer-renderer-image", exts: ["png"] },
    { id: "file-viewer-renderer-text", exts: ["md"] },
  ],
  exts: ["docx", "pdf", "epub", "mp4", "png", "md"],
};
assert.equal(resolveExtensionPreviewState("demo.docx", { ...fakeInstalledStatus, installed: false }), "not-installed");
assert.equal(resolveExtensionPreviewState("demo.docx", fakeInstalledStatus), "ready");
// SiYue / SiBo / SiYuan overlapping renderers are disabled by default in extension engine
for (const id of DEFAULT_DISABLED_EXTENSION_RENDERERS) {
  assert.equal(isPreviewRendererEnabled("file-viewer", id), false);
}
assert.equal(resolveExtensionPreviewState("book.epub", fakeInstalledStatus), "disabled");
assert.equal(resolveExtensionPreviewState("book.pdf", fakeInstalledStatus), "disabled");
assert.equal(resolveExtensionPreviewState("clip.mp4", fakeInstalledStatus), "disabled");
assert.equal(resolveExtensionPreviewState("photo.png", fakeInstalledStatus), "disabled");
assert.equal(resolveExtensionPreviewState("notes.md", fakeInstalledStatus), "disabled");
// User can still explicitly enable an extension renderer or disable an active one
assert.equal(togglePreviewRenderer("file-viewer", "file-viewer-renderer-epub"), true);
assert.equal(resolveExtensionPreviewState("book.epub", fakeInstalledStatus), "ready");
assert.equal(togglePreviewRenderer("file-viewer", "file-viewer-renderer-epub"), false);
assert.equal(resolveExtensionPreviewState("book.epub", fakeInstalledStatus), "disabled");
assert.equal(togglePreviewRenderer("file-viewer", "file-viewer-renderer-word"), false);
assert.equal(resolveExtensionPreviewState("demo.docx", fakeInstalledStatus), "disabled");
assert.equal(togglePreviewRenderer("file-viewer", "file-viewer-renderer-word"), true);
assert.equal(resolveExtensionPreviewState("demo.docx", fakeInstalledStatus), "ready");

assert.equal(previewModuleAssetInstallPath("file-viewer.js"), "/data/public/preview-modules/file-viewer.js");
assert.equal(previewModulePublicUrl(), "/public/preview-modules/file-viewer.js");

// 2. Uninstalled state has zero fake extensions/renderers
const mockDisk = new Map();
globalThis.fetch = async (url, options = {}) => {
  if (url === "https://registry.npmjs.org/@file-viewer/web/latest") {
    return new Response(JSON.stringify({ version: "3.4.3" }), { status: 200 });
  }
  if (url === "https://cdn.jsdelivr.net/npm/@file-viewer/preset-all@3.4.3/+esm") {
    return new Response('import"/npm/@file-viewer/core@3.4.3/+esm";export const allRenderers={renderers:[]};', { status: 200 });
  }
  if (url === "https://cdn.jsdelivr.net/npm/@file-viewer/web@3.4.3/+esm") {
    return new Response('export function mountViewer(){}', { status: 200 });
  }
  if (url === "/api/file/putFile") {
    const form = options.body;
    const path = String(form.get("path"));
    const file = form.get("file");
    mockDisk.set(path, await file.text());
    return new Response(JSON.stringify({ code: 0 }), { status: 200 });
  }
  if (url === "/api/file/readDir") {
    const prefix = "/data/public/preview-modules/";
    const data = [...mockDisk.keys()]
      .filter(k => k.startsWith(prefix))
      .map(k => ({ name: k.slice(prefix.length) }));
    return new Response(JSON.stringify({ code: 0, data }), { status: 200 });
  }
  if (url === "/api/file/getFile") {
    const { path } = JSON.parse(options.body);
    if (!mockDisk.has(path)) return new Response("not found", { status: 404 });
    return new Response(mockDisk.get(path), { status: 200 });
  }
  if (url === "/api/file/removeFile") {
    const { path } = JSON.parse(options.body);
    mockDisk.delete(path);
    return new Response(JSON.stringify({ code: 0 }), { status: 200 });
  }
  throw new Error(`unexpected fetch ${url}`);
};

invalidatePreviewModuleCache();
const beforeInstall = await getPreviewModuleStatus(true);
assert.equal(beforeInstall.installed, false);
assert.equal(beforeInstall.version, "");
assert.deepEqual(beforeInstall.renderers, []);
assert.deepEqual(beforeInstall.exts, []);

// 3. Dynamic latest version resolution + install writes manifest.json
assert.equal(await fetchLatestPreviewModuleVersion(), "3.4.3");
const installed = await installPreviewModule();
assert.equal(installed.code, 200);
assert.equal(installed.data.installed, true);
assert.equal(installed.data.version, "3.4.3");
assert.match(installed.data.source, /@file-viewer\/web@3\.4\.3/);
assert.ok(mockDisk.get("/data/public/preview-modules/file-viewer-preset-all.bundle.js").includes("https://cdn.jsdelivr.net/npm/@file-viewer/core@3.4.3/+esm"));

// 4. Uninstall cleanly removes all files and resets status
const uninstalled = await uninstallPreviewModule();
assert.equal(uninstalled.code, 200);
const afterUninstall = await getPreviewModuleStatus(true);
assert.equal(afterUninstall.installed, false);
assert.equal(afterUninstall.version, "");
assert.deepEqual(afterUninstall.renderers, []);
assert.equal(mockDisk.size, 0);

// 5. Script import rewrite & putSiyuanFile
assert.equal(
  rewritePreviewModuleScript('import"/npm/x/+esm";import"/node/buffer.mjs"'),
  'import"https://cdn.jsdelivr.net/npm/x/+esm";import"https://esm.sh/node/buffer.mjs"',
);

setSiyuanAppId("app-123");
let putFileRequest;
globalThis.fetch = async (url, options) => {
  putFileRequest = { url, options };
  return new Response(JSON.stringify({ code: 0 }), { status: 200 });
};
const putFileResult = await putSiyuanFile("/data/example.json", new Blob(["{}"]), "example.json");
assert.equal(putFileRequest.options.body.get("app"), "app-123");
assert.equal(putFileResult.payload.code, 0);
setSiyuanAppId();
delete globalThis.fetch;

// 6. External open rules parsing, matching, and unsafe scheme blocking
{
  const raw = JSON.stringify({
    "mp4,mkv": {
      PotPlayer: "potplayer://$url",
      EvilJs: "javascript:alert(1)",
      EvilData: "data:text/html,<script>alert(1)</script>",
    },
    "*": { Browser: "$url" },
  });
  const rules = parseExternalOpenRules(raw);
  assert.equal(rules.length, 2);
  assert.equal(rules.some(r => r.name.startsWith("Evil")), false);
  assert.equal(isSafeExternalTemplate("iina://weblink?url=$e_url"), true);
  assert.equal(isSafeExternalTemplate("javascript:void(0)"), false);
  assert.equal(isSafeExternalTemplate("vbscript:msgbox(1)"), false);
  assert.equal(matchExternalOpenRules("movie.MKV", rules).length, 2);
  assert.equal(matchExternalOpenRules("notes.pdf", rules).length, 1);
  assert.equal(
    formatExternalOpenUrl("iina://weblink?url=$e_url&name=$e_name", "https://a.test/1 2.mp4", "1 2.mp4"),
    "iina://weblink?url=https%3A%2F%2Fa.test%2F1%202.mp4&name=1%202.mp4",
  );
  const roundtrip = parseExternalOpenRules(serializeExternalOpenRules(rules));
  assert.equal(roundtrip.length, 2);
  assert.throws(() => launchExternalOpen("javascript:alert(1)", "https://a.test/a.mp4", "a.mp4"));
  assert.throws(() => launchExternalOpen("$url", "javascript:alert(1)", "a.mp4"));
}

// 7. Config backup parsing & validation
{
  const preview = parseConfigBackup(JSON.stringify({
    source: "siyuan-cloud",
    exported_at: "2026-12-27T00:00:00Z",
    storages: [{ mount_path: "/quark", driver: "Quark", disabled: false }],
    settings: {
      external_previews: JSON.stringify({ mp4: { PotPlayer: "potplayer://$url", Bad: "javascript:1" } }),
    },
  }));
  assert.equal(preview.storages.length, 1);
  assert.equal(preview.storages[0].mount_path, "/quark");
  assert.equal(preview.externalRuleCount, 1);
  assert.equal(preview.settingCount, 1);
  assert.throws(() => parseConfigBackup("not-json"));
  assert.throws(() => parseConfigBackup("{}"));
}

console.log("preview modules smoke ok");
