import { parseExternalOpenRules } from '@/utils/external_open'
import { fetchOpenListJson, openListJson } from '@/utils/request'

export type ConfigImportMode = 'merge' | 'replace'

export interface ConfigBackupStorageSummary {
  mount_path: string
  driver: string
  disabled: boolean
}

export interface ConfigBackupPreview {
  config: Record<string, any>
  source: string
  exportedAt: string
  storages: ConfigBackupStorageSummary[]
  externalRuleCount: number
  settingCount: number
}

export async function fetchConfigBackup(): Promise<Record<string, any>> {
  const payload = await fetchOpenListJson('/api/admin/config/export')
  if (payload?.code && payload.code !== 200)
    throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
  return payload.data || {}
}

export function downloadConfigBackup(data: Record<string, any>) {
  const date = new Date().toISOString().slice(0, 10)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `siyuan-cloud-backup-${date}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyConfigBackup(data: Record<string, any>) {
  await navigator.clipboard.writeText(JSON.stringify(data, null, 2))
}

export function parseConfigBackup(raw: string): ConfigBackupPreview {
  let parsed: any
  try {
    parsed = JSON.parse(String(raw || '').trim())
  } catch {
    throw new Error('Invalid JSON format')
  }
  const config = parsed?.config && typeof parsed.config === 'object' ? parsed.config : parsed
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw new Error('Backup JSON must be an object')
  if (!Array.isArray(config.storages) && (!config.settings || typeof config.settings !== 'object'))
    throw new Error('Missing storages or settings in backup')

  const storages: ConfigBackupStorageSummary[] = Array.isArray(config.storages)
    ? config.storages.map((item: any) => ({
        mount_path: String(item?.mount_path || item?.mountPath || '/'),
        driver: String(item?.driver || 'Unknown'),
        disabled: !!item?.disabled,
      }))
    : []

  const settings = config.settings && typeof config.settings === 'object' ? config.settings : {}
  const externalRaw = typeof settings.external_previews === 'string' ? settings.external_previews : ''
  const externalRuleCount = externalRaw ? parseExternalOpenRules(externalRaw).length : 0

  return {
    config,
    source: String(config.source || 'OpenList / Siyuan Cloud'),
    exportedAt: String(config.exported_at || ''),
    storages,
    externalRuleCount,
    settingCount: Object.keys(settings).length,
  }
}

export async function applyConfigBackup(config: Record<string, any>, mode: ConfigImportMode) {
  const payload = await openListJson('/api/admin/config/import', { config, mode })
  if (payload?.code && payload.code !== 200)
    throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
  window.dispatchEvent(new CustomEvent('siyuan-cloud:changed'))
  return payload.data || {}
}
