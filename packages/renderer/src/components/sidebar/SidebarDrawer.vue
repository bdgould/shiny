<template>
  <Transition name="drawer-slide">
    <div
      v-if="sidebarStore.isDrawerOpen"
      class="sidebar-drawer"
      :style="{ width: `${sidebarStore.drawerWidth}px` }"
    >
      <div class="drawer-content" :style="{ width: `${sidebarStore.drawerWidth}px` }">
        <Transition name="swap" mode="out-in">
          <ConnectionPanel v-if="sidebarStore.activePanel === 'connection'" />
          <AIPanel v-else-if="sidebarStore.activePanel === 'ai'" />
          <HistoryPanel v-else-if="sidebarStore.activePanel === 'history'" />
          <SettingsPanel v-else-if="sidebarStore.activePanel === 'settings'" />
        </Transition>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { useSidebarStore } from '@/stores/sidebar'
import ConnectionPanel from './panels/ConnectionPanel.vue'
import AIPanel from './panels/AIPanel.vue'
import HistoryPanel from './panels/HistoryPanel.vue'
import SettingsPanel from './panels/SettingsPanel.vue'

const sidebarStore = useSidebarStore()
</script>

<style scoped>
.sidebar-drawer {
  height: 100%;
  background: var(--color-bg-sidebar);
  border-right: 1px solid var(--color-border);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

/* Content keeps its full width while the drawer opens, so it is revealed rather than squeezed */
.drawer-content {
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}

.drawer-slide-enter-active {
  transition: width var(--dur-layout) var(--ease-out);
}

/* The exit starts moving at once and the content is gone before the edge arrives */
.drawer-slide-leave-active {
  transition: width min(var(--dur-layout), var(--dur-base)) var(--ease-out);
}

.drawer-slide-enter-active .drawer-content {
  transition: opacity var(--dur-base) ease;
}

.drawer-slide-leave-active .drawer-content {
  transition: opacity 80ms ease;
}

.drawer-slide-enter-from,
.drawer-slide-leave-to {
  width: 0 !important;
  border-right-width: 0;
}

.drawer-slide-enter-from .drawer-content,
.drawer-slide-leave-to .drawer-content {
  opacity: 0;
}
</style>
