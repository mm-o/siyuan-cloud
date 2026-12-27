import { Plugin } from 'siyuan'
import { createApp } from 'vue'
import App from './App.vue'
import { clearApiMountCache } from './utils/api'
import { setSiyuanAppId } from './utils/request'

let plugin: Plugin | null = null
export function usePlugin(pluginProps?: Plugin): Plugin {
  if (pluginProps) {
    plugin = pluginProps
  }
  if (!plugin && !pluginProps) {
    throw new Error('Siyuan Cloud plugin is not bound')
  }
  return plugin!
}

let app: ReturnType<typeof createApp> | null = null
let container: HTMLDivElement | null = null
const onGlobalChanged = () => clearApiMountCache()

export function init(plugin: Plugin) {
  usePlugin(plugin)
  setSiyuanAppId(plugin.app.appId)
  window.addEventListener('siyuan-cloud:changed', onGlobalChanged)

  container = document.createElement('div')
  container.className = 'siyuan-cloud-app'
  container.id = `${plugin.name}-app`
  app = createApp(App)
  app.mount(container)
  document.body.appendChild(container)
}

export function destroy() {
  window.removeEventListener('siyuan-cloud:changed', onGlobalChanged)
  clearApiMountCache()
  app?.unmount()
  app = null
  container?.remove()
  container = null
  setSiyuanAppId()
}
