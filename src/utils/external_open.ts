import { fetchOpenListJson, openListJson } from './request.ts'

export interface ExternalOpenRule {
  id: string
  name: string
  exts: string[]
  template: string
}

export const EXTERNAL_OPEN_PRESETS: Array<Omit<ExternalOpenRule, 'id'>> = [
  { name: 'PotPlayer', exts: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv', 'rmvb', 'm3u8'], template: 'potplayer://$url' },
  { name: 'IINA', exts: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv', 'm3u8'], template: 'iina://weblink?url=$e_url' },
  { name: 'VLC', exts: ['mp4', 'mkv', 'avi', 'mov', 'mp3', 'flac', 'wav'], template: 'vlc://$url' },
  { name: 'Infuse', exts: ['mp4', 'mkv', 'avi', 'mov', 'm4v'], template: 'infuse://x-callback-url/play?url=$e_url' },
  { name: 'Browser', exts: ['*'], template: '$url' },
]

let cachedRules: ExternalOpenRule[] | null = null

const UNSAFE_LAUNCH_SCHEME = /^\s*(?:javascript|data|vbscript):/i

export function isSafeExternalTemplate(template: string): boolean {
  const clean = String(template || '').trim()
  return !!clean && !UNSAFE_LAUNCH_SCHEME.test(clean)
}

export function parseExternalOpenRules(rawJson: string): ExternalOpenRule[] {
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(rawJson || '{}') || {}
  } catch {
    return []
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj))
    return []
  const rules: ExternalOpenRule[] = []
  let idx = 0
  for (const [extKey, apps] of Object.entries(obj)) {
    const exts = extKey.split(',').map(s => s.trim().replace(/^\./, '').toLowerCase()).filter(Boolean)
    if (!exts.length || !apps || typeof apps !== 'object')
      continue
    for (const [name, template] of Object.entries(apps as Record<string, unknown>)) {
      const cleanName = String(name || '').trim()
      const cleanTpl = String(template || '').trim()
      if (!cleanName || !isSafeExternalTemplate(cleanTpl))
        continue
      rules.push({ id: `rule-${idx++}`, name: cleanName, exts, template: cleanTpl })
    }
  }
  return rules
}

export function serializeExternalOpenRules(rules: ExternalOpenRule[]): string {
  const map: Record<string, Record<string, string>> = {}
  for (const rule of rules) {
    const name = rule.name.trim()
    const template = rule.template.trim()
    const exts = rule.exts.map(s => s.trim().replace(/^\./, '').toLowerCase()).filter(Boolean)
    if (!name || !template || !exts.length)
      continue
    const key = exts.join(',')
    if (!map[key])
      map[key] = {}
    map[key][name] = template
  }
  return JSON.stringify(map, null, 2)
}

export async function loadExternalOpenRules(force = false): Promise<ExternalOpenRule[]> {
  if (!force && cachedRules)
    return cachedRules
  try {
    const payload = await fetchOpenListJson('/api/admin/setting/get?key=external_previews')
    cachedRules = parseExternalOpenRules(String(payload?.data?.value || '{}'))
  } catch {
    cachedRules = []
  }
  return cachedRules
}

export async function saveExternalOpenRules(rules: ExternalOpenRule[]): Promise<ExternalOpenRule[]> {
  const value = serializeExternalOpenRules(rules)
  await openListJson('/api/admin/setting/save', { key: 'external_previews', value })
  cachedRules = parseExternalOpenRules(value)
  return cachedRules
}

export function getCachedExternalOpenRules(): ExternalOpenRule[] {
  return cachedRules || []
}

export function matchExternalOpenRules(fileName: string, rules = getCachedExternalOpenRules()): ExternalOpenRule[] {
  const clean = String(fileName || '').toLowerCase()
  const dot = clean.lastIndexOf('.')
  const ext = dot >= 0 ? clean.slice(dot + 1) : ''
  return rules.filter(rule => rule.exts.includes('*') || (ext && rule.exts.includes(ext)))
}

export function formatExternalOpenUrl(template: string, url: string, fileName: string): string {
  const encodedUrl = encodeURIComponent(url)
  const encodedName = encodeURIComponent(fileName)
  return template
    .replace(/\$e_durl|\$e_url/g, encodedUrl)
    .replace(/\$durl|\$url/g, url)
    .replace(/\$e_name/g, encodedName)
    .replace(/\$name/g, fileName)
}

export function launchExternalOpen(template: string, url: string, fileName: string) {
  if (!isSafeExternalTemplate(template))
    throw new Error('Blocked unsafe external open template')
  const target = formatExternalOpenUrl(template, url, fileName)
  if (UNSAFE_LAUNCH_SCHEME.test(target))
    throw new Error('Blocked unsafe external open URL')
  if (/^https?:\/\//i.test(target)) {
    window.open(target, '_blank', 'noopener')
    return
  }
  const link = document.createElement('a')
  link.href = target
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}
