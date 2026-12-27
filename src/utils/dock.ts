import { showMessage, type Plugin } from 'siyuan'
import { computed, onMounted, ref, watch } from 'vue'
import { useMountList } from '@/utils/mounts'
import { openListShareUrl, privateBase } from '@/utils/request'
import { fetchKernelStatus } from '@/utils/status'

type Status = 'checking' | 'online' | 'offline'

interface StorageInfo {
  persistent?: boolean
  syncable_by_default?: boolean
  ignored_by_syncignore?: boolean
  state_file?: string
  source?: string
}

interface DockSettings {
  currentTab?: string
  compactViews?: Record<string, boolean>
}

const DOCK_SETTINGS_KEY = 'siyuan-cloud-dock-settings'

function readDockSettings(): DockSettings {
  try {
    return JSON.parse(localStorage.getItem(DOCK_SETTINGS_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

export function useDock(plugin: Plugin) {
  const mounts = useMountList(plugin)
  const { t, refreshMounts } = mounts

  const tabs = [
    { key: 'files', labelKey: 'fileManagerTitle', icon: '#iconOpenListFolderOpenLine' },
    { key: 'mounts', labelKey: 'tabMounts', icon: '#iconOpenListDatabaseLine' },
    { key: 'tools', labelKey: 'tabTools', icon: '#iconOpenListWrench' },
    { key: 'status', labelKey: 'tabStatus', icon: '#iconOpenListInfo' },
  ]
  const saved = readDockSettings()
  const currentTab = ref(tabs.some(item => item.key === saved.currentTab) ? saved.currentTab! : 'files')
  const dockCompactViews = ref<Record<string, boolean>>(
    saved.compactViews && typeof saved.compactViews === 'object'
      ? Object.fromEntries(Object.entries(saved.compactViews).map(([key, value]) => [key, value === true]))
      : {},
  )
  const status = ref<Status>('checking')
  const statusDetail = ref(t('waitingKernel'))
  const storageInfo = ref<StorageInfo>({})

  const statusTitle = computed(() => {
    if (status.value === 'online')
      return t('kernelOnline')
    if (status.value === 'offline')
      return t('kernelPending')
    return t('checking')
  })

  const statusIcon = computed(() => (status.value === 'offline' ? '#iconOpenListCircleX' : '#iconOpenListCircleCheck'))

  const docItems = computed(() => (window._siyuan_cloud_docs || []).map(item => ({
    ...item,
    icon: item.icon === '#iconFolder' ? '#iconOpenListFolderOpenLine' : '#iconOpenListFileCog',
  })))

  const storageSyncTags = computed(() => (
    storageInfo.value.ignored_by_syncignore
      ? [{ key: 'sync', text: 'syncignore', className: 'b3-chip--success' }]
      : [{ key: 'sync', text: 'syncing', className: 'b3-chip--warning' }]
  ))

  const storageSyncActions = computed(() => (
    storageInfo.value.ignored_by_syncignore
      ? []
      : [{
          key: 'copySyncignore',
          icon: '#iconOpenListCopy',
          label: 'Copy .siyuan/syncignore rule',
          run: async () => {
            const rule = '/storage/petal/siyuan-cloud/**'
            try {
              await navigator.clipboard.writeText(rule)
              showMessage(`${t('routeCopied')}: ${rule}`, 3000)
            } catch {
              showMessage(rule, 4000, 'info')
            }
          },
        }]
  ))

  const storageSyncLabel = computed(() => {
    if (storageInfo.value.ignored_by_syncignore)
      return t('ignoredBySyncignore')
    if (storageInfo.value.syncable_by_default)
      return t('syncableByDefault')
    return t('unknown')
  })

  async function quietLoad(runner: () => Promise<unknown>) {
    try {
      await runner()
    } catch (error) {
      status.value = 'offline'
      statusDetail.value = error instanceof Error ? error.message : t('kernelUnavailable')
    }
  }

  async function notifyLoad(runner: () => Promise<unknown>) {
    try {
      await runner()
    } catch (error) {
      const message = error instanceof Error ? error.message : t('kernelUnavailable')
      status.value = 'offline'
      statusDetail.value = message
      showMessage(message, 3000, 'error')
    }
  }

  async function refreshStatus() {
    status.value = 'checking'
    statusDetail.value = `${t('callingStatus')} ${privateBase}/siyuan-cloud/status`
    try {
      const result = await fetchKernelStatus()
      const data = result.data
      const routeCount = data.routes?.length || 0
      storageInfo.value = data.storage || {}
      status.value = 'online'
      statusDetail.value = `${data.version || 'kernel'} / ${data.entries || 0} entries / ${routeCount} routes / ${result.source}`
    } catch (error) {
      status.value = 'offline'
      statusDetail.value = error instanceof Error ? error.message : t('kernelUnavailable')
    }
  }

  async function refreshAll() {
    await refreshStatus()
    if (status.value !== 'online')
      return
    await quietLoad(refreshMounts)
  }

  function openFileManager(path?: string) {
    window._siyuan_cloud?.openFileManager?.(path)
  }

  function openSettings(tab?: string) {
    window._siyuan_cloud?.openSettings?.(tab)
  }

  async function copyRoute() {
    const route = await openListShareUrl(`${privateBase}/`)
    try {
      await navigator.clipboard.writeText(route)
      showMessage(t('routeCopied'))
    } catch {
      showMessage(route, 3000, 'info')
    }
  }

  const sectionActions = computed(() => ({
    mounts: [
      { key: 'refresh', icon: '#iconOpenListRefreshCw', label: t('refresh'), run: () => notifyLoad(refreshMounts) },
      { key: 'help', icon: '#iconOpenListHelpCircle', label: t('mountHelp'), run: () => window._siyuan_cloud?.openDriverDoc?.('') },
    ],
    about: [
      { key: 'copy', icon: '#iconOpenListCopy', label: t('copyRoute'), run: copyRoute },
    ],
  }))

  watch([currentTab, dockCompactViews], () => {
    try {
      localStorage.setItem(DOCK_SETTINGS_KEY, JSON.stringify({
        currentTab: currentTab.value,
        compactViews: dockCompactViews.value,
      } satisfies DockSettings))
    } catch {}
  }, { deep: true })

  watch(currentTab, async (tab) => {
    if (tab === 'mounts')
      await quietLoad(refreshMounts)
    else if (tab === 'status')
      await refreshStatus()
  })

  onMounted(() => {
    void refreshAll()
  })

  return {
    ...mounts,
    currentTab,
    dockCompactViews,
    docItems,
    openFileManager,
    openSettings,
    sectionActions,
    statusDetail,
    statusIcon,
    statusTitle,
    storageInfo,
    storageSyncActions,
    storageSyncLabel,
    storageSyncTags,
    tabs,
  }
}
