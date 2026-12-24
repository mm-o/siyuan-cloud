import { normalizeResourceUrl, privateBase, r, type OpenListResp } from './request'
import {
  clearLocalMountCache,
  getLocal,
  listLocal,
} from './local_fs'
import {
  clearOpenListDirectCache,
  getOpenListDirect,
  listOpenListDirect,
} from './openlist_direct'
import { usePlugin } from '@/main'

export { clearLocalMountCache, clearOpenListDirectCache }

const normalizeFsPath = (path: string) => {
  const input = path === undefined || path === null || path === '' ? '/' : String(path)
  const normalized = (input.startsWith('/') ? input : `/${input}`).replace(/\/+/g, '/')
  return normalized === '/' ? normalized : normalized.replace(/\/+$/, '')
}

interface StoredMount {
  driver: string
  mountPath: string
  rootFolderPath: string
}

const DIRECT_MOUNT_DRIVERS = new Set(['openlist', 'alist', 'alistv3', 'alist v3'])

let cachedStoredMounts: StoredMount[] | null = null
let cachedStoredConfig: any[] | null = null

window.addEventListener('siyuan-cloud:changed', () => {
  cachedStoredMounts = null
  cachedStoredConfig = null
})

export const fsGet = (
  path: string = '/',
  password = '',
): Promise<OpenListResp> => {
  return fsGetLocalFirst(path, password)
}

async function fsGetLocalFirst(path: string, password = '') {
  const mount = await storedMountForPath(path)
  if (isSiyuanWorkspaceMount(mount))
    return fsGetKernel(path, password)
  if (isLocalMount(mount)) {
    const local = await getLocal(path)
    if (local)
      return local
  }
  if (isDirectMount(mount)) {
    const direct = await getOpenListDirect(path)
    if (direct)
      return direct
  }
  return fsGetKernel(path, password)
}

function fsGetKernel(path: string, password = '') {
  return r.post('/fs/get', {
    path,
    password,
  })
}

export const fsList = (
  path: string = '/',
  password = '',
  page = 1,
  per_page = 0,
  refresh = false,
): Promise<OpenListResp> => {
  return fsListLocalFirst(path, password, page, per_page, refresh)
}

async function fsListLocalFirst(path: string, password = '', page = 1, per_page = 0, refresh = false) {
  if (path === '/') {
    const root = await fsRootFromStoredConfig()
    if (root)
      return root
    return fsListKernel(path, password, page, per_page, refresh)
  }
  const mount = await storedMountForPath(path)
  if (isSiyuanWorkspaceMount(mount)) {
    if (!password) {
      const direct = await fsListSiyuanWorkspaceDirect(path, mount, page, per_page)
      if (direct)
        return direct
    }
    return fsListKernel(path, password, page, per_page, refresh)
  }
  if (isLocalMount(mount)) {
    const local = await listLocal(path, page, per_page)
    if (local)
      return local
  }
  if (isDirectMount(mount)) {
    const direct = await listOpenListDirect(path, page, per_page, refresh)
    if (direct)
      return direct
  }
  return fsListKernel(path, password, page, per_page, refresh)
}

function fsListKernel(path: string, password = '', page = 1, per_page = 0, refresh = false) {
  return r.post('/fs/list', {
    path,
    password,
    page,
    per_page,
    refresh,
  })
}

export const fsSearch = (
  parent: string = '/',
  keywords = '',
  scope = 0,
  page = 1,
  per_page = 200,
  password = '',
): Promise<OpenListResp> => {
  return r.post('/fs/search', {
    parent,
    keywords,
    scope,
    page,
    per_page,
    password,
  })
}

async function fsRootFromStoredConfig(): Promise<OpenListResp | null> {
  return storageRootResp(await storedConfigStorages())
}

async function storedConfigStorages(): Promise<any[]> {
  if (cachedStoredConfig)
    return cachedStoredConfig
  for (const name of ['config.json', 'siyuan-cloud/state.json']) {
    try {
      const value = await usePlugin().loadData(name)
      const config = value && typeof value === 'object' ? value : value ? JSON.parse(String(value)) : null
      if (Array.isArray(config?.storages)) {
        return cachedStoredConfig = config.storages
      }
    } catch {}
  }
  return cachedStoredConfig = []
}

function storageRootResp(storages: any[] = []): OpenListResp | null {
  const seen = new Set<string>()
  const content = []
  const now = new Date().toISOString()
  for (const storage of Array.isArray(storages) ? storages : []) {
    const name = storage?.disabled ? '' : String(storage?.mount_path || storage?.mountPath || '/').split('/').filter(Boolean)[0]
    const key = name.toLowerCase()
    if (!name || seen.has(key))
      continue
    seen.add(key)
    content.push({ name, path: `/${name}`, is_dir: true, size: 0, modified: now, created: now, provider: 'mount' })
  }
  return content.length ? { code: 200, message: 'success', data: { content, total: content.length, readme: '', header: '', write: false, write_content_bypass: false, provider: 'mount', direct_upload_tools: [] } } : null
}

async function storedMounts(): Promise<StoredMount[]> {
  if (cachedStoredMounts)
    return cachedStoredMounts
  cachedStoredMounts = (await storedConfigStorages())
    .filter((storage: any) => !storage?.disabled)
    .map(storageMount)
    .filter((mount: StoredMount) => mount.mountPath !== '/')
    .sort((a: StoredMount, b: StoredMount) => b.mountPath.length - a.mountPath.length)
  return cachedStoredMounts
}

async function storedMountForPath(path: string) {
  const clean = normalizeFsPath(path || '/')
  return (await storedMounts()).find(mount => clean === mount.mountPath || clean.startsWith(`${mount.mountPath}/`)) || null
}

function isSiyuanWorkspaceMount(mount: StoredMount | null) {
  return String(mount?.driver || '').toLowerCase() === 'siyuanworkspace'
}

function isLocalMount(mount: StoredMount | null) {
  return String(mount?.driver || '').toLowerCase() === 'local'
}

function isDirectMount(mount: StoredMount | null) {
  return DIRECT_MOUNT_DRIVERS.has(String(mount?.driver || '').toLowerCase())
}

function storageMount(storage: any): StoredMount {
  const addition = storageAddition(storage)
  return {
    driver: String(storage?.driver || ''),
    mountPath: normalizeFsPath(storage?.mount_path || storage?.mountPath || '/'),
    rootFolderPath: String(addition.root_folder_path || addition.rootFolderPath || '/@workspace'),
  }
}

function storageAddition(storage: any) {
  const addition = storage?.addition_json || storage?.addition || {}
  if (addition && typeof addition === 'object')
    return addition
  try {
    return JSON.parse(String(addition || '{}'))
  } catch {
    return {}
  }
}

async function fsListSiyuanWorkspaceDirect(path: string, mount: StoredMount, page = 1, per_page = 0): Promise<OpenListResp | null> {
  try {
    const apiPath = siyuanWorkspaceReadDirPath(path, mount)
    const response = await fetch('/api/file/readDir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: apiPath }),
    })
    if (!response.ok)
      return null
    const payload = await response.json()
    if (payload?.code !== 0 || !Array.isArray(payload?.data))
      return null
    const content = payload.data
      .filter((item: any) => item && item.name)
      .map((item: any) => siyuanWorkspaceDirectObj(path, apiPath, item))
    return {
      code: 200,
      message: 'success',
      data: {
        content: pageItems(content, page, per_page),
        total: content.length,
        readme: '',
        header: '',
        write: false,
        write_content_bypass: false,
        provider: 'siyuan-workspace',
        direct_upload_tools: [],
      },
    }
  } catch {
    return null
  }
}

function siyuanWorkspaceReadDirPath(path: string, mount: StoredMount) {
  const clean = normalizeFsPath(path || '/')
  const rel = clean === mount.mountPath
    ? ''
    : clean.slice(mount.mountPath.length).replace(/^\/+/, '')
  const root = normalizeFsPath(mount.rootFolderPath || '/@workspace').replace(/^\/@workspace\/?/, '').replace(/^\/+/, '')
  return [root, rel].filter(Boolean).join('/')
}

function siyuanWorkspaceDirectObj(dirPath: string, apiDirPath: string, item: any) {
  const isDir = !!(item.isDir || item.is_dir)
  const path = normalizeFsPath(`${dirPath}/${item.name}`)
  const updated = Number(item.updated || 0)
  const modified = new Date((updated > 1e12 ? updated : updated * 1000) || Date.now()).toISOString()
  const rawUrl = isDir ? '' : siyuanWorkspacePublicUrl(`${apiDirPath}/${item.name}`) || openListDownloadRoute(path)
  return {
    name: item.name,
    path,
    size: Number(item.size || 0),
    is_dir: isDir,
    modified,
    created: modified,
    sign: '',
    thumb: '',
    raw_url: rawUrl,
    provider: 'siyuan-workspace',
  }
}

function pageItems<T>(items: T[], page = 1, per_page = 0) {
  const size = Number(per_page || 0)
  if (size <= 0)
    return items
  const current = Math.max(1, Number(page || 1))
  return items.slice((current - 1) * size, current * size)
}

export const indexBuild = (): Promise<OpenListResp> => r.post('/admin/index/build')

export const indexProgress = (): Promise<OpenListResp> => r.get('/admin/index/progress')

export const fsOther = (body: {
  path: string
  method: string
  data?: Record<string, any>
  password?: string
}): Promise<OpenListResp> => {
  return r.post('/fs/other', body)
}

export function openListAbsoluteUrl(url: string, options: { escapeHash?: boolean, escapeQuestion?: boolean } = {}) {
  if (!url)
    return ''
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url))
    return normalizeResourceUrl(url, options)
  return normalizeResourceUrl(`${location.origin}${url.startsWith('/') ? '' : '/'}${url}`, options)
}

export function openListStableUrl(url: string, options: { escapeHash?: boolean, escapeQuestion?: boolean } = {}) {
  if (!url)
    return ''
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url))
    return normalizeResourceUrl(url, options)
  return normalizeResourceUrl(`${url.startsWith('/') ? '' : '/'}${url}`, options)
}

export function siyuanWorkspacePublicUrl(path: string) {
  const parts = String(path || '').split('/').filter(Boolean)
  const index = parts.indexOf('data')
  return index >= 0 && parts.length > index + 2 ? `/${parts.slice(index + 1).join('/')}` : ''
}

function openListDownloadRoute(path: string, data: Record<string, any> = {}) {
  const sign = data.sign ? `?sign=${encodeURIComponent(String(data.sign))}` : ''
  const route = openListAbsoluteUrl(`${privateBase}/d${path}`, { escapeHash: true, escapeQuestion: true })
  return `${route}${sign}`
}

export async function resolveOpenListFile(path: string, password = '') {
  const mount = await storedMountForPath(path)
  if (isLocalMount(mount)) {
    const local = await getLocal(path)
    if (local?.code === 200) {
      const data = local.data || {}
      const url = String(data.raw_url || data.url || '')
      return {
        ...data,
        path,
        raw_url: url,
        d_url: normalizeResourceUrl(url),
        url: normalizeResourceUrl(url),
      }
    }
  }
  if (isDirectMount(mount)) {
    const direct = await getOpenListDirect(path)
    if (direct?.code === 200) {
      const data = direct.data || {}
      const url = String(data.raw_url || data.url || '')
      return {
        ...data,
        path,
        raw_url: url,
        d_url: normalizeResourceUrl(url),
        url: normalizeResourceUrl(url),
      }
    }
  }
  return resolveOpenListFileKernel(path, password)
}

async function resolveOpenListFileKernel(path: string, password = '') {
  const payload = await fsGetKernel(path, password)
  if (payload.code !== 200)
    throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
  const data = payload.data || {}
  const dUrl = openListDownloadRoute(path, data)
  return {
    ...data,
    path,
    raw_url: String(data.raw_url || data.url || ''),
    d_url: dUrl,
    url: data.raw_url || data.url ? openListAbsoluteUrl(String(data.raw_url || data.url)) : dUrl,
  }
}
