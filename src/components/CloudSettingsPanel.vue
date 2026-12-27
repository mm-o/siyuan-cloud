<template>
  <div class="ol-set">
    <!-- 顶部标签切换栏 -->
    <nav class="ol-set__tabs" role="tablist" aria-label="Settings tabs">
      <button
        v-for="tab in settingsTabs"
        :key="tab.id"
        :class="['ol-set__tab', activeTab === tab.id && 'is-active']"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.id"
        @click="selectTab(tab.id)"
      >
        <svg><use :xlink:href="tab.icon" /></svg>
        <span>{{ t(tab.labelKey) }}</span>
        <span v-if="tab.running" class="ol-set__tab-badge ol-set__tab-badge--run">
          <span class="ol-set__pulse ol-set__pulse--sm" />
          <span v-if="tab.badge">{{ tab.badge }}</span>
        </span>
        <span v-else-if="tab.badge" class="ol-set__tab-badge">{{ tab.badge }}</span>
      </button>
    </nav>

    <!-- 标签内容区（统一平滑切页动效） -->
    <Transition name="ol-panel" mode="out-in">
    <!-- 1. 搜索索引 -->
    <div v-if="activeTab === 'index'" key="tab-index" class="ol-sec__card">
      <div :class="['ol-set__row ol-set__row--index', indexRunning && 'is-running']">
        <div class="ol-set__meta">
          <div class="ol-set__title-line">
            <span v-if="indexRunning" class="ol-set__pulse" />
            <span class="ol-set__label">{{ indexPrimaryText }}</span>
            <span :class="['b3-chip b3-chip--small', indexBadge.className]">{{ indexBadge.text }}</span>
            <span v-if="indexState.obj_count > 0" class="b3-chip b3-chip--small b3-chip--info">
              {{ tf('indexCount', '{count}').replace('{count}', String(indexState.obj_count)) }}
            </span>
            <span v-if="indexMetricsText" class="ol-set__metric">{{ indexMetricsText }}</span>
          </div>
          <div class="ol-set__desc" :title="indexSecondaryText">{{ indexSecondaryText }}</div>
        </div>
        <div class="ol-set__acts">
          <button
            v-if="indexRunning"
            class="b3-button b3-button--cancel"
            type="button"
            @click="stopIndexBuild"
          >
            {{ t('indexStop') }}
          </button>
          <template v-else>
            <button class="b3-button b3-button--outline" type="button" @click="startIndexBuild">
              {{ indexState.obj_count > 0 ? t('indexRebuild') : t('buildIndex') }}
            </button>
            <button
              v-if="indexState.obj_count > 0"
              class="b3-button b3-button--cancel"
              type="button"
              @click="clearIndexData"
            >
              {{ t('indexClear') }}
            </button>
          </template>
        </div>
      </div>

      <div v-if="enabledMounts.length" class="ol-set__row ol-set__row--sub ol-set__row--wrap">
        <span class="ol-set__sub-label">{{ t('indexByMount') }}</span>
        <div class="ol-set__chips">
          <button
            v-for="m in enabledMounts"
            :key="m.id || m.mount_path"
            class="ol-set__chip-btn"
            type="button"
            :disabled="indexRunning"
            :title="m.mount_path"
            @click="updateMountIndex(m.mount_path)"
          >
            <svg><use :xlink:href="openListDriverIconHref(String(m.driver || ''))" /></svg>
            <span>{{ mountLabel(m.mount_path) }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 2. 外部打开 -->
    <div v-else-if="activeTab === 'external'" key="tab-external" class="ol-sec__card">
      <div class="ol-set__row ol-set__row--wrap">
        <div class="ol-set__meta">
          <div class="ol-set__desc">{{ t('externalOpenDesc') }}</div>
        </div>
        <div class="ol-set__chips">
          <button
            v-for="preset in EXTERNAL_OPEN_PRESETS"
            :key="preset.name"
            :class="['ol-set__chip-btn', hasPreset(preset.name) && 'is-added']"
            type="button"
            :disabled="hasPreset(preset.name)"
            @click="addPresetRule(preset)"
          >
            <svg><use :xlink:href="hasPreset(preset.name) ? '#iconOpenListCheck' : '#iconOpenListPlus'" /></svg>
            <span>{{ preset.name }}</span>
          </button>
        </div>
      </div>

      <div v-if="!externalRules.length" class="ol-set__row ol-set__row--sub">
        <span class="ol-set__desc">{{ t('externalOpenEmpty') }}</span>
      </div>

      <TransitionGroup v-else name="ol-list" tag="div" class="ol-set__rules">
        <div v-for="rule in externalRules" :key="rule.id" class="ol-set__row ol-set__row--sub ol-set__rule">
          <div class="ol-set__rule-main">
            <span class="ol-set__rule-name">{{ rule.name }}</span>
            <span class="ol-set__rule-exts">
              {{ rule.exts.includes('*') ? t('externalOpenAllFiles') : rule.exts.join(', ') }}
            </span>
            <code class="ol-set__rule-tpl" :title="rule.template">{{ rule.template }}</code>
          </div>
          <button
            class="ol-set__del ariaLabel"
            type="button"
            :aria-label="t('deleteFile')"
            @click="removeExternalRule(rule.id)"
          >
            <svg><use xlink:href="#iconOpenListTrash2" /></svg>
          </button>
        </div>
      </TransitionGroup>

      <form class="ol-set__row ol-set__row--stack ol-set__rule-adder" @submit.prevent="addCustomRule">
        <div class="ol-set__rule-grid">
          <label class="ol-set__field ol-set__field--name">
            <span>{{ t('externalOpenFieldName') }}</span>
            <input
              v-model.trim="newRuleName"
              class="b3-text-field ol-set__inp"
              type="text"
              :placeholder="t('externalOpenNamePlaceholder')"
            >
          </label>
          <label class="ol-set__field ol-set__field--exts">
            <span>{{ t('externalOpenFieldExts') }}</span>
            <input
              v-model.trim="newRuleExts"
              class="b3-text-field ol-set__inp"
              type="text"
              :placeholder="t('externalOpenExtsPlaceholder')"
            >
          </label>
          <label class="ol-set__field ol-set__field--tpl">
            <span>{{ t('externalOpenFieldTpl') }}</span>
            <input
              v-model.trim="newRuleTpl"
              class="b3-text-field ol-set__inp ol-set__inp--code"
              type="text"
              :placeholder="t('externalOpenTplPlaceholder')"
            >
          </label>
          <button
            class="b3-button b3-button--outline ol-set__add-btn"
            type="submit"
            :disabled="!newRuleName || !newRuleExts || !newRuleTpl"
          >
            {{ t('externalOpenAdd') }}
          </button>
        </div>
        <div class="ol-set__desc">{{ t('externalOpenVarsHint') }}</div>
      </form>
    </div>

    <!-- 3. 预览引擎 -->
    <div v-else-if="activeTab === 'preview'" key="tab-preview" class="ol-sec__card">
      <div class="ol-set__row ol-set__row--click" @click="builtinOpen = !builtinOpen">
        <div class="ol-set__meta">
          <div class="ol-set__title-line">
            <span class="ol-set__label">{{ t('previewNativeTitle') }}</span>
            <span v-for="tag in builtinPreviewTags" :key="tag.key" :class="['b3-chip b3-chip--small', tag.className]">{{ tag.text }}</span>
          </div>
          <div class="ol-set__desc">{{ t('previewNativeDesc') }}</div>
        </div>
        <button class="ol-set__chev ariaLabel" type="button" :aria-label="t(builtinOpen ? 'collapse' : 'expand')" @click.stop="builtinOpen = !builtinOpen">
          <svg :class="['ol-chev-ico', builtinOpen && 'is-open']"><use xlink:href="#iconOpenListChevronRight" /></svg>
        </button>
      </div>
      <Transition name="ol-fade">
        <div v-if="builtinOpen" class="ol-set__sublist">
          <div v-for="r in builtinPreviewRenderers" :key="`builtin:${r.id}`" class="ol-set__row ol-set__row--sub">
            <div class="ol-set__meta">
              <span class="ol-set__label">{{ r.title }}</span>
              <div class="ol-set__desc" :title="r.desc">{{ r.desc }}</div>
            </div>
            <input class="b3-switch" type="checkbox" :checked="r.enabled" @change="togglePreviewRendererRow('builtin', r.id)">
          </div>
        </div>
      </Transition>

      <div
        :class="['ol-set__row', previewModuleStatus.installed && extensionPreviewRenderers.length && 'ol-set__row--click']"
        @click="previewModuleStatus.installed && extensionPreviewRenderers.length && (extOpen = !extOpen)"
      >
        <div class="ol-set__meta">
          <div class="ol-set__title-line">
            <span class="ol-set__label">{{ previewModuleStatus.name }}</span>
            <span v-for="tag in previewModuleTags" :key="tag.key" :class="['b3-chip b3-chip--small', tag.className]">{{ tag.text }}</span>
          </div>
          <div class="ol-set__desc">{{ previewModuleDescription }}</div>
        </div>
        <div class="ol-set__acts" @click.stop>
          <button
            v-for="act in previewModuleActions"
            :key="act.key"
            :class="['b3-button', act.key === 'uninstall' ? 'b3-button--cancel' : 'b3-button--outline']"
            type="button"
            @click="act.run()"
          >
            {{ act.label }}
          </button>
          <button
            v-if="previewModuleStatus.installed && extensionPreviewRenderers.length"
            class="ol-set__chev ariaLabel"
            type="button"
            :aria-label="t(extOpen ? 'collapse' : 'expand')"
            @click="extOpen = !extOpen"
          >
            <svg :class="['ol-chev-ico', extOpen && 'is-open']"><use xlink:href="#iconOpenListChevronRight" /></svg>
          </button>
        </div>
      </div>
      <Transition name="ol-fade">
        <div v-if="previewModuleStatus.installed && extOpen && extensionPreviewRenderers.length" class="ol-set__sublist">
          <div v-for="r in extensionPreviewRenderers" :key="`file-viewer:${r.id}`" class="ol-set__row ol-set__row--sub">
            <div class="ol-set__meta">
              <span class="ol-set__label" :title="r.title">{{ r.title.replace(/^file-viewer-renderer-/, '') }}</span>
              <div class="ol-set__desc" :title="r.desc">{{ r.desc }}</div>
            </div>
            <input class="b3-switch" type="checkbox" :checked="r.enabled" @change="togglePreviewRendererRow('file-viewer', r.id)">
          </div>
        </div>
      </Transition>
    </div>

    <!-- 4. 备份与迁移 -->
    <div v-else-if="activeTab === 'backup'" key="tab-backup" class="ol-sec__card">
      <div class="ol-set__row ol-set__row--wrap">
        <div class="ol-set__meta">
          <span class="ol-set__label">{{ t('exportConfig') }}</span>
          <div class="ol-set__desc">{{ t('toolConfigDesc') }}</div>
        </div>
        <div class="ol-set__acts">
          <button class="b3-button b3-button--outline" type="button" :disabled="backupBusy" @click="exportBackupFile">
            {{ t('exportConfig') }}
          </button>
          <button class="b3-button b3-button--outline" type="button" :disabled="backupBusy" @click="copyBackupJson">
            {{ t('exportConfigCopy') }}
          </button>
        </div>
      </div>

      <Transition name="ol-panel" mode="out-in">
      <div v-if="!pendingBackup" key="backup-drop" class="ol-set__row ol-set__row--stack ol-set__import-wrap">
        <input
          ref="backupFileInputRef"
          class="ol-set__file-hidden"
          type="file"
          accept=".json,application/json"
          @change="onBackupFileChange"
        >
        <div
          :class="['ol-set__dropzone', backupDragging && 'is-drag']"
          role="button"
          tabindex="0"
          @click="backupFileInputRef?.click()"
          @keydown.enter.prevent="backupFileInputRef?.click()"
          @dragover.prevent="backupDragging = true"
          @dragleave.prevent="backupDragging = false"
          @drop.prevent="onBackupDrop"
        >
          <svg class="ol-set__drop-ico"><use xlink:href="#iconOpenListDownload" /></svg>
          <span class="ol-set__drop-text">{{ t('importDropHint') }}</span>
          <div class="ol-set__acts" @click.stop>
            <button class="b3-button b3-button--outline" type="button" @click="backupFileInputRef?.click()">
              {{ t('importFromFile') }}
            </button>
            <button class="b3-button b3-button--outline" type="button" @click="readBackupFromClipboard">
              {{ t('importFromClipboard') }}
            </button>
          </div>
        </div>
      </div>

      <div v-else key="backup-preview" class="ol-set__row ol-set__row--stack ol-set__preview">
        <div class="ol-set__stack-hd">
          <div class="ol-set__title-line">
            <span class="ol-set__label">{{ t('importPreviewTitle') }}</span>
            <span class="b3-chip b3-chip--small b3-chip--info">
              {{ tf('importSummaryMounts', '{count}').replace('{count}', String(pendingBackup.storages.length)) }}
            </span>
            <span v-if="pendingBackup.externalRuleCount" class="b3-chip b3-chip--small b3-chip--success">
              {{ tf('importSummaryRules', '{count}').replace('{count}', String(pendingBackup.externalRuleCount)) }}
            </span>
          </div>
          <span class="ol-set__desc">
            {{ pendingBackup.source }}<template v-if="pendingBackup.exportedAt"> · {{ formatModified(pendingBackup.exportedAt) }}</template>
          </span>
        </div>

        <div v-if="pendingBackup.storages.length" class="ol-set__chips">
          <span
            v-for="(st, idx) in pendingBackup.storages"
            :key="`${st.mount_path}-${idx}`"
            class="ol-set__mount-tag"
          >
            <svg><use :xlink:href="openListDriverIconHref(st.driver)" /></svg>
            <span>{{ st.mount_path }}</span>
          </span>
        </div>

        <div class="ol-set__modes">
          <button
            :class="['ol-set__mode', importMode === 'merge' && 'is-active']"
            type="button"
            @click="importMode = 'merge'"
          >
            <strong>{{ t('importModeMerge') }}</strong>
            <span>{{ t('importModeMergeDesc') }}</span>
          </button>
          <button
            :class="['ol-set__mode', importMode === 'replace' && 'is-active is-danger']"
            type="button"
            @click="importMode = 'replace'"
          >
            <strong>{{ t('importModeReplace') }}</strong>
            <span>{{ t('importModeReplaceDesc') }}</span>
          </button>
        </div>

        <div class="ol-set__acts">
          <button class="b3-button b3-button--text" type="button" :disabled="backupBusy" @click="confirmImportBackup">
            {{ t('importConfig') }}
          </button>
          <button class="b3-button b3-button--cancel" type="button" :disabled="backupBusy" @click="pendingBackup = null">
            {{ t('cancel') }}
          </button>
        </div>
      </div>
      </Transition>
    </div>

    <!-- 5. 系统与文档 -->
    <div v-else key="tab-system" class="ol-sec__card">
      <div class="ol-set__row">
        <div class="ol-set__meta">
          <span class="ol-set__label">{{ statusTitle }}</span>
          <div class="ol-set__desc">{{ statusDetail }}</div>
        </div>
      </div>

      <div class="ol-set__row">
        <div class="ol-set__meta">
          <span class="ol-set__label">{{ t('sync') }}</span>
          <div class="ol-set__desc">{{ storageSyncLabel }} · {{ storageInfo.state_file || '/storage/petal/siyuan-cloud/config.json' }}</div>
        </div>
        <div class="ol-set__acts">
          <span v-for="tag in storageSyncTags" :key="tag.key" :class="['b3-chip b3-chip--small', tag.className]">{{ tag.text }}</span>
          <button v-for="act in storageSyncActions" :key="act.key" class="b3-button b3-button--outline" type="button" @click="act.run()">
            {{ t('copyLink') }}
          </button>
        </div>
      </div>

      <div class="ol-set__row">
        <div class="ol-set__meta">
          <span class="ol-set__label">{{ t('openHelp') }}</span>
          <div class="ol-set__desc">https://docs.745201.xyz</div>
        </div>
        <div class="ol-set__acts">
          <a
            v-for="item in docItems"
            :key="item.key"
            class="b3-button b3-button--outline"
            :href="item.href || undefined"
            :target="item.href ? '_blank' : undefined"
            rel="noopener"
            @click="item.open && ($event.preventDefault(), item.open())"
          >
            {{ item.title }}
          </a>
        </div>
      </div>
    </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { confirm, showMessage } from 'siyuan'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePlugin } from '@/main'
import { indexBuild, indexClear, indexProgress, indexStop, indexUpdate } from '@/utils/api'
import {
  applyConfigBackup,
  copyConfigBackup,
  downloadConfigBackup,
  fetchConfigBackup,
  parseConfigBackup,
  type ConfigBackupPreview,
  type ConfigImportMode,
} from '@/utils/config_backup'
import { useDock } from '@/utils/dock'
import {
  EXTERNAL_OPEN_PRESETS,
  loadExternalOpenRules,
  saveExternalOpenRules,
  type ExternalOpenRule,
} from '@/utils/external_open'
import { formatModified } from '@/utils/file_ui'
import { openListDriverIconHref } from '@/utils/icon'
import {
  BUILTIN_PREVIEW_RENDERERS,
  emptyPreviewModuleStatus,
  getPreviewModuleStatus,
  installPreviewModule,
  isPreviewRendererEnabled,
  togglePreviewRenderer,
  uninstallPreviewModule,
  type PreviewModuleStatus,
  type PreviewProviderKey,
} from '@/utils/preview_modules'

const props = defineProps<{
  initialTab?: string
}>()

type SettingsTabId = 'index' | 'external' | 'preview' | 'backup' | 'system'

interface IndexProgressState {
  obj_count: number
  is_done: boolean
  last_done_time: string | null
  error: string
  current_path: string
  dirs_scanned: number
  elapsed_ms: number
}

const SETTINGS_TAB_KEY = 'siyuan-cloud-settings-tab'
const VALID_TABS: SettingsTabId[] = ['index', 'external', 'preview', 'backup', 'system']

const plugin = usePlugin()
const {
  docItems,
  refreshMounts,
  statusDetail,
  statusTitle,
  storageInfo,
  storageSyncActions,
  storageSyncLabel,
  storageSyncTags,
  t,
  verifyStorages,
} = useDock(plugin)

const previewModuleStatus = ref<PreviewModuleStatus>(emptyPreviewModuleStatus())
const previewModuleStage = ref('')
const previewRendererStateVersion = ref(0)

async function refreshPreviewModules() {
  previewRendererStateVersion.value += 1
  previewModuleStatus.value = await getPreviewModuleStatus(true)
}

function togglePreviewRendererRow(provider: PreviewProviderKey, id: string) {
  togglePreviewRenderer(provider, id)
  previewRendererStateVersion.value += 1
}

const builtinPreviewRenderers = computed(() => {
  void previewRendererStateVersion.value
  return BUILTIN_PREVIEW_RENDERERS.map((item) => {
    const enabled = isPreviewRendererEnabled('builtin', item.id)
    return {
      id: item.id,
      icon: item.icon || '#iconOpenListFileTextLine',
      title: item.labelKey ? t(item.labelKey) : item.id,
      desc: item.exts.join(', '),
      count: item.exts.length,
      enabled,
    }
  })
})

const builtinPreviewTags = computed(() => {
  const total = builtinPreviewRenderers.value.length
  const enabledCount = builtinPreviewRenderers.value.filter(item => item.enabled).length
  return [
    { key: 'builtin', text: t('previewNativeTag'), className: 'b3-chip--success' },
    { key: 'enabled', text: `${enabledCount}/${total}`, className: enabledCount === total ? 'b3-chip--info' : 'b3-chip--warning' },
  ]
})

const extensionPreviewRenderers = computed(() => {
  void previewRendererStateVersion.value
  return previewModuleStatus.value.renderers.map((renderer) => {
    const enabled = isPreviewRendererEnabled('file-viewer', renderer.id)
    return {
      id: renderer.id,
      icon: '#iconOpenListFileTextLine',
      title: renderer.id,
      desc: renderer.exts.join(', '),
      count: renderer.exts.length,
      enabled,
    }
  })
})

async function installPreviewModuleRow() {
  if (previewModuleStatus.value.installing)
    return
  previewModuleStatus.value.installing = true
  previewModuleStage.value = ''
  try {
    const payload = await installPreviewModule((stage) => {
      previewModuleStage.value = stage
    })
    if (payload.code !== 200)
      throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
    if (payload.data)
      previewModuleStatus.value = payload.data
    showMessage(t('previewModuleInstalled'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 4000, 'error')
  } finally {
    previewModuleStatus.value.installing = false
    previewModuleStage.value = ''
  }
}

async function uninstallPreviewModuleRow() {
  if (previewModuleStatus.value.installing)
    return
  previewModuleStatus.value.installing = true
  try {
    const payload = await uninstallPreviewModule()
    if (payload.code !== 200)
      throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
    previewModuleStatus.value = emptyPreviewModuleStatus()
    showMessage(t('previewModuleUninstalled'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 4000, 'error')
  } finally {
    previewModuleStatus.value.installing = false
  }
}

const previewModuleDescription = computed(() => {
  const mod = previewModuleStatus.value
  if (mod.installing)
    return previewModuleStage.value ? `${t('previewModuleInstalling')} (${previewModuleStage.value})` : t('previewModuleInstalling')
  if (!mod.installed)
    return t('previewModuleNotInstalledDesc')
  const extCount = mod.exts.length
  return extCount
    ? `${mod.source} · ${extCount} ${t('previewModuleFormatCount')}`
    : mod.source
})

const previewModuleTags = computed(() => {
  const mod = previewModuleStatus.value
  if (mod.installing)
    return [{ key: 'status', text: t('previewModuleInstalling'), className: 'b3-chip--info' }]
  if (!mod.installed)
    return [{ key: 'status', text: t('previewModuleMissing'), className: 'b3-chip--warning' }]
  const total = extensionPreviewRenderers.value.length
  const enabledCount = extensionPreviewRenderers.value.filter(item => item.enabled).length
  return [
    { key: 'status', text: t('previewModuleReady'), className: 'b3-chip--success' },
    ...(mod.version ? [{ key: 'version', text: `v${mod.version}`, className: 'b3-chip--info' }] : []),
    ...(total ? [{ key: 'enabled', text: `${enabledCount}/${total}`, className: enabledCount === total ? 'b3-chip--info' : 'b3-chip--warning' }] : []),
  ]
})

const previewModuleActions = computed(() => {
  const mod = previewModuleStatus.value
  return [
    {
      key: 'install',
      icon: mod.installed ? '#iconOpenListRefreshCw' : '#iconOpenListDownload',
      label: mod.installed ? t('previewModuleUpdateLatest') : t('previewModuleInstallLatest'),
      run: () => installPreviewModuleRow(),
    },
    ...(mod.installed
      ? [{ key: 'uninstall', icon: '#iconOpenListTrash2', label: t('previewModuleUninstall'), run: () => uninstallPreviewModuleRow() }]
      : []),
  ]
})

const tf = (key: string, fallback: string) => {
  const value = (plugin.i18n as Record<string, string>)?.[key]
  return value === undefined ? fallback : String(value)
}

const savedTab = localStorage.getItem(SETTINGS_TAB_KEY) as SettingsTabId | null
const resolveInitialTab = (tab?: string): SettingsTabId =>
  tab && VALID_TABS.includes(tab as SettingsTabId)
    ? tab as SettingsTabId
    : savedTab && VALID_TABS.includes(savedTab)
      ? savedTab
      : 'index'
const activeTab = ref<SettingsTabId>(resolveInitialTab(props.initialTab))
const builtinOpen = ref(false)
const extOpen = ref(false)

function selectTab(id: SettingsTabId) {
  activeTab.value = id
  localStorage.setItem(SETTINGS_TAB_KEY, id)
  if (id === 'index')
    void refreshIndexProgress()
  else if (id === 'preview')
    void refreshPreviewModules()
}

watch(() => props.initialTab, (tab) => {
  if (tab && VALID_TABS.includes(tab as SettingsTabId))
    selectTab(tab as SettingsTabId)
})

/* ---------- 1. 搜索索引状态与实时轮询 ---------- */
const indexState = ref<IndexProgressState>({
  obj_count: 0,
  is_done: true,
  last_done_time: null,
  error: '',
  current_path: '',
  dirs_scanned: 0,
  elapsed_ms: 0,
})
let indexPollTimer: number | undefined

const indexRunning = computed(() => !indexState.value.is_done)
const enabledMounts = computed(() => (verifyStorages.value || []).filter((item: any) => !item?.disabled))
const mountLabel = (path: string) => String(path || '/').replace(/^\/+/, '') || '/'

const indexBadge = computed(() => {
  if (indexRunning.value)
    return { text: t('indexRunning'), className: 'b3-chip--info' }
  if (indexState.value.error)
    return { text: t('indexError'), className: 'b3-chip--error' }
  if (indexState.value.obj_count > 0)
    return { text: t('indexReady'), className: 'b3-chip--success' }
  return { text: t('indexEmpty'), className: 'b3-chip--warning' }
})

const indexPrimaryText = computed(() => {
  const s = indexState.value
  if (indexRunning.value)
    return `${t('indexScanning')}: ${s.current_path || '/'}`
  if (s.error)
    return t('indexError')
  if (s.obj_count > 0)
    return s.last_done_time ? `${t('indexLastDone')}: ${formatModified(s.last_done_time)}` : t('indexReady')
  return t('indexEmpty')
})

const indexMetricsText = computed(() => {
  const s = indexState.value
  if (!s.elapsed_ms || s.elapsed_ms < 50)
    return ''
  const sec = (s.elapsed_ms / 1000).toFixed(1)
  const stats = tf('indexStats', '{dirs} dirs · {sec}s')
    .replace('{dirs}', String(s.dirs_scanned || 0))
    .replace('{sec}', sec)
  if (indexRunning.value && s.obj_count > 0) {
    const rate = Math.round(s.obj_count / Math.max(0.1, s.elapsed_ms / 1000))
    return `${stats} · ${tf('indexSpeed', '{rate}/s').replace('{rate}', String(rate))}`
  }
  return stats
})

const indexSecondaryText = computed(() => indexState.value.error || t('indexEmptyDesc'))

function stopIndexPoll() {
  if (indexPollTimer) {
    window.clearInterval(indexPollTimer)
    indexPollTimer = undefined
  }
}

function startIndexPoll() {
  if (indexPollTimer)
    return
  indexPollTimer = window.setInterval(() => {
    void refreshIndexProgress()
  }, 800)
}

async function refreshIndexProgress() {
  try {
    const payload = await indexProgress()
    if (payload.code === 200 && payload.data) {
      indexState.value = {
        obj_count: Number(payload.data.obj_count || 0),
        is_done: payload.data.is_done !== false,
        last_done_time: payload.data.last_done_time || null,
        error: String(payload.data.error || ''),
        current_path: String(payload.data.current_path || ''),
        dirs_scanned: Number(payload.data.dirs_scanned || 0),
        elapsed_ms: Number(payload.data.elapsed_ms || 0),
      }
      if (indexRunning.value)
        startIndexPoll()
      else
        stopIndexPoll()
    }
  } catch {}
}

async function startIndexBuild() {
  try {
    const payload = await indexBuild()
    if (payload.code !== 200 && !(payload.code === 400 && String(payload.message || '').includes('index is running')))
      throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
    indexState.value = { ...indexState.value, is_done: false, error: '', dirs_scanned: 0, elapsed_ms: 0 }
    startIndexPoll()
    showMessage(t('indexBuildStarted'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 4000, 'error')
  }
}

async function updateMountIndex(mountPath: string) {
  if (indexRunning.value)
    return
  try {
    const payload = await indexUpdate([mountPath])
    if (payload.code !== 200)
      throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
    indexState.value = { ...indexState.value, is_done: false, error: '', current_path: mountPath, dirs_scanned: 0, elapsed_ms: 0 }
    startIndexPoll()
    showMessage(`${t('indexUpdateStarted')}: ${mountPath}`)
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 4000, 'error')
  }
}

async function stopIndexBuild() {
  stopIndexPoll()
  indexState.value = { ...indexState.value, is_done: true, current_path: '' }
  try {
    await indexStop()
    showMessage(t('indexStopped'))
    await refreshIndexProgress()
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

function clearIndexData() {
  confirm(t('indexClear'), t('indexClearConfirm'), async () => {
    try {
      const payload = await indexClear()
      if (payload.code !== 200)
        throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
      showMessage(t('indexCleared'))
      await refreshIndexProgress()
    } catch (error) {
      showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
    }
  })
}

/* ---------- 2. 外部打开规则管理 ---------- */
const externalRules = ref<ExternalOpenRule[]>([])
const newRuleName = ref('')
const newRuleExts = ref('')
const newRuleTpl = ref('')

const hasPreset = (name: string) => externalRules.value.some(r => r.name.toLowerCase() === name.toLowerCase())

async function persistExternalRules(next: ExternalOpenRule[]) {
  try {
    externalRules.value = await saveExternalOpenRules(next)
    window.dispatchEvent(new CustomEvent('siyuan-cloud:changed'))
    showMessage(t('externalPreviewsSaved'), 2000)
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

async function addPresetRule(preset: Omit<ExternalOpenRule, 'id'>) {
  if (hasPreset(preset.name))
    return
  await persistExternalRules([
    ...externalRules.value,
    { id: `preset-${Date.now()}`, ...preset },
  ])
}

async function addCustomRule() {
  const name = newRuleName.value.trim()
  const exts = newRuleExts.value.split(/[,，\s]+/).map(s => s.trim().replace(/^\./, '').toLowerCase()).filter(Boolean)
  const template = newRuleTpl.value.trim()
  if (!name || !exts.length || !template)
    return
  await persistExternalRules([
    ...externalRules.value,
    { id: `custom-${Date.now()}`, name, exts, template },
  ])
  newRuleName.value = ''
  newRuleExts.value = ''
  newRuleTpl.value = ''
}

async function removeExternalRule(id: string) {
  await persistExternalRules(externalRules.value.filter(r => r.id !== id))
}

/* ---------- 4. 备份与迁移 ---------- */
const backupFileInputRef = ref<HTMLInputElement | null>(null)
const backupDragging = ref(false)
const backupBusy = ref(false)
const pendingBackup = ref<ConfigBackupPreview | null>(null)
const importMode = ref<ConfigImportMode>('merge')

async function exportBackupFile() {
  backupBusy.value = true
  try {
    downloadConfigBackup(await fetchConfigBackup())
    showMessage(t('configExported'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  } finally {
    backupBusy.value = false
  }
}

async function copyBackupJson() {
  backupBusy.value = true
  try {
    await copyConfigBackup(await fetchConfigBackup())
    showMessage(t('configCopied'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  } finally {
    backupBusy.value = false
  }
}

function loadBackupText(raw: string) {
  try {
    pendingBackup.value = parseConfigBackup(raw)
    importMode.value = 'merge'
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

async function readBackupFile(file: File | null | undefined) {
  if (!file)
    return
  try {
    loadBackupText(await file.text())
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

function onBackupFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  void readBackupFile(input.files?.[0])
  input.value = ''
}

function onBackupDrop(event: DragEvent) {
  backupDragging.value = false
  void readBackupFile(event.dataTransfer?.files?.[0])
}

async function readBackupFromClipboard() {
  try {
    loadBackupText(await navigator.clipboard.readText())
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

async function confirmImportBackup() {
  if (!pendingBackup.value || backupBusy.value)
    return
  backupBusy.value = true
  try {
    const res = await applyConfigBackup(pendingBackup.value.config, importMode.value)
    pendingBackup.value = null
    await refreshMounts()
    externalRules.value = await loadExternalOpenRules(true)
    showMessage(`${t('configImported')} (${res.storages ?? 0})`)
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  } finally {
    backupBusy.value = false
  }
}

const settingsTabs = computed<Array<{ id: SettingsTabId; icon: string; labelKey: string; badge?: string; running?: boolean }>>(() => [
  {
    id: 'index',
    icon: '#iconOpenListSearch',
    labelKey: 'settingsSectionIndex',
    running: indexRunning.value,
    badge: indexState.value.obj_count > 0 ? String(indexState.value.obj_count) : '',
  },
  {
    id: 'external',
    icon: '#iconOpenListExternalLink',
    labelKey: 'settingsSectionExternal',
    badge: externalRules.value.length ? String(externalRules.value.length) : '',
  },
  {
    id: 'preview',
    icon: '#iconOpenListPackage',
    labelKey: 'settingsSectionPreview',
    running: !!previewModuleStatus.value.installing,
  },
  { id: 'backup', icon: '#iconOpenListWrench', labelKey: 'settingsSectionBackup' },
  { id: 'system', icon: '#iconOpenListInfo', labelKey: 'settingsSectionSystem' },
])

onMounted(() => {
  void refreshIndexProgress()
  void refreshPreviewModules()
  void loadExternalOpenRules(true).then((rules) => {
    externalRules.value = rules
  })
})

onBeforeUnmount(() => {
  stopIndexPoll()
})
</script>

<style scoped>
.ol-set { display: flex; flex-direction: column; gap: 14px; }

/* 顶部标签页切换栏 */
.ol-set__tabs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-bottom: 10px; border-bottom: 1px solid var(--b3-border-color); }
.ol-set__tab { height: 30px; padding: 0 11px; border: 1px solid transparent; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); font-size: 13px; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease), border-color var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-set__tab:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-set__tab:active { transform: scale(0.97); }
.ol-set__tab.is-active { background: var(--b3-theme-primary-lightest); color: var(--b3-theme-primary); border-color: color-mix(in srgb, var(--b3-theme-primary) 28%, transparent); font-weight: 500; }
.ol-set__tab svg { width: 14px; height: 14px; display: block; }
.ol-set__tab-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; line-height: 16px; padding: 0 5px; border-radius: 8px; background: var(--b3-theme-surface); color: var(--b3-theme-on-surface-light); font-variant-numeric: tabular-nums; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease); }
.ol-set__tab-badge--run { background: color-mix(in srgb, var(--b3-theme-primary) 12%, transparent); color: var(--b3-theme-primary); }
.ol-set__tab.is-active .ol-set__tab-badge { background: color-mix(in srgb, var(--b3-theme-primary) 16%, transparent); color: var(--b3-theme-primary); }
.ol-set__sublist, .ol-set__rules { border-top: 1px solid var(--b3-border-color); }
.ol-set__pulse--sm { width: 6px; height: 6px; }

/* 卡片容器与行 */
.ol-sec__card { border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-background); overflow: hidden; }
.ol-set__row { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 50px; padding: 12px 16px; box-sizing: border-box; }
.ol-set__row + .ol-set__row { border-top: 1px solid var(--b3-border-color); }
.ol-set__row--click { cursor: pointer; transition: background 0.12s ease; }
.ol-set__row--click:hover { background: var(--b3-list-hover); }
.ol-set__row--sub { padding-left: 24px; background: var(--b3-theme-surface); min-height: 44px; }
.ol-set__row--wrap { flex-wrap: wrap; row-gap: 10px; }
.ol-set__row--stack { flex-direction: column; align-items: stretch; gap: 10px; }
.ol-set__stack-hd { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }

/* 索引进行中底部细进度条 + 呼吸点 */
.ol-set__row--index.is-running::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent 0%, var(--b3-theme-primary) 50%, transparent 100%);
  background-size: 200% 100%;
  animation: ol-index-bar 1.2s linear infinite;
}
@keyframes ol-index-bar { from { background-position: 200% 0; } to { background-position: -200% 0; } }
.ol-set__pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--b3-theme-primary); flex-shrink: 0; animation: ol-pulse 1.2s ease-in-out infinite; }
@keyframes ol-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(0.85); } }

.ol-set__meta { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.ol-set__title-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ol-set__label { font-size: 13px; line-height: 20px; color: var(--b3-theme-on-background); font-weight: 500; }
.ol-set__metric { font-size: 11.5px; color: var(--b3-theme-primary); font-variant-numeric: tabular-nums; }
.ol-set__sub-label { font-size: 12px; color: var(--b3-theme-on-surface-light); flex-shrink: 0; }
.ol-set__desc { font-size: 12px; line-height: 1.45; color: var(--b3-theme-on-surface-light); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-set__acts { display: flex; align-items: center; gap: 8px; flex-shrink: 0; flex-wrap: wrap; }
.ol-set__chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.ol-set__chip-btn { height: 26px; padding: 0 9px; border: 1px solid var(--b3-border-color); border-radius: 13px; background: var(--b3-theme-background); color: var(--b3-theme-on-background); font-size: 12px; display: inline-flex; align-items: center; gap: 5px; cursor: pointer; transition: border-color var(--ol-t-fast) var(--ol-ease), background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-set__chip-btn:hover:not(:disabled) { border-color: var(--b3-theme-primary); color: var(--b3-theme-primary); background: var(--b3-theme-primary-lightest); }
.ol-set__chip-btn:active:not(:disabled) { transform: scale(0.96); }
.ol-set__chip-btn:disabled { opacity: 0.55; cursor: default; }
.ol-set__chip-btn.is-added { border-color: transparent; background: var(--b3-theme-surface); color: var(--b3-theme-on-surface-light); }
.ol-set__chip-btn svg { width: 13px; height: 13px; display: block; color: var(--b3-theme-primary); }

/* 外部打开规则行与带标签表单 */
.ol-set__rule { gap: 12px; padding-top: 9px; padding-bottom: 9px; }
.ol-set__rule-main { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ol-set__rule-name { font-size: 13px; font-weight: 500; color: var(--b3-theme-on-background); flex-shrink: 0; }
.ol-set__rule-exts { font-size: 11.5px; padding: 1px 7px; border-radius: 4px; background: var(--b3-theme-background); border: 1px solid var(--b3-border-color); color: var(--b3-theme-on-surface-light); }
.ol-set__rule-tpl { flex: 1 1 160px; min-width: 0; font-family: var(--b3-font-family-code); font-size: 11.5px; color: var(--b3-theme-on-surface-light); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-set__del { width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
.ol-set__del:hover { background: var(--b3-list-hover); color: var(--b3-theme-error, #ef4444); }
.ol-set__del svg { width: 14px; height: 14px; display: block; }

.ol-set__rule-adder { background: var(--b3-theme-background); }
.ol-set__rule-grid { display: flex; align-items: flex-end; gap: 8px; flex-wrap: wrap; }
.ol-set__field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ol-set__field > span { font-size: 11.5px; color: var(--b3-theme-on-surface-light); }
.ol-set__field--name { flex: 1 1 120px; }
.ol-set__field--exts { flex: 1 1 130px; }
.ol-set__field--tpl { flex: 2 1 210px; }
.ol-set__inp { width: 100%; height: 28px; line-height: 28px; padding: 0 9px; font-size: 12.5px; box-sizing: border-box; }
.ol-set__inp--code { font-family: var(--b3-font-family-code); }
.ol-set__add-btn { height: 28px; flex-shrink: 0; }

/* 备份与迁移 */
.ol-set__file-hidden { display: none; }
.ol-set__import-wrap { background: var(--b3-theme-surface); }
.ol-set__dropzone { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 20px 16px; border: 1.5px dashed var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-background); cursor: pointer; transition: border-color 0.14s ease, background 0.14s ease; }
.ol-set__dropzone:hover, .ol-set__dropzone.is-drag { border-color: var(--b3-theme-primary); background: var(--b3-theme-primary-lightest); }
.ol-set__drop-ico { width: 22px; height: 22px; display: block; color: var(--b3-theme-primary); opacity: 0.85; }
.ol-set__drop-text { font-size: 12.5px; color: var(--b3-theme-on-surface-light); }

.ol-set__preview { background: var(--b3-theme-surface); }
.ol-set__mount-tag { height: 24px; padding: 0 8px; border-radius: 4px; background: var(--b3-theme-background); border: 1px solid var(--b3-border-color); font-size: 12px; color: var(--b3-theme-on-background); display: inline-flex; align-items: center; gap: 5px; }
.ol-set__mount-tag svg { width: 13px; height: 13px; display: block; color: var(--b3-theme-primary); }
.ol-set__modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; }
.ol-set__mode { text-align: left; padding: 10px 12px; border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-background); cursor: pointer; display: flex; flex-direction: column; gap: 3px; transition: border-color 0.12s ease, background 0.12s ease; }
.ol-set__mode strong { font-size: 12.5px; color: var(--b3-theme-on-background); }
.ol-set__mode span { font-size: 11.5px; color: var(--b3-theme-on-surface-light); line-height: 1.4; }
.ol-set__mode.is-active { border-color: var(--b3-theme-primary); background: var(--b3-theme-primary-lightest); }
.ol-set__mode.is-active.is-danger { border-color: var(--b3-theme-error, #ef4444); background: color-mix(in srgb, var(--b3-theme-error, #ef4444) 8%, transparent); }

.ol-set__chev { width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
.ol-set__chev:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-set__chev svg { width: 14px; height: 14px; display: block; }
</style>
