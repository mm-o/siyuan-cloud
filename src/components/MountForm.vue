<template>
  <form class="ol-mform" @submit.prevent="onSubmit">
    <div class="ol-mform__body">
      <!-- 驱动选择 -->
      <div class="ol-mform__row">
        <div class="ol-mform__meta">
          <div class="ol-mform__title-row">
            <span class="ol-mform__label">{{ dock.t('verifyStorageDriver') }} *</span>
            <button
              class="ol-mform__icon-btn ariaLabel"
              type="button"
              data-position="east"
              :aria-label="dock.t('openHelp')"
              @click="dock.openDriverHelpDoc(dock.verifyDriver.value)"
            >
              <svg><use xlink:href="#iconOpenListHelpCircle" /></svg>
            </button>
          </div>
          <div v-if="dock.driverInfo.value" class="ol-mform__help">
            {{ dock.driverNote(dock.driverInfo.value.config?.name || dock.verifyDriver.value, dock.driverInfo.value.config?.note || dock.t('driverMetadataOnly')) }}
          </div>
        </div>
        <div class="ol-mform__ctrl">
          <select v-model="dock.verifyDriver.value" class="b3-select ol-mform__input">
            <option v-for="driver in dock.driverOptions.value" :key="driver" :value="driver">
              {{ dock.driverDisplayName(driver) }}
            </option>
          </select>
        </div>
      </div>

      <!-- 挂载路径 -->
      <div class="ol-mform__row">
        <div class="ol-mform__meta">
          <span class="ol-mform__label">{{ dock.t('verifyMountPath') }} *</span>
        </div>
        <div class="ol-mform__ctrl">
          <input
            v-model="dock.verifyMountPath.value"
            class="b3-text-field ol-mform__input"
            type="text"
            required
            placeholder="/MyDrive"
          >
        </div>
      </div>

      <!-- 搜索索引开关 -->
      <div class="ol-mform__row">
        <div class="ol-mform__meta">
          <span class="ol-mform__label">{{ dock.t('mountIndexEnabled') }}</span>
          <div class="ol-mform__help">{{ dock.t('mountIndexEnabledHelp') }}</div>
        </div>
        <div class="ol-mform__ctrl ol-mform__ctrl--switch">
          <input v-model="dock.verifyIndexEnabled.value" class="b3-switch" type="checkbox">
        </div>
      </div>

      <!-- 扫码登录 -->
      <div v-if="dock.driverQrLoginAvailable.value" class="ol-mform__row ol-mform__row--qr">
        <div class="ol-mform__meta">
          <span class="ol-mform__label">{{ dock.t('qrRefresh') }}</span>
          <div class="ol-mform__help">{{ dock.driverVerifyMessage.value || dock.t('qrRefreshHelp') }}</div>
          <div style="margin-top:8px">
            <button
              class="b3-button b3-button--outline"
              type="button"
              :disabled="dock.mountCreating.value || dock.driverVerifyPolling.value"
              @click="dock.refreshDriverQrCode()"
            >
              {{ dock.driverVerifyPolling.value ? dock.t('qrPolling') : dock.t('qrRefresh') }}
            </button>
          </div>
        </div>
        <Transition name="ol-fade">
          <img
            v-if="dock.driverVerifyQrSrc.value"
            class="ol-mform__qr"
            :src="dock.driverVerifyQrSrc.value"
            :alt="dock.t('qrScanPrompt')"
          >
        </Transition>
      </div>

      <!-- 短信二次验证 -->
      <div v-if="dock.driverVerifySmsRequired.value" class="ol-mform__row ol-mform__row--stack">
        <div class="ol-mform__help">{{ dock.driverVerifyMessage.value || dock.t('smsCodeRequired') }}</div>
        <div class="ol-mform__inline">
          <input
            v-model="dock.driverVerifySmsCode.value"
            class="b3-text-field fn__flex-1"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            :placeholder="dock.t('smsCodePlaceholder')"
            @keydown.enter.prevent="dock.submitDriverSmsCode()"
          >
          <button
            class="b3-button b3-button--outline"
            type="button"
            :disabled="dock.mountCreating.value || !dock.driverVerifySmsCode.value.trim()"
            @click="dock.submitDriverSmsCode()"
          >
            {{ dock.t('smsVerify') }}
          </button>
        </div>
      </div>

      <!-- 驱动字段（必填 + 折叠可选，单一模板无重复） -->
      <template v-for="entry in formEntries" :key="entry.key">
        <button
          v-if="entry.kind === 'fold'"
          class="ol-mform__fold"
          type="button"
          @click="moreOpen = !moreOpen"
        >
          <span class="ol-mform__fold-left">
            <svg :class="['ol-mform__fold-ico ol-chev-ico', moreOpen && 'is-open']">
              <use xlink:href="#iconOpenListChevronRight" />
            </svg>
            <span>{{ dock.t('optionalFields') }} ({{ optionalFields.length }})</span>
          </span>
          <span class="ol-mform__fold-meta">{{ dock.t('additionJsonShort') }}</span>
        </button>

        <div v-else class="ol-mform__row">
          <div class="ol-mform__meta">
            <span class="ol-mform__label" :title="entry.field.name">
              {{ dock.fieldLabel(entry.field) }}{{ entry.field.required ? ' *' : '' }}
            </span>
            <div v-if="dock.fieldHelp(entry.field)" class="ol-mform__help">{{ dock.fieldHelp(entry.field) }}</div>
          </div>
          <div :class="['ol-mform__ctrl', entry.field.type === 'bool' && 'ol-mform__ctrl--switch']">
            <select v-if="entry.field.type === 'select'" v-model="dock.driverForm.value[entry.field.name]" class="b3-select ol-mform__input">
              <option v-for="opt in dock.fieldOptions(entry.field)" :key="opt" :value="opt">{{ dock.fieldOptionLabel(entry.field, opt) }}</option>
            </select>
            <input v-else-if="entry.field.type === 'bool'" v-model="dock.driverForm.value[entry.field.name]" class="b3-switch" type="checkbox">
            <div v-else-if="isSecretField(entry.field)" class="ol-mform__secret">
              <input
                v-model="dock.driverForm.value[entry.field.name]"
                class="b3-text-field ol-mform__input ol-mform__input--secret"
                :type="inputType(entry.field)"
              >
              <button
                class="ol-mform__eye ariaLabel"
                type="button"
                data-position="west"
                :aria-label="secretVisible[entry.field.name] ? dock.t('hide') : dock.t('show')"
                @click.stop="toggleSecret(entry.field.name)"
              >
                <svg><use :xlink:href="secretVisible[entry.field.name] ? '#iconOpenListEyeOff' : '#iconOpenListEye'" /></svg>
              </button>
            </div>
            <input
              v-else
              v-model="dock.driverForm.value[entry.field.name]"
              class="b3-text-field ol-mform__input"
              :type="inputType(entry.field)"
              :step="entry.field.type === 'float' ? '0.1' : undefined"
            >
          </div>
        </div>
      </template>

      <div v-if="moreOpen && optionalFields.length" class="ol-mform__row ol-mform__row--stack">
        <textarea
          v-model="dock.verifyAddition.value"
          class="b3-text-field ol-mform__json"
          rows="4"
          spellcheck="false"
          :placeholder="dock.t('additionJson')"
        />
        <div class="ol-mform__inline ol-mform__inline--end">
          <button class="b3-button b3-button--outline" type="button" @click="dock.importAddition()">{{ dock.t('driverConfigImport') }}</button>
          <button class="b3-button b3-button--outline" type="button" @click="dock.exportAddition()">{{ dock.t('driverConfigExport') }}</button>
        </div>
      </div>

      <Transition name="ol-fade">
        <div v-if="dock.mountCreateResult.value" :class="['ol-mform__result', !dock.mountCreateOk.value && 'ft__error']">
          {{ dock.mountCreateResult.value }}
        </div>
      </Transition>
    </div>

    <!-- 思源原生弹窗底栏 -->
    <div class="b3-dialog__action">
      <button class="b3-button b3-button--cancel" type="button" @click="onCancel">{{ dock.t('cancel') }}</button>
      <div class="fn__space" />
      <button class="b3-button b3-button--text" type="submit" :disabled="dock.mountCreating.value">
        {{ dock.mountCreating.value ? dock.t('mountCreating') : dock.selectedStorageId.value ? dock.t('mountUpdate') : dock.t('mountAdd') }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import type { Plugin } from 'siyuan'
import { computed, onMounted, ref, watch } from 'vue'
import { type DriverField, useMountForm } from '@/utils/mounts'

const props = defineProps<{
  plugin: Plugin
  storage?: any
}>()

const emit = defineEmits<{
  close: []
  saved: []
}>()

const dock = useMountForm(props.plugin)
const moreOpen = ref(false)
const secretVisible = ref<Record<string, boolean>>({})

const requiredFields = computed(() => dock.driverFields.value.filter(f => f.required))
const optionalFields = computed(() => dock.driverFields.value.filter(f => !f.required))
const formEntries = computed(() => [
  ...requiredFields.value.map(field => ({ kind: 'field' as const, key: field.name, field })),
  ...(optionalFields.value.length ? [{ kind: 'fold' as const, key: '__fold' }] : []),
  ...(moreOpen.value ? optionalFields.value.map(field => ({ kind: 'field' as const, key: field.name, field })) : []),
])

function isSecretField(field: DriverField) {
  return field.type === 'password' || /(?:password|passwd|pwd|token|secret|cookie|private)/i.test(field.name)
}

function inputType(field: DriverField) {
  if (field.type === 'number' || field.type === 'float')
    return 'number'
  return isSecretField(field) && !secretVisible.value[field.name] ? 'password' : 'text'
}

function toggleSecret(name: string) {
  secretVisible.value[name] = !secretVisible.value[name]
}

function onCancel() {
  dock.closeMountForm()
  emit('close')
}

async function onSubmit() {
  await dock.submitMount()
  if (!dock.mountFormOpen.value)
    emit('saved')
}

watch(() => dock.mountFormOpen.value, (open, prev) => {
  if (prev === true && open === false && dock.mountCreateOk.value)
    emit('saved')
})

watch(() => dock.verifyDriver.value, () => {
  moreOpen.value = false
  secretVisible.value = {}
})

onMounted(async () => {
  if (props.storage?.id)
    await dock.openEditMount(props.storage)
  else
    dock.openAddMount()
})
</script>

<style scoped>
.ol-mform { display: flex; flex-direction: column; }
.ol-mform__body { max-height: 68vh; overflow-y: auto; overflow-x: hidden; }
.ol-mform__row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 46px; padding: 10px 20px; border-bottom: 1px solid var(--b3-border-color); box-sizing: border-box; }
.ol-mform__row--stack { flex-direction: column; align-items: stretch; gap: 8px; }
.ol-mform__meta { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.ol-mform__title-row { display: flex; align-items: center; gap: 6px; }
.ol-mform__label { font-size: 13.5px; line-height: 20px; color: var(--b3-theme-on-background); }
.ol-mform__help { font-size: 12px; line-height: 1.45; color: var(--b3-theme-on-surface-light); word-break: break-word; }
.ol-mform__icon-btn { width: 22px; height: 22px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
.ol-mform__icon-btn:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-mform__icon-btn svg { width: 14px; height: 14px; display: block; }
.ol-mform__ctrl { width: 240px; flex-shrink: 0; display: flex; align-items: center; }
.ol-mform__ctrl--switch { justify-content: flex-end; }
.ol-mform__input { width: 100%; height: 28px; box-sizing: border-box; }
.ol-mform__secret { position: relative; width: 100%; display: flex; align-items: center; }
.ol-mform__input--secret { padding-right: 30px; }
.ol-mform__eye { position: absolute; right: 2px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.ol-mform__eye:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-mform__eye svg { width: 14px; height: 14px; display: block; }
.ol-mform__fold { width: 100%; height: 40px; padding: 0 20px; border: 0; border-bottom: 1px solid var(--b3-border-color); background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); font-size: 13px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; box-sizing: border-box; transition: background var(--ol-t-fast) var(--ol-ease); }
.ol-mform__fold:hover { background: var(--b3-list-hover); }
.ol-mform__fold-left { display: inline-flex; align-items: center; gap: 6px; line-height: 1; }
.ol-mform__fold-ico { width: 14px; height: 14px; display: block; flex-shrink: 0; color: var(--b3-theme-on-surface-light); }
.ol-mform__fold-meta { font-size: 12px; color: var(--b3-theme-on-surface-light); }
.ol-mform__qr { width: 136px; height: 136px; border-radius: var(--b3-border-radius); border: 1px solid var(--b3-border-color); background: #fff; padding: 4px; object-fit: contain; flex-shrink: 0; }
.ol-mform__inline { display: flex; align-items: center; gap: 8px; }
.ol-mform__inline--end { justify-content: flex-end; }
.ol-mform__json { width: 100%; box-sizing: border-box; font-family: var(--b3-font-family-code); font-size: 12px; resize: vertical; }
.ol-mform__result { padding: 10px 20px; font-size: 12px; line-height: 1.5; border-bottom: 1px solid var(--b3-border-color); user-select: text; word-break: break-word; }
@media (max-width: 560px) {
  .ol-mform__row { flex-direction: column; align-items: stretch; gap: 8px; }
  .ol-mform__ctrl { width: 100%; }
}
</style>
