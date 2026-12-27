import { confirm, showMessage, type Plugin } from 'siyuan'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { fetchOpenListJson, openListJson } from '@/utils/request'
import { testOpenListDirect } from '@/utils/openlist_direct'

export interface DriverField {
  name: string
  type: string
  default?: string
  options?: string
  required?: boolean
  help?: string
}

export interface DriverInfo {
  common?: DriverField[]
  additional?: DriverField[]
  config?: Record<string, any>
}

const QR_SESSION_KEYS = [
  'query_token', 'QueryToken', 'access_token', 'AccessToken', 'refresh_token', 'RefreshToken',
  'temp_uuid', 'TempUuid', 'qrcode_token', 'QRCodeToken', 'qrcode_sign', 'QRCodeSign',
  'qrcode_time', 'QRCodeTime', 'qrcode_content', 'QRCodeContent', 'qrcode_cookie', 'QRCodeCookie',
]
const COOKIE_OR_QR_DRIVERS = new Set(['115 Cloud', '115 Share'])
const ZH_OPTION_LABELS: Record<string, string> = {
  password: '密码', qrcode: '二维码', personal: '个人云', family: '家庭云',
  stream: '普通上传', rapid: '秒传', old: '旧版上传', default: '默认',
  resource: '资源库', backup: '备份盘', trash: '移入回收站', delete: '直接删除',
  official: '官方', crack: '破解', crack_video: '视频破解',
  download: '下载链接', streaming: '流式链接',
  asc: '升序', desc: '降序', ASC: '升序', DESC: '降序', none: '不排序',
  name: '名称', file_name: '文件名', filename: '文件名',
  size: '大小', file_size: '文件大小', filesize: '文件大小', file_type: '文件类型',
  time: '时间', updated_at: '更新时间', created_at: '创建时间',
  lastOpTime: '最后操作时间', user_utime: '用户更新时间',
  sharepoint: 'SharePoint', other: '其它', alipanTV: '阿里云盘 TV',
}

const humanizeOption = (option: string) => option.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase())

export function createTranslator(plugin: Plugin) {
  const t = (key: string) => String((plugin.i18n as Record<string, string>)?.[key] || key)
  const tFallback = (key: string, fallback = '') => {
    const value = (plugin.i18n as Record<string, string>)?.[key]
    return value === undefined ? fallback : String(value)
  }
  return { t, tFallback }
}

export function normalizeDriverName(value: string) {
  const driver = String(value || '').trim()
  if (!driver)
    return 'OpenList'
  if (/^alist\s*v3$/i.test(driver))
    return 'AListV3'
  if (/^alist$/i.test(driver))
    return 'AList'
  if (/^aliyundriveopen$/i.test(driver))
    return 'AliyundriveOpen'
  if (/^aliyundriveshare$/i.test(driver))
    return 'AliyundriveShare'
  if (/^aliyundrive$/i.test(driver))
    return 'Aliyundrive'
  if (/^baidunetdisk$/i.test(driver))
    return 'BaiduNetdisk'
  if (/^googledrive$/i.test(driver))
    return 'GoogleDrive'
  if (/^googlephoto$/i.test(driver))
    return 'GooglePhoto'
  if (/^onedriveapp$/i.test(driver))
    return 'OnedriveAPP'
  if (/^onedrive$/i.test(driver))
    return 'Onedrive'
  if (/^webdav$/i.test(driver))
    return 'WebDav'
  if (/^s3$/i.test(driver))
    return 'S3'
  if (/^doge$/i.test(driver))
    return 'Doge'
  if (/^123pan$/i.test(driver) || /^123$/i.test(driver))
    return '123Pan'
  if (/^123open$/i.test(driver))
    return '123Open'
  if (/^189cloud$/i.test(driver))
    return '189Cloud'
  if (/^115cloud$/i.test(driver))
    return '115 Cloud'
  if (/^115open$/i.test(driver))
    return '115 Open'
  if (/^115share$/i.test(driver))
    return '115 Share'
  return driver
}

export function notifyMountsChanged() {
  window.dispatchEvent(new CustomEvent('siyuan-cloud:changed'))
}

export function useMountList(plugin: Plugin) {
  const { t, tFallback } = createTranslator(plugin)
  const verifyStorages = ref<any[]>([])

  const driverDisplayName = (value: string) => {
    const driver = normalizeDriverName(value)
    return tFallback(`driverName.${driver}`, driver)
  }

  function storageDescription(item: any) {
    return [
      item?.remark || item?.addition?.remark || '',
      item?.id ? `id=${item.id}` : '',
    ].filter(Boolean).join(' / ')
  }

  function storageTags(item: any) {
    const driver = driverDisplayName(String(item?.driver || item?.type || 'OpenList'))
    const statusText = String(item?.disabled ? t('disabled') : item?.status || 'work')
    const statusClass = item?.disabled || /fail|error|disabled|offline/i.test(statusText)
      ? 'b3-chip--error'
      : /work|ready|ok|success|enable/i.test(statusText)
        ? 'b3-chip--success'
        : 'b3-chip--warning'
    return [
      { key: 'driver', text: driver, className: 'b3-chip--info' },
      { key: 'status', text: statusText, className: statusClass },
    ]
  }

  async function refreshMounts() {
    const payload = await fetchOpenListJson('/api/admin/storage/list')
    verifyStorages.value = payload.data?.content || payload.data || []
    return verifyStorages.value
  }

  async function toggleMount(item: any) {
    const id = Number(item.id)
    if (!id)
      return
    await openListJson(item.disabled ? '/api/admin/storage/enable' : '/api/admin/storage/disable', { id })
    await refreshMounts()
    notifyMountsChanged()
  }

  async function deleteMount(item: any) {
    const id = Number(item.id)
    if (!id)
      return
    confirm(t('mountDelete'), `${t('mountDelete')} ${item.mount_path || `#${id}`}?`, async () => {
      await openListJson('/api/admin/storage/delete', { id })
      await refreshMounts()
      notifyMountsChanged()
    })
  }

  return {
    t,
    tFallback,
    verifyStorages,
    driverDisplayName,
    storageDescription,
    storageTags,
    refreshMounts,
    toggleMount,
    deleteMount,
  }
}

export function useMountForm(plugin: Plugin) {
  const { t, tFallback } = createTranslator(plugin)
  const verifyMountPath = ref('/')
  const verifyDriver = ref('SiYuanWorkspace')
  const verifyAddition = ref('{}')
  const verifyIndexEnabled = ref(true)
  const selectedStorageId = ref<number | null>(null)
  const selectedStorage = ref<any | null>(null)
  const driverOptions = ref(['SiYuanWorkspace'])
  const driverInfo = ref<DriverInfo | null>(null)
  const driverForm = ref<Record<string, any>>({})
  const mountCreating = ref(false)
  const mountCreateOk = ref(false)
  const mountCreateResult = ref('')
  const mountFormOpen = ref(false)
  const driverVerifyQr = ref('')
  const driverVerifyMessage = ref('')
  const driverVerifyPolling = ref(false)
  const driverVerifySmsCode = ref('')
  const driverVerifySmsContext = ref<Record<string, any> | null>(null)
  const driverVerifySmsRequired = ref(false)
  let driverVerifyTimer: number | undefined
  let loadingMountEdit = false

  const driverDisplayName = (value: string) => {
    const driver = normalizeDriverName(value)
    return tFallback(`driverName.${driver}`, driver)
  }

  function driverNote(value: string, fallback = '') {
    const driver = normalizeDriverName(value)
    const translated = tFallback(`driverNote.${driver}`, '')
    if (translated)
      return translated
    if (/placeholder|notimplement|remain|metadata/i.test(fallback))
      return t('driverRuntimePartial')
    if (/runtime|ported|wired|ports/i.test(fallback))
      return t('driverRuntimePorted')
    return fallback || t('driverMetadataOnly')
  }

  function defaultMountPathForDriver(driver: string) {
    const name = driverDisplayName(driver).replace(/[\\/:*?"<>|#]/g, '').trim()
    return `/${name || normalizeDriverName(driver)}`
  }

  function fieldLabel(field: DriverField) {
    return tFallback(`driverField.${field.name}`, field.name)
  }

  function fieldHelp(field: DriverField) {
    const driver = normalizeDriverName(verifyDriver.value)
    return tFallback(`driverFieldHelp.${driver}.${field.name}`, tFallback(`driverFieldHelp.${field.name}`, field.help || ''))
  }

  function fieldOptions(field: DriverField) {
    return String(field.options || '').split(',').map(item => item.trim()).filter(Boolean)
  }

  function fieldOptionLabel(field: DriverField, option: string) {
    const fallback = t('addTopBarIcon') === '思盘' ? ZH_OPTION_LABELS[option] || humanizeOption(option) : humanizeOption(option)
    return tFallback(`driverFieldOption.${field.name}.${option}`, fallback)
  }

  const driverFields = computed(() => {
    const info = driverInfo.value
    if (!info)
      return []
    const seen = new Set<string>()
    return [...(info.common || []), ...(info.additional || [])].filter((item) => {
      if (!item?.name || seen.has(item.name))
        return false
      seen.add(item.name)
      return true
    })
  })

  const driverQrLoginAvailable = computed(() => {
    const driver = normalizeDriverName(verifyDriver.value)
    return driverFields.value.some(field => ['query_token', 'qrcode_token'].includes(field.name))
      || driverForm.value.login_type === 'qrcode'
      || ['QuarkTV', 'UCTV', '189CloudTV'].includes(driver)
  })

  const driverVerifyQrSrc = computed(() =>
    driverVerifyQr.value
      ? driverVerifyQr.value.startsWith('data:image/')
        ? driverVerifyQr.value
        : `data:image/jpeg;base64,${driverVerifyQr.value.replace(/^data:image\/[^;]+;base64,/, '')}`
      : '',
  )

  function normalizeFieldValue(field: DriverField, value: any) {
    if (field.type === 'bool')
      return value === true || value === 'true'
    if (field.type === 'number' || field.type === 'float')
      return value === '' || value === undefined ? '' : Number(value)
    return value ?? ''
  }

  function defaultDriverForm(info: DriverInfo) {
    const next: Record<string, any> = {}
    for (const field of [...(info.common || []), ...(info.additional || [])]) {
      if (field?.name)
        next[field.name] = normalizeFieldValue(field, field.default ?? '')
    }
    return next
  }

  function parseAddition(addition: any) {
    if (!addition)
      return {}
    if (typeof addition === 'object')
      return addition
    return JSON.parse(String(addition || '{}'))
  }

  function additionFromForm(preserve = true) {
    const addition: Record<string, any> = preserve ? parseAddition(verifyAddition.value) : {}
    for (const field of driverFields.value) {
      const value = normalizeFieldValue(field, driverForm.value[field.name])
      if (field.type === 'bool' || value !== '')
        addition[field.name] = value
    }
    return addition
  }

  function syncJsonFromForm(preserve = true) {
    verifyAddition.value = JSON.stringify(additionFromForm(preserve), null, 2)
  }

  function syncFormFromJson() {
    const raw = JSON.parse(verifyAddition.value || '{}')
    const next = defaultDriverForm(driverInfo.value || {})
    for (const field of driverFields.value) {
      if (Object.prototype.hasOwnProperty.call(raw, field.name))
        next[field.name] = normalizeFieldValue(field, raw[field.name])
    }
    driverForm.value = next
  }

  function syncAddition(clearQrSession = false) {
    const addition = additionFromForm()
    if (clearQrSession) {
      for (const key of QR_SESSION_KEYS)
        delete addition[key]
      if (driverFields.value.some(field => field.name === 'qrcode_token') && driverFields.value.some(field => field.name === 'cookie'))
        delete addition.cookie
    }
    verifyAddition.value = JSON.stringify(addition, null, 2)
    syncFormFromJson()
    return addition
  }

  function validateMountAddition(addition: Record<string, any>) {
    if (COOKIE_OR_QR_DRIVERS.has(normalizeDriverName(verifyDriver.value)) && !String(addition.cookie || '').trim() && !String(addition.qrcode_token || '').trim())
      throw new Error(t('driverValidation.115CloudLoginRequired'))
  }

  async function applyDriverTestData(data: any) {
    if (data?.addition) {
      verifyAddition.value = JSON.stringify(data.addition, null, 2)
      syncFormFromJson()
    }
    const verify = data?.verify || {}
    if (verify.type === 'sms') {
      driverVerifySmsRequired.value = true
      driverVerifySmsContext.value = verify.second_context || null
      const mobile = verify.show_name || verify.mobile || ''
      driverVerifyMessage.value = mobile ? `${t('smsCodeSent')}: ${mobile}` : t('smsCodeRequired')
      return
    }
    const qrValue = verify.qr_src || verify.qr_data || ''
    if (qrValue) {
      driverVerifyQr.value = qrValue
    } else if (verify.qr_text) {
      driverVerifyQr.value = await QRCode.toDataURL(verify.qr_text, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 200,
      })
    }
    if (driverVerifyQr.value) {
      driverVerifyMessage.value = (
        verify.status === 'scanned'
          ? tFallback('qrScannedPrompt', t('qrScanPrompt'))
          : verify.status === 'expired' || verify.status === 'canceled'
            ? (verify.message || tFallback('qrExpiredPrompt', t('qrScanPrompt')))
            : (verify.message || t('qrScanPrompt'))
      )
    } else if (verify.type === 'qrcode' && verify.message) {
      driverVerifyMessage.value = verify.message
    }
  }

  async function requestDriverTest(addition: Record<string, any>, verify?: Record<string, any>) {
    const payload = await fetchOpenListJson('/api/admin/driver/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ driver: verifyDriver.value, addition, verify }),
    })
    await applyDriverTestData(payload.data)
    return payload
  }

  function driverTestPayloadError(payload: any) {
    const status = String(payload.data?.verify?.status || '')
    const pending = ['waiting', 'pending', 'scanned'].includes(status)
    return pending ? (payload.data?.verify?.message || t('qrScanPrompt')) : (payload.message || `Siyuan Cloud code ${payload.code}`)
  }

  function stopDriverQrPolling() {
    if (driverVerifyTimer)
      window.clearInterval(driverVerifyTimer)
    driverVerifyTimer = undefined
    driverVerifyPolling.value = false
  }

  function startDriverQrPolling() {
    stopDriverQrPolling()
    driverVerifyPolling.value = true
    driverVerifyTimer = window.setInterval(async () => {
      try {
        const addition = parseAddition(verifyAddition.value)
        const payload = await requestDriverTest(addition, { type: 'qrcode' })
        if (payload.code === 200) {
          stopDriverQrPolling()
          driverVerifyQr.value = ''
          driverVerifyMessage.value = t('qrLoginDone')
          mountCreateOk.value = true
          mountCreateResult.value = `${t('qrLoginDone')} / ${t('mountCreating')}`
          showMessage(t('qrLoginDone'))
          if (await saveMount({ skipDriverTest: true }))
            closeMountForm()
        } else if (['expired', 'canceled'].includes(String(payload.data?.verify?.status || ''))) {
          stopDriverQrPolling()
        } else if (!['waiting', 'pending', 'scanned'].includes(String(payload.data?.verify?.status || ''))) {
          stopDriverQrPolling()
          const message = driverTestPayloadError(payload)
          mountCreateOk.value = false
          mountCreateResult.value = message
          driverVerifyMessage.value = message
        }
      } catch (error) {
        stopDriverQrPolling()
        const message = error instanceof Error ? error.message : String(error)
        mountCreateOk.value = false
        mountCreateResult.value = message
        driverVerifyMessage.value = message
      }
    }, 2500)
  }

  async function refreshDriverQrCode() {
    if (mountCreating.value)
      return
    mountCreating.value = true
    mountCreateOk.value = false
    mountCreateResult.value = t('qrRefreshing')
    driverVerifyQr.value = ''
    driverVerifyMessage.value = ''
    stopDriverQrPolling()
    try {
      const payload = await requestDriverTest(syncAddition(true))
      if (payload.code === 200) {
        mountCreateOk.value = true
        mountCreateResult.value = t('driverTestPassed')
        driverVerifyMessage.value = t('qrLoginDone')
        return
      }
      if (!driverVerifyQr.value)
        throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
      mountCreateOk.value = true
      mountCreateResult.value = t('qrScanPrompt')
      startDriverQrPolling()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      mountCreateOk.value = false
      mountCreateResult.value = message
      driverVerifyMessage.value = message
    } finally {
      mountCreating.value = false
    }
  }

  async function submitDriverSmsCode() {
    if (mountCreating.value || !driverVerifySmsCode.value.trim())
      return
    mountCreating.value = true
    mountCreateOk.value = false
    mountCreateResult.value = t('smsVerifying')
    try {
      const addition = parseAddition(verifyAddition.value)
      const secondContext = driverVerifySmsContext.value
      const payload = await requestDriverTest(addition, {
        type: 'sms',
        sms_code: driverVerifySmsCode.value.trim(),
        second_context: secondContext,
      })
      if (payload.code && payload.code !== 200)
        throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
      await applyDriverTestData(payload.data)
      driverVerifySmsCode.value = ''
      driverVerifySmsContext.value = null
      driverVerifySmsRequired.value = false
      driverVerifyMessage.value = t('smsLoginDone')
      mountCreateOk.value = true
      mountCreateResult.value = `${t('smsLoginDone')} / ${t('mountCreating')}`
      showMessage(t('smsLoginDone'))
      mountCreating.value = false
      if (await saveMount({ skipDriverTest: true }))
        closeMountForm()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      mountCreateOk.value = false
      mountCreateResult.value = message
      driverVerifyMessage.value = message
      showMessage(message, 3000, 'error')
    } finally {
      mountCreating.value = false
    }
  }

  async function loadDriverInfo() {
    try {
      stopDriverQrPolling()
      driverVerifyQr.value = ''
      driverVerifyMessage.value = ''
      driverVerifySmsCode.value = ''
      driverVerifySmsContext.value = null
      driverVerifySmsRequired.value = false
      const payload = await fetchOpenListJson(`/api/admin/driver/info?driver=${encodeURIComponent(verifyDriver.value)}`)
      driverInfo.value = payload.data || null
      driverForm.value = defaultDriverForm(driverInfo.value || {})
      syncJsonFromForm(false)
      mountCreateResult.value = ''
      mountCreateOk.value = false
    } catch (error) {
      driverInfo.value = null
      driverForm.value = {}
      verifyAddition.value = '{}'
      showMessage(error instanceof Error ? error.message : String(error), 3000, 'error')
    }
  }

  async function loadDriverInfoForEdit(driver: string) {
    const payload = await fetchOpenListJson(`/api/admin/driver/info?driver=${encodeURIComponent(driver)}`)
    driverInfo.value = payload.data || null
    driverForm.value = defaultDriverForm(driverInfo.value || {})
  }

  function driverHasQrSession(addition: Record<string, any>) {
    return driverFields.value.some(field => field.name === 'qrcode_token')
      && !!String(addition.qrcode_token || addition.QRCodeToken || '').trim()
      && !String(addition.cookie || addition.Cookie || '').trim()
  }

  async function tryDriverTest(addition: Record<string, any>) {
    if (await testOpenListDirect(verifyDriver.value, addition))
      return t('driverTestPassed')
    const payload = await requestDriverTest(addition, driverHasQrSession(addition) ? { type: 'qrcode' } : undefined)
    if (payload.code === 501 || payload.message?.includes('does not expose a test method yet') || payload.message?.includes('not found'))
      return ''
    if (payload.code && payload.code !== 200)
      throw new Error(driverTestPayloadError(payload))
    if (payload.data?.addition)
      Object.assign(addition, payload.data.addition)
    driverVerifySmsRequired.value = false
    const user = payload.data?.user || {}
    return user.nickname ? `${t('driverTestPassed')}: ${user.nickname}` : t('driverTestPassed')
  }

  async function saveMount(options: { skipDriverTest?: boolean } = {}) {
    if (mountCreating.value)
      return false
    mountCreating.value = true
    mountCreateOk.value = false
    mountCreateResult.value = t('mountCreating')
    try {
      const addition = syncAddition()
      validateMountAddition(addition)
      const testMessage = options.skipDriverTest ? '' : await tryDriverTest(addition)
      const isUpdate = !!selectedStorageId.value
      const storagePath = isUpdate ? '/api/admin/storage/update' : '/api/admin/storage/create'
      const storageBody = isUpdate
        ? {
            ...(selectedStorage.value || {}),
            id: selectedStorageId.value,
            mount_path: verifyMountPath.value,
            driver: verifyDriver.value,
            addition,
            disable_index: !verifyIndexEnabled.value,
            status: selectedStorage.value?.status || 'work',
            disabled: !!selectedStorage.value?.disabled,
          }
        : {
            mount_path: verifyMountPath.value,
            driver: verifyDriver.value,
            addition,
            disable_index: !verifyIndexEnabled.value,
            order: 0,
          }
      const payload = await openListJson(storagePath, storageBody)
      mountCreateOk.value = true
      const title = isUpdate ? t('mountUpdate') : t('mountAdd')
      mountCreateResult.value = [
        testMessage,
        `${t(isUpdate ? 'mountUpdatePassed' : 'mountCreatePassed')}: id=${isUpdate ? selectedStorageId.value : payload.data?.id ?? ''}, path=${verifyMountPath.value}`,
      ].filter(Boolean).join(' / ')
      showMessage(`${title}: ${mountCreateResult.value}`)
      notifyMountsChanged()
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      mountCreateResult.value = message
      return false
    } finally {
      mountCreating.value = false
    }
  }

  async function loadDriverOptions() {
    try {
      const payload = await fetchOpenListJson('/api/admin/driver/names')
      if (Array.isArray(payload.data) && payload.data.length)
        driverOptions.value = payload.data
      if (loadingMountEdit || selectedStorageId.value)
        return
      if (!driverOptions.value.includes(verifyDriver.value))
        verifyDriver.value = driverOptions.value[0] || 'SiYuanWorkspace'
      if (!driverInfo.value)
        await loadDriverInfo()
    } catch {
      driverOptions.value = ['SiYuanWorkspace']
    }
  }

  async function openAddMount() {
    selectedStorageId.value = null
    selectedStorage.value = null
    mountCreateOk.value = false
    mountCreateResult.value = ''
    verifyIndexEnabled.value = true
    mountFormOpen.value = true
    await loadDriverOptions()
    verifyMountPath.value = defaultMountPathForDriver(verifyDriver.value)
    await loadDriverInfo()
  }

  async function openEditMount(item: any) {
    loadingMountEdit = true
    try {
      await loadDriverOptions()
      const storage = item?.id ? (await fetchOpenListJson(`/api/admin/storage/get?id=${encodeURIComponent(item.id)}`)).data : item
      selectedStorageId.value = Number(storage.id)
      selectedStorage.value = storage
      verifyMountPath.value = storage.mount_path || '/'
      verifyDriver.value = storage.driver || 'SiYuanWorkspace'
      verifyIndexEnabled.value = !storage.disable_index
      await loadDriverInfoForEdit(verifyDriver.value)
      verifyAddition.value = JSON.stringify(parseAddition(storage.addition), null, 2)
      syncFormFromJson()
      mountCreateOk.value = true
      mountCreateResult.value = `${t('mountEditing')}: id=${selectedStorageId.value}, path=${verifyMountPath.value}`
      mountFormOpen.value = true
      await nextTick()
    } finally {
      loadingMountEdit = false
    }
  }

  function closeMountForm() {
    stopDriverQrPolling()
    mountFormOpen.value = false
    driverVerifySmsCode.value = ''
    driverVerifySmsContext.value = null
    driverVerifySmsRequired.value = false
  }

  async function submitMount() {
    if (await saveMount())
      closeMountForm()
  }

  async function exportAddition() {
    try {
      syncJsonFromForm()
      await navigator.clipboard?.writeText(verifyAddition.value)
      mountCreateOk.value = true
      mountCreateResult.value = t('additionExported')
      showMessage(t('additionExported'))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      mountCreateOk.value = false
      mountCreateResult.value = message
      showMessage(message, 3000, 'error')
    }
  }

  function importAddition() {
    try {
      syncFormFromJson()
      syncJsonFromForm()
      mountCreateOk.value = true
      mountCreateResult.value = t('additionImported')
      showMessage(t('additionImported'))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      mountCreateOk.value = false
      mountCreateResult.value = message
      showMessage(message, 3000, 'error')
    }
  }

  function openDriverHelpDoc(driver = verifyDriver.value) {
    window._siyuan_cloud?.openDriverDoc?.(driver)
  }

  watch(verifyDriver, async (driver) => {
    if (loadingMountEdit)
      return
    if (!selectedStorageId.value)
      verifyMountPath.value = defaultMountPathForDriver(driver)
    await loadDriverInfo()
  })

  onBeforeUnmount(() => {
    stopDriverQrPolling()
  })

  return {
    t,
    driverDisplayName,
    driverFields,
    driverForm,
    driverInfo,
    driverNote,
    driverOptions,
    driverQrLoginAvailable,
    driverVerifyMessage,
    driverVerifyPolling,
    driverVerifyQrSrc,
    driverVerifySmsCode,
    driverVerifySmsRequired,
    exportAddition,
    fieldHelp,
    fieldLabel,
    fieldOptionLabel,
    fieldOptions,
    importAddition,
    mountCreateOk,
    mountCreateResult,
    mountCreating,
    mountFormOpen,
    openDriverHelpDoc,
    openAddMount,
    openEditMount,
    refreshDriverQrCode,
    selectedStorageId,
    submitDriverSmsCode,
    closeMountForm,
    submitMount,
    verifyAddition,
    verifyDriver,
    verifyIndexEnabled,
    verifyMountPath,
  }
}
