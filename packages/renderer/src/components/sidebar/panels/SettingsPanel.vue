<template>
  <div class="settings-panel">
    <div class="panel-header">
      <h2 class="panel-title">Settings</h2>
    </div>
    <div class="settings-list">
      <button class="settings-item" @click="openQuerySettings">
        <div class="settings-item-icon"><AppIcon name="sliders" :size="16" /></div>
        <div class="settings-item-content">
          <div class="settings-item-title">Query Connection</div>
          <div class="settings-item-description">
            Connection timeouts and query execution settings
          </div>
        </div>
        <AppIcon name="chevron-right" :size="14" class="settings-item-chevron" />
      </button>
      <button class="settings-item" @click="openPrefixSettings">
        <div class="settings-item-icon"><AppIcon name="tag" :size="16" /></div>
        <div class="settings-item-content">
          <div class="settings-item-title">Prefix Management</div>
          <div class="settings-item-description">
            Manage SPARQL prefixes and import/export definitions
          </div>
        </div>
        <AppIcon name="chevron-right" :size="14" class="settings-item-chevron" />
      </button>
      <button class="settings-item" @click="openSparqlFormattingSettings">
        <div class="settings-item-icon"><AppIcon name="indent" :size="16" /></div>
        <div class="settings-item-content">
          <div class="settings-item-title">SPARQL Formatting</div>
          <div class="settings-item-description">
            Configure formatting preferences for SPARQL queries
          </div>
        </div>
        <AppIcon name="chevron-right" :size="14" class="settings-item-chevron" />
      </button>
      <button class="settings-item" @click="openCacheSettings">
        <div class="settings-item-icon"><AppIcon name="database" :size="16" /></div>
        <div class="settings-item-content">
          <div class="settings-item-title">Ontology Cache</div>
          <div class="settings-item-description">
            Configure ontology element caching and SPARQL queries
          </div>
        </div>
        <AppIcon name="chevron-right" :size="14" class="settings-item-chevron" />
      </button>
      <button class="settings-item" @click="openAISettings">
        <div class="settings-item-icon"><AppIcon name="sparkles" :size="16" /></div>
        <div class="settings-item-content">
          <div class="settings-item-title">AI Configuration</div>
          <div class="settings-item-description">
            Configure OpenAI endpoints and test connections
          </div>
        </div>
        <AppIcon name="chevron-right" :size="14" class="settings-item-chevron" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import { useTabsStore } from '@/stores/tabs'

const tabsStore = useTabsStore()

function openQuerySettings() {
  // Create a new tab for query settings
  const existingTab = tabsStore.tabs.find((tab) => tab.settingsType === 'query')
  if (existingTab) {
    tabsStore.setActiveTab(existingTab.id)
  } else {
    tabsStore.createTab({
      isSettings: true,
      settingsType: 'query',
    })
  }
  // Keep the drawer open so user can navigate between settings
}

function openAISettings() {
  // Create a new tab for AI settings
  const existingTab = tabsStore.tabs.find((tab) => tab.settingsType === 'ai')
  if (existingTab) {
    tabsStore.setActiveTab(existingTab.id)
  } else {
    tabsStore.createTab({
      isSettings: true,
      settingsType: 'ai',
    })
  }
  // Keep the drawer open so user can navigate between settings
}

function openCacheSettings() {
  // Create a new tab for cache settings
  const existingTab = tabsStore.tabs.find((tab) => tab.settingsType === 'cache')
  if (existingTab) {
    tabsStore.setActiveTab(existingTab.id)
  } else {
    tabsStore.createTab({
      isSettings: true,
      settingsType: 'cache',
    })
  }
  // Keep the drawer open so user can navigate between settings
}

function openPrefixSettings() {
  // Create a new tab for prefix settings
  const existingTab = tabsStore.tabs.find((tab) => tab.settingsType === 'prefix')
  if (existingTab) {
    tabsStore.setActiveTab(existingTab.id)
  } else {
    tabsStore.createTab({
      isSettings: true,
      settingsType: 'prefix',
    })
  }
  // Keep the drawer open so user can navigate between settings
}

function openSparqlFormattingSettings() {
  // Create a new tab for SPARQL formatting settings
  const existingTab = tabsStore.tabs.find((tab) => tab.settingsType === 'sparql-formatting')
  if (existingTab) {
    tabsStore.setActiveTab(existingTab.id)
  } else {
    tabsStore.createTab({
      isSettings: true,
      settingsType: 'sparql-formatting',
    })
  }
  // Keep the drawer open so user can navigate between settings
}
</script>

<style scoped>
.settings-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.settings-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.settings-item {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 8px 9px 10px;
  margin-bottom: 2px;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  text-align: left;
  transition: background-color var(--dur-fast) ease;
}

.settings-item:hover {
  background: var(--color-bg-hover);
}

.settings-item-icon {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--color-text-secondary);
  transition: color var(--dur-fast) ease;
}

.settings-item:hover .settings-item-icon {
  color: var(--color-primary-text);
}

.settings-item-content {
  flex: 1;
  min-width: 0;
}

.settings-item-title {
  margin-bottom: 2px;
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-text-primary);
}

.settings-item-description {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.4;
}

/* The chevron nudges forward on hover: this row opens a tab */
.settings-item-chevron {
  align-self: center;
  color: var(--color-text-tertiary);
  opacity: 0;
  transform: translateX(calc(var(--shift-sm) * -1));
  transition:
    opacity var(--dur-fast) ease,
    transform var(--dur-base) var(--ease-out);
}

.settings-item:hover .settings-item-chevron,
.settings-item:focus-visible .settings-item-chevron {
  opacity: 1;
  transform: none;
}
</style>
