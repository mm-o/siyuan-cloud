import { fetchOpenListJson, type OpenListResp } from './request'
import {
  joinOpenListPath,
  normalizeOpenListPath,
} from './file_actions'

interface DirectMount {
  addition: Record<string, any>
  address: string
  mountPath: string
}

const DIRECT_DRIVERS = new Set(['openlist', 'alist', 'alistv3', 'alist v3'])
let cachedMounts: DirectMount[] | null = null

const ok = <T>(data: T): OpenListResp<T> => ({ code: 200, message: 'success', data })
const fail = (message: string, code = 500): OpenListResp => ({ code, message, data: null })

function parseAddition(addition: any) {
  if (!addition)
    return {}
  if (typeof addition === 'object')
    return addition
  try {
    return JSON.parse(String(addition || '{}'))
  } catch {
    return {}
  }
}

function addressOf(addition: Record<string, any>) {
  const raw = String(addition.url || addition.address || addition.Address || '').trim().replace(/\/+$/, '')
  const address = raw.replace(/\/(?:admin|@manage)$/i, '')
  try {
    const url = new URL(address)
    if (url.hostname === '0.0.0.0')
      url.hostname = '127.0.0.1'
    return url.toString().replace(/\/+$/, '')
  } catch {
    return address
  }
}

function isDirectHost(address: string) {
  try {
    const host = new URL(address).hostname
    return /^(localhost|127\.0\.0\.1|0\.0\.0\.0|::1)$/i.test(host)
      || /^10\./.test(host)
      || /^192\.168\./.test(host)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  } catch {
    return false
  }
}

const mountOf = (addition: Record<string, any>, mountPath = '/'): DirectMount => ({
  addition,
  address: addressOf(addition),
  mountPath: normalizeOpenListPath(mountPath),
})

function directPath(path: string, mount: DirectMount) {
  const clean = normalizeOpenListPath(path)
  const rel = clean === mount.mountPath ? '/' : clean.slice(mount.mountPath.length).replace(/^\/+/, '')
  const root = String(mount.addition.root_folder_path || mount.addition.root_folder_id || '/')
  return normalizeOpenListPath(joinOpenListPath(root, rel))
}

function withAddress(address: string, url = '') {
  if (!url)
    return ''
  if (/^https?:\/\//i.test(url))
    return url
  return `${address}${url.startsWith('/') ? '' : '/'}${url}`
}

async function request<T>(mount: DirectMount, path: string, body?: Record<string, any>, retry = true): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (mount.addition.token || mount.addition.Token)
    headers.Authorization = String(mount.addition.token || mount.addition.Token)
  const response = await fetch(`${mount.address}/api${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body || {}),
  })
  const payload = await response.json()
  if ((payload.code === 401 || payload.code === 403) && retry && (mount.addition.username || mount.addition.Username)) {
    await login(mount)
    return request<T>(mount, path, body, false)
  }
  if (payload.code && payload.code !== 200)
    throw new Error(payload.message || `OpenList code ${payload.code}`)
  return payload.data
}

async function login(mount: DirectMount) {
  const response = await fetch(`${mount.address}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: mount.addition.username || mount.addition.Username || '',
      password: mount.addition.password || mount.addition.Password || '',
    }),
  })
  const payload = await response.json()
  if (payload.code && payload.code !== 200)
    throw new Error(payload.message || `OpenList code ${payload.code}`)
  mount.addition.token = payload.data?.token || ''
}

export async function testOpenListDirect(driver: string, addition: Record<string, any>) {
  const mount = mountOf(addition)
  if (!DIRECT_DRIVERS.has(String(driver || '').toLowerCase()) || !isDirectHost(mount.address))
    return false
  await request(mount, '/fs/list', {
    page: 1,
    per_page: 1,
    path: normalizeOpenListPath(addition.root_folder_path || addition.root_folder_id || '/'),
    password: addition.meta_password || '',
    refresh: false,
  })
  return true
}

async function directMounts() {
  if (cachedMounts)
    return cachedMounts
  const payload = await fetchOpenListJson('/api/admin/storage/list').catch(() => null)
  const storages = payload?.data?.content || payload?.data || []
  cachedMounts = storages
    .filter((item: any) => !item.disabled && DIRECT_DRIVERS.has(String(item.driver || '').toLowerCase()))
    .map((item: any) => mountOf(parseAddition(item.addition), item.mount_path || '/'))
    .filter((item: DirectMount) => isDirectHost(item.address))
    .sort((a: DirectMount, b: DirectMount) => b.mountPath.length - a.mountPath.length)
  return cachedMounts
}

async function resolveDirectMount(path: string) {
  const clean = normalizeOpenListPath(path || '/')
  return (await directMounts()).find(item => clean === item.mountPath || clean.startsWith(`${item.mountPath.replace(/\/$/, '')}/`)) || null
}

export async function clearOpenListDirectCache() {
  cachedMounts = null
}

window.addEventListener('siyuan-cloud:changed', () => {
  cachedMounts = null
})

export async function listOpenListDirect(path: string, page = 1, perPage = 0, refresh = false) {
  try {
    const mount = await resolveDirectMount(path)
    if (!mount)
      return null
    const data: any = await request(mount, '/fs/list', {
      page,
      per_page: perPage,
      path: directPath(path, mount),
      password: mount.addition.meta_password || '',
      refresh,
    })
    return ok({
      ...data,
      content: (data.content || []).map((item: any) => {
        const url = withAddress(mount.address, item.raw_url || item.url || '')
        return {
          ...item,
          path: joinOpenListPath(path, item.name),
          raw_url: item.is_dir ? '' : url,
          url: item.is_dir ? '' : url,
        }
      }),
      provider: data.provider || 'OpenList',
    })
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
}

export async function getOpenListDirect(path: string) {
  try {
    const mount = await resolveDirectMount(path)
    if (!mount)
      return null
    const data: any = await request(mount, '/fs/get', {
      path: directPath(path, mount),
      password: mount.addition.meta_password || '',
    })
    const url = withAddress(mount.address, data.raw_url || data.url || '')
    return ok({
      ...data,
      path,
      raw_url: data.is_dir ? '' : url,
      url: data.is_dir ? '' : url,
      provider: data.provider || 'OpenList',
    })
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
}
