import { putSiyuanFile, type OpenListResp } from './request.ts'

export type NativePreviewMode = 'text' | 'pdf' | 'video' | 'audio' | 'archive'
export type PreviewProviderKey = 'builtin' | 'file-viewer'

export interface PreviewRendererDef {
  id: string
  icon?: string
  labelKey?: string
  exts: string[]
}

export interface PreviewModuleManifest {
  key: string
  version: string
  installedAt: string
  source: string
  renderers?: Array<{ id: string, exts: string[] }>
  exts?: string[]
}

export interface PreviewModuleStatus {
  key: string
  name: string
  packageName: string
  installed: boolean
  installing: boolean
  version: string
  source: string
  renderers: Array<{ id: string, exts: string[] }>
  exts: string[]
}

const PREVIEW_MODULE_BASE = 'preview-modules'
const PREVIEW_MODULE_DIR = `/data/public/${PREVIEW_MODULE_BASE}`
const PREVIEW_MODULE_PUBLIC_BASE = `/public/${PREVIEW_MODULE_BASE}`
const RENDERER_STATE_KEY = 'siyuan-cloud-preview-disabled-renderers'
const MANIFEST_FILE = 'manifest.json'
const ENTRY_FILE = 'file-viewer.js'
const PRESET_BUNDLE_FILE = 'file-viewer-preset-all.bundle.js'
const WEB_BUNDLE_FILE = 'file-viewer-web.bundle.js'
const FALLBACK_VERSION = '3.4.3'

const MODULE_KEY = 'file-viewer'
const MODULE_NAME = 'Flyfish File Viewer'
const MODULE_PACKAGE = '@file-viewer/web'
const MODULE_ASSETS = [ENTRY_FILE, PRESET_BUNDLE_FILE, WEB_BUNDLE_FILE, MANIFEST_FILE]

// 思阅(pdf/epub)、思播(media)、思源(image/text) 已原生处理的格式，在下载的扩展引擎中默认停用
export const DEFAULT_DISABLED_EXTENSION_RENDERERS = new Set([
  'file-viewer-renderer-pdf',
  'file-viewer-renderer-epub',
  'file-viewer-renderer-media',
  'file-viewer-renderer-image',
  'file-viewer-renderer-text',
])

export const BUILTIN_PREVIEW_RENDERERS: PreviewRendererDef[] = [
  {
    id: 'text',
    icon: '#iconOpenListCode2',
    labelKey: 'previewBuiltinText',
    exts: 'txt log md markdown json jsonc json5 yaml yml xml toml ini conf config env csv tsv js mjs cjs ts tsx jsx html htm css scss less vue py java go rs rb php c cpp cc h hpp cs sql sh bash zsh ps1 bat cmd diff patch sy'.split(' '),
  },
  {
    id: 'pdf',
    icon: '#iconOpenListFileTextLine',
    labelKey: 'previewBuiltinPdf',
    exts: ['pdf'],
  },
  {
    id: 'video',
    icon: '#iconOpenListPlayLine',
    labelKey: 'previewBuiltinVideo',
    exts: 'mp4 webm m4v mov ogv m3u8'.split(' '),
  },
  {
    id: 'audio',
    icon: '#iconOpenListPlayLine',
    labelKey: 'previewBuiltinAudio',
    exts: 'mp3 wav ogg oga m4a aac flac opus weba'.split(' '),
  },
  {
    id: 'archive',
    icon: '#iconOpenListArchive',
    labelKey: 'previewBuiltinArchive',
    exts: ['zip', 'tar', 'tgz'],
  },
]

const BUILTIN_EXT_MAP = Object.fromEntries(
  BUILTIN_PREVIEW_RENDERERS.map(item => [item.id, new Set(item.exts)]),
) as Record<NativePreviewMode, Set<string>>

let cachedStatus: PreviewModuleStatus | null = null

export function invalidatePreviewModuleCache() {
  cachedStatus = null
}

function rendererKey(provider: PreviewProviderKey, rendererId: string) {
  return `${provider}:${rendererId}`
}

function readPreviewRendererOverrides(): Record<string, boolean> {
  if (typeof localStorage === 'undefined')
    return {}
  try {
    const raw = JSON.parse(localStorage.getItem(RENDERER_STATE_KEY) || '{}')
    if (Array.isArray(raw))
      return Object.fromEntries(raw.map(item => [String(item), false]))
    if (raw && typeof raw === 'object') {
      const result: Record<string, boolean> = {}
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'boolean')
          result[k] = v
      }
      return result
    }
    return {}
  } catch {
    return {}
  }
}

export function isPreviewRendererDefaultEnabled(provider: PreviewProviderKey, rendererId: string) {
  return provider === 'file-viewer' ? !DEFAULT_DISABLED_EXTENSION_RENDERERS.has(rendererId) : true
}

export function isPreviewRendererEnabled(provider: PreviewProviderKey, rendererId: string) {
  const overrides = readPreviewRendererOverrides()
  const key = rendererKey(provider, rendererId)
  if (Object.prototype.hasOwnProperty.call(overrides, key))
    return overrides[key]
  return isPreviewRendererDefaultEnabled(provider, rendererId)
}

export function setPreviewRendererEnabled(provider: PreviewProviderKey, rendererId: string, enabled: boolean) {
  if (typeof localStorage === 'undefined')
    return
  const overrides = readPreviewRendererOverrides()
  const key = rendererKey(provider, rendererId)
  if (enabled === isPreviewRendererDefaultEnabled(provider, rendererId))
    delete overrides[key]
  else
    overrides[key] = enabled
  localStorage.setItem(RENDERER_STATE_KEY, JSON.stringify(overrides))
}

export function togglePreviewRenderer(provider: PreviewProviderKey, rendererId: string) {
  const next = !isPreviewRendererEnabled(provider, rendererId)
  setPreviewRendererEnabled(provider, rendererId, next)
  return next
}

export function previewModuleExt(name: string) {
  const clean = String(name || '').split(/[?#]/, 1)[0].toLowerCase()
  if (clean.endsWith('.tar.gz'))
    return 'tgz'
  const base = clean.split('/').pop() || clean
  const dot = base.lastIndexOf('.')
  return dot >= 0 ? base.slice(dot + 1) : ''
}

export function nativePreviewModeForName(name: string, kind = ''): NativePreviewMode | null {
  const ext = previewModuleExt(name)
  if (BUILTIN_EXT_MAP.archive.has(ext))
    return 'archive'
  if (BUILTIN_EXT_MAP.pdf.has(ext))
    return 'pdf'
  if (kind === 'video' || BUILTIN_EXT_MAP.video.has(ext))
    return 'video'
  if (kind === 'audio' || BUILTIN_EXT_MAP.audio.has(ext))
    return 'audio'
  if (kind === 'text' || BUILTIN_EXT_MAP.text.has(ext))
    return 'text'
  return null
}

export function activeNativePreviewMode(name: string, kind = ''): NativePreviewMode | null {
  const mode = nativePreviewModeForName(name, kind)
  return mode && isPreviewRendererEnabled('builtin', mode) ? mode : null
}

export function resolveExtensionPreviewState(
  name: string,
  status: PreviewModuleStatus,
): 'not-installed' | 'ready' | 'disabled' {
  if (!status.installed)
    return 'not-installed'
  const ext = previewModuleExt(name)
  if (!ext || !status.renderers.length)
    return 'ready'
  const matched = status.renderers.filter(renderer => renderer.exts.includes(ext))
  if (!matched.length)
    return 'ready'
  return matched.some(renderer => isPreviewRendererEnabled('file-viewer', renderer.id)) ? 'ready' : 'disabled'
}

export function previewModuleAssetInstallPath(target: string) {
  return `${PREVIEW_MODULE_DIR}/${target}`
}

export function previewModulePublicUrl(target = ENTRY_FILE) {
  return `${PREVIEW_MODULE_PUBLIC_BASE}/${target}`
}

export function emptyPreviewModuleStatus(): PreviewModuleStatus {
  return {
    key: MODULE_KEY,
    name: MODULE_NAME,
    packageName: MODULE_PACKAGE,
    installed: false,
    installing: false,
    version: '',
    source: 'jsDelivr / npm',
    renderers: [],
    exts: [],
  }
}

async function readInstalledFiles(): Promise<Set<string> | null> {
  const response = await fetch('/api/file/readDir', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: PREVIEW_MODULE_DIR }),
  }).catch(() => null)
  if (!response?.ok)
    return null
  const payload = await response.json().catch(() => null)
  if (payload?.code !== 0 || !Array.isArray(payload?.data))
    return null
  return new Set<string>(payload.data.filter((item: any) => item?.name).map((item: any) => String(item.name)))
}

async function readManifest(): Promise<PreviewModuleManifest | null> {
  const response = await fetch('/api/file/getFile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: previewModuleAssetInstallPath(MANIFEST_FILE) }),
  }).catch(() => null)
  if (!response?.ok)
    return null
  try {
    const data = await response.json()
    return data && typeof data === 'object' && data.version ? data as PreviewModuleManifest : null
  } catch {
    return null
  }
}

export async function getPreviewModuleStatus(force = false): Promise<PreviewModuleStatus> {
  if (!force && cachedStatus)
    return cachedStatus
  const base = emptyPreviewModuleStatus()
  const files = await readInstalledFiles()
  const coreReady = !!files && [ENTRY_FILE, PRESET_BUNDLE_FILE, WEB_BUNDLE_FILE].every(name => files.has(name))
  if (!coreReady) {
    cachedStatus = base
    return base
  }
  const manifest = await readManifest()
  cachedStatus = {
    ...base,
    installed: true,
    version: manifest?.version || FALLBACK_VERSION,
    source: manifest?.source || base.source,
    renderers: Array.isArray(manifest?.renderers) ? manifest.renderers : [],
    exts: Array.isArray(manifest?.exts) ? manifest.exts : [],
  }
  return cachedStatus
}

export async function fetchLatestPreviewModuleVersion(): Promise<string> {
  try {
    const resp = await fetch(`https://registry.npmjs.org/${MODULE_PACKAGE}/latest`)
    if (!resp.ok)
      return FALLBACK_VERSION
    const data = await resp.json()
    const version = String(data?.version || '').trim()
    return /^\d+\.\d+\.\d+/.test(version) ? version : FALLBACK_VERSION
  } catch {
    return FALLBACK_VERSION
  }
}

function buildEntryScript(version: string) {
  return `const VERSION = '${version}'
const ASSET_BASE = \`https://unpkg.com/@file-viewer/web@\${VERSION}/viewer/\`
let web
let preset

async function loadWeb() {
  if (!web) {
    preset = await import('./${PRESET_BUNDLE_FILE}?v=' + VERSION)
    web = await import('./${WEB_BUNDLE_FILE}?v=' + VERSION)
  }
  return { web, preset }
}

export async function getSupportedFormats() {
  const { preset: loaded } = await loadWeb()
  const list = loaded?.allRenderers?.renderers || []
  const renderers = []
  const allExts = new Set()
  for (const item of list) {
    const id = String(item?.id || item?.rendererId || '').trim()
    const exts = new Set()
    const defs = Array.isArray(item?.definitions) ? item.definitions : [item]
    for (const def of defs) {
      const raw = def?.extensions || def?.exts || []
      for (const ext of Array.isArray(raw) ? raw : []) {
        const clean = String(ext || '').replace(/^\\./, '').toLowerCase().trim()
        if (clean) {
          exts.add(clean)
          allExts.add(clean)
        }
      }
    }
    if (id && exts.size)
      renderers.push({ id, exts: [...exts].sort() })
  }
  return { renderers, exts: [...allExts].sort() }
}

export async function createViewer(options) {
  const { web: loadedWeb, preset: loadedPreset } = await loadWeb()
  const controller = loadedWeb.mountViewer(options.container, {
    filename: options.fileName,
    name: options.fileName,
    options: loadedPreset.mergeFullAssetOptions({
      locale: options.locale,
      theme: options.theme,
    }, ASSET_BASE),
    url: options.file,
  })
  return { destroy: () => controller?.destroy?.() }
}
`
}

export function rewritePreviewModuleScript(code: string) {
  return code
    .replace(/(["'])\/npm\//g, '$1https://cdn.jsdelivr.net/npm/')
    .replace(/(["'])\/node\//g, '$1https://esm.sh/node/')
    .replace(/(["'])\/(@file-viewer\/[^"']+)/g, '$1https://esm.sh/$2')
}

async function putTextAsset(target: string, text: string, type = 'text/javascript;charset=utf-8') {
  const file = new Blob([text], { type })
  const { response, payload } = await putSiyuanFile(previewModuleAssetInstallPath(target), file, target)
  if (!response.ok || payload?.code !== 0)
    throw new Error(payload?.msg || payload?.message || `${target}: HTTP ${response.status}`)
}

async function fetchAndPutScript(source: string, target: string) {
  const response = await fetch(source)
  if (!response.ok)
    throw new Error(`${source}: HTTP ${response.status}`)
  const rewritten = rewritePreviewModuleScript(await response.text())
  await putTextAsset(target, rewritten)
}

export async function syncPreviewModuleManifestFormats(
  status: PreviewModuleStatus,
  formats: { renderers: Array<{ id: string, exts: string[] }>, exts: string[] },
) {
  if (!status.installed || !formats.renderers.length)
    return
  const manifest: PreviewModuleManifest = {
    key: status.key,
    version: status.version || FALLBACK_VERSION,
    installedAt: new Date().toISOString(),
    source: status.source,
    renderers: formats.renderers,
    exts: formats.exts,
  }
  await putTextAsset(MANIFEST_FILE, JSON.stringify(manifest, null, 2), 'application/json;charset=utf-8').catch(() => null)
  invalidatePreviewModuleCache()
}

export async function installPreviewModule(onStage?: (stage: string) => void): Promise<OpenListResp<PreviewModuleStatus>> {
  try {
    onStage?.('resolving')
    const version = await fetchLatestPreviewModuleVersion()
    onStage?.(`v${version}`)
    await putTextAsset(ENTRY_FILE, buildEntryScript(version))
    await fetchAndPutScript(`https://cdn.jsdelivr.net/npm/@file-viewer/preset-all@${version}/+esm`, PRESET_BUNDLE_FILE)
    await fetchAndPutScript(`https://cdn.jsdelivr.net/npm/@file-viewer/web@${version}/+esm`, WEB_BUNDLE_FILE)

    let formats: { renderers: Array<{ id: string, exts: string[] }>, exts: string[] } = { renderers: [], exts: [] }
    if (typeof window !== 'undefined') {
      try {
        const entry = await import(/* @vite-ignore */ `${previewModulePublicUrl(ENTRY_FILE)}?t=${Date.now()}`)
        if (typeof entry?.getSupportedFormats === 'function')
          formats = await entry.getSupportedFormats()
      } catch {
        // Manifest still records installed version even if dynamic format introspection is unavailable.
      }
    }

    const manifest: PreviewModuleManifest = {
      key: MODULE_KEY,
      version,
      installedAt: new Date().toISOString(),
      source: `jsDelivr / npm (${MODULE_PACKAGE}@${version})`,
      renderers: formats.renderers,
      exts: formats.exts,
    }
    await putTextAsset(MANIFEST_FILE, JSON.stringify(manifest, null, 2), 'application/json;charset=utf-8')
    invalidatePreviewModuleCache()
    const status = await getPreviewModuleStatus(true)
    return { code: 200, message: 'success', data: status }
  } catch (error) {
    return { code: -1, message: error instanceof Error ? error.message : String(error), data: null as any }
  }
}

export async function uninstallPreviewModule(): Promise<OpenListResp> {
  try {
    for (const target of MODULE_ASSETS) {
      await fetch('/api/file/removeFile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: previewModuleAssetInstallPath(target) }),
      }).catch(() => null)
    }
    invalidatePreviewModuleCache()
    return { code: 200, message: 'success', data: null }
  } catch (error) {
    return { code: -1, message: error instanceof Error ? error.message : String(error), data: null }
  }
}
