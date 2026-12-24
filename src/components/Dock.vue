<template>
  <section class="ol-dock dockPanel fn__flex-1 fn__flex-column">
    <nav class="block__icons fn__hidescrollbar" aria-label="Siyuan Cloud management">
      <template
        v-for="tab in tabs"
        :key="tab.key"
      >
        <DockActionButton bar :icon="tab.icon" :label="t(tab.labelKey)" :active="currentTab === tab.key" @run="currentTab = tab.key" />
        <span class="fn__space" />
      </template>
      <span class="fn__flex-1" />
    </nav>

    <DockSectionHeader :icon="currentPage.icon" :title="t(currentPage.labelKey)" :actions="currentPageActions" />
    <section
      v-if="currentTab === 'files'"
      class="fn__flex-1 fn__flex-column file-tree sy__file"
      @pointerdown.stop
      @click.stop
      @contextmenu.prevent.stop="onTreeContextMenu"
    >
      <div
        class="fn__flex-1 fn__hidescrollbar"
        @click="onTreeClick"
        @dragstart="onTreeDragStart"
        @mouseover.stop
        v-html="treeHtml"
      />
    </section>

    <main
      v-else
      :class="['ol-body', { 'ol-body--compact': compactPage }]"
      @pointerdown.stop
      @click.stop
      @input.stop
      @change.stop
      @contextmenu.stop
    >
      <template v-if="currentTab === 'tools'">
        <Transition name="ol-fade" mode="out-in">
        <div v-if="!activeTool" key="dock-tool-list" class="ol-mount-list">
          <DockRow v-for="tool in toolLaunchers" :key="tool.key" :icon="tool.icon" :title="tool.title" :desc="tool.desc" :tags="tool.tags" :actions="tool.actions" :open="tool.open" />
        </div>
        <div v-else :key="`dock-tool-${activeTool}`" class="ol-mount-list">
          <DockRow icon="#iconOpenListArrowLeft" :title="t('backToTools')" :desc="activeToolTitle" :open="closeTool" />

          <template v-if="activeTool === 'index'">
            <DockRow
              icon="#iconOpenListSearch"
              :title="t('indexTools')"
              :desc="dockIndexDesc"
              :tags="dockIndexTags"
              :actions="dockIndexActions"
            />
            <DockRow
              v-for="item in enabledDockMounts"
              :key="item.id || item.mount_path"
              class="ol-mount-row--feature"
              :icon="mountIcon(item)"
              :title="mountPath(item)"
              :desc="t('indexByMount')"
              :open="() => dockUpdateMountIndex(mountPath(item))"
            />
          </template>

          <template v-else-if="activeTool === 'config'">
            <DockRow icon="#iconOpenListUpload" :title="t('exportConfig')" :desc="t('toolConfigDesc')" :open="dockExportBackupFile" />
            <DockRow icon="#iconOpenListCopy" :title="t('exportConfigCopy')" :desc="t('configCopied')" :open="dockCopyBackupJson" />
            <DockRow icon="#iconOpenListDownload" :title="t('importFromClipboard')" :desc="t('importModeMergeDesc')" :open="dockImportFromClipboard" />
          </template>

          <template v-else-if="activeTool === 'preview-modules'">
            <DockRow
              icon="#iconOpenListEye"
              :title="t('previewNativeTitle')"
              :desc="t('previewNativeDesc')"
              :tags="builtinPreviewTags"
              :actions="builtinPreviewActions"
              :open="toggleBuiltinPreview"
            />
            <template v-if="builtinPreviewOpen">
              <DockRow
                v-for="renderer in builtinPreviewRenderers"
                :key="`builtin:${renderer.id}`"
                class="ol-mount-row--feature"
                :icon="renderer.icon"
                :title="renderer.title"
                :desc="renderer.desc"
                :tags="previewRendererTags(renderer.enabled, renderer.count)"
                :actions="previewRendererActions('builtin', renderer.id, renderer.enabled)"
                :open="() => togglePreviewRendererRow('builtin', renderer.id)"
              />
            </template>
            <DockRow
              icon="#iconOpenListPackage"
              :title="previewModuleStatus.name"
              :desc="previewModuleDescription"
              :tags="previewModuleTags"
              :actions="previewModuleRowActions"
              :open="previewModuleStatus.installed && extensionPreviewRenderers.length ? togglePreviewModuleFormats : undefined"
            />
            <template v-if="previewModuleStatus.installed && previewModuleFormatsOpen && extensionPreviewRenderers.length">
              <DockRow
                v-for="renderer in extensionPreviewRenderers"
                :key="`file-viewer:${renderer.id}`"
                class="ol-mount-row--feature"
                :icon="renderer.icon"
                :title="renderer.title"
                :desc="renderer.desc"
                :tags="previewRendererTags(renderer.enabled, renderer.count)"
                :actions="previewRendererActions('file-viewer', renderer.id, renderer.enabled)"
                :open="() => togglePreviewRendererRow('file-viewer', renderer.id)"
              />
            </template>
          </template>

          <template v-else-if="activeTool === 'external-previews'">
            <DockRow
              v-for="rule in dockExternalRules"
              :key="rule.id"
              icon="#iconOpenListExternalLink"
              :title="rule.name"
              :desc="`${rule.exts.join(', ')} · ${rule.template}`"
              :actions="[{ key: 'delete', icon: '#iconOpenListTrash2', label: t('deleteFile'), run: () => dockRemoveExternalRule(rule.id) }]"
            />
            <DockRow
              v-for="preset in dockAvailablePresets"
              :key="preset.name"
              class="ol-mount-row--feature"
              icon="#iconOpenListPlus"
              :title="preset.name"
              :desc="`${preset.exts.join(', ')} · ${preset.template}`"
              :open="() => dockAddExternalPreset(preset)"
            />
          </template>
        </div>
        </Transition>
      </template>

      <template v-else-if="currentTab === 'status'">
        <div class="ol-mount-list">
          <DockRow :icon="statusIcon" :title="statusTitle" :desc="statusDetail" />
          <DockRow icon="#iconOpenListFileCog" :title="t('stateFile')" :desc="storageInfo.state_file || '/storage/petal/siyuan-cloud/config.json'" />
          <DockRow icon="#iconOpenListRefreshCw" :title="t('sync')" :desc="storageSyncLabel" :tags="storageSyncTags" :actions="storageSyncActions" />
          <DockRow v-for="item in docItems" :key="item.key" :icon="item.icon" :title="item.title" :desc="item.desc" :href="item.href" :open="item.open" />
        </div>
      </template>

      <template v-else-if="currentTab === 'mounts'">
        <div class="ol-mount-list">
          <DockRow v-for="item in verifyStorages" :key="item.id || item.mount_path" :icon="mountIcon(item)" :title="mountPath(item)" :desc="storageDescription(item)" :tags="storageTags(item)" :actions="mountActions(item)" :open="() => openMount(item)" />
          <DockRow icon="#iconOpenListPlus" :title="t('mountAdd')" :desc="t('verifyStorageDriver')" :open="openAddDialog" />
        </div>
      </template>
    </main>
  </section>
</template>

<script setup lang="ts">
import {
  computed,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  type PropType,
  watch,
} from 'vue'
import { confirm, showMessage } from 'siyuan'
import { usePlugin } from '@/main'
import { openMountDialog } from '@/utils/mount_dialog'
import {
  fsList,
  indexBuild,
  indexClear,
  indexProgress,
  indexStop,
  indexUpdate,
  resolveOpenListFile,
} from '@/utils/api'
import {
  EXTERNAL_OPEN_PRESETS,
  loadExternalOpenRules,
  saveExternalOpenRules,
  type ExternalOpenRule,
} from '@/utils/external_open'
import {
  applyConfigBackup,
  copyConfigBackup,
  downloadConfigBackup,
  fetchConfigBackup,
  parseConfigBackup,
} from '@/utils/config_backup'
import { useDock } from '@/utils/dock'
import {
  copyOpenListItemLink,
  itemOpenListPath,
  joinOpenListPath,
  normalizeOpenListPath,
  openListDragHtml,
  openOpenListFileItemMenu,
  openListDocumentLink,
} from '@/utils/file_actions'
import {
  openListDriverIconHref,
  openListFileIconHref,
  openListFileIconName,
} from '@/utils/icon'
import {
  itemOpenUrl as openListItemOpenUrl,
  escapeAttr,
  escapeHtml,
  formatSize as formatByteSize,
  openLazyImageViewer,
  openListCompanionHref,
  openListFileKind,
  openListReaderHref,
  openOpenListMediaPreview,
  showErrorMessage,
} from '@/utils/file_ui'

interface DockAction {
  key: string
  icon: string
  label: string
  run: (event?: MouseEvent | KeyboardEvent) => void | Promise<void>
}

interface DockTreeItem {
  name: string
  path: string
  size: number
  is_dir: boolean
  raw_url?: string
  url?: string
}

const DockActionButton = defineComponent({
  emits: ['run'],
  props: {
    active: { type: Boolean, default: false },
    bar: { type: Boolean, default: false },
    icon: { type: String, required: true },
    label: { type: String, required: true },
  },
  setup(props, { emit }) {
    const run = (event: MouseEvent | KeyboardEvent) => {
      event.stopPropagation()
      emit('run', event)
    }
    return () => h('span', {
      class: props.bar
        ? ['block__icon block__icon--show fn__flex-center ariaLabel', { 'block__icon--active': props.active }]
        : 'b3-list-item__action ariaLabel',
      'aria-label': props.label,
      'data-position': 'west',
      'data-tooltip-encoding': 'none',
      role: 'button',
      tabindex: 0,
      onClick: run,
      onKeydown: (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ')
          return
        event.preventDefault()
        run(event)
      },
    }, [h('svg', [h('use', { 'xlink:href': props.icon })])])
  },
})

const DockSectionHeader = defineComponent({
  props: {
    actions: { type: Array as PropType<DockAction[]>, default: () => [] },
    icon: { type: String, required: true },
    title: { type: String, required: true },
  },
  setup(props) {
    return () => h('div', { class: 'ol-section-header' }, [
      h('svg', [h('use', { 'xlink:href': props.icon })]),
      h('b', props.title),
      ...props.actions.map(action =>
        h(DockActionButton, { icon: action.icon, label: action.label, onRun: action.run }),
      ),
    ])
  },
})

const DockRow = (props: any, { attrs, slots }: any) => {
  const open = (event: MouseEvent | KeyboardEvent) => {
    if (!props.open)
      return
    event.stopPropagation()
    props.open(event)
  }
  return h(props.href ? 'a' : 'div', {
    class: ['ol-mount-row', attrs.class],
    style: [attrs.style, props.style],
    href: props.href,
    rel: props.href ? 'noopener' : undefined,
    role: props.open && !props.href ? 'button' : undefined,
    tabindex: props.open && !props.href ? 0 : undefined,
    target: props.href ? '_blank' : undefined,
    onClick: props.open ? open : undefined,
    onKeydown: props.open && !props.href ? (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        open(event)
      }
    } : undefined,
  }, [
    h('div', { class: 'ol-mount-row__cover' }, [h('svg', [h('use', { 'xlink:href': props.icon })])]),
    h('div', { class: 'ol-mount-row__main' }, [
      h('div', { class: 'ol-mount-row__head' }, [
        h('div', { class: 'ol-mount-row__title ariaLabel', 'aria-label': props.title }, props.title),
        ...(props.actions || []).map((action: DockAction) =>
          h(DockActionButton, { icon: action.icon, label: action.label, onRun: action.run }),
        ),
      ]),
      props.desc && h('div', { class: 'ol-mount-row__desc ariaLabel', 'aria-label': props.detail || props.desc }, props.desc),
      (props.tags?.length || slots.tags) && h('div', { class: 'ol-mount-tags' }, [
        ...props.tags?.map((tag: any) => h('span', { key: tag.key, class: ['b3-chip b3-chip--small ariaLabel', tag.className], 'aria-label': tag.text }, tag.text)) || [],
        slots.tags?.(),
      ]),
    ]),
  ])
}

const plugin = usePlugin()
const dock = useDock(plugin)

const {
  builtinPreviewRenderers,
  builtinPreviewTags,
  currentTab,
  deleteMount,
  dockCompactViews,
  extensionPreviewRenderers,
  docItems,
  openFileManager,
  previewModuleActions,
  previewModuleDescription,
  previewModuleStatus,
  previewModuleTags,
  previewRendererActions,
  previewRendererTags,
  refreshMounts,
  sectionActions,
  statusDetail,
  statusIcon,
  statusTitle,
  storageDescription,
  storageInfo,
  storageSyncActions,
  storageSyncLabel,
  storageSyncTags,
  storageTags,
  t,
  tabs,
  toggleMount,
  togglePreviewRendererRow,
  verifyStorages,
} = dock

const activeTool = ref('')
const builtinPreviewOpen = ref(false)
const previewModuleFormatsOpen = ref(false)
const closeTool = () => {
  activeTool.value = ''
  builtinPreviewOpen.value = false
  previewModuleFormatsOpen.value = false
}
const dockIndexState = ref({ obj_count: 0, is_done: true, current_path: '', error: '' })
const dockExternalRules = ref<ExternalOpenRule[]>([])
const enabledDockMounts = computed(() => (verifyStorages.value || []).filter((item: any) => !item?.disabled))
const dockAvailablePresets = computed(() =>
  EXTERNAL_OPEN_PRESETS.filter(p => !dockExternalRules.value.some(r => r.name.toLowerCase() === p.name.toLowerCase())),
)

async function refreshDockIndex() {
  try {
    const payload = await indexProgress()
    if (payload.code === 200 && payload.data) {
      dockIndexState.value = {
        obj_count: Number(payload.data.obj_count || 0),
        is_done: payload.data.is_done !== false,
        current_path: String(payload.data.current_path || ''),
        error: String(payload.data.error || ''),
      }
    }
  } catch {}
}

async function dockBuildIndex() {
  try {
    await indexBuild()
    showMessage(t('indexBuildStarted'))
    await refreshDockIndex()
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

async function dockUpdateMountIndex(path: string) {
  try {
    await indexUpdate([path])
    showMessage(`${t('indexUpdateStarted')}: ${path}`)
    await refreshDockIndex()
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

async function dockStopIndex() {
  await indexStop()
  showMessage(t('indexStopped'))
  await refreshDockIndex()
}

function dockClearIndex() {
  confirm(t('indexClear'), t('indexClearConfirm'), async () => {
    await indexClear()
    showMessage(t('indexCleared'))
    await refreshDockIndex()
  })
}

async function dockAddExternalPreset(preset: Omit<ExternalOpenRule, 'id'>) {
  dockExternalRules.value = await saveExternalOpenRules([
    ...dockExternalRules.value,
    { id: `preset-${Date.now()}`, ...preset },
  ])
  window.dispatchEvent(new CustomEvent('siyuan-cloud:changed'))
  showMessage(t('externalPreviewsSaved'), 2000)
}

async function dockRemoveExternalRule(id: string) {
  dockExternalRules.value = await saveExternalOpenRules(dockExternalRules.value.filter(r => r.id !== id))
  window.dispatchEvent(new CustomEvent('siyuan-cloud:changed'))
  showMessage(t('externalPreviewsSaved'), 2000)
}

async function dockExportBackupFile() {
  try {
    downloadConfigBackup(await fetchConfigBackup())
    showMessage(t('configExported'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

async function dockCopyBackupJson() {
  try {
    await copyConfigBackup(await fetchConfigBackup())
    showMessage(t('configCopied'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

async function dockImportFromClipboard() {
  try {
    const preview = parseConfigBackup(await navigator.clipboard.readText())
    const res = await applyConfigBackup(preview.config, 'merge')
    await refreshMounts()
    showMessage(`${t('configImported')} (${res.storages ?? 0})`)
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
  }
}

const dockIndexDesc = computed(() => {
  const s = dockIndexState.value
  if (!s.is_done)
    return `${t('indexScanning')}: ${s.current_path || '/'}`
  if (s.error)
    return s.error
  return s.obj_count > 0 ? t('indexCount').replace('{count}', String(s.obj_count)) : t('indexEmptyDesc')
})

const dockIndexTags = computed(() => {
  const s = dockIndexState.value
  if (!s.is_done)
    return [{ key: 'state', text: t('indexRunning'), className: 'b3-chip--info' }]
  if (s.error)
    return [{ key: 'state', text: t('indexError'), className: 'b3-chip--error' }]
  return [{ key: 'state', text: s.obj_count > 0 ? t('indexReady') : t('indexEmpty'), className: s.obj_count > 0 ? 'b3-chip--success' : 'b3-chip--warning' }]
})

const dockIndexActions = computed<DockAction[]>(() => {
  const s = dockIndexState.value
  if (!s.is_done)
    return [{ key: 'stop', icon: '#iconOpenListCircleX', label: t('indexStop'), run: dockStopIndex }]
  return [
    { key: 'build', icon: '#iconOpenListRefreshCw', label: s.obj_count > 0 ? t('indexRebuild') : t('buildIndex'), run: dockBuildIndex },
    ...(s.obj_count > 0 ? [{ key: 'clear', icon: '#iconOpenListTrash2', label: t('indexClear'), run: dockClearIndex }] : []),
  ]
})

const openTool = (key: string) => {
  activeTool.value = key
  builtinPreviewOpen.value = false
  previewModuleFormatsOpen.value = false
  if (key === 'index')
    void refreshDockIndex()
  else if (key === 'external-previews')
    void loadExternalOpenRules(true).then(rules => (dockExternalRules.value = rules))
}
const toggleBuiltinPreview = () => {
  builtinPreviewOpen.value = !builtinPreviewOpen.value
}
const togglePreviewModuleFormats = () => {
  previewModuleFormatsOpen.value = !previewModuleFormatsOpen.value
}
const builtinPreviewActions = computed<DockAction[]>(() => [{
  key: 'expand',
  icon: builtinPreviewOpen.value ? '#iconOpenListChevronDown' : '#iconOpenListChevronRight',
  label: t(builtinPreviewOpen.value ? 'collapse' : 'expand'),
  run: toggleBuiltinPreview,
}])
const previewModuleRowActions = computed<DockAction[]>(() => [
  ...previewModuleActions.value,
  ...(previewModuleStatus.value.installed && extensionPreviewRenderers.value.length
    ? [{
        key: 'expand',
        icon: previewModuleFormatsOpen.value ? '#iconOpenListChevronDown' : '#iconOpenListChevronRight',
        label: t(previewModuleFormatsOpen.value ? 'collapse' : 'expand'),
        run: togglePreviewModuleFormats,
      }]
    : []),
])
const previewModuleSummary = computed(() =>
  previewModuleStatus.value.installed
    ? `v${previewModuleStatus.value.version} · ${t('previewModuleReady')}`
    : t('previewModuleMissing'),
)
const toolLaunchers = computed(() => [
  { key: 'preview-modules', icon: '#iconOpenListPackage', title: t('previewModules'), desc: previewModuleSummary.value, tags: [{ key: 'status', text: previewModuleStatus.value.installed ? t('previewModuleReady') : t('previewModuleMissing'), className: previewModuleStatus.value.installed ? 'b3-chip--success' : 'b3-chip--warning' }], open: () => openTool('preview-modules') },
  { key: 'index', icon: '#iconOpenListSearch', title: t('indexTools'), desc: t('toolIndexDesc'), open: () => openTool('index') },
  { key: 'external-previews', icon: '#iconOpenListExternalLink', title: t('externalOpen'), desc: t('toolExternalPreviewDesc'), open: () => openTool('external-previews') },
  { key: 'config', icon: '#iconOpenListWrench', title: t('configImportExport'), desc: t('toolConfigDesc'), open: () => openTool('config') },
])
const activeToolTitle = computed(() => toolLaunchers.value.find(tool => tool.key === activeTool.value)?.title || '')

const pageActionMap: Record<string, keyof typeof sectionActions.value> = {
  mounts: 'mounts',
  status: 'about',
}
const compactTabs = new Set(['mounts', 'tools', 'status'])

const currentPage = computed(() => tabs.find(tab => tab.key === currentTab.value) || tabs[0])
const compactView = computed({
  get: () => !!dockCompactViews.value[currentTab.value],
  set: value => {
    dockCompactViews.value = { ...dockCompactViews.value, [currentTab.value]: value }
  },
})
const compactPage = computed(() => compactView.value && compactTabs.has(currentTab.value))
const compactViewAction = computed<DockAction>(() => ({
  key: 'view',
  icon: '#iconOpenListListTodo',
  label: t(compactView.value ? 'comfortView' : 'compactView'),
  run: () => {
    compactView.value = !compactView.value
  },
}))
const currentPageActions = computed(() => {
  if (currentTab.value === 'files')
    return [
      { key: 'refresh', icon: '#iconOpenListRefreshCw', label: t('refresh'), run: refreshTree },
      { key: 'open', icon: '#iconOpenListFolderOpenLine', label: t('openFileManager'), run: openFileManager },
    ]
  const actions = sectionActions.value[pageActionMap[currentTab.value]] || []
  return compactTabs.has(currentTab.value) ? [compactViewAction.value, ...actions] : actions
})
watch(currentTab, (tab) => {
  if (tab !== 'tools')
    closeTool()
})

const mountPath = (item: any) => normalizePath(item?.mount_path || item?.path || '/')
const mountIcon = (item: any) => openListDriverIconHref(String(item?.driver || item?.type || ''))
const LOADING_ROW = '<li class="b3-list-item"><span class="b3-list-item__toggle fn__hidden"></span><span class="b3-list-item__text"><span class="ol-loading"></span></span></li>'
const openMount = (item: any) => openFileManager(mountPath(item))
const openAddDialog = () => openMountDialog({ plugin, onSaved: () => void refreshMounts() })
const openEditDialog = (item: any) => openMountDialog({ plugin, storage: item, onSaved: () => void refreshMounts() })
const mountActions = (item: any) => [{ key: 'edit', icon: '#iconOpenListPencil', label: t('mountEdit'), run: () => openEditDialog(item) }, { key: 'toggle', icon: item.disabled ? '#iconOpenListEye' : '#iconOpenListEyeOff', label: item.disabled ? t('mountEnable') : t('mountDisable'), run: () => toggleMount(item) }, { key: 'delete', icon: '#iconOpenListTrash2', label: t('mountDelete'), run: () => deleteMount(item) }]

const rootItems = ref<DockTreeItem[]>([])
const childrenByPath = ref<Record<string, DockTreeItem[]>>({})
const expandedPaths = ref<string[]>([])
const selectedTreePaths = ref<string[]>([])
const currentProvider = ref('')
const loadingPath = ref('')
const loading = ref(false)
const lastError = ref('')
const emptyText = computed(() => lastError.value || t('rootEmpty'))
const treeHtml = computed(() => {
  if (loading.value && !rootItems.value.length)
    return `<ul class="b3-list b3-list--background">${LOADING_ROW}</ul>`
  if (!rootItems.value.length) {
    return `<ul class="b3-list b3-list--background"><li class="b3-list-item">
  <span class="b3-list-item__toggle fn__hidden"></span>
  <span class="b3-list-item__text ft__secondary">${escapeHtml(emptyText.value)}</span>
</li></ul>`
  }
  return rootItems.value
    .map(root => `<ul class="b3-list b3-list--background">${renderNode(root, 0)}</ul>`)
    .join('')
})
const visibleNodes = computed(() => {
  const nodes: DockTreeItem[] = []
  const walk = (items: DockTreeItem[]) => {
    for (const node of items) {
      nodes.push(node)
      if (node.is_dir && expandedPaths.value.includes(node.path))
        walk(childrenByPath.value[node.path] || [])
    }
  }
  walk(rootItems.value)
  return nodes
})
const visibleNodeMap = computed(() => new Map(visibleNodes.value.map(node => [node.path, node])))

function renderNode(node: DockTreeItem, level: number): string {
  const paddingLeft = level * 18
  const iconName = openListFileIconName(node.name, node.is_dir)
  const href = companionHref(node)
  const readerLink = readerHref(node)
  const expanded = expandedPaths.value.includes(node.path)
  const pending = loadingPath.value === node.path
  const children = node.is_dir && expanded
    ? childrenByPath.value[node.path] || []
    : []
  return `<li class="b3-list-item b3-list-item--hide-action" data-type="${level === 0 ? 'navigation-root' : 'navigation-file'}" data-path="${escapeAttr(node.path)}" draggable="true" style="--file-toggle-width:${paddingLeft + 18}px">
  <span style="padding-left:${paddingLeft}px" class="b3-list-item__toggle b3-list-item__toggle--hl${node.is_dir ? '' : ' fn__hidden'}">
    <svg class="b3-list-item__arrow${expanded ? ' b3-list-item__arrow--open' : ''}"><use xlink:href="#iconOpenListChevronRight"></use></svg>
  </span>
  <svg class="b3-list-item__graphic ol-file-row__icon ol-file-row__icon--${iconName}"><use xlink:href="${openListFileIconHref(node.name, node.is_dir)}"></use></svg>
  <span class="b3-list-item__text ariaLabel" data-position="parentE"${href ? ` data-href="${escapeAttr(href)}"` : ''}${readerLink ? ` data-reader-href="${escapeAttr(readerLink)}"` : ''} aria-label="${escapeAttr(node.name)}">${escapeHtml(node.name)}</span>${!node.is_dir && node.size ? `
  <span class="b3-list-item__meta">${formatSize(node.size)}</span>` : ''}
</li>${children.length || pending ? `<ul style="--QYL-indent-1:${paddingLeft + 12}px">${pending ? LOADING_ROW : children.map(child => renderNode(child, level + 1)).join('')}</ul>` : ''}`
}

function normalizePath(path: string) {
  return normalizeOpenListPath(path)
}

function joinPath(dir: string, name: string) {
  return joinOpenListPath(dir, name)
}

const isImageFile = (item: DockTreeItem) => openListFileKind(item.name, item.is_dir) === 'image'
const mediaKind = (item: DockTreeItem) => {
  const kind = openListFileKind(item.name, item.is_dir)
  return kind === 'audio' || kind === 'video' ? kind : ''
}
const isCompanionFile = (item: DockTreeItem) => !!openListCompanionHref(item.name, item.path, item.is_dir)
const itemOpenUrl = (item: DockTreeItem) => openListItemOpenUrl(item, node => node.path)
const companionHref = (item: DockTreeItem) => openListCompanionHref(item.name, item.path, item.is_dir)
const readerHref = (item: DockTreeItem) => openListReaderHref(item.name, item.path, item.is_dir)
const documentLink = (item: DockTreeItem, path: string) => openListDocumentLink({ item, path })

function toTreeItem(item: any, dir: string): DockTreeItem {
  return {
    name: String(item?.name || ''),
    path: item?.path ? normalizePath(String(item.path)) : joinPath(dir, String(item?.name || '')),
    size: Number(item?.size || 0),
    is_dir: !!item?.is_dir,
    raw_url: item?.raw_url,
    url: item?.url,
  }
}

function sortItems(items: DockTreeItem[]) {
  return [...items].sort((a, b) => Number(b.is_dir) - Number(a.is_dir) || a.name.localeCompare(b.name))
}

async function loadPath(path = '/', refresh = false) {
  const dir = normalizePath(path)
  if (!refresh && dir !== '/' && childrenByPath.value[dir])
    return true
  loading.value = true
  loadingPath.value = dir
  lastError.value = ''
  await nextTick()
  try {
    const payload = await fsList(dir, '', 1, 0, refresh)
    if (payload.code !== 200)
      throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
    currentProvider.value = String(payload.data?.provider || '')
    const content = sortItems((payload.data?.content || []).map((item: any) => toTreeItem(item, dir)))
    if (dir === '/')
      rootItems.value = content
    else
      childrenByPath.value = { ...childrenByPath.value, [dir]: content }
    return true
  } catch (error) {
    lastError.value = error instanceof Error ? error.message : String(error)
    showMessage(lastError.value, 3000, 'error')
    return false
  } finally {
    loading.value = false
    if (loadingPath.value === dir)
      loadingPath.value = ''
  }
}

function refreshTree() {
  expandedPaths.value = []
  childrenByPath.value = {}
  selectedTreePaths.value = []
  loadPath('/', true)
}

async function openNode(node: DockTreeItem) {
  if (!node.is_dir) {
    if (isImageFile(node)) {
      await openImageViewer(node)
      return
    }
    const kind = mediaKind(node)
    if (kind) {
      if (await openOpenListMediaPreview(node.name, node.path))
        return
    }
    if (await openPreviewModule(node))
      return
    if (!isCompanionFile(node))
      openFileManager(node.path)
    return
  }
  if (expandedPaths.value.includes(node.path)) {
    expandedPaths.value = expandedPaths.value.filter(path => path !== node.path)
    if (loadingPath.value === node.path)
      loadingPath.value = ''
    return
  }
  expandedPaths.value = [...expandedPaths.value, node.path]
  if (!await loadPath(node.path))
    expandedPaths.value = expandedPaths.value.filter(path => path !== node.path)
}

function onTreeClick(event: MouseEvent) {
  const li = (event.target as HTMLElement).closest('li[data-path]') as HTMLElement | null
  const node = li ? visibleNodeMap.value.get(li.dataset.path || '') : null
  if (!node)
    return
  event.stopPropagation()
  openNode(node)
}

function onTreeDragStart(event: DragEvent) {
  const li = (event.target as HTMLElement).closest('li[data-path]') as HTMLElement | null
  const node = li ? visibleNodeMap.value.get(li.dataset.path || '') : null
  if (!node || !event.dataTransfer)
    return
  const nodes = isTreeSelected(node) ? selectedTreeItems.value : [node]
  event.dataTransfer.setData('text/html', nodes.map(item => openListDragHtml(documentLink(item, treeItemPath(item)))).join('<br>'))
  event.dataTransfer.effectAllowed = 'copy'
}

function treeItemPath(item: DockTreeItem) {
  return itemOpenListPath(item, '/')
}

function isTreeSelected(item: DockTreeItem) {
  return selectedTreePaths.value.includes(treeItemPath(item))
}

function selectOnlyTree(item: DockTreeItem) {
  selectedTreePaths.value = [treeItemPath(item)]
}

const selectedTreeItems = computed(() =>
  visibleNodes.value.filter(item => selectedTreePaths.value.includes(treeItemPath(item))),
)

async function openPreviewModule(item: DockTreeItem) {
  window._siyuan_cloud?.openPreviewModule?.(item.path, item.name)
  return true
}

async function copyTreeLink(item: DockTreeItem, path: string) {
  await copyOpenListItemLink({ item, path, t })
}

function onTreeContextMenu(event: MouseEvent) {
  const li = (event.target as HTMLElement).closest('li[data-path]') as HTMLElement | null
  const node = li ? visibleNodeMap.value.get(li.dataset.path || '') : null
  if (!node)
    return
  openOpenListFileItemMenu({
    copyLink: copyTreeLink,
    event,
    isSelected: isTreeSelected,
    item: node,
    itemPath: treeItemPath,
    openFile: openNode,
    resolveUrl: resolveDownloadUrl,
    selectOnly: selectOnlyTree,
    t,
  })
}

async function resolveDownloadUrl(path: string, preferFresh = false) {
  const local = visibleNodes.value.find(item => item.path === path)
  if (!preferFresh && (local?.raw_url || local?.url))
    return itemOpenUrl(local)
  return (await resolveOpenListFile(path)).url
}

async function openImageViewer(item: DockTreeItem) {
  await openLazyImageViewer({
    current: item,
    items: visibleNodes.value.filter(isImageFile),
    keyOf: node => node.path,
    onError: showErrorMessage,
    urlOf: node => resolveDownloadUrl(node.path),
  })
}

function formatSize(size = 0) {
  return formatByteSize(size, true)
}

function onGlobalChanged() {
  void loadExternalOpenRules(true).then(rules => (dockExternalRules.value = rules))
  refreshTree()
}

onMounted(() => {
  window.addEventListener('siyuan-cloud:changed', onGlobalChanged)
  void loadExternalOpenRules()
  loadPath('/')
})
onBeforeUnmount(() => {
  window.removeEventListener('siyuan-cloud:changed', onGlobalChanged)
})
</script>
