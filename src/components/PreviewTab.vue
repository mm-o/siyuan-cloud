<template>
  <div class="ol-preview-module fn__flex-column">
    <div v-if="loading" class="ol-preview-module__state">
      <div class="ol-loading" />
    </div>

    <div v-else-if="needsInstall" class="ol-preview-module__state fn__flex-column" style="gap: 12px; text-align: center; padding: 24px;">
      <svg style="width: 32px; height: 32px; opacity: 0.6;"><use xlink:href="#iconOpenListPackage" /></svg>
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

    <pre v-else-if="mode === 'text'" class="ol-preview-module__text" style="margin:0;padding:16px;overflow:auto;flex:1;white-space:pre-wrap;word-break:break-word;font-family:var(--b3-font-family-code);font-size:13px;line-height:1.6;">{{ textContent }}</pre>

    <iframe
      v-else-if="mode === 'pdf'"
      :src="mediaUrl"
      style="border:0;width:100%;height:100%;flex:1;"
    />

    <div v-else-if="mode === 'video'" class="fn__flex-1 fn__flex-center" style="background:#000;overflow:hidden;">
      <video
        :src="mediaUrl"
        controls
        autoplay
        style="max-width:100%;max-height:100%;outline:none;"
      />
    </div>

    <div v-else-if="mode === 'audio'" class="fn__flex-1 fn__flex-center" style="padding:24px;">
      <audio
        :src="mediaUrl"
        controls
        autoplay
        style="width:min(520px,100%);"
      />
    </div>

    <div v-else-if="mode === 'archive'" class="fn__flex-1 fn__flex-column" style="overflow:hidden;">
      <div class="block__icons">
        <button
          v-if="archiveDir !== '/'"
          class="block__icon block__icon--show"
          type="button"
          @click="openArchiveDir(parentArchiveDir(archiveDir))"
        >
          <svg><use xlink:href="#iconLeft" /></svg>
        </button>
        <span class="b3-list-item__text">{{ archiveDir }}</span>
      </div>
      <ul class="b3-list b3-list--background fn__flex-1" style="overflow:auto;">
        <li
          v-for="item in archiveItems"
          :key="item.name"
          class="b3-list-item"
          @click="openArchiveEntry(item)"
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
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { resolveOpenListFile } from '@/utils/api'
import { usePlugin } from '@/main'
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
const mediaUrl = ref('')
const archiveDir = ref('/')
const archiveRawUrl = ref('')
const archiveItems = ref<Array<{ name: string, is_dir: boolean, size: number }>>([])
const needsInstall = ref(false)
const moduleStatus = ref<PreviewModuleStatus>(emptyPreviewModuleStatus())
const viewerRef = ref<HTMLElement>()
let viewer: { destroy?: () => void } | null = null

const installStageText = computed(() =>
  installStage.value ? `${t('previewModuleInstalling', 'Installing')} (${installStage.value})` : t('previewModuleInstalling', 'Installing'),
)

async function resolveUrl() {
  if (props.url)
    return props.url
  return (await resolveOpenListFile(props.path)).url
}

async function load() {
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
        mediaUrl.value = await resolveUrl()
        return
      }
      if (nativeMode === 'archive') {
        await loadArchive()
        return
      }
    }

    mode.value = 'module'
    moduleStatus.value = await getPreviewModuleStatus()
    const extState = resolveExtensionPreviewState(previewName, moduleStatus.value)
    if (extState === 'disabled') {
      throw new Error(t('previewFormatDisabled', 'Preview for this format is disabled. Enable it in Tools → Preview Modules.'))
    }
    if (extState === 'not-installed') {
      if (rawNativeMode) {
        throw new Error(t('previewFormatDisabled', 'Preview for this format is disabled. Enable it in Tools → Preview Modules.'))
      }
      needsInstall.value = true
      return
    }
    const entry = await import(/* @vite-ignore */ `${previewModulePublicUrl()}?v=${encodeURIComponent(moduleStatus.value.version || 'latest')}`)
    if (!moduleStatus.value.renderers.length && typeof entry.getSupportedFormats === 'function') {
      entry.getSupportedFormats()
        .then((formats: { renderers: Array<{ id: string, exts: string[] }>, exts: string[] }) =>
          syncPreviewModuleManifestFormats(moduleStatus.value, formats))
        .catch(() => null)
    }
    if (typeof entry.createViewer !== 'function')
      throw new Error('preview module createViewer export is missing')
    const url = await resolveUrl()
    viewer = await entry.createViewer({
      container: viewerRef.value,
      file: url,
      fileName: props.name || props.path.split('/').pop() || props.path,
      locale: previewLocale(),
      theme: previewTheme(),
    })
  } catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : String(loadError)
  } finally {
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

onMounted(load)
onBeforeUnmount(() => {
  viewer?.destroy?.()
  viewer = null
})
</script>
