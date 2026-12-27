<template>
  <div class="ol-hub-mounts">
    <div class="ol-hub-mounts__head">
      <div class="fn__flex-1" style="min-width:0">
        <div class="ol-hub-mounts__title">{{ dock.t('mountCenter') }}</div>
        <div class="ft__smaller ft__secondary">
          {{ dock.t('mountCenterDesc').replace('{total}', String(dock.verifyStorages.value.length)).replace('{healthy}', String(healthyCount)) }}
        </div>
      </div>
      <div class="fn__flex" style="align-items:center;gap:8px;flex-shrink:0">
        <button class="b3-button b3-button--outline" type="button" :disabled="renewing" @click="renewAll">
          <svg v-if="renewing" class="ol-spin" style="width:13px;height:13px;margin-right:4px;vertical-align:-2px"><use xlink:href="#iconOpenListRefreshCw" /></svg>
          {{ dock.t('renewAllMounts') }}
        </button>
        <button class="b3-button b3-button--text" type="button" @click="openAdd">
          {{ dock.t('mountAdd') }}
        </button>
      </div>
    </div>

    <Transition name="ol-panel" mode="out-in">
    <div v-if="initialLoading" key="mounts-loading" class="b3-cards ol-hub-mounts__grid">
      <div v-for="n in 3" :key="n" class="b3-card ol-hub-card ol-hub-card--skel">
        <div class="fn__flex" style="align-items:center;gap:10px">
          <span class="ol-shimmer" style="width:24px;height:24px;border-radius:6px;flex-shrink:0" />
          <div class="fn__flex-column fn__flex-1" style="gap:6px">
            <span class="ol-shimmer" style="width:48%;height:13px;border-radius:4px" />
            <span class="ol-shimmer" style="width:72%;height:11px;border-radius:4px" />
          </div>
        </div>
        <div class="ol-hub-card__foot">
          <span class="ol-shimmer" style="width:56px;height:24px;border-radius:4px" />
          <span class="ol-shimmer" style="width:56px;height:24px;border-radius:4px" />
        </div>
      </div>
    </div>

    <div v-else-if="dock.verifyStorages.value.length" key="mounts-grid" class="b3-cards ol-hub-mounts__grid">
      <div v-for="item in dock.verifyStorages.value" :key="item.id || item.mount_path" class="b3-card ol-hub-card">
        <div class="fn__flex" style="align-items:flex-start;justify-content:space-between;gap:8px">
          <div class="fn__flex" style="align-items:center;gap:10px;min-width:0">
            <svg class="ol-hub-card__ico"><use :xlink:href="openListDriverIconHref(String(item.driver || ''))" /></svg>
            <div class="fn__flex-column" style="gap:2px;min-width:0">
              <div class="fn__flex" style="align-items:center;gap:6px;min-width:0">
                <span class="ol-hub-card__name" :title="item.mount_path">{{ mountDisplayName(item) }}</span>
                <span :class="['b3-chip b3-chip--small', statusChipClass(item)]">{{ statusLabel(item) }}</span>
              </div>
              <div class="ft__smaller ft__secondary ol-hub-ellipsis">
                {{ dock.driverDisplayName(String(item.driver || 'OpenList')) }} · {{ item.mount_path || '/' }}
              </div>
            </div>
          </div>
          <div class="fn__flex" style="align-items:center;gap:2px;flex-shrink:0">
            <span
              class="block__icon block__icon--show ariaLabel"
              data-position="south"
              :aria-label="item.disabled ? dock.t('mountEnable') : dock.t('mountDisable')"
              @click="dock.toggleMount(item)"
            >
              <svg><use :xlink:href="item.disabled ? '#iconOpenListEye' : '#iconOpenListEyeOff'" /></svg>
            </span>
            <span
              class="block__icon block__icon--show ariaLabel"
              data-position="south"
              :aria-label="dock.t('mountDelete')"
              @click="dock.deleteMount(item)"
            >
              <svg><use xlink:href="#iconOpenListTrash2" /></svg>
            </span>
          </div>
        </div>

        <div v-if="statusErrorText(item)" class="ft__smaller ft__error ol-hub-card__err" :title="statusErrorText(item)">
          {{ statusErrorText(item) }}
        </div>
        <div v-else-if="item.remark" class="ft__smaller ft__secondary ol-hub-ellipsis" :title="item.remark">
          {{ item.remark }}
        </div>

        <div class="ol-hub-card__foot">
          <button
            v-if="!item.disabled"
            class="b3-button b3-button--outline"
            type="button"
            @click="emit('open-mount', item.mount_path || '/')"
          >
            {{ dock.t('open') }}
          </button>
          <button class="b3-button b3-button--outline" type="button" @click="openEdit(item)">
            {{ statusErrorText(item) ? dock.t('qrRefresh') : dock.t('mountEdit') }}
          </button>
        </div>
      </div>
    </div>

    <div v-else key="mounts-empty" class="ol-hub-mounts__empty">
      <div class="ft__secondary">{{ dock.t('noMountsYet') }}</div>
      <button class="b3-button b3-button--outline" type="button" @click="openAdd">
        {{ dock.t('mountAdd') }}
      </button>
    </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { showMessage } from 'siyuan'
import { usePlugin } from '@/main'
import { useMountList } from '@/utils/mounts'
import { openListDriverIconHref } from '@/utils/icon'
import { openMountDialog } from '@/utils/mount_dialog'
import { openListJson } from '@/utils/request'

const emit = defineEmits<{
  'open-mount': [path: string]
  changed: []
}>()

const plugin = usePlugin()
const dock = useMountList(plugin)
const renewing = ref(false)
const initialLoading = ref(true)

const healthyCount = computed(() => dock.verifyStorages.value.filter(item => !item.disabled && isHealthy(item)).length)

function isHealthy(item: any) {
  return !item?.disabled && /work|ready|ok|success|enable/i.test(String(item?.status || 'work'))
}

function statusChipClass(item: any) {
  if (item?.disabled)
    return 'b3-chip--warning'
  return isHealthy(item) ? 'b3-chip--success' : 'b3-chip--error'
}

function statusLabel(item: any) {
  if (item?.disabled)
    return dock.t('disabled')
  return isHealthy(item) ? 'work' : 'error'
}

function statusErrorText(item: any) {
  if (item?.disabled || isHealthy(item))
    return ''
  return String(item?.status || '')
}

function mountDisplayName(item: any) {
  return String(item?.mount_path || '/').replace(/^\/+/, '') || dock.driverDisplayName(String(item?.driver || ''))
}

function openAdd() {
  openMountDialog({
    plugin,
    onSaved: () => {
      void dock.refreshMounts()
      emit('changed')
    },
  })
}

function openEdit(item: any) {
  openMountDialog({
    plugin,
    storage: item,
    onSaved: () => {
      void dock.refreshMounts()
      emit('changed')
    },
  })
}

async function renewAll() {
  if (renewing.value)
    return
  renewing.value = true
  try {
    await openListJson('/api/admin/storage/load_all', {})
    await dock.refreshMounts()
    showMessage(dock.t('renewAllDone'), 2000)
    emit('changed')
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 4000, 'error')
  } finally {
    renewing.value = false
  }
}

function onExternalChanged() {
  void dock.refreshMounts()
}

onMounted(() => {
  window.addEventListener('siyuan-cloud:changed', onExternalChanged)
  void dock.refreshMounts().finally(() => {
    initialLoading.value = false
  })
})
onBeforeUnmount(() => window.removeEventListener('siyuan-cloud:changed', onExternalChanged))
</script>

<style scoped>
.ol-hub-mounts { display: flex; flex-direction: column; gap: 14px; }
.ol-hub-mounts__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid var(--b3-border-color); flex-wrap: wrap; }
.ol-hub-mounts__title { font-size: 15px; font-weight: 600; color: var(--b3-theme-on-background); margin-bottom: 2px; }
.ol-hub-mounts__grid { margin: 0; }
.ol-hub-card { flex-direction: column; gap: 10px; padding: 14px 16px; cursor: default; box-sizing: border-box; transition: border-color var(--ol-t-base) var(--ol-ease), background-color var(--ol-t-base) var(--ol-ease), box-shadow var(--ol-t-base) var(--ol-ease), transform var(--ol-t-base) var(--ol-ease); }
.ol-hub-card:hover { background-color: var(--b3-theme-surface); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06); transform: translateY(-1px); }
.ol-hub-card--skel { pointer-events: none; }
.ol-hub-card__ico { width: 24px; height: 24px; flex-shrink: 0; color: var(--b3-theme-primary); }
.ol-hub-card__name { font-size: 14px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-hub-card__err { line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
.ol-hub-card__foot { margin-top: auto; display: flex; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid var(--b3-border-color); }
.ol-hub-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-hub-mounts__empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 56px 24px; text-align: center; }
</style>
