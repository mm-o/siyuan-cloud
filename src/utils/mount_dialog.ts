import { Dialog, type Plugin } from 'siyuan'
import { createApp } from 'vue'
import MountForm from '@/components/MountForm.vue'

export function openMountDialog(options: {
  plugin: Plugin
  storage?: any
  onSaved?: () => void
}) {
  const { plugin, storage, onSaved } = options
  const t = (key: string) => String((plugin.i18n as Record<string, string>)?.[key] || key)
  const title = storage?.id ? `${t('mountEdit')} #${storage.id}` : t('mountAdd')

  let app: ReturnType<typeof createApp> | null = null
  const dialog = new Dialog({
    title,
    content: '<div class="ol-mount-dialog-root"></div>',
    width: 'min(580px, 92vw)',
    height: 'auto',
    destroyCallback() {
      app?.unmount()
      app = null
    },
  })

  const root = dialog.element.querySelector('.ol-mount-dialog-root')
  if (!root)
    return dialog

  app = createApp(MountForm, {
    plugin,
    storage,
    onClose: () => dialog.destroy(),
    onSaved: () => {
      onSaved?.()
      dialog.destroy()
    },
  })
  app.mount(root)
  return dialog
}
