<template>
  <div class="siyuan-cloud-controller" />
</template>

<script setup lang="ts">
import { openTab } from 'siyuan'
import { createApp, onMounted } from 'vue'
import Dock from '@/components/Dock.vue'
import FileTab from '@/components/FileTab.vue'
import PreviewTab from '@/components/PreviewTab.vue'
import { usePlugin } from '@/main'
import { OPENLIST_APP_ICON_SVG, OPENLIST_ICON_ID_APP, registerOpenListIcons } from '@/utils/icon'
import { privateBase } from '@/utils/request'

const DOCS_SITE_BASE = 'https://docs.745201.xyz'
const DRIVER_DOC_SLUGS: Record<string, string> = {
  '115 Cloud': 'driver-115-cloud',
  '115 Open': 'driver-115-open',
  '115 Share': 'driver-115-share',
  '123Pan': 'driver-123pan',
  '189Cloud': 'driver-189cloud',
  '189CloudPC': 'driver-189cloud',
  '189CloudTV': 'driver-189cloud',
  AliyundriveOpen: 'driver-aliyundrive',
  BaiduNetdisk: 'driver-baidu',
  Doge: 'driver-dogecloud',
  'GitHub Releases': 'driver-github-releases',
  Local: 'driver-local',
  OneDrive: 'driver-onedrive',
  OpenList: 'driver-openlist',
  AListV3: 'driver-openlist',
  Quark: 'driver-quark-uc',
  UC: 'driver-quark-uc',
  QuarkOpen: 'driver-quark-uc',
  QuarkTV: 'driver-quark-uc',
  UCTV: 'driver-quark-uc',
  S3: 'driver-s3',
  WebDav: 'driver-webdav',
  SiYuanWorkspace: 'driver-workspace',
  WPS: 'driver-wps',
}

const plugin = usePlugin()
let dockApp: ReturnType<typeof createApp> | null = null
let fileTabApp: ReturnType<typeof createApp> | null = null
let fileTabVm: { openPath?: (path: string) => void, openSettings?: (tab?: string) => void } | null = null
let pendingFilePath: string | undefined
let pendingSettingsTab: string | undefined
const previewModuleTabs = new WeakMap<Element, ReturnType<typeof createApp>>()

function t(key: string) {
  return String((plugin.i18n as Record<string, string>)?.[key] || key)
}

function openUrl(url?: string) {
  if (url)
    window.open(url, '_blank', 'noopener')
}

function normalizeDriverName(value: string) {
  const driver = String(value || '').trim()
  if (/^alist\s*v3$/i.test(driver))
    return 'AListV3'
  if (/^onedrive$/i.test(driver))
    return 'OneDrive'
  if (/^webdav$/i.test(driver))
    return 'WebDav'
  return driver
}

function loadDocList() {
  const apiHref = new URL(`${privateBase}/api/public/api`, location.href).href
  window._siyuan_cloud_docs = [
    { key: '/README', icon: '#iconHelp', title: t('openHelp'), desc: `${DOCS_SITE_BASE}/docs/sipan/overview`, href: `${DOCS_SITE_BASE}/docs/sipan/overview` },
    { key: '/DRIVERS', icon: '#iconOpenListDatabaseLine', title: t('mountHelp'), desc: `${DOCS_SITE_BASE}/docs/sipan/drivers`, href: `${DOCS_SITE_BASE}/docs/sipan/drivers` },
    { key: '/CHANGELOG', icon: '#iconHistory', title: t('changelog') === 'changelog' ? 'Changelog' : t('changelog'), desc: `${DOCS_SITE_BASE}/docs/changelog/sipan`, href: `${DOCS_SITE_BASE}/docs/changelog/sipan` },
    { key: '/API', icon: '#iconOpen', title: t('openApi'), desc: '/api/public/api', open: () => openPreviewModule('/api/public/api', 'api.json', apiHref) },
  ]
}

function openDriverDoc(driver: string) {
  const slug = DRIVER_DOC_SLUGS[normalizeDriverName(driver)]
  openUrl(slug ? `${DOCS_SITE_BASE}/docs/sipan/drivers/${slug}` : `${DOCS_SITE_BASE}/docs/sipan/drivers`)
}

function openDock() {
  (document.querySelector(`.dock__item[data-type="${plugin.name}cloud"]`) as HTMLElement | null)?.click()
}

function openPendingAction() {
  if (!fileTabVm)
    return
  if (pendingSettingsTab !== undefined && fileTabVm.openSettings) {
    const tab = pendingSettingsTab
    pendingSettingsTab = undefined
    fileTabVm.openSettings(tab)
    return
  }
  if (pendingFilePath && fileTabVm.openPath) {
    const path = pendingFilePath
    pendingFilePath = undefined
    fileTabVm.openPath(path)
  }
}

function openFileManager(path?: string) {
  pendingSettingsTab = undefined
  pendingFilePath = path
  openPendingAction()
  openTab({
    app: plugin.app,
    custom: {
      id: `${plugin.name}file-manager`,
      icon: 'iconFolder',
      title: t('fileManagerTitle'),
      data: {
        singleton: true,
      },
    },
    afterOpen: openPendingAction,
  })
}

function openSettings(tab = '') {
  pendingFilePath = undefined
  pendingSettingsTab = tab
  openPendingAction()
  openTab({
    app: plugin.app,
    custom: {
      id: `${plugin.name}file-manager`,
      icon: 'iconFolder',
      title: t('fileManagerTitle'),
      data: {
        singleton: true,
      },
    },
    afterOpen: openPendingAction,
  })
}

function openPreviewModule(path: string, name = '', url = '') {
  const title = name || path.split('/').pop() || path
  openTab({
    app: plugin.app,
    custom: {
      id: `${plugin.name}preview-module`,
      icon: 'iconFile',
      title,
      data: { name: title, path, url },
    },
  })
}

function openSiyuanDoc(id: string) {
  openTab({
    app: plugin.app,
    doc: {
      id,
      action: ['cb-get-focus', 'cb-get-hl'],
    },
  })
}

onMounted(async () => {
  registerOpenListIcons(plugin)
  loadDocList()

  plugin.addTab({
    type: 'file-manager',
    init(this: { element: Element }) {
      this.element.innerHTML = ''
      const mount = document.createElement('div')
      mount.className = 'siyuan-cloud-file-tab'
      this.element.appendChild(mount)
      fileTabApp = createApp(FileTab)
      fileTabVm = fileTabApp.mount(mount) as { openPath?: (path: string) => void, openSettings?: (tab?: string) => void }
      openPendingAction()
    },
    destroy() {
      fileTabApp?.unmount()
      fileTabApp = null
      fileTabVm = null
    },
  })

  plugin.addTab({
    type: 'preview-module',
    init(this: { element: Element; data?: { name?: string; path?: string; url?: string } }) {
      this.element.innerHTML = ''
      const mount = document.createElement('div')
      mount.className = 'siyuan-cloud-preview-tab'
      this.element.appendChild(mount)
      const data = this.data || {}
      const app = createApp(PreviewTab, {
        name: String(data.name || data.path || ''),
        path: String(data.path || ''),
        url: String(data.url || ''),
      })
      app.mount(mount)
      previewModuleTabs.set(this.element, app)
    },
    destroy(this: { element: Element }) {
      previewModuleTabs.get(this.element)?.unmount()
      previewModuleTabs.delete(this.element)
      this.element.innerHTML = ''
    },
  })

  plugin.addDock({
    type: 'cloud',
    data: {},
    config: {
      position: 'RightTop',
      size: { width: 360, height: 480 },
      icon: OPENLIST_ICON_ID_APP,
      title: t('addTopBarIcon'),
      hotkey: '',
    },
    init(custom) {
      dockApp?.unmount()
      custom.element.innerHTML = ''
      const mount = document.createElement('div')
      mount.className = 'siyuan-cloud-dock'
      custom.element.appendChild(mount)
      dockApp = createApp(Dock)
      dockApp.mount(mount)
    },
    destroy() {
      dockApp?.unmount()
      dockApp = null
    },
  })

  plugin.addTopBar({
    icon: OPENLIST_APP_ICON_SVG,
    title: t('openFileManager'),
    position: 'right',
    callback: () => openFileManager(),
  })

  window._siyuan_cloud = {
    openPanel: () => openSettings(),
    openDriverDoc,
    openDock,
    openFileManager,
    openSettings,
    openPreviewModule,
    openSiyuanDoc,
  }
})
</script>
