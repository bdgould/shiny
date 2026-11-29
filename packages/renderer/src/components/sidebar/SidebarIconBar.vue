<template>
  <div class="sidebar-icon-bar">
    <button
      class="icon-button"
      :class="{ active: sidebarStore.activePanel === 'connection' }"
      title="Connections"
      aria-label="Connections"
      :aria-pressed="sidebarStore.activePanel === 'connection'"
      @click="sidebarStore.togglePanel('connection')"
    >
      <ConnectionIcon />
    </button>

    <button
      class="icon-button"
      :class="{ active: sidebarStore.activePanel === 'ai' }"
      title="AI Support Agent"
      aria-label="AI Support Agent"
      :aria-pressed="sidebarStore.activePanel === 'ai'"
      @click="sidebarStore.togglePanel('ai')"
    >
      <AIIcon />
    </button>

    <button
      class="icon-button"
      :class="{ active: sidebarStore.activePanel === 'history' }"
      title="Query History"
      aria-label="Query History"
      :aria-pressed="sidebarStore.activePanel === 'history'"
      @click="sidebarStore.togglePanel('history')"
    >
      <HistoryIcon />
    </button>

    <div class="spacer"></div>

    <button
      class="icon-button"
      :class="{ active: sidebarStore.activePanel === 'settings' }"
      title="Settings"
      aria-label="Settings"
      :aria-pressed="sidebarStore.activePanel === 'settings'"
      @click="sidebarStore.togglePanel('settings')"
    >
      <SettingsIcon />
    </button>
  </div>
</template>

<script setup lang="ts">
import { useSidebarStore } from '@/stores/sidebar'
import ConnectionIcon from './icons/ConnectionIcon.vue'
import AIIcon from './icons/AIIcon.vue'
import HistoryIcon from './icons/HistoryIcon.vue'
import SettingsIcon from './icons/SettingsIcon.vue'

const sidebarStore = useSidebarStore()
</script>

<style scoped>
.sidebar-icon-bar {
  width: var(--sidebar-icon-bar-width);
  height: 100%;
  background: var(--color-bg-header);
  border-right: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 0;
  gap: 4px;
  flex-shrink: 0;
}

.icon-button {
  position: relative;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--color-text-tertiary);
  transition: color var(--dur-fast) ease;
}

/* The tinted plate sits behind the glyph and grows in when the panel opens */
.icon-button::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--color-bg-hover);
  opacity: 0;
  transform: scale(0.8);
  transition:
    opacity var(--dur-fast) ease,
    transform var(--dur-base) var(--ease-out),
    background-color var(--dur-fast) ease;
}

.icon-button :deep(svg) {
  position: relative;
  width: 20px;
  height: 20px;
  transition: transform var(--dur-base) var(--ease-out);
}

.icon-button:hover {
  color: var(--color-text-primary);
}

.icon-button:hover::before {
  opacity: 1;
  transform: none;
}

.icon-button:active :deep(svg) {
  transform: scale(0.9);
}

.icon-button.active {
  color: var(--color-primary-text);
}

.icon-button.active::before {
  background: var(--color-primary-alpha);
  opacity: 1;
  transform: none;
}

.spacer {
  flex: 1;
}
</style>
