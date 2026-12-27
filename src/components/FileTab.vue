<template>
  <div class="ol-file-tab ol-hub fn__flex">
    <!-- 左侧网盘导航栏 -->
    <aside :class="['ol-rail fn__flex-column', railCollapsed && 'ol-rail--compact']">
      <div class="fn__flex-1 ol-rail__body">
        <div v-if="!railCollapsed" class="ol-rail__hd">
          <span class="ol-rail__label">{{ t('tabMounts') }}</span>
          <button
            class="ol-rail__add ariaLabel"
            type="button"
            data-position="east"
            :aria-label="t('mountAdd')"
            @click="openQuickAddMount"
          >
            <svg><use xlink:href="#iconOpenListPlus" /></svg>
          </button>
        </div>
        <ul class="b3-list b3-list--background" style="padding:0">
          <li
            :class="['b3-list-item b3-list-item--narrow ol-rail__item ariaLabel', pageMode === 'files' && currentPath === '/' && 'b3-list-item--focus']"
            data-position="east"
            :aria-label="railCollapsed ? t('allDrives') : undefined"
            @click="openDrivePath('/')"
          >
            <svg class="b3-list-item__graphic ol-rail__svg"><use xlink:href="#iconOpenListFolderOpenLine" /></svg>
            <span v-if="!railCollapsed" class="b3-list-item__text">{{ t('allDrives') }}</span>
          </li>
          <li
            v-for="mount in activeMounts"
            :key="mount.id || mount.mount_path"
            :class="['b3-list-item b3-list-item--narrow ol-rail__item ariaLabel', pageMode === 'files' && isActiveMount(mount.mount_path) && 'b3-list-item--focus']"
            data-position="east"
            :aria-label="railCollapsed ? mountLabel(mount) : undefined"
            @click="openDrivePath(mount.mount_path)"
            @contextmenu.prevent.stop="openMountRailMenu($event, mount)"
          >
            <svg class="b3-list-item__graphic ol-rail__svg"><use :xlink:href="openListDriverIconHref(String(mount.driver || ''))" /></svg>
            <span v-if="!railCollapsed" class="b3-list-item__text">{{ mountLabel(mount) }}</span>
            <i v-if="!railCollapsed && !isMountHealthy(mount)" class="ol-rail__dot-err" :title="String(mount.status || '')" />
          </li>
        </ul>

        <template v-if="pinnedDirs.length">
          <div v-if="!railCollapsed" class="ol-rail__hd ol-rail__hd--sub">
            <span class="ol-rail__label">{{ t('pinnedDirs') }}</span>
          </div>
          <ul class="b3-list b3-list--background" style="padding:0">
            <li
              v-for="dir in pinnedDirs"
              :key="dir"
              :class="['b3-list-item b3-list-item--narrow ol-rail__item ol-rail__pin ariaLabel', pageMode === 'files' && currentPath === dir && 'b3-list-item--focus']"
              data-position="east"
              :aria-label="railCollapsed ? pinnedDirLabel(dir) : dir"
              @click="openDrivePath(dir)"
              @contextmenu.prevent.stop="openPinnedDirMenu($event, dir)"
            >
              <svg class="b3-list-item__graphic ol-rail__svg"><use xlink:href="#iconOpenListPin" /></svg>
              <span v-if="!railCollapsed" class="b3-list-item__text">{{ pinnedDirLabel(dir) }}</span>
              <button
                v-if="!railCollapsed"
                class="ol-rail__unpin ariaLabel"
                type="button"
                data-position="east"
                :aria-label="t('unpinDir')"
                @click.stop="togglePinDir(dir)"
              >
                <svg><use xlink:href="#iconOpenListX" /></svg>
              </button>
            </li>
          </ul>
        </template>
      </div>

      <div class="ol-rail__foot">
        <ul class="b3-list b3-list--background" style="padding:0">
          <li
            :class="['b3-list-item b3-list-item--narrow ol-rail__item ariaLabel', pageMode === 'mounts' && 'b3-list-item--focus']"
            data-position="east"
            :aria-label="railCollapsed ? t('mountCenter') : undefined"
            @click="pageMode = 'mounts'"
          >
            <svg class="b3-list-item__graphic ol-rail__svg"><use xlink:href="#iconOpenListDatabaseLine" /></svg>
            <span v-if="!railCollapsed" class="b3-list-item__text">{{ t('mountCenter') }}</span>
            <span v-if="!railCollapsed && mounts.length" class="ol-rail__cnt">{{ mounts.length }}</span>
          </li>
          <li
            :class="['b3-list-item b3-list-item--narrow ol-rail__item ariaLabel', pageMode === 'settings' && 'b3-list-item--focus']"
            data-position="east"
            :aria-label="railCollapsed ? t('openSettings') : undefined"
            @click="pageMode = 'settings'"
          >
            <svg class="b3-list-item__graphic ol-rail__svg"><use xlink:href="#iconOpenListWrench" /></svg>
            <span v-if="!railCollapsed" class="b3-list-item__text">{{ t('openSettings') }}</span>
          </li>
        </ul>
      </div>
    </aside>

    <!-- 右侧主工作区（顶栏、筛选条、内容区统一全宽 16px 边距轨道，严丝合缝对齐） -->
    <main class="fn__flex-1 fn__flex-column ol-file-tab__main">
      <div class="ol-head">
        <button
          class="ol-tool-btn ariaLabel ol-rail-toggle"
          type="button"
          data-position="south"
          :aria-label="railCollapsed ? t('expandRail') : t('collapseRail')"
          @click="toggleRail"
        >
          <svg><use xlink:href="#iconOpenListPanelLeft" /></svg>
        </button>

        <button
          v-if="pageMode === 'files' && (canGoBack || currentPath !== '/')"
          class="ol-tool-btn ariaLabel"
          type="button"
          data-position="south"
          :aria-label="canGoBack ? t('historyBack') : tf('parentFolder', 'Parent Folder')"
          @click="canGoBack ? goBack() : goPath(parentPath(currentPath))"
        >
          <svg><use xlink:href="#iconOpenListArrowLeft" /></svg>
        </button>

        <button
          v-if="pageMode === 'files' && canGoForward"
          class="ol-tool-btn ariaLabel"
          type="button"
          data-position="south"
          :aria-label="t('historyForward')"
          @click="goForward"
        >
          <svg><use xlink:href="#iconOpenListArrowRight" /></svg>
        </button>

        <span class="ol-head__div" aria-hidden="true" />

        <div class="ol-crumbs">
          <template v-if="pageMode === 'mounts'">
            <span class="ol-crumb ol-crumb--active">
              <svg><use xlink:href="#iconOpenListDatabaseLine" /></svg>
              <span>{{ t('mountCenter') }}</span>
            </span>
          </template>
          <template v-else-if="pageMode === 'settings'">
            <span class="ol-crumb ol-crumb--active">
              <svg><use xlink:href="#iconOpenListWrench" /></svg>
              <span>{{ t('openSettings') }}</span>
            </span>
          </template>
          <template v-else>
            <template v-for="(crumb, idx) in crumbs" :key="crumb.path">
              <svg v-if="idx > 0" class="ol-crumb__sep"><use xlink:href="#iconOpenListChevronRight" /></svg>
              <button
                type="button"
                :class="['ol-crumb', idx === crumbs.length - 1 && 'ol-crumb--active']"
                :title="crumb.label"
                @click="goPath(crumb.path)"
              >
                <span>{{ crumb.label }}</span>
              </button>
            </template>
          </template>
        </div>

        <div v-if="pageMode === 'files'" class="ol-head__tools">
          <form class="ol-search" @submit.prevent="runSearch">
            <svg class="ol-search__ico"><use xlink:href="#iconOpenListSearch" /></svg>
            <input
              ref="searchInputRef"
              v-model="searchInput"
              class="ol-search__input"
              type="search"
              :placeholder="tf('searchPlaceholder', 'Search current tree')"
              spellcheck="false"
              @keydown.esc="clearSearch"
            >
            <button
              v-if="searchInput || searchActive"
              class="ol-search__clear ariaLabel"
              type="button"
              data-position="south"
              :aria-label="tf('clearSearch', 'Clear Search')"
              @click="clearSearch"
            >
              <svg><use xlink:href="#iconOpenListX" /></svg>
            </button>
          </form>

          <div class="ol-view-seg" role="group" :aria-label="tf('listView', 'View Mode')">
            <button
              :class="['ol-view-seg__btn ariaLabel', viewMode === 'list' && 'is-active']"
              type="button"
              data-position="south"
              :aria-label="tf('listView', 'List View')"
              @click="viewMode !== 'list' && toggleViewMode()"
            >
              <svg><use xlink:href="#iconOpenListList" /></svg>
            </button>
            <button
              :class="['ol-view-seg__btn ariaLabel', viewMode === 'image' && 'is-active']"
              type="button"
              data-position="south"
              :aria-label="tf('imageView', 'Image View')"
              @click="viewMode !== 'image' && toggleViewMode()"
            >
              <svg><use xlink:href="#iconOpenListGrid" /></svg>
            </button>
          </div>

          <button
            v-if="currentPath !== '/'"
            :class="['ol-tool-btn ariaLabel', isCurrentPinned && 'is-active']"
            type="button"
            data-position="south"
            :aria-label="isCurrentPinned ? t('unpinDir') : t('pinDir')"
            @click="togglePinDir(currentPath)"
          >
            <svg><use xlink:href="#iconOpenListPin" /></svg>
          </button>
          <button
            :class="['ol-tool-btn ariaLabel', selectionMode && 'is-active']"
            type="button"
            data-position="south"
            :aria-label="tf('toggleCheckbox', 'Toggle selection')"
            @click="toggleSelectionMode"
          >
            <svg><use xlink:href="#iconOpenListCheckSquare" /></svg>
          </button>
          <button
            class="ol-tool-btn ariaLabel"
            type="button"
            data-position="south"
            :aria-label="tf('refresh', 'Refresh')"
            @click="refresh"
          >
            <svg :class="{ 'ol-spin': loading }"><use xlink:href="#iconOpenListRefreshCw" /></svg>
          </button>
        </div>
      </div>

      <!-- 多选批量动作条（方案 B：批量复制链接 + 批量拖入文档） -->
      <Transition name="ol-fade">
        <div v-if="pageMode === 'files' && selectionMode" class="ol-selbar">
          <div class="ol-selbar__left">
            <span class="ol-selbar__cnt">{{ selectedSummary }}</span>
            <button
              class="ol-selbar__link"
              type="button"
              @click="allItemsSelected ? clearSelection() : selectAllItems()"
            >
              {{ allItemsSelected ? t('cancel') : tf('selectAll', 'Select all') }}
            </button>
            <span v-if="selectedItems.length" class="ol-selbar__hint">{{ t('dragSelectedHint') }}</span>
          </div>
          <div class="ol-selbar__acts">
            <button
              class="b3-button b3-button--outline"
              type="button"
              :disabled="!selectedItems.length"
              @click="copySelectedLinks"
            >
              <svg style="width:13px;height:13px;margin-right:4px;vertical-align:-2px"><use xlink:href="#iconOpenListCopy" /></svg>
              {{ t('copySelectedLinks') }}
            </button>
            <button
              class="ol-tool-btn ariaLabel"
              type="button"
              data-position="south"
              :aria-label="t('cancel')"
              @click="clearSelectionMode"
            >
              <svg><use xlink:href="#iconOpenListX" /></svg>
            </button>
          </div>
        </div>
      </Transition>

      <!-- 智能类型筛选条（与顶栏同 16px 左对齐轨道） -->
      <Transition name="ol-fade">
        <div v-if="pageMode === 'files' && !loading && filterPills.length > 2" class="ol-filters">
          <button
            v-for="pill in filterPills"
            :key="pill.key"
            type="button"
            :class="['ol-filter-pill', activeFilter === pill.key && 'ol-filter-pill--on']"
            @click="activeFilter = pill.key"
          >
            {{ pill.label }}
            <span class="ol-filter-pill__cnt">{{ pill.count }}</span>
          </button>
        </div>
      </Transition>

      <!-- 主内容滚动区（全宽对齐轨道，与面包屑和工具栏完美贴齐） -->
      <div
        ref="contentRef"
        class="fn__flex-1 ol-stage"
        @click="onContentClick"
        @contextmenu.prevent="pageMode === 'files' && openBackgroundMenu($event)"
        @mousedown="shortcutSelecting = hasModifier($event)"
      >
        <Transition name="ol-panel" mode="out-in">
        <CloudMountsPanel
          v-if="pageMode === 'mounts'"
          key="page-mounts"
          @open-mount="openDrivePath"
          @changed="onMountsChanged"
        />

        <CloudSettingsPanel v-else-if="pageMode === 'settings'" key="page-settings" :initial-tab="settingsInitialTab" />

        <!-- 加载态：与当前视图同构的流光骨架动画 -->
        <div v-else-if="loading && viewMode === 'list'" key="page-loading-list" class="ol-table">
          <div class="ol-trow ol-trow--head">
            <span class="ol-th ol-th--static">{{ t('name') }}</span>
            <span class="ol-th ol-th--static ol-col-type">{{ tf('file', 'Type') }}</span>
            <span class="ol-th ol-th--static ol-th--right">{{ tf('size', 'Size') }}</span>
            <span class="ol-th ol-th--static ol-th--right ol-col-date">{{ tf('modified', 'Modified') }}</span>
            <span />
          </div>
          <div v-for="n in 7" :key="n" class="ol-trow ol-trow--item ol-skel-row">
            <div class="ol-tcell-name">
              <span class="ol-shimmer ol-skel-ico" />
              <span class="ol-shimmer ol-skel-bar" :style="{ width: `${38 + (n * 19) % 44}%` }" />
            </div>
            <span class="ol-shimmer ol-skel-bar ol-col-type" style="width:44px" />
            <span class="ol-shimmer ol-skel-bar" style="width:52px;margin-left:auto" />
            <span class="ol-shimmer ol-skel-bar ol-col-date" style="width:108px;margin-left:auto" />
            <span />
          </div>
        </div>

        <div v-else-if="loading" key="page-loading-grid" class="ol-gview">
          <div class="ol-folder-grid">
            <div v-for="n in 4" :key="n" class="ol-fcard ol-skel-fcard">
              <span class="ol-shimmer ol-skel-ico" />
              <span class="ol-shimmer ol-skel-bar" :style="{ width: `${45 + (n * 17) % 35}%` }" />
            </div>
          </div>
          <div class="ol-masonry">
            <div v-for="col in masonryColCount" :key="col" class="ol-masonry__col">
              <div v-for="row in 2" :key="row" class="ol-mcard ol-skel-mcard">
                <div class="ol-shimmer" :style="{ aspectRatio: (col + row) % 2 === 0 ? '4 / 3' : '3 / 4' }" />
                <div class="ol-mcard__foot">
                  <span class="ol-shimmer ol-skel-bar" style="width:72%" />
                  <span class="ol-shimmer ol-skel-bar" style="width:36%;height:10px" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 视图 1：全宽贴齐表格列表视图 -->
        <div v-else-if="filteredItems.length && viewMode === 'list'" :key="`page-list:${currentPath}:${searchActive ? searchInput : ''}`" class="ol-table">
          <div :class="['ol-trow ol-trow--head', selectionMode && 'ol-trow--sel']">
            <input
              v-if="selectionMode"
              type="checkbox"
              :checked="allItemsSelected"
              :aria-label="tf('selectAll', 'Select all')"
              @change="changeAllSelection"
              @click.stop
            >
            <button type="button" :class="['ol-th', sortBy === 'name' && 'is-active']" @click="toggleSort('name')">
              <span>{{ selectedSummary }}</span>
              <svg :class="['ol-th__ico', sortBy === 'name' && 'is-on', sortBy === 'name' && sortDesc && 'is-desc']"><use xlink:href="#iconOpenListArrowUp" /></svg>
            </button>
            <span class="ol-th ol-th--static ol-col-type">{{ tf('file', 'Type') }}</span>
            <button type="button" :class="['ol-th ol-th--right', sortBy === 'size' && 'is-active']" @click="toggleSort('size')">
              <span>{{ tf('size', 'Size') }}</span>
              <svg :class="['ol-th__ico', sortBy === 'size' && 'is-on', sortBy === 'size' && sortDesc && 'is-desc']"><use xlink:href="#iconOpenListArrowUp" /></svg>
            </button>
            <button type="button" :class="['ol-th ol-th--right ol-col-date', sortBy === 'modified' && 'is-active']" @click="toggleSort('modified')">
              <span>{{ tf('modified', 'Modified') }}</span>
              <svg :class="['ol-th__ico', sortBy === 'modified' && 'is-on', sortBy === 'modified' && sortDesc && 'is-desc']"><use xlink:href="#iconOpenListArrowUp" /></svg>
            </button>
            <span class="ol-th ol-th--static" />
          </div>

          <div
            v-for="item in filteredItems"
            :key="itemPath(item)"
            :data-path="itemPath(item)"
            draggable="true"
            :class="[
              'ol-trow ol-trow--item',
              selectionMode && 'ol-trow--sel',
              (focusPath === itemPath(item) || isSelected(item)) && 'is-focus',
            ]"
            @click="onItemClick($event, item)"
            @contextmenu.stop.prevent="openItemMenu($event, item)"
            @dragstart="onItemDragStart($event, item)"
          >
            <input
              v-if="selectionMode"
              type="checkbox"
              :checked="isSelected(item)"
              :aria-label="item.name"
              @click.stop="changeSelection(item, $event)"
            >
            <div
              class="ol-tcell-name"
              :title="item.name"
              :data-href="companionDataHref(item)"
              :data-reader-href="companionReaderHref(item)"
            >
              <svg
                class="ol-file-row__icon"
                :class="`ol-file-row__icon--${openListFileIconName(item.name, item.is_dir)}`"
              >
                <use :xlink:href="openListFileIconHref(item.name, item.is_dir)" />
              </svg>
              <div class="ol-tcell-text">
                <span class="ol-ellipsis">{{ item.name }}</span>
                <span v-if="searchActive && item.parent" class="ol-tcell-parent ol-ellipsis">{{ item.parent }}</span>
              </div>
            </div>
            <span class="ol-tcell-type ol-col-type">
              <span class="ol-ext-tag">{{ itemTypeLabel(item) }}</span>
            </span>
            <span class="ol-tcell-meta ol-num">{{ item.is_dir ? '—' : formatSize(item.size) }}</span>
            <span class="ol-tcell-meta ol-num ol-col-date">{{ formatModified(item.modified) || '—' }}</span>
            <div class="ol-tcell-acts" @click.stop>
              <button
                class="ol-tool-btn ariaLabel"
                type="button"
                data-position="west"
                :aria-label="t('copyLink')"
                @click="copyLink(item, itemPath(item))"
              >
                <svg><use xlink:href="#iconOpenListCopy" /></svg>
              </button>
            </div>
          </div>
        </div>

        <!-- 视图 2：文件夹横条 + 全宽自适应瀑布流（图片原比例、视频 16:9 封面、文档图标卡） -->
        <div v-else-if="filteredItems.length" :key="`page-grid:${currentPath}:${searchActive ? searchInput : ''}`" class="ol-gview">
          <section v-if="gridFolders.length" class="ol-gsec">
            <div v-if="gridFiles.length" class="ol-gsec__title">{{ t('filterDir') }} ({{ gridFolders.length }})</div>
            <div class="ol-folder-grid">
              <div
                v-for="item in gridFolders"
                :key="itemPath(item)"
                :data-path="itemPath(item)"
                draggable="true"
                :class="['ol-fcard', (focusPath === itemPath(item) || isSelected(item)) && 'is-focus']"
                @click="onItemClick($event, item)"
                @contextmenu.stop.prevent="openItemMenu($event, item)"
                @dragstart="onItemDragStart($event, item)"
              >
                <input
                  v-if="selectionMode"
                  type="checkbox"
                  :checked="isSelected(item)"
                  :aria-label="item.name"
                  @click.stop="changeSelection(item, $event)"
                >
                <svg class="ol-file-row__icon ol-file-row__icon--folder">
                  <use :xlink:href="openListFileIconHref(item.name, true)" />
                </svg>
                <span class="ol-fcard__name ol-ellipsis" :title="item.name">{{ item.name }}</span>
                <button
                  class="ol-fcard__act ol-tool-btn ariaLabel"
                  type="button"
                  data-position="west"
                  :aria-label="t('copyLink')"
                  @click.stop="copyLink(item, itemPath(item))"
                >
                  <svg><use xlink:href="#iconOpenListCopy" /></svg>
                </button>
              </div>
            </div>
          </section>

          <section v-if="gridFiles.length" class="ol-gsec">
            <div v-if="gridFolders.length" class="ol-gsec__title">{{ tf('file', 'Files') }} ({{ gridFiles.length }})</div>
            <div class="ol-masonry">
              <div
                v-for="(col, colIdx) in masonryColumns"
                :key="colIdx"
                class="ol-masonry__col"
              >
                <div
                  v-for="item in col"
                  :key="itemPath(item)"
                  :data-path="itemPath(item)"
                  draggable="true"
                  :class="['ol-mcard', (focusPath === itemPath(item) || isSelected(item)) && 'is-focus']"
                  @click="onItemClick($event, item)"
                  @contextmenu.stop.prevent="openItemMenu($event, item)"
                  @dragstart="onItemDragStart($event, item)"
                >
                  <input
                    v-if="selectionMode"
                    class="ol-mcard__chk"
                    type="checkbox"
                    :checked="isSelected(item)"
                    :aria-label="item.name"
                    @click.stop="changeSelection(item, $event)"
                  >

                  <!-- 图片：自然纵横比原图瀑布流（带流光骨架占位与平滑淡入） -->
                  <div
                    v-if="isImageFile(item)"
                    :class="['ol-mcard__media', !loadedImages.has(itemPath(item)) && 'ol-shimmer']"
                    :style="mediaBoxStyle(item)"
                    :data-href="companionDataHref(item)"
                    :data-reader-href="companionReaderHref(item)"
                  >
                    <img
                      :src="imagePreviewUrl(item)"
                      :alt="item.name"
                      :class="{ 'is-loaded': loadedImages.has(itemPath(item)) }"
                      decoding="async"
                      loading="lazy"
                      @load="onImageLoad(item, $event)"
                      @error="onImageError(item)"
                    >
                  </div>

                  <!-- 视频：16:9 影院卡片（有缩略图展示封面，无缩略图展示播放图标） -->
                  <div
                    v-else-if="isVideoFile(item)"
                    class="ol-mcard__video"
                    :data-href="companionDataHref(item)"
                    :data-reader-href="companionReaderHref(item)"
                  >
                    <img
                      v-if="item.thumb"
                      :src="item.thumb"
                      :alt="item.name"
                      decoding="async"
                      loading="lazy"
                    >
                    <div class="ol-mcard__play">
                      <svg><use xlink:href="#iconOpenListPlayLine" /></svg>
                    </div>
                    <span class="ol-mcard__badge">{{ itemTypeLabel(item) }}</span>
                  </div>

                  <!-- 其他文件：清爽紧凑图标展示区 -->
                  <div
                    v-else
                    class="ol-mcard__doc"
                    :data-href="companionDataHref(item)"
                    :data-reader-href="companionReaderHref(item)"
                  >
                    <svg
                      class="ol-file-row__icon ol-mcard__ico"
                      :class="`ol-file-row__icon--${openListFileIconName(item.name, false)}`"
                    >
                      <use :xlink:href="openListFileIconHref(item.name, false)" />
                    </svg>
                    <span class="ol-ext-tag">{{ itemTypeLabel(item) }}</span>
                  </div>

                  <div class="ol-mcard__foot">
                    <div class="ol-mcard__name ol-ellipsis" :title="item.name">{{ item.name }}</div>
                    <div class="ol-mcard__sub">
                      <span class="ol-num">{{ formatSize(item.size) }}</span>
                      <button
                        class="ol-mcard__copy ariaLabel"
                        type="button"
                        data-position="west"
                        :aria-label="t('copyLink')"
                        @click.stop="copyLink(item, itemPath(item))"
                      >
                        <svg><use xlink:href="#iconOpenListCopy" /></svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="hasMoreGridFiles" ref="sentinelRef" class="ol-masonry__more">
              <button class="b3-button b3-button--outline" type="button" @click="loadMoreGridFiles">
                {{ visibleGridFiles.length }} / {{ gridFiles.length }}
              </button>
            </div>
          </section>
        </div>

        <!-- 空状态 -->
        <div v-else key="page-empty" class="ol-state">
          <svg style="width:40px;height:40px;opacity:0.38;color:var(--b3-theme-primary)"><use xlink:href="#iconOpenListFolder" /></svg>
          <span class="ft__secondary">
            {{ searchActive ? tf('searchIndexHint', 'No results. Build the index first.') : (currentPath === '/' && !activeMounts.length ? t('noMountsYet') : t('rootEmpty')) }}
          </span>
          <button
            v-if="searchActive"
            class="b3-button b3-button--outline"
            type="button"
            @click.stop="buildIndex"
          >
            {{ tf('buildIndex', 'Build Index') }}
          </button>
          <button
            v-else-if="currentPath === '/' && !activeMounts.length"
            class="b3-button b3-button--outline"
            type="button"
            @click.stop="openQuickAddMount"
          >
            {{ t('mountAdd') }}
          </button>
        </div>
        </Transition>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { Menu, showMessage } from 'siyuan'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import CloudMountsPanel from '@/components/CloudMountsPanel.vue'
import CloudSettingsPanel from '@/components/CloudSettingsPanel.vue'
import { usePlugin } from '@/main'
import { fsList, fsSearch, indexBuild, resolveOpenListFile } from '@/utils/api'
import { loadExternalOpenRules } from '@/utils/external_open'
import { handleResp } from '@/utils/handle_resp'
import {
  copyOpenListItemLink,
  itemOpenListPath,
  normalizeOpenListPath as normalizePath,
  openListDocumentLink,
  openListDragHtml,
  openOpenListFileItemMenu,
  parentOpenListPath as parentPath,
} from '@/utils/file_actions'
import { openListDriverIconHref, openListFileIconHref, openListFileIconName } from '@/utils/icon'
import {
  formatModified,
  formatSize,
  openLazyImageViewer,
  openListCompanionHref,
  openListFileKind,
  openListReaderHref,
  itemOpenUrl as openListItemOpenUrl,
  openOpenListMediaPreview,
  showErrorMessage,
} from '@/utils/file_ui'
import { openMountDialog } from '@/utils/mount_dialog'
import { fetchOpenListJson } from '@/utils/request'

interface FsItem {
  name: string
  size: number
  is_dir: boolean
  path?: string
  parent?: string
  modified?: string
  raw_url?: string
  thumb?: string
  url?: string
}

type FilterKey = 'all' | 'dir' | 'image' | 'video' | 'audio' | 'doc'
type SortKey = 'name' | 'size' | 'modified'

const plugin = usePlugin()
const VIEW_MODE_KEY = 'siyuan-cloud-file-view-mode'
const RAIL_COLLAPSED_KEY = 'siyuan-cloud-tab-rail-collapsed'
const PINNED_DIRS_KEY = 'siyuan-cloud-pinned-dirs'

const pageMode = ref<'files' | 'mounts' | 'settings'>('files')
const settingsInitialTab = ref('')
const railCollapsed = ref(localStorage.getItem(RAIL_COLLAPSED_KEY) === '1')
const mounts = ref<any[]>([])
const pinnedDirs = ref<string[]>(readPinnedDirs())
const historyStack = ref<string[]>([])
const historyIndex = ref(-1)
const scrollByPath = new Map<string, number>()

function readPinnedDirs(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(PINNED_DIRS_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.map(p => normalizePath(String(p || ''))).filter(p => p && p !== '/') : []
  } catch {
    return []
  }
}

function savePinnedDirs(next: string[]) {
  pinnedDirs.value = next
  try {
    localStorage.setItem(PINNED_DIRS_KEY, JSON.stringify(next))
  } catch {}
}

const isCurrentPinned = computed(() => currentPath.value !== '/' && pinnedDirs.value.includes(currentPath.value))
const canGoBack = computed(() => historyIndex.value > 0)
const canGoForward = computed(() => historyIndex.value >= 0 && historyIndex.value < historyStack.value.length - 1)

function pinnedDirLabel(path: string) {
  return path.split('/').filter(Boolean).pop() || path
}

function togglePinDir(path: string) {
  const clean = normalizePath(path)
  if (!clean || clean === '/')
    return
  if (pinnedDirs.value.includes(clean)) {
    savePinnedDirs(pinnedDirs.value.filter(p => p !== clean))
    showMessage(t('unpinDir'), 1500)
  } else {
    savePinnedDirs([...pinnedDirs.value, clean])
    showMessage(t('pinDir'), 1500)
  }
}

function openPinnedDirMenu(event: MouseEvent, dir: string) {
  const menu = new Menu('siyuan-cloud-pinned-dir')
  menu.addItem({ icon: 'iconFolder', label: t('open'), click: () => void openDrivePath(dir) })
  menu.addItem({ icon: 'iconClose', label: t('unpinDir'), click: () => togglePinDir(dir) })
  menu.open({ x: event.clientX, y: event.clientY })
}

async function goBack() {
  if (!canGoBack.value)
    return
  const nextIndex = historyIndex.value - 1
  if (await goPath(historyStack.value[nextIndex], { recordHistory: false }))
    historyIndex.value = nextIndex
}

async function goForward() {
  if (!canGoForward.value)
    return
  const nextIndex = historyIndex.value + 1
  if (await goPath(historyStack.value[nextIndex], { recordHistory: false }))
    historyIndex.value = nextIndex
}

function onWindowMouseUp(event: MouseEvent) {
  if (pageMode.value !== 'files' || !contentRef.value?.matches(':hover'))
    return
  if (event.button === 3) {
    event.preventDefault()
    void goBack()
  } else if (event.button === 4) {
    event.preventDefault()
    void goForward()
  }
}

const currentPath = ref('/')
const searchInput = ref('')
const searchActive = ref(false)
const activeFilter = ref<FilterKey>('all')
const sortBy = ref<SortKey>('name')
const sortDesc = ref(false)
const items = ref<FsItem[]>([])
const loading = ref(true)
const contentRef = ref<HTMLElement>()
const searchInputRef = ref<HTMLInputElement>()
const selectedPaths = ref<string[]>([])
const selectionMode = ref(false)
const shortcutSelecting = ref(false)
const focusPath = ref('')
const currentProvider = ref('')
const viewMode = ref(localStorage.getItem(VIEW_MODE_KEY) === 'image' ? 'image' : 'list')
const stageWidth = ref(960)
const sentinelRef = ref<HTMLElement>()
const GRID_BATCH = 36
const visibleGridLimit = ref(GRID_BATCH)
const ratioMap = new Map<string, number>()
const loadedImages = ref<Set<string>>(new Set())
const layoutVersion = ref(0)
let layoutRaf = 0
let refreshSeq = 0
let stageObserver: ResizeObserver | undefined
let sentinelObserver: IntersectionObserver | undefined

const activeMounts = computed(() => mounts.value.filter(m => !m.disabled))

function isMountHealthy(item: any) {
  return !item?.disabled && /work|ready|ok|success|enable/i.test(String(item?.status || 'work'))
}

function mountLabel(item: any) {
  return String(item?.mount_path || '/').replace(/^\/+/, '') || String(item?.driver || 'Drive')
}

function isActiveMount(mountPath: string) {
  const clean = normalizePath(mountPath || '/')
  if (clean === '/')
    return false
  return currentPath.value === clean || currentPath.value.startsWith(`${clean}/`)
}

function toggleRail() {
  railCollapsed.value = !railCollapsed.value
  localStorage.setItem(RAIL_COLLAPSED_KEY, railCollapsed.value ? '1' : '0')
}

function toggleSort(key: SortKey) {
  if (sortBy.value === key)
    sortDesc.value = !sortDesc.value
  else {
    sortBy.value = key
    sortDesc.value = false
  }
}

async function loadMounts() {
  try {
    const payload = await fetchOpenListJson('/api/admin/storage/list')
    mounts.value = payload?.data?.content || payload?.data || []
  } catch {
    mounts.value = []
  }
}

function openQuickAddMount() {
  openMountDialog({ plugin, onSaved: () => void onMountsChanged() })
}

function openQuickEditMount(item: any) {
  openMountDialog({ plugin, storage: item, onSaved: () => void onMountsChanged() })
}

async function openDrivePath(path: string) {
  pageMode.value = 'files'
  activeFilter.value = 'all'
  await goPath(path)
}

async function onMountsChanged() {
  await loadMounts()
  if (pageMode.value === 'files')
    await refresh()
}

function openMountRailMenu(event: MouseEvent, mount: any) {
  const menu = new Menu('siyuan-cloud-rail-mount')
  menu.addItem({ icon: 'iconFolder', label: t('open'), click: () => void openDrivePath(mount.mount_path) })
  menu.addItem({ icon: 'iconEdit', label: t('mountEdit'), click: () => openQuickEditMount(mount) })
  menu.open({ x: event.clientX, y: event.clientY })
}

function itemTypeLabel(item: FsItem) {
  if (item.is_dir)
    return t('dir')
  const ext = item.name.includes('.') ? item.name.split('.').pop()?.toUpperCase() : ''
  return ext && ext.length <= 6 ? ext : t('file')
}

function itemFilterGroup(item: FsItem): Exclude<FilterKey, 'all'> {
  if (item.is_dir)
    return 'dir'
  const kind = openListFileKind(item.name, false)
  if (kind === 'image' || kind === 'video' || kind === 'audio')
    return kind
  return 'doc'
}

const filterPills = computed(() => {
  const counts: Record<FilterKey, number> = { all: items.value.length, dir: 0, image: 0, video: 0, audio: 0, doc: 0 }
  for (const item of items.value)
    counts[itemFilterGroup(item)] += 1
  const defs: Array<{ key: FilterKey, label: string }> = [
    { key: 'all', label: t('filterAll') },
    { key: 'dir', label: t('filterDir') },
    { key: 'image', label: t('filterImage') },
    { key: 'video', label: t('filterVideo') },
    { key: 'audio', label: t('filterAudio') },
    { key: 'doc', label: t('filterDoc') },
  ]
  return defs
    .filter(d => d.key === 'all' || counts[d.key] > 0)
    .map(d => ({ ...d, count: counts[d.key] }))
})

const sortedItems = computed(() => {
  const dir = sortDesc.value ? -1 : 1
  return [...items.value].sort((a, b) => {
    const folderDiff = Number(b.is_dir) - Number(a.is_dir)
    if (folderDiff !== 0)
      return folderDiff
    if (sortBy.value === 'size')
      return (Number(a.size || 0) - Number(b.size || 0)) * dir
    if (sortBy.value === 'modified')
      return String(a.modified || '').localeCompare(String(b.modified || '')) * dir
    return a.name.localeCompare(b.name) * dir
  })
})

const filteredItems = computed(() =>
  activeFilter.value === 'all'
    ? sortedItems.value
    : sortedItems.value.filter(item => itemFilterGroup(item) === activeFilter.value),
)

const gridFolders = computed(() => filteredItems.value.filter(item => item.is_dir))
const gridFiles = computed(() => filteredItems.value.filter(item => !item.is_dir))
const visibleGridFiles = computed(() => gridFiles.value.slice(0, visibleGridLimit.value))
const hasMoreGridFiles = computed(() => visibleGridFiles.value.length < gridFiles.value.length)

const masonryColCount = computed(() => {
  const usable = Math.max(240, stageWidth.value - 32)
  return Math.max(2, Math.min(6, Math.floor(usable / 220)))
})

function estimatedCardHeight(item: FsItem) {
  const foot = 0.24
  if (isImageFile(item)) {
    const ratio = ratioMap.get(itemPath(item))
    return (ratio ? Math.min(2.2, Math.max(0.45, ratio)) : 0.85) + foot
  }
  if (isVideoFile(item))
    return 0.5625 + foot
  return 0.625 + foot
}

const masonryColumns = computed(() => {
  void layoutVersion.value
  const list = visibleGridFiles.value
  const n = masonryColCount.value
  const cols = Array.from({ length: n }, () => [] as FsItem[])
  const heights = new Float64Array(n)
  for (const item of list) {
    let minIdx = 0
    for (let i = 1; i < n; i += 1) {
      if (heights[i] < heights[minIdx])
        minIdx = i
    }
    cols[minIdx].push(item)
    heights[minIdx] += estimatedCardHeight(item)
  }
  return cols
})

function mediaBoxStyle(item: FsItem) {
  const ratio = ratioMap.get(itemPath(item))
  return ratio ? { aspectRatio: `1 / ${ratio.toFixed(4)}` } : { aspectRatio: '4 / 3' }
}

function scheduleLayoutRefresh() {
  if (layoutRaf)
    return
  layoutRaf = requestAnimationFrame(() => {
    layoutRaf = 0
    layoutVersion.value += 1
  })
}

function trimMap<K, V>(map: Map<K, V>, limit = 200) {
  while (map.size > limit) {
    const oldest = map.keys().next().value
    if (oldest === undefined)
      break
    map.delete(oldest)
  }
}

function addLoadedImage(key: string) {
  if (loadedImages.value.has(key))
    return
  const next = new Set(loadedImages.value)
  next.add(key)
  while (next.size > 300) {
    const oldest = next.values().next().value
    if (oldest === undefined)
      break
    next.delete(oldest)
  }
  loadedImages.value = next
}

function onImageLoad(item: FsItem, event: Event) {
  const key = itemPath(item)
  const img = event.target as HTMLImageElement
  if (img.naturalWidth && img.naturalHeight) {
    const ratio = img.naturalHeight / img.naturalWidth
    if (Math.abs((ratioMap.get(key) || 0) - ratio) > 0.02) {
      ratioMap.delete(key)
      ratioMap.set(key, ratio)
      trimMap(ratioMap, 300)
      scheduleLayoutRefresh()
    }
  }
  addLoadedImage(key)
}

function onImageError(item: FsItem) {
  addLoadedImage(itemPath(item))
}

function loadMoreGridFiles() {
  visibleGridLimit.value = Math.min(gridFiles.value.length, visibleGridLimit.value + GRID_BATCH)
}

const crumbs = computed(() => {
  const parts = currentPath.value.split('/').filter(Boolean)
  const list = [{ label: t('rootFolder'), path: '/' }]
  parts.forEach((part, index) => {
    list.push({ label: part, path: `/${parts.slice(0, index + 1).join('/')}` })
  })
  return list
})

const selectedItems = computed(() =>
  filteredItems.value.filter(item => selectedPaths.value.includes(itemPath(item))),
)
const allItemsSelected = computed(() => Boolean(filteredItems.value.length) && filteredItems.value.every(isSelected))
const selectedSummary = computed(() =>
  selectedItems.value.length
    ? tf('selectedCount', '{count} selected').replace('{count}', String(selectedItems.value.length))
    : tf('name', 'Name'),
)

function t(key: string) {
  return String((plugin.i18n as Record<string, string>)?.[key] || key)
}

function tf(key: string, fallback: string) {
  const value = (plugin.i18n as Record<string, string>)?.[key]
  return value === undefined ? fallback : String(value)
}

function itemPath(item: FsItem) {
  return itemOpenListPath(item, currentPath.value)
}

function isSelected(item: FsItem) {
  return selectedPaths.value.includes(itemPath(item))
}

function clearSelection() {
  selectedPaths.value = []
}

function clearSelectionMode() {
  selectionMode.value = false
  clearSelection()
}

function selectOnly(item: FsItem) {
  selectedPaths.value = [itemPath(item)]
}

function setSelected(item: FsItem, checked: boolean) {
  const key = itemPath(item)
  selectedPaths.value = checked
    ? Array.from(new Set([...selectedPaths.value, key]))
    : selectedPaths.value.filter(path => path !== key)
}

function selectRange(item: FsItem, additive = false) {
  const paths = filteredItems.value.map(itemPath)
  const start = paths.indexOf(selectedPaths.value[selectedPaths.value.length - 1])
  const end = paths.indexOf(itemPath(item))
  if (start < 0 || end < 0) {
    selectOnly(item)
    return
  }
  const range = paths.slice(Math.min(start, end), Math.max(start, end) + 1)
  selectedPaths.value = additive ? Array.from(new Set([...selectedPaths.value, ...range])) : range
}

function selectByMouse(event: MouseEvent, item: FsItem, checked = !isSelected(item)) {
  if (hasModifier(event)) {
    selectionMode.value = true
    if (event.shiftKey)
      selectRange(item, event.ctrlKey || event.metaKey)
    else
      setSelected(item, checked)
    return
  }
  setSelected(item, checked)
}

function onItemClick(event: MouseEvent, item: FsItem) {
  if (hasModifier(event)) {
    event.preventDefault()
    selectByMouse(event, item)
    return
  }
  if ((event.target as HTMLElement).closest('[data-href], button, input'))
    return
  openFile(item)
}

function changeSelection(item: FsItem, event: MouseEvent) {
  selectByMouse(event, item, (event.target as HTMLInputElement).checked)
}

function changeAllSelection(event: Event) {
  if ((event.target as HTMLInputElement).checked)
    selectAllItems()
  else
    clearSelection()
}

function toggleSelectionMode() {
  selectionMode.value = !selectionMode.value
  if (!selectionMode.value)
    clearSelection()
}

function selectAllItems() {
  const paths = filteredItems.value.map(itemPath)
  selectedPaths.value = paths
  selectionMode.value = Boolean(paths.length)
}

function hasModifier(event: MouseEvent) {
  return event.shiftKey || event.ctrlKey || event.metaKey
}

function onWindowKeydown(event: KeyboardEvent) {
  if (pageMode.value !== 'files' || !contentRef.value?.matches(':hover'))
    return
  const target = event.target as HTMLElement
  if (target.closest('input, textarea, select, [contenteditable="true"]'))
    return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    event.preventDefault()
    selectAllItems()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    searchInputRef.value?.focus()
    searchInputRef.value?.select()
    return
  }
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    searchInputRef.value?.focus()
    return
  }
  if (event.altKey && event.key === 'ArrowLeft') {
    event.preventDefault()
    void goBack()
    return
  }
  if (event.altKey && event.key === 'ArrowRight') {
    event.preventDefault()
    void goForward()
    return
  }
  if (event.key === 'Backspace' && currentPath.value !== '/') {
    event.preventDefault()
    void goPath(parentPath(currentPath.value))
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const list = filteredItems.value
    if (!list.length)
      return
    event.preventDefault()
    const paths = list.map(itemPath)
    const curIdx = focusPath.value ? paths.indexOf(focusPath.value) : -1
    const delta = event.key === 'ArrowDown' ? 1 : -1
    const nextIdx = curIdx < 0 ? (delta > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, curIdx + delta))
    focusPath.value = paths[nextIdx]
    nextTick(() => {
      document.querySelector(`.siyuan-cloud-file-tab [data-path="${CSS.escape(focusPath.value)}"]`)?.scrollIntoView({ block: 'nearest' })
    })
    return
  }
  if (event.key === 'Escape') {
    if (selectionMode.value) {
      event.preventDefault()
      clearSelectionMode()
    } else if (focusPath.value) {
      event.preventDefault()
      focusPath.value = ''
    }
    return
  }
  const activeItem = (focusPath.value ? filteredItems.value.find(item => itemPath(item) === focusPath.value) : null)
    || (selectedItems.value.length === 1 ? selectedItems.value[0] : null)
  if (event.key === 'Enter' && activeItem) {
    event.preventDefault()
    void openFile(activeItem)
    return
  }
  if (event.key === ' ' && activeItem && !activeItem.is_dir) {
    event.preventDefault()
    void openFile(activeItem)
  }
}

function onContentClick(event: MouseEvent) {
  if (pageMode.value !== 'files' || (event.target as HTMLElement).closest('[data-path], input'))
    return
  clearSelectionMode()
}

function fileKind(item: FsItem) {
  return openListFileKind(item.name, item.is_dir)
}

const isImageFile = (item: FsItem) => fileKind(item) === 'image'
const isVideoFile = (item: FsItem) => fileKind(item) === 'video'
const itemOpenUrl = (item: FsItem) => openListItemOpenUrl(item, itemPath)
const companionHref = (item: FsItem) => openListCompanionHref(item.name, itemPath(item), item.is_dir)
const companionDataHref = (item: FsItem) => shortcutSelecting.value ? undefined : companionHref(item)
const companionReaderHref = (item: FsItem) => shortcutSelecting.value ? undefined : openListReaderHref(item.name, itemPath(item), item.is_dir)
const documentLink = (item: FsItem, path: string) => openListDocumentLink({ item, path })
const showLoading = () => (loading.value = true, nextTick())
const SIYUAN_DOC_ID = /^\d{14}-[0-9a-z]{7}$/i

function siyuanDocIdFromPath(path: string) {
  const name = String(path || '').split('/').pop() || ''
  const id = name.replace(/\.sy$/i, '')
  return name.toLowerCase().endsWith('.sy') && SIYUAN_DOC_ID.test(id) ? id : ''
}

async function resolveDownloadUrl(path: string, preferFresh = false) {
  const local = items.value.find(item => itemPath(item) === path)
  if (!preferFresh && (local?.raw_url || local?.url))
    return itemOpenUrl(local)
  return (await resolveOpenListFile(path)).url
}

const copyLink = (item: FsItem, path: string) => copyOpenListItemLink({ item, path, t })

async function copySelectedLinks() {
  const list = selectedItems.value
  if (!list.length)
    return
  const text = list.map(item => documentLink(item, itemPath(item))).join('\n')
  await navigator.clipboard?.writeText(text)
  showMessage(tf('selectedLinksCopied', 'Copied {count} links').replace('{count}', String(list.length)), 2000)
}

function onItemDragStart(event: DragEvent, item: FsItem) {
  if (!event.dataTransfer)
    return
  const list = isSelected(item) ? selectedItems.value : [item]
  event.dataTransfer.setData('text/html', list.map(entry => openListDragHtml(documentLink(entry, itemPath(entry)))).join('<br>'))
  event.dataTransfer.effectAllowed = 'copy'
}

function toggleViewMode() {
  viewMode.value = viewMode.value === 'image' ? 'list' : 'image'
  localStorage.setItem(VIEW_MODE_KEY, viewMode.value)
}

function imagePreviewUrl(item: FsItem) {
  return item.thumb || itemOpenUrl(item)
}

async function openImageViewer(item: FsItem) {
  await openLazyImageViewer({
    current: item,
    items: filteredItems.value.filter(isImageFile),
    keyOf: itemPath,
    onError: showErrorMessage,
    urlOf: entry => resolveDownloadUrl(itemPath(entry)),
  })
}

async function refresh() {
  if (searchActive.value && searchInput.value.trim()) {
    await runSearch()
    return
  }
  const seq = ++refreshSeq
  await showLoading()
  const payload = await fsList(currentPath.value, '', 1, 0)
  if (seq !== refreshSeq)
    return
  handleResp(payload, (data: any) => {
    currentProvider.value = String(data?.provider || '')
    items.value = data?.content || []
    selectedPaths.value = selectedPaths.value.filter(path => items.value.some(item => itemPath(item) === path))
  })
  loading.value = false
}

async function runSearch() {
  const keywords = searchInput.value.trim()
  if (!keywords) {
    await clearSearch()
    return
  }
  const seq = ++refreshSeq
  await showLoading()
  const payload = await fsSearch(currentPath.value, keywords, 0, 1, 200)
  if (seq !== refreshSeq)
    return
  handleResp(payload, (data: any) => {
    currentProvider.value = String(data?.provider || '')
    items.value = (data?.content || []).map((entry: any) => {
      const path = normalizePath(`${entry.parent || '/'}/${entry.name}`)
      const parent = parentPath(path)
      return {
        name: entry.name,
        path,
        parent: parent === currentPath.value ? '' : parent,
        size: Number(entry.size || 0),
        is_dir: !!entry.is_dir,
        modified: entry.modified,
        thumb: entry.thumb,
      }
    })
    searchActive.value = true
    activeFilter.value = 'all'
    clearSelection()
  })
  loading.value = false
}

async function clearSearch() {
  searchInput.value = ''
  searchActive.value = false
  await refresh()
}

async function locatePath(path = '') {
  pageMode.value = 'files'
  const target = normalizePath(path)
  if (!target || target === '/') {
    currentPath.value = '/'
    await refresh()
    return
  }
  const dir = parentPath(target)
  const name = target.split('/').pop() || ''
  if (!await goPath(dir))
    return
  const item = items.value.find(entry => entry.name === name)
  if (item?.is_dir) {
    await goPath(target)
    return
  }
  if (item)
    focusPath.value = target
  await nextTick()
  document.querySelector(`.siyuan-cloud-file-tab [data-path="${CSS.escape(target)}"]`)?.scrollIntoView({ block: 'center' })
}

function openSettings(tab = '') {
  if (tab)
    settingsInitialTab.value = tab
  pageMode.value = 'settings'
}

defineExpose({ openPath: locatePath, openSettings })

async function goPath(path: string, options: { recordHistory?: boolean } = {}) {
  const { recordHistory = true } = options
  const nextPath = normalizePath(path || '/')
  if (contentRef.value && currentPath.value) {
    scrollByPath.delete(currentPath.value)
    scrollByPath.set(currentPath.value, contentRef.value.scrollTop)
    trimMap(scrollByPath, 200)
  }
  const seq = ++refreshSeq
  await showLoading()
  const payload = await fsList(nextPath, '', 1, 0)
  if (seq !== refreshSeq)
    return false
  loading.value = false
  if (payload.code !== 200) {
    handleResp(payload)
    return false
  }
  currentPath.value = nextPath
  if (recordHistory) {
    const currentHead = historyStack.value[historyIndex.value]
    if (currentHead !== nextPath) {
      historyStack.value = [...historyStack.value.slice(0, historyIndex.value + 1), nextPath].slice(-50)
      historyIndex.value = historyStack.value.length - 1
    }
  }
  currentProvider.value = String(payload.data?.provider || '')
  items.value = payload.data?.content || []
  searchInput.value = ''
  searchActive.value = false
  activeFilter.value = 'all'
  visibleGridLimit.value = GRID_BATCH
  focusPath.value = ''
  clearSelection()
  await nextTick()
  if (contentRef.value)
    contentRef.value.scrollTop = scrollByPath.get(nextPath) || 0
  observeSentinel()
  return true
}

function observeSentinel() {
  sentinelObserver?.disconnect()
  if (!sentinelRef.value || !contentRef.value)
    return
  sentinelObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some(e => e.isIntersecting) && hasMoreGridFiles.value)
        loadMoreGridFiles()
    },
    { root: contentRef.value, rootMargin: '240px' },
  )
  sentinelObserver.observe(sentinelRef.value)
}

async function buildIndex() {
  try {
    const payload = await indexBuild()
    if (payload.code !== 200 && !(payload.code === 400 && String(payload.message || '').includes('index is running')))
      throw new Error(payload.message || `Siyuan Cloud code ${payload.code}`)
    showMessage(tf('indexBuildStarted', 'Building index. Time depends on file count.'))
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 4000, 'error')
  }
}

async function openFile(item: FsItem) {
  if (item.is_dir) {
    await goPath(itemPath(item))
    return
  }
  const path = itemPath(item)
  const docId = currentProvider.value === 'siyuan-workspace' ? siyuanDocIdFromPath(path) : ''
  if (docId && window._siyuan_cloud?.openSiyuanDoc) {
    window._siyuan_cloud.openSiyuanDoc(docId)
    return
  }
  const kind = fileKind(item)
  if (kind === 'image') {
    await openImageViewer(item)
    return
  }
  if (kind === 'audio' || kind === 'video') {
    if (await openOpenListMediaPreview(item.name, path))
      return
  }
  await openPreviewModule(item)
}

async function openPreviewModule(item: FsItem) {
  window._siyuan_cloud?.openPreviewModule?.(itemPath(item), item.name)
}

function openBackgroundMenu(event: MouseEvent) {
  if ((event.target as HTMLElement)?.closest?.('[data-path]'))
    return
  const menu = new Menu('siyuan-cloud-file-bg')
  menu.addItem({ icon: 'iconRefresh', label: tf('refresh', 'Refresh'), click: () => void refresh() })
  menu.addItem({ icon: 'iconAdd', label: t('mountAdd'), click: () => openQuickAddMount() })
  menu.addItem({ icon: 'iconSearch', label: tf('buildIndex', 'Build Index'), click: () => void buildIndex() })
  menu.open({ x: event.clientX, y: event.clientY })
}

function openItemMenu(event: MouseEvent, item: FsItem) {
  openOpenListFileItemMenu({
    copyLink,
    event,
    isSelected,
    item,
    itemPath,
    openFile,
    resolveUrl: resolveDownloadUrl,
    selectOnly,
    t,
  })
}

function onGlobalChanged() {
  void loadMounts()
  void loadExternalOpenRules(true)
  if (pageMode.value === 'files')
    void refresh()
}

onMounted(() => {
  window.addEventListener('siyuan-cloud:changed', onGlobalChanged)
  window.addEventListener('keydown', onWindowKeydown)
  window.addEventListener('mouseup', onWindowMouseUp)
  if (contentRef.value) {
    stageWidth.value = contentRef.value.clientWidth || 960
    stageObserver = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      if (w >= 200 && Math.abs(w - stageWidth.value) >= 16)
        stageWidth.value = w
    })
    stageObserver.observe(contentRef.value)
  }
  void loadMounts()
  void loadExternalOpenRules()
  void locatePath('/')
})

onBeforeUnmount(() => {
  window.removeEventListener('siyuan-cloud:changed', onGlobalChanged)
  window.removeEventListener('keydown', onWindowKeydown)
  window.removeEventListener('mouseup', onWindowMouseUp)
  stageObserver?.disconnect()
  sentinelObserver?.disconnect()
  if (layoutRaf)
    cancelAnimationFrame(layoutRaf)
})
</script>

<style scoped>
.ol-hub { height: 100%; min-height: 0; overflow: hidden; background: var(--b3-theme-background); }
.ol-rail { width: 184px; flex-shrink: 0; border-right: 1px solid var(--b3-border-color); background: var(--b3-theme-surface); transition: width var(--ol-t-base) var(--ol-ease); overflow: hidden; box-sizing: border-box; }
.ol-rail--compact { width: 50px; }
.ol-rail__body { overflow-y: auto; overflow-x: hidden; padding: 10px 8px; }
.ol-rail--compact .ol-rail__body, .ol-rail--compact .ol-rail__foot { padding: 8px 6px; }
.ol-rail__hd { display: flex; align-items: center; justify-content: space-between; padding: 0 4px 6px 10px; }
.ol-rail__hd--sub { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--b3-border-color); }
.ol-rail__pin .ol-rail__unpin { opacity: 0; width: 20px; height: 20px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; transition: opacity var(--ol-t-fast) var(--ol-ease), background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease); }
.ol-rail__pin:hover .ol-rail__unpin { opacity: 1; }
.ol-rail__pin .ol-rail__unpin:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-rail__pin .ol-rail__unpin svg { width: 12px; height: 12px; display: block; }
.ol-rail__label { font-size: 11px; font-weight: 600; color: var(--b3-theme-on-surface-light); }
.ol-rail__add { width: 22px; height: 22px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-rail__add:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-rail__add:active { transform: scale(0.94); }
.ol-rail__add svg { width: 14px; height: 14px; display: block; }
.ol-rail__item { height: 34px; line-height: 34px; padding: 0 10px !important; margin: 2px 0; gap: 9px; border-radius: 6px; box-sizing: border-box; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease); }
.ol-rail__item.b3-list-item--focus { font-weight: 500; }
.ol-rail--compact .ol-rail__item { width: 36px; height: 34px; padding: 0 !important; margin: 2px auto; justify-content: center; }
.ol-rail__foot { flex-shrink: 0; border-top: 1px solid var(--b3-border-color); padding: 8px; overflow: hidden; }
.ol-rail__svg { width: 17px; height: 17px; margin-right: 0 !important; flex-shrink: 0; color: var(--b3-theme-primary); }
.ol-rail__dot-err { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; margin-left: auto; background: var(--b3-theme-error, #ef4444); }
.ol-rail__cnt { font-size: 11px; color: var(--b3-theme-on-surface-light); margin-left: auto; font-variant-numeric: tabular-nums; }

/* 统一全宽 16px 轨道：顶栏、筛选条、内容区左右边界严丝合缝对齐 */
.ol-head { display: flex; align-items: center; gap: 6px; height: 42px; padding: 0 16px; flex-shrink: 0; border-bottom: 1px solid var(--b3-border-color); background: var(--b3-theme-background); box-sizing: border-box; }
.ol-tool-btn { width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-tool-btn:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-tool-btn:active { transform: scale(0.95); }
.ol-tool-btn.is-active { background: var(--b3-theme-primary-lightest); color: var(--b3-theme-primary); }
.ol-tool-btn svg { width: 15px; height: 15px; display: block; }
.ol-crumbs { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 2px; overflow: hidden; }
.ol-crumb { height: 28px; padding: 0 6px; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); font-size: 13px; display: inline-flex; align-items: center; gap: 5px; cursor: pointer; max-width: 180px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease); }
.ol-crumb:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-crumb--active { color: var(--b3-theme-on-background); font-weight: 500; flex-shrink: 1; min-width: 0; }
.ol-crumb span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-crumb svg { width: 14px; height: 14px; display: block; flex-shrink: 0; color: var(--b3-theme-primary); }
.ol-crumb__sep { width: 11px; height: 11px; display: block; flex-shrink: 0; color: var(--b3-theme-on-surface-light); opacity: 0.55; }
.ol-head__div { width: 1px; height: 14px; background: var(--b3-border-color); flex-shrink: 0; margin: 0 2px; }
.ol-head__tools { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.ol-view-seg { display: inline-flex; align-items: center; height: 28px; padding: 2px; border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-surface); box-sizing: border-box; gap: 2px; }
.ol-view-seg__btn { width: 24px; height: 22px; padding: 0; border: 0; border-radius: calc(var(--b3-border-radius) - 2px); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-view-seg__btn:hover { color: var(--b3-theme-on-background); }
.ol-view-seg__btn:active { transform: scale(0.94); }
.ol-view-seg__btn.is-active { background: var(--b3-theme-background); color: var(--b3-theme-primary); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06); }
.ol-view-seg__btn svg { width: 14px; height: 14px; display: block; }
.ol-search { display: inline-flex; align-items: center; gap: 6px; width: 220px; height: 28px; padding: 0 6px 0 8px; border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-background); box-sizing: border-box; margin-right: 2px; transition: border-color var(--ol-t-fast) var(--ol-ease), box-shadow var(--ol-t-fast) var(--ol-ease); }
.ol-search:focus-within { border-color: var(--b3-theme-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--b3-theme-primary) 14%, transparent); }
.ol-search__ico { width: 14px; height: 14px; display: block; flex-shrink: 0; color: var(--b3-theme-on-surface-light); }
.ol-search__input { flex: 1 1 0; min-width: 0; height: 100%; border: 0; padding: 0; background: transparent; color: var(--b3-theme-on-background); font-size: 12.5px; line-height: 26px; outline: none; }
.ol-search__clear { width: 20px; height: 20px; padding: 0; border: 0; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
.ol-search__clear:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-search__clear svg { width: 11px; height: 11px; display: block; }

.ol-selbar { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 16px; border-bottom: 1px solid var(--b3-border-color); background: var(--b3-theme-primary-lightest); box-sizing: border-box; flex-wrap: wrap; }
.ol-selbar__left { display: flex; align-items: center; gap: 10px; min-width: 0; flex-wrap: wrap; }
.ol-selbar__cnt { font-size: 12.5px; font-weight: 600; color: var(--b3-theme-primary); font-variant-numeric: tabular-nums; }
.ol-selbar__link { border: 0; padding: 2px 6px; border-radius: var(--b3-border-radius); background: transparent; color: var(--b3-theme-primary); font-size: 12px; cursor: pointer; transition: background var(--ol-t-fast) var(--ol-ease); }
.ol-selbar__link:hover { background: color-mix(in srgb, var(--b3-theme-primary) 14%, transparent); }
.ol-selbar__hint { font-size: 11.5px; color: var(--b3-theme-on-surface-light); }
.ol-selbar__acts { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }

.ol-filters { flex-shrink: 0; display: flex; align-items: center; gap: 4px; overflow-x: auto; padding: 6px 16px; border-bottom: 1px solid var(--b3-border-color); scrollbar-width: none; }
.ol-filters::-webkit-scrollbar { display: none; }
.ol-filter-pill { display: inline-flex; align-items: center; gap: 4px; border: 0; background: transparent; color: var(--b3-theme-on-surface); font-size: 12px; line-height: 24px; padding: 0 10px; border-radius: var(--b3-border-radius); white-space: nowrap; flex-shrink: 0; cursor: pointer; transition: background var(--ol-t-fast) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-filter-pill:hover { background: var(--b3-list-hover); }
.ol-filter-pill:active { transform: scale(0.96); }
.ol-filter-pill--on { background: var(--b3-theme-primary-lightest); color: var(--b3-theme-primary); font-weight: 500; }
.ol-filter-pill__cnt { font-size: 11px; opacity: 0.7; font-variant-numeric: tabular-nums; }

.ol-stage { min-height: 0; overflow: auto; padding: 14px 16px 28px; box-sizing: border-box; }
.ol-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; min-height: 280px; text-align: center; }
.ol-skel-row { cursor: default; pointer-events: none; }
.ol-skel-fcard, .ol-skel-mcard { cursor: default; pointer-events: none; }
.ol-skel-ico { width: 18px; height: 18px; border-radius: 4px; flex-shrink: 0; display: inline-block; }
.ol-skel-bar { height: 12px; border-radius: 4px; display: inline-block; }
.ol-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-num { font-variant-numeric: tabular-nums; }

/* 视图 1：全宽贴齐表格（与顶栏 16px 左右对齐） */
.ol-table { border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-background); overflow: hidden; }
.ol-trow { display: grid; grid-template-columns: minmax(0, 1fr) 84px 96px 156px 36px; align-items: center; gap: 12px; padding: 0 14px; box-sizing: border-box; }
.ol-trow--sel { grid-template-columns: 20px minmax(0, 1fr) 84px 96px 156px 36px; }
.ol-trow--head { height: 36px; background: var(--b3-theme-surface); border-bottom: 1px solid var(--b3-border-color); }
.ol-trow--item { min-height: 40px; cursor: pointer; transition: background var(--ol-t-fast) var(--ol-ease); }
.ol-trow--item + .ol-trow--item { border-top: 1px solid var(--b3-border-color); }
.ol-trow--item:hover { background: var(--b3-list-hover); }
.ol-trow--item.is-focus { background: var(--b3-theme-primary-lightest); }
.ol-th { display: inline-flex; align-items: center; gap: 4px; border: 0; padding: 0; background: transparent; color: var(--b3-theme-on-surface-light); font-size: 12px; font-weight: 500; cursor: pointer; user-select: none; transition: color var(--ol-t-fast) var(--ol-ease); }
.ol-th:hover, .ol-th.is-active { color: var(--b3-theme-on-background); }
.ol-th--static { cursor: default; }
.ol-th--static:hover { color: var(--b3-theme-on-surface-light); }
.ol-th--right { justify-content: flex-end; }
.ol-th__ico { width: 13px; height: 13px; display: block; flex-shrink: 0; opacity: 0; color: var(--b3-theme-on-surface-light); transition: opacity var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-base) var(--ol-ease), color var(--ol-t-fast) var(--ol-ease); }
.ol-th:hover .ol-th__ico { opacity: 0.45; }
.ol-th__ico.is-on { opacity: 1; color: var(--b3-theme-primary); }
.ol-th__ico.is-desc { transform: rotate(180deg); }
.ol-tcell-name { display: flex; align-items: center; gap: 10px; min-width: 0; }
.ol-tcell-text { display: flex; flex-direction: column; min-width: 0; gap: 1px; font-size: 13.5px; color: var(--b3-theme-on-background); }
.ol-tcell-parent { font-size: 11.5px; color: var(--b3-theme-on-surface-light); }
.ol-tcell-type { display: flex; align-items: center; }
.ol-ext-tag { display: inline-block; font-size: 11px; line-height: 18px; padding: 0 6px; border-radius: 4px; background: var(--b3-theme-surface); color: var(--b3-theme-on-surface-light); border: 1px solid var(--b3-border-color); }
.ol-tcell-meta { font-size: 12px; color: var(--b3-theme-on-surface-light); text-align: right; white-space: nowrap; }
.ol-tcell-acts { display: flex; justify-content: flex-end; opacity: 0; transition: opacity 0.12s ease; }
.ol-trow--item:hover .ol-tcell-acts, .ol-trow--item.is-focus .ol-tcell-acts { opacity: 1; }

/* 视图 2：文件夹横条 + 全宽自适应瀑布流 */
.ol-gview { display: flex; flex-direction: column; gap: 18px; }
.ol-gsec { display: flex; flex-direction: column; gap: 10px; }
.ol-gsec__title { font-size: 12px; font-weight: 600; color: var(--b3-theme-on-surface-light); }
.ol-folder-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
.ol-fcard { display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 12px; border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius); background: var(--b3-theme-surface); cursor: pointer; box-sizing: border-box; transition: border-color var(--ol-t-fast) var(--ol-ease), background var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-fcard:hover { border-color: var(--b3-theme-primary-lighter); background: var(--b3-list-hover); transform: translateY(-1px); }
.ol-fcard:active { transform: translateY(0) scale(0.99); }
.ol-fcard.is-focus { border-color: var(--b3-theme-primary); background: var(--b3-theme-primary-lightest); }
.ol-fcard__name { flex: 1 1 0; min-width: 0; font-size: 13px; font-weight: 500; color: var(--b3-theme-on-background); }
.ol-fcard__act { opacity: 0; transition: opacity var(--ol-t-fast) var(--ol-ease); }
.ol-fcard:hover .ol-fcard__act { opacity: 1; }

.ol-masonry { display: flex; align-items: flex-start; gap: 12px; width: 100%; }
.ol-masonry__col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.ol-mcard { position: relative; display: flex; flex-direction: column; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); overflow: hidden; cursor: pointer; content-visibility: auto; contain-intrinsic-size: 220px 260px; transition: border-color var(--ol-t-base) var(--ol-ease), box-shadow var(--ol-t-base) var(--ol-ease), transform var(--ol-t-base) var(--ol-ease); }
.ol-mcard:hover { border-color: var(--b3-theme-primary-lighter); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.07); transform: translateY(-1px); }
.ol-mcard:active { transform: translateY(0) scale(0.99); }
.ol-mcard.is-focus { border-color: var(--b3-theme-primary); box-shadow: 0 0 0 1px var(--b3-theme-primary); }
.ol-mcard__chk { position: absolute; top: 8px; left: 8px; z-index: 2; }
.ol-mcard__media { width: 100%; background: var(--b3-theme-surface); overflow: hidden; }
.ol-mcard__media img { width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; transition: opacity var(--ol-t-slow) var(--ol-ease), transform var(--ol-t-slow) var(--ol-ease); }
.ol-mcard__media img.is-loaded { opacity: 1; }
.ol-mcard:hover .ol-mcard__media img.is-loaded { transform: scale(1.02); }
.ol-masonry__more { display: flex; justify-content: center; padding-top: 8px; }
.ol-mcard__video { position: relative; width: 100%; aspect-ratio: 16 / 9; background: linear-gradient(135deg, var(--b3-theme-surface) 0%, var(--b3-theme-background-light) 100%); overflow: hidden; display: flex; align-items: center; justify-content: center; }
.ol-mcard__video img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; transition: transform var(--ol-t-slow) var(--ol-ease); }
.ol-mcard:hover .ol-mcard__video img { transform: scale(1.03); }
.ol-mcard__play { position: relative; z-index: 1; width: 38px; height: 38px; border-radius: 50%; background: rgba(0, 0, 0, 0.52); border: 1px solid rgba(255, 255, 255, 0.2); color: #fff; display: inline-flex; align-items: center; justify-content: center; transition: background var(--ol-t-fast) var(--ol-ease), transform var(--ol-t-fast) var(--ol-ease); }
.ol-mcard:hover .ol-mcard__play { background: rgba(0, 0, 0, 0.68); transform: scale(1.08); }
.ol-mcard__play svg { width: 18px; height: 18px; display: block; }
.ol-mcard__badge { position: absolute; right: 6px; bottom: 6px; z-index: 1; font-size: 10.5px; line-height: 18px; padding: 0 5px; border-radius: 4px; background: rgba(0, 0, 0, 0.68); color: #fff; }
.ol-mcard__doc { width: 100%; aspect-ratio: 16 / 10; background: var(--b3-theme-surface); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
.ol-mcard__ico { width: 32px !important; height: 32px !important; }
.ol-mcard__foot { padding: 8px 10px; border-top: 1px solid var(--b3-border-color); display: flex; flex-direction: column; gap: 3px; }
.ol-mcard__name { font-size: 12.5px; font-weight: 500; color: var(--b3-theme-on-background); }
.ol-mcard__sub { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--b3-theme-on-surface-light); min-height: 20px; }
.ol-mcard__copy { width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--b3-theme-on-surface-light); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0; transition: opacity 0.12s ease, background 0.12s ease; }
.ol-mcard:hover .ol-mcard__copy { opacity: 1; }
.ol-mcard__copy:hover { background: var(--b3-list-hover); color: var(--b3-theme-on-background); }
.ol-mcard__copy svg { width: 12px; height: 12px; display: block; }

@media (max-width: 720px) {
  .ol-hub { flex-direction: column !important; }
  .ol-rail, .ol-rail--compact { display: flex !important; flex-direction: row !important; align-items: center !important; width: 100% !important; height: 40px !important; flex: 0 0 40px !important; border-right: 0; border-bottom: 1px solid var(--b3-border-color); }
  .ol-rail__body { display: flex !important; flex-direction: row !important; align-items: center !important; padding: 0 6px !important; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
  .ol-rail__body .b3-list, .ol-rail__foot .b3-list { display: flex !important; flex-direction: row !important; gap: 2px; margin: 0 !important; }
  .ol-rail__foot { border-top: 0; border-left: 1px solid var(--b3-border-color); padding: 0 4px !important; }
  .ol-rail__hd, .ol-rail-toggle, .ol-rail__cnt, .ol-rail__dot-err { display: none !important; }
  .ol-rail__item { height: 28px; line-height: 28px; padding: 0 8px !important; margin: 0; flex-shrink: 0; white-space: nowrap; }
  .ol-head { padding: 0 10px; }
  .ol-search { width: 130px; }
  .ol-stage { padding: 10px 10px 24px; }
  .ol-col-type, .ol-col-date { display: none !important; }
  .ol-trow { grid-template-columns: minmax(0, 1fr) 76px 32px; }
  .ol-trow--sel { grid-template-columns: 20px minmax(0, 1fr) 76px 32px; }
}
</style>
