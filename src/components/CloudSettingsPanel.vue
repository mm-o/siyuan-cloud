<template>
  <div class="ol-set">
    <!-- 1. 预览引擎 -->
    <div class="ol-set__group">
      <div class="ol-set__row ol-set__row--click" @click="builtinOpen = !builtinOpen">
        <div class="ol-set__meta">
          <div class="ol-set__title-line">
            <span class="ol-set__label">{{ t('previewNativeTitle') }}</span>
            <span v-for="tag in builtinPreviewTags" :key="tag.key" :class="['b3-chip b3-chip--small', tag.className]">{{ tag.text }}</span>
          </div>
          <div class="ol-set__desc">{{ t('previewNativeDesc') }}</div>
        </div>
        <button class="ol-set__chev ariaLabel" type="button" :aria-label="t(builtinOpen ? 'collapse' : 'expand')" @click.stop="builtinOpen = !builtinOpen">
          <svg><use :xlink:href="builtinOpen ? '#iconOpenListChevronDown' : '#iconOpenListChevronRight'" /></svg>
        </button>
      </div>
      <template v-if="builtinOpen">
        <div v-for="r in builtinPreviewRenderers" :key="`builtin:${r.id}`" class="ol-set__row ol-set__row--sub">
          <div class="ol-set__meta">
            <span class="ol-set__label">{{ r.title }}</span>
            <div class="ol-set__desc" :title="r.desc">{{ r.desc }}</div>
          </div>
          <input class="b3-switch" type="checkbox" :checked="r.enabled" @change="togglePreviewRendererRow('builtin', r.id)">
        </div>
      </template>

      <div
        :class="['ol-set__row', previewModuleStatus.installed && extensionPreviewRenderers.length && 'ol-set__row--click']"
        @click="previewModuleStatus.installed && extensionPreviewRenderers.length && (extOpen = !extOpen)"
      >
        <div class="ol-set__meta">
          <div class="ol-set__title-line">
            <span class="ol-set__label">{{ previewModuleStatus.name }}</span>
            <span v-for="tag in previewModuleTags" :key="tag.key" :class="['b3-chip b3-chip--small', tag.className]">{{ tag.text }}</span>
          </div>
          <div class="ol-set__desc">{{ previewModuleDescription }}</div>
        </div>
        <div class="ol-set__acts" @click.stop>
          <button
            v-for="act in previewModuleActions"
            :key="act.key"
            :class="['b3-button', act.key === 'uninstall' ? 'b3-button--cancel' : 'b3-button--outline']"
            type="button"
            @click="act.run()"
          >
            {{ act.label }}
          </button>
          <button
            v-if="previewModuleStatus.installed && extensionPreviewRenderers.length"
            class="ol-set__chev ariaLabel"
            type="button"
            :aria-label="t(extOpen ? 'collapse' : 'expand')"
            @click="extOpen = !extOpen"
          >
            <svg><use :xlink:href="extOpen ? '#iconOpenListChevronDown' : '#iconOpenListChevronRight'" /></svg>
          </button>
        </div>
      </div>
      <template v-if="previewModuleStatus.installed && extOpen && extensionPreviewRenderers.length">
        <div v-for="r in extensionPreviewRenderers" :key="`file-viewer:${r.id}`" class="ol-set__row ol-set__row--sub">
          <div class="ol-set__meta">
            <span class="ol-set__label" :title="r.title">{{ r.title.replace(/^file-viewer-renderer-/, '') }}</span>
            <div class="ol-set__desc" :title="r.desc">{{ r.desc }}</div>
          </div>
          <input class="b3-switch" type="checkbox" :checked="r.enabled" @change="togglePreviewRendererRow('file-viewer', r.id)">
        </div>
      </template>
    </div>

    <!-- 2. 内核状态与索引 -->
    <div class="ol-set__group">
      <div class="ol-set__row">
        <div class="ol-set__meta">
          <span class="ol-set__label">{{ statusTitle }}</span>
          <div class="ol-set__desc">{{ statusDetail }}</div>
        </div>
        <button class="b3-button b3-button--outline" type="button" @click="sectionActions.tools[0]?.run()">
          {{ t('buildIndex') }}
        </button>
      </div>

      <div class="ol-set__row">
        <div class="ol-set__meta">
          <span class="ol-set__label">{{ t('sync') }}</span>
          <div class="ol-set__desc">{{ storageSyncLabel }} · {{ storageInfo.state_file || '/storage/petal/siyuan-cloud/config.json' }}</div>
        </div>
        <div class="ol-set__acts">
          <span v-for="tag in storageSyncTags" :key="tag.key" :class="['b3-chip b3-chip--small', tag.className]">{{ tag.text }}</span>
          <button v-for="act in storageSyncActions" :key="act.key" class="b3-button b3-button--outline" type="button" @click="act.run()">
            {{ t('copyLink') }}
          </button>
        </div>
      </div>
    </div>

    <!-- 3. 配置与外部预览 -->
    <div class="ol-set__group">
      <div class="ol-set__row ol-set__row--stack">
        <div class="ol-set__stack-hd">
          <span class="ol-set__label">{{ t('configImportExport') }}</span>
          <div class="ol-set__acts">
            <button v-for="act in sectionActions.config" :key="act.key" class="b3-button b3-button--outline" type="button" @click="act.run()">
              {{ act.label }}
            </button>
          </div>
        </div>
        <textarea v-model="configText" class="b3-text-field ol-set__json" rows="4" spellcheck="false" :placeholder="t('configJsonPlaceholder')" />
      </div>

      <div class="ol-set__row ol-set__row--stack">
        <div class="ol-set__stack-hd">
          <span class="ol-set__label">{{ t('externalPreviews') }}</span>
          <div class="ol-set__acts">
            <button v-for="act in sectionActions.external" :key="act.key" class="b3-button b3-button--outline" type="button" @click="act.run()">
              {{ act.label }}
            </button>
          </div>
        </div>
        <textarea v-model="externalPreviews" class="b3-text-field ol-set__json" rows="3" spellcheck="false" :placeholder="t('externalPreviewsHelp')" />
      </div>
    </div>

    <!-- 4. 帮助文档 -->
    <div class="ol-set__group">
      <div class="ol-set__row">
        <div class="ol-set__meta">
          <span class="ol-set__label">{{ t('openHelp') }}</span>
          <div class="ol-set__desc">https://docs.745201.xyz</div>
        </div>
        <div class="ol-set__acts">
          <a
            v-for="item in docItems"
            :key="item.key"
            class="b3-button b3-button--outline"
            :href="item.href || undefined"
            :target="item.href ? '_blank' : undefined"
            rel="noopener"
            @click="item.open && ($event.preventDefault(), item.open())"
          >
            {{ item.title }}
          </a>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { usePlugin } from '@/main'
import { useDock } from '@/utils/dock'

const plugin = usePlugin()
const {
  builtinPreviewRenderers,
  builtinPreviewTags,
  configText,
  currentTab,
  docItems,
  extensionPreviewRenderers,
  externalPreviews,
  previewModuleActions,
  previewModuleDescription,
  previewModuleStatus,
  previewModuleTags,
  sectionActions,
  statusDetail,
  statusTitle,
  storageInfo,
  storageSyncActions,
  storageSyncLabel,
  storageSyncTags,
  t,
  togglePreviewRendererRow,
} = useDock(plugin)

const builtinOpen = ref(false)
const extOpen = ref(false)

onMounted(() => {
  currentTab.value = 'tools'
})
</script>

<style scoped>
.ol-set { display: flex; flex-direction: column; gap: 14px; }
.ol-set__group { border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-background); overflow: hidden; }
.ol-set__row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 50px; padding: 12px 16px; box-sizing: border-box; }
.ol-set__row + .ol-set__row { border-top: 1px solid var(--b3-border-color); }
.ol-set__row--click { cursor: pointer; transition: background 0.12s ease; }
.ol-set__row--click:hover { background: var(--b3-list-hover); }
.ol-set__row--sub { padding-left: 32px; background: var(--b3-theme-surface); min-height: 44px; }
.ol-set__row--stack { flex-direction: column; align-items: stretch; gap: 8px; }
.ol-set__stack-hd { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ol-set__meta { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.ol-set__title-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ol-set__label { font-size: 13.5px; line-height: 20px; color: var(--b3-theme-on-background); }
.ol-set__desc { font-size: 12px; line-height: 1.45; color: var(--b3-theme-on-surface-light); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-set__acts { display: flex; align-items: center; gap: 8px; flex-shrink: 0; flex-wrap: wrap; }
.ol-set__chev { width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
.ol-set__chev:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-set__chev svg { width: 14px; height: 14px; display: block; }
.ol-set__json { width: 100%; box-sizing: border-box; font-family: var(--b3-font-family-code); font-size: 12px; resize: vertical; }
</style>
