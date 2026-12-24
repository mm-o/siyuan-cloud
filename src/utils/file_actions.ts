import {
  Menu,
  showMessage,
} from 'siyuan'
import {
  launchExternalOpen,
  matchExternalOpenRules,
  type ExternalOpenRule,
} from '@/utils/external_open'
import {
  escapeHtml,
  itemStableUrl,
  normalizeOpenListPath,
  openListFileKind,
  openListPluginOpenUrl,
  type OpenListUrlItem,
} from '@/utils/file_ui'

export { normalizeOpenListPath } from '@/utils/file_ui'

export interface OpenListFileItem {
  name: string
  size?: number
  is_dir: boolean
  path?: string
  parent?: string
  modified?: string
  raw_url?: string
  url?: string
}

export const joinOpenListPath = (dir: string, name: string) =>
  normalizeOpenListPath(`${normalizeOpenListPath(dir)}/${String(name || '').replace(/^\/+/, '')}`)

export const parentOpenListPath = (path: string) => {
  const clean = normalizeOpenListPath(path)
  if (clean === '/')
    return '/'
  return clean.slice(0, clean.lastIndexOf('/')) || '/'
}

export const itemOpenListPath = (item: OpenListFileItem, currentPath: string) =>
  item.path ? normalizeOpenListPath(item.path) : joinOpenListPath(currentPath, item.name)

export async function copyOpenListItemLink<T extends OpenListFileItem & OpenListUrlItem>(options: {
  item: T
  path: string
  t: (key: string) => string
}) {
  await navigator.clipboard?.writeText(openListDocumentLink(options))
  showMessage(options.t('linkCopied'), 2000)
}

const escapeMdText = (value: string) => value.replace(/([\\[\]])/g, '\\$1')

export function openListDocumentLink<T extends OpenListUrlItem & { name: string; is_dir?: boolean }>(options: {
  item: T
  path: string
}) {
  const name = escapeMdText(options.item.name)
  const kind = openListFileKind(options.item.name, options.item.is_dir)
  if (kind === 'image')
    return `![${name}](${itemStableUrl(options.item, options.path)})`
  if (kind === 'audio' || kind === 'video')
    // 文档里必须是浏览器能直接加载的地址，siyuan-cloud:// 只有思播的 playItem 认识
    return `<${kind} controls src="${escapeHtml(itemStableUrl(options.item, options.path))}"></${kind}>`
  return `[${name}](${openListPluginOpenUrl(options.path)})`
}

export function openListDragHtml(markdown: string) {
  const link = /^(!?)\[(.*)]\((.*)\)$/.exec(markdown)
  if (!link)
    return markdown
  return link[1]
    ? `<img alt="${escapeHtml(link[2])}" src="${escapeHtml(link[3])}">`
    : `<a href="${escapeHtml(link[3])}">${escapeHtml(link[2])}</a>`
}

export function openOpenListFileItemMenu(options: {
  event: MouseEvent
  item: OpenListFileItem
  isSelected?: (item: OpenListFileItem) => boolean
  selectOnly?: (item: OpenListFileItem) => void
  openFile: (item: OpenListFileItem) => void | Promise<void>
  copyLink: (item: OpenListFileItem, path: string) => void | Promise<void>
  resolveUrl?: (path: string) => Promise<string>
  deleteMount?: () => void | Promise<void>
  itemPath: (item: OpenListFileItem) => string
  t: (key: string) => string
}) {
  if (options.isSelected && options.selectOnly && !options.isSelected(options.item))
    options.selectOnly(options.item)
  const menu = new Menu('siyuan-cloud-file-item')
  const path = options.itemPath(options.item)
  menu.addItem({
    icon: options.item.is_dir ? 'iconFolder' : 'iconOpen',
    label: options.t('open'),
    click: () => options.openFile(options.item),
  })
  if (!options.item.is_dir && options.resolveUrl) {
    const rules = matchExternalOpenRules(options.item.name)
    if (rules.length) {
      const runExternal = async (rule: ExternalOpenRule) => {
        try {
          const url = await options.resolveUrl!(path)
          if (!url)
            throw new Error('Empty file URL')
          launchExternalOpen(rule.template, url, options.item.name)
        } catch (error) {
          showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
        }
      }
      if (rules.length <= 2) {
        for (const rule of rules) {
          menu.addItem({
            icon: 'iconOpenWindow',
            label: `${options.t('externalOpenWith')} ${rule.name}`,
            click: () => void runExternal(rule),
          })
        }
      } else {
        menu.addItem({
          icon: 'iconOpenWindow',
          label: options.t('externalOpen'),
          submenu: rules.map(rule => ({
            icon: 'iconOpenWindow',
            label: rule.name,
            click: () => void runExternal(rule),
          })),
        })
      }
    }
  }
  menu.addItem({
    icon: 'iconLink',
    label: options.t('copyLink'),
    click: () => options.copyLink(options.item, path),
  })
  if (options.deleteMount) {
    menu.addSeparator({ id: 'separator_remove' })
    menu.addItem({ icon: 'iconTrashcan', label: options.t('deleteFile'), click: () => options.deleteMount?.() })
  }
  menu.open({ x: options.event.clientX, y: options.event.clientY })
}
