<template>
  <div ref="tabBar" class="tab-bar">
    <TransitionGroup name="tab" tag="div" class="tabs-container">
      <button
        v-for="tab in tabsStore.tabs"
        :key="tab.id"
        :class="{ active: tab.id === tabsStore.activeTabId }"
        class="tab"
        :title="getTabTooltip(tab)"
        @click="tabsStore.setActiveTab(tab.id)"
        @mousedown.middle.prevent="handleMiddleClick(tab.id)"
      >
        <span v-if="tab.isSettings" class="settings-icon">
          <SettingsIcon />
        </span>
        <span class="tab-name">{{ tab.name }}</span>
        <span v-if="tab.isExecuting" class="executing-indicator" title="Running">
          <span class="spinner"></span>
        </span>
        <span v-if="tab.isDirty" class="dirty-indicator" title="Unsaved changes"></span>
        <span
          class="tab-close"
          :title="`Close ${tab.name}`"
          role="button"
          tabindex="0"
          @click.stop="handleCloseTab(tab.id)"
          @keydown.enter.stop="handleCloseTab(tab.id)"
          @keydown.space.stop="handleCloseTab(tab.id)"
        >
          <AppIcon name="close" :size="12" />
        </span>
      </button>
    </TransitionGroup>
    <button
      class="tab-new"
      title="New Query (Ctrl/Cmd+T)"
      aria-label="New query"
      @click="tabsStore.createTab()"
    >
      <AppIcon name="plus" :size="14" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import type { Tab } from '@/stores/tabs'
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts'
import SettingsIcon from '@/components/sidebar/icons/SettingsIcon.vue'
import AppIcon from '@/components/ui/AppIcon.vue'

const tabsStore = useTabsStore()
const tabBar = ref<HTMLElement | null>(null)

// Keep the active tab in view when it changes: opened from history, settings, or a shortcut
watch(
  () => tabsStore.activeTabId,
  async () => {
    await nextTick()
    const active = tabBar.value?.querySelector<HTMLElement>('.tab.active')
    active?.scrollIntoView?.({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }
)

// Register keyboard shortcut: Cmd+W (Mac) or Ctrl+W (Win/Linux) to close active tab
useKeyboardShortcuts([
  {
    key: 'w',
    ctrlOrCmd: true,
    callback: () => {
      const activeTabId = tabsStore.activeTabId
      if (activeTabId) {
        handleCloseTab(activeTabId)
      }
    },
  },
])

function handleMiddleClick(tabId: string) {
  handleCloseTab(tabId)
}

async function handleCloseTab(tabId: string) {
  const tab = tabsStore.getTab(tabId)
  if (!tab) return

  if (tab.isDirty) {
    const confirmed = confirm(`"${tab.name}" has unsaved changes. Do you want to close it anyway?`)
    if (!confirmed) return
  }

  tabsStore.closeTab(tabId)
}

function getTabTooltip(tab: Tab): string {
  if (tab.filePath) {
    return tab.filePath
  }
  return tab.name
}
</script>

<style scoped>
.tab-bar {
  display: flex;
  align-items: stretch;
  height: 36px;
  background: var(--color-bg-header);
  border-bottom: 1px solid var(--color-border);
  overflow: hidden;
  flex-shrink: 0;
}

.tabs-container {
  display: flex;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}

.tabs-container::-webkit-scrollbar {
  display: none;
}

.tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  min-width: 112px;
  max-width: 200px;
  padding: 0 6px 0 12px;
  background: transparent;
  border: none;
  border-right: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  white-space: nowrap;
  transition:
    background-color var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.tab:hover {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.tab.active {
  background: var(--color-bg-main);
  color: var(--color-text-primary);
}

/* Active marker */
.tab::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 2px;
  background: var(--color-primary);
  opacity: 0;
  transform: scaleX(var(--scale-enter));
}

/* Only the arriving marker animates, so two tabs never look active at once */
.tab.active::after {
  opacity: 1;
  transform: none;
  transition:
    opacity var(--dur-fast) ease,
    transform var(--dur-base) var(--ease-out);
}

/* The active tab joins the surface below it */
.tab.active::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 1px;
  background: var(--color-bg-main);
}

.tab-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: left;
}

.settings-icon {
  display: inline-flex;
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  color: var(--color-text-tertiary);
}

.settings-icon :deep(svg) {
  width: 100%;
  height: 100%;
}

.dirty-indicator {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--color-primary-text);
  animation: pop-in var(--dur-base) var(--ease-out) both;
}

.executing-indicator {
  display: inline-flex;
  flex-shrink: 0;
  color: var(--color-primary-text);
}

.executing-indicator .spinner {
  width: 11px;
  height: 11px;
  border-width: 1.5px;
}

.tab-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  color: var(--color-text-tertiary);
  opacity: 0;
  transition:
    opacity var(--dur-fast) ease,
    background-color var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.tab:hover .tab-close,
.tab.active .tab-close,
.tab-close:focus-visible {
  opacity: 1;
}

.tab-close:hover {
  background: var(--color-bg-active);
  color: var(--color-text-primary);
}

.tab-new {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  flex-shrink: 0;
  background: transparent;
  border: none;
  border-left: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  transition:
    background-color var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.tab-new:hover {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.tab-new:active :deep(svg) {
  transform: scale(0.85);
}

.tab-new :deep(svg) {
  transition: transform var(--dur-fast) var(--ease-out);
}

/* Tabs open and close by width, so their neighbours slide instead of jumping */
.tab-enter-active,
.tab-leave-active {
  overflow: hidden;
  transition:
    max-width var(--dur-layout) var(--ease-out),
    min-width var(--dur-layout) var(--ease-out),
    padding var(--dur-layout) var(--ease-out),
    opacity var(--dur-base) ease;
}

.tab-leave-active {
  transition-duration: min(var(--dur-layout), var(--dur-base));
  pointer-events: none;
}

.tab-enter-from,
.tab-leave-to {
  max-width: 0;
  min-width: 0;
  padding-left: 0;
  padding-right: 0;
  border-right-width: 0;
  opacity: 0;
}
</style>
