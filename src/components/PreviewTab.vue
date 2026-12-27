<template>
  <div class="ol-preview-module fn__flex-column">
    <!-- 统一极简工作台顶栏 -->
    <header class="ol-preview-bar">
      <div class="ol-preview-bar__info">
        <svg class="ol-preview-bar__ico"><use :xlink:href="fileIconHref" /></svg>
        <span class="ol-preview-bar__name" :title="displayPath">{{ displayName }}</span>
        <span v-if="parentDirLabel" class="ol-preview-bar__path" :title="displayPath">{{ parentDirLabel }}</span>
      </div>
      <div class="ol-preview-bar__acts">
        <button
          v-if="mode === 'text' && !loading && !error"
          :class="['ol-tool-btn ariaLabel', textWrap && 'is-active']"
          type="button"
          data-position="south"
          :aria-label="t('previewToggleWrap', 'Toggle Word Wrap')"
          @click="textWrap = !textWrap"
        >
          <svg><use xlink:href="#iconOpenListList" /></svg>
        </button>
        <button
          v-if="mode === 'text' && !loading && !error"
          class="ol-tool-btn ariaLabel"
          type="button"
          data-position="south"
          :aria-label="t('previewCopyText', 'Copy Text')"
          @click="copyTextContent"
        >
          <svg><use xlink:href="#iconOpenListCopy" /></svg>
        </button>
        <button
          v-if="externalRules.length"
          class="ol-tool-btn ariaLabel"
          type="button"
          data-position="south"
          :aria-label="externalRules.length === 1 ? `${t('externalOpenWith', 'Open with')} ${externalRules[0].name}` : t('externalOpen', 'External Open')"
          @click="openExternalMenu($event)"
        >
          <svg><use xlink:href="#iconOpenListExternalLink" /></svg>
        </button>
        <button
          class="ol-tool-btn ariaLabel"
          type="button"
          data-position="south"
          :aria-label="t('copyLink', 'Copy Link')"
          @click="copyCurrentLink"
        >
          <svg><use xlink:href="#iconOpenListLink" /></svg>
        </button>
        <button
          v-if="canLocateInManager"
          class="ol-tool-btn ariaLabel"
          type="button"
          data-position="south"
          :aria-label="t('previewLocateDir', 'Locate in Siyuan Cloud')"
          @click="locateInManager"
        >
          <svg><use xlink:href="#iconOpenListFolderOpenLine" /></svg>
        </button>
        <button
          class="ol-tool-btn ariaLabel"
          type="button"
          data-position="south"
          :aria-label="t('previewDownload', 'Download')"
          @click="downloadCurrent"
        >
          <svg><use xlink:href="#iconOpenListDownload" /></svg>
        </button>
      </div>
    </header>

    <div v-if="loading" class="ol-preview-module__state">
      <div class="ol-loading" />
    </div>

    <div v-else-if="needsInstall" class="ol-preview-module__state ol-preview-module__install fn__flex-column">
      <svg class="ol-preview-module__install-ico"><use xlink:href="#iconOpenListPackage" /></svg>
      <b>{{ moduleStatus.name }}</b>
      <span class="ft__secondary">{{ t('previewModuleNeedInstallDesc', 'Install the upstream extension engine to preview this format.') }}</span>
      <button
        class="b3-button"
        type="button"
        :disabled="installing"
        @click="installAndLoad"
      >
        {{ installing ? installStageText : t('previewModuleInstallLatest', 'Install Latest') }}
      </button>
    </div>

    <pre v-else-if="error" class="ol-preview-module__error">{{ error }}</pre>

    <pre
      v-else-if="mode === 'text'"
      :class="['ol-preview-module__text', !textWrap && 'ol-preview-module__text--nowrap']"
    >{{ textContent }}</pre>

    <iframe
      v-else-if="mode === 'pdf'"
      class="ol-preview-module__frame"
      :src="mediaUrl"
    />

    <div v-else-if="mode === 'video'" class="ol-preview-module__video-wrap fn__flex-1 fn__flex-center">
      <video
        class="ol-preview-module__video"
        :src="mediaUrl"
        controls
        autoplay
      />
    </div>

    <div v-else-if="mode === 'audio'" class="ol-preview-module__audio-wrap fn__flex-1 fn__flex-center">
      <audio
        class="ol-preview-module__audio"
        :src="mediaUrl"
        controls
        autoplay
      />
    </div>

    <div v-else-if="mode === 'archive'" class="ol-preview-module__archive fn__flex-1 fn__flex-column">
      <div class="block__icons">
        <button
          v-if="archiveDir !== '/'"
          class="block__icon block__icon--show"
          type="button"
          @click="openArchiveDir(parentArchiveDir(archiveDir))"
        >
          <svg><use xlink:href="#iconOpenListArrowLeft" /></svg>
        </button>
        <span class="b3-list-item__text">{{ archiveDir }}</span>
      </div>
      <ul class="b3-list b3-list--background fn__flex-1 ol-preview-module__archive-list">
        <li
          v-for="item in archiveItems"
          :key="item.name"
          class="b3-list-item"
          @click="openArchiveEntry(item)"
          @contextmenu.prevent.stop="openArchiveContextMenu($event, item)"
        >
          <svg class="b3-list-item__graphic">
            <use :xlink:href="openListFileIconHref(item.name, item.is_dir)" />
          </svg>
          <span class="b3-list-item__text">{{ item.name }}</span>
          <span class="b3-list-item__meta">{{ item.is_dir ? '' : formatSize(item.size) }}</span>
        </li>
      </ul>
    </div>

    <div v-show="mode === 'module' && !loading && !error && !needsInstall" ref="viewerRef" class="ol-preview-module__viewer" />
  </div>
</template>

<script setup lang="ts">
import { Menu, showMessage } from 'siyuan'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { resolveOpenListFile } from '@/utils/api'
import { usePlugin } from '@/main'
import {
  launchExternalOpen,
  loadExternalOpenRules,
  matchExternalOpenRules,
  type ExternalOpenRule,
} from '@/utils/external_open'
import {
  copyOpenListItemLink,
  normalizeOpenListPath,
  parentOpenListPath,
} from '@/utils/file_actions'
import { openListFileIconHref } from '@/utils/icon'
import { formatSize, openLazyImageViewer, openListFileKind, showErrorMessage } from '@/utils/file_ui'
import { r } from '@/utils/request'
import {
  activeNativePreviewMode,
  emptyPreviewModuleStatus,
  getPreviewModuleStatus,
  installPreviewModule,
  nativePreviewModeForName,
  previewModulePublicUrl,
  resolveExtensionPreviewState,
  syncPreviewModuleManifestFormats,
  type NativePreviewMode,
  type PreviewModuleStatus,
} from '@/utils/preview_modules'

const MAX_NATIVE_TEXT_BYTES = 2 * 1024 * 1024

const props = defineProps<{
  name: string
  path: string
  url?: string
}>()

const plugin = usePlugin()
const error = ref('')
const loading = ref(true)
const installing = ref(false)
const installStage = ref('')
const mode = ref<NativePreviewMode | 'module'>('module')
const textContent = ref('')
const textWrap = ref(true)
const mediaUrl = ref('')
const archiveDir = ref('/')
const archiveRawUrl = ref('')
const archiveItems = ref<Array<{ name: string, is_dir: boolean, size: number }>>([])
const needsInstall = ref(false)
const moduleStatus = ref<PreviewModuleStatus>(emptyPreviewModuleStatus())
const externalRules = ref<ExternalOpenRule[]>([])
const viewerRef = ref<HTMLElement>()
let viewer: { destroy?: () => void } | null = null
let disposed = false
let loadSeq = 0

const displayName = computed(() => props.name || props.path.split('/').pop() || props.path)
const displayPath = computed(() => normalizeOpenListPath(props.path || '/'))
const parentDirLabel = computed(() => {
  const dir = parentOpenListPath(displayPath.value)
  return dir === '/' ? '' : dir
})
const canLocateInManager = computed(() => !props.path.startsWith('/api/'))
const fileIconHref = computed(() => openListFileIconHref(displayName.value, false))

const installStageText = computed(() =>
  installStage.value ? `${t('previewModuleInstalling', 'Installing')} (${installStage.value})` : t('previewModuleInstalling', 'Installing'),
)

async function resolveUrl() {
  if (props.url)
    return props.url
  return (await resolveOpenListFile(props.path)).url
}

async function copyCurrentLink() {
  try {
    await copyOpenListItemLink({
      item: { name: displayName.value, is_dir: false, raw_url: props.url || undefined },
      path: displayPath.value,
      t: key => t(key, key),
    })
  } catch (err) {
    showErrorMessage(err)
  }
}

async function copyTextContent() {
  try {
    await navigator.clipboard?.writeText(textContent.value)
    showMessage(t('previewTextCopied', 'Text copied'), 2000)
  } catch (err) {
    showErrorMessage(err)
  }
}

function locateInManager() {
  window._siyuan_cloud?.openFileManager?.(parentOpenListPath(displayPath.value))
}

async function downloadCurrent() {
  try {
    const url = await resolveUrl()
    if (!url)
      throw new Error('Empty file URL')
    window.open(url, '_blank', 'noopener')
  } catch (err) {
    showErrorMessage(err)
  }
}

async function runExternalRule(rule: ExternalOpenRule) {
  try {
    const url = await resolveUrl()
    if (!url)
      throw new Error('Empty file URL')
    launchExternalOpen(rule.template, url, displayName.value)
  } catch (err) {
    showErrorMessage(err)
  }
}

function openExternalMenu(event: MouseEvent) {
  if (externalRules.value.length === 1) {
    void runExternalRule(externalRules.value[0])
    return
  }
  const menu = new Menu('siyuan-cloud-preview-external')
  for (const rule of externalRules.value) {
    menu.addItem({
      icon: 'iconOpenWindow',
      label: rule.name,
      click: () => void runExternalRule(rule),
    })
  }
  menu.open({ x: event.clientX, y: event.clientY })
}

async function load() {
  const seq = ++loadSeq
  const isStale = () => disposed || seq !== loadSeq
  loading.value = true
  error.value = ''
  needsInstall.value = false
  viewer?.destroy?.()
  viewer = null
  try {
    const previewName = props.name || props.path
    const fileKind = openListFileKind(previewName)
    const rawNativeMode = nativePreviewModeForName(previewName, fileKind)
    const nativeMode = activeNativePreviewMode(previewName, fileKind)
    if (nativeMode) {
      mode.value = nativeMode
      if (nativeMode === 'text') {
        await loadNativeText(previewName)
        return
      }
      if (nativeMode === 'pdf' || nativeMode === 'video' || nativeMode === 'audio') {
        const resolved = await resolveUrl()
        if (!isStale())
          mediaUrl.value = resolved
        return
      }
      if (nativeMode === 'archive') {
        await loadArchive()
        return
      }
    }

    mode.value = 'module'
    const status = await getPreviewModuleStatus()
    if (isStale())
      return
    moduleStatus.value = status
    const extState = resolveExtensionPreviewState(previewName, moduleStatus.value)
    if (extState === 'disabled') {
      throw new Error(t('previewFormatDisabled', 'Preview for this format is disabled. Enable it in Settings → Preview Engine.'))
    }
    if (extState === 'not-installed') {
      if (rawNativeMode) {
        throw new Error(t('previewFormatDisabled', 'Preview for this format is disabled. Enable it in Settings → Preview Engine.'))
      }
      needsInstall.value = true
      return
    }
    const entry = await import(/* @vite-ignore */ `${previewModulePublicUrl()}?v=${encodeURIComponent(moduleStatus.value.version || 'latest')}`)
    if (isStale())
      return
    if (!moduleStatus.value.renderers.length && typeof entry.getSupportedFormats === 'function') {
      entry.getSupportedFormats()
        .then((formats: { renderers: Array<{ id: string, exts: string[] }>, exts: string[] }) =>
          syncPreviewModuleManifestFormats(moduleStatus.value, formats))
        .catch(() => null)
    }
    if (typeof entry.createViewer !== 'function')
      throw new Error('preview module createViewer export is missing')
    const url = await resolveUrl()
    if (isStale() || !viewerRef.value)
      return
    const instance = await entry.createViewer({
      container: viewerRef.value,
      file: url,
      fileName: displayName.value,
      locale: previewLocale(),
      theme: previewTheme(),
    })
    if (isStale()) {
      instance?.destroy?.()
      return
    }
    viewer = instance
  } catch (loadError) {
    if (!isStale())
      error.value = loadError instanceof Error ? loadError.message : String(loadError)
  } finally {
    if (!isStale())
      loading.value = false
  }
}

async function loadNativeText(previewName: string) {
  const url = await resolveUrl()
  const resp = await fetch(url)
  if (!resp.ok)
    throw new Error(`HTTP ${resp.status}`)
  const len = Number(resp.headers.get('content-length') || 0)
  if (len > MAX_NATIVE_TEXT_BYTES)
    throw new Error(`File too large for inline text preview (${formatSize(len)})`)
  const raw = await resp.text()
  if (previewName.toLowerCase().endsWith('.json')) {
    try {
      textContent.value = JSON.stringify(JSON.parse(raw), null, 2)
      return
    } catch {}
  }
  textContent.value = raw
}

async function loadArchive() {
  const meta = await r.post('/fs/archive/meta', { path: props.path })
  if (meta.code !== 200)
    throw new Error(meta.message || 'Archive meta failed')
  archiveRawUrl.value = String(meta.data?.raw_url || '')
  await openArchiveDir('/')
}

async function openArchiveDir(innerPath: string) {
  const resp = await r.post('/fs/archive/list', { path: props.path, inner_path: innerPath, page: 1, per_page: 500 })
  if (resp.code !== 200)
    throw new Error(resp.message || 'Archive list failed')
  archiveDir.value = innerPath
  archiveItems.value = (resp.data?.content || []).sort((a: any, b: any) => Number(b.is_dir) - Number(a.is_dir) || String(a.name).localeCompare(String(b.name)))
}

function parentArchiveDir(dir: string) {
  const clean = dir.replace(/\/+$/, '')
  const idx = clean.lastIndexOf('/')
  return idx <= 0 ? '/' : clean.slice(0, idx)
}

function joinArchiveInner(dir: string, name: string) {
  return dir === '/' ? `/${name}` : `${dir.replace(/\/+$/, '')}/${name}`
}

async function openArchiveEntry(item: { name: string, is_dir: boolean, size: number }) {
  const inner = joinArchiveInner(archiveDir.value, item.name)
  if (item.is_dir) {
    try {
      await openArchiveDir(inner)
    } catch (err) {
      showErrorMessage(err)
    }
    return
  }
  const entryUrl = `${archiveRawUrl.value}?inner=${encodeURIComponent(inner)}`
  if (openListFileKind(item.name) === 'image') {
    await openLazyImageViewer({
      current: item,
      items: archiveItems.value.filter(entry => !entry.is_dir && openListFileKind(entry.name) === 'image'),
      keyOf: entry => entry.name,
      urlOf: async entry => `${archiveRawUrl.value}?inner=${encodeURIComponent(joinArchiveInner(archiveDir.value, entry.name))}`,
      onError: showErrorMessage,
    })
    return
  }
  window._siyuan_cloud?.openPreviewModule?.(`${props.path}${inner}`, item.name, entryUrl)
}

function openArchiveContextMenu(event: MouseEvent, item: { name: string, is_dir: boolean, size: number }) {
  if (item.is_dir)
    return
  const inner = joinArchiveInner(archiveDir.value, item.name)
  const entryUrl = `${archiveRawUrl.value}?inner=${encodeURIComponent(inner)}`
  const menu = new Menu('siyuan-cloud-archive-entry')
  menu.addItem({
    icon: 'iconOpen',
    label: t('open', 'Open'),
    click: () => void openArchiveEntry(item),
  })
  menu.addItem({
    icon: 'iconLink',
    label: t('copyLink', 'Copy Link'),
    click: () => void navigator.clipboard?.writeText(entryUrl).then(() => showMessage(t('linkCopied', 'Link copied'), 2000)),
  })
  menu.open({ x: event.clientX, y: event.clientY })
}

async function installAndLoad() {
  if (installing.value)
    return
  installing.value = true
  installStage.value = ''
  try {
    const resp = await installPreviewModule((stage) => {
      installStage.value = stage
    })
    if (resp.code !== 200)
      throw new Error(resp.message || 'Install failed')
    await load()
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    installing.value = false
    installStage.value = ''
  }
}

function t(key: string, fallback: string) {
  return String((plugin.i18n as Record<string, string>)?.[key] ?? fallback)
}

function previewLocale() {
  return String((window as any).siyuan?.config?.lang || '').startsWith('zh') ? 'zh-CN' : 'en-US'
}

function previewTheme() {
  const modeVal = (window as any).siyuan?.config?.appearance?.mode
  if (modeVal === 0)
    return 'light'
  if (modeVal === 1)
    return 'dark'
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

onMounted(async () => {
  await loadExternalOpenRules()
  if (disposed)
    return
  externalRules.value = matchExternalOpenRules(displayName.value)
  await load()
})
onBeforeUnmount(() => {
  disposed = true
  loadSeq += 1
  viewer?.destroy?.()
  viewer = null
})
</script>

<style scoped>
.ol-preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 38px;
  padding: 0 16px;
  border-bottom: 1px solid var(--b3-border-color);
  background: var(--b3-theme-surface);
  flex-shrink: 0;
  box-sizing: border-box;
}
.ol-preview-bar__info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 0;
}
.ol-preview-bar__ico {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  color: var(--b3-theme-primary);
}
.ol-preview-bar__name {
  font-size: 13px;
  font-weight: 500;
  color: var(--b3-theme-on-background);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ol-preview-bar__path {
  font-size: 12px;
  color: var(--b3-theme-on-surface-light);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ol-preview-bar__acts {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.ol-tool-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--b3-border-radius);
  background: transparent;
  color: var(--b3-theme-on-surface);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease);
}
.ol-tool-btn:hover {
  background: var(--b3-list-hover);
  color: var(--b3-theme-on-background);
}
.ol-tool-btn.is-active {
  background: var(--b3-list-hover);
  color: var(--b3-theme-primary);
}
.ol-tool-btn svg {
  width: 15px;
  height: 15px;
  display: block;
}
.ol-preview-module__install {
  gap: 12px;
  text-align: center;
  padding: 24px;
}
.ol-preview-module__install-ico {
  width: 32px;
  height: 32px;
  opacity: 0.6;
}
.ol-preview-module__text {
  margin: 0;
  padding: 16px;
  overflow: auto;
  flex: 1;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--b3-font-family-code);
  font-size: 13px;
  line-height: 1.6;
  user-select: text;
}
.ol-preview-module__text--nowrap {
  white-space: pre;
  word-break: normal;
}
.ol-preview-module__frame {
  border: 0;
  width: 100%;
  height: 100%;
  flex: 1;
}
.ol-preview-module__video-wrap {
  background: #000;
  overflow: hidden;
}
.ol-preview-module__video {
  max-width: 100%;
  max-height: 100%;
  outline: none;
}
.ol-preview-module__audio-wrap {
  padding: 24px;
}
.ol-preview-module__audio {
  width: min(520px, 100%);
}
.ol-preview-module__archive {
  overflow: hidden;
}
.ol-preview-module__archive-list {
  overflow: auto;
}
</style>
