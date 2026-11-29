<template>
  <div class="settings-view">
    <div class="settings-header">
      <h2>Ontology Cache Settings</h2>
      <p class="settings-description">
        Configure ontology element caching for backends. Cache classes, properties, and individuals
        for autocomplete and AI context enrichment.
      </p>
    </div>

    <div class="settings-content">
      <!-- Global Settings (Collapsible) -->
      <div class="collapsible-section">
        <button
          class="section-header"
          :aria-expanded="expandedSections.global"
          @click="toggleSection('global')"
        >
          <span class="expand-icon" :class="{ expanded: expandedSections.global }">
            <AppIcon name="chevron-right" :size="14" />
          </span>
          <h3>Global Settings</h3>
        </button>
        <div v-show="expandedSections.global" class="section-content">
          <div class="form-group">
            <label class="checkbox-label">
              <input v-model="globalSettings.enableAutocomplete" type="checkbox" />
              <span>Enable autocomplete from cache</span>
            </label>
            <span class="help-text"
              >Show cached ontology elements in SPARQL editor autocomplete</span
            >
          </div>

          <div class="form-group">
            <label class="checkbox-label">
              <input v-model="globalSettings.autoRefresh" type="checkbox" />
              <span>Auto-refresh stale caches</span>
            </label>
            <span class="help-text">Automatically refresh expired caches in the background</span>
          </div>

          <div v-if="globalSettings.autoRefresh" class="form-group">
            <label for="refresh-interval">Refresh check interval</label>
            <div class="input-with-unit">
              <input
                id="refresh-interval"
                v-model.number="refreshIntervalMinutes"
                type="number"
                min="1"
                max="60"
                step="1"
              />
              <span class="unit">minutes</span>
            </div>
            <span class="help-text">How often to check for stale caches (1-60 minutes)</span>
          </div>
        </div>
      </div>

      <!-- Backend Selection (Always visible) -->
      <div class="settings-section">
        <div class="form-group">
          <label for="backend-select">Select Backend</label>
          <select id="backend-select" v-model="selectedBackendId" @change="onBackendChange">
            <option value="">-- Select a backend --</option>
            <option v-for="backend in backends" :key="backend.id" :value="backend.id">
              {{ backend.name }} ({{ backend.type }})
            </option>
          </select>
          <span class="help-text">Choose a backend to configure caching</span>
        </div>
      </div>

      <template v-if="selectedBackend">
        <!-- Backend Configuration (Collapsible) -->
        <div class="collapsible-section">
          <button
            class="section-header"
            :aria-expanded="expandedSections.config"
            @click="toggleSection('config')"
          >
            <span class="expand-icon" :class="{ expanded: expandedSections.config }">
              <AppIcon name="chevron-right" :size="14" />
            </span>
            <h3>Backend Configuration</h3>
          </button>
          <div v-show="expandedSections.config" class="section-content">
            <div class="form-group">
              <label class="checkbox-label">
                <input v-model="cacheEnabled" type="checkbox" @change="onCacheEnabledChange" />
                <span>Enable caching for this backend</span>
              </label>
              <span class="help-text">When enabled, ontology elements will be cached locally</span>
            </div>

            <template v-if="cacheEnabled">
              <div class="form-group">
                <label for="cache-ttl">Cache TTL (Time to Live)</label>
                <div class="input-with-unit">
                  <input
                    id="cache-ttl"
                    v-model.number="ttlHours"
                    type="number"
                    min="1"
                    max="168"
                    step="1"
                  />
                  <span class="unit">hours</span>
                </div>
                <span class="help-text">How long the cache remains valid (1-168 hours)</span>
              </div>

              <div class="form-group">
                <label for="max-elements">Maximum Elements</label>
                <input
                  id="max-elements"
                  v-model.number="maxElements"
                  type="number"
                  min="1000"
                  max="100000"
                  step="1000"
                />
                <span class="help-text">Safety limit for cached elements (1,000-100,000)</span>
              </div>

              <!-- Cache Status -->
              <div class="cache-status">
                <h4>Cache Status</h4>
                <div v-if="cacheStats" class="status-grid">
                  <div class="status-item">
                    <span class="status-label">Classes</span>
                    <span class="status-value">{{ cacheStats.classCount }}</span>
                  </div>
                  <div class="status-item">
                    <span class="status-label">Properties</span>
                    <span class="status-value">{{ cacheStats.propertyCount }}</span>
                  </div>
                  <div class="status-item">
                    <span class="status-label">Individuals</span>
                    <span class="status-value">{{ cacheStats.individualCount }}</span>
                  </div>
                  <div class="status-item">
                    <span class="status-label">Last Updated</span>
                    <span class="status-value">{{
                      formatTimestamp(cacheMetadata?.lastUpdated)
                    }}</span>
                  </div>
                </div>
                <div v-else class="no-cache-message">
                  No cache data yet. Click "Refresh Cache Now" to fetch ontology elements.
                </div>
                <div class="cache-actions">
                  <button
                    class="btn-secondary btn-small"
                    :disabled="isRefreshing"
                    @click="refreshCache"
                  >
                    <span v-if="isRefreshing" class="spinner"></span>
                    <AppIcon v-else name="refresh" :size="13" />
                    {{ isRefreshing ? 'Refreshing...' : 'Refresh Cache Now' }}
                  </button>
                  <button v-if="cacheStats" class="btn-secondary btn-small" @click="clearCache">
                    Clear Cache
                  </button>
                </div>
              </div>
            </template>
          </div>
        </div>

        <!-- SPARQL Queries (Collapsible) -->
        <div v-if="cacheEnabled" class="collapsible-section">
          <button
            class="section-header"
            :aria-expanded="expandedSections.queries"
            @click="toggleSection('queries')"
          >
            <span class="expand-icon" :class="{ expanded: expandedSections.queries }">
              <AppIcon name="chevron-right" :size="14" />
            </span>
            <h3>SPARQL Queries</h3>
          </button>
          <div v-show="expandedSections.queries" class="section-content">
            <p class="section-description">
              Customize the SPARQL queries used to fetch ontology elements. Use Dublin Core
              (dc:title, dc:description) and RDFS (rdfs:label, rdfs:comment) predicates.
            </p>

            <!-- Classes Query -->
            <div class="query-group">
              <div class="query-header">
                <h4>Classes Query</h4>
                <div class="query-actions">
                  <button
                    class="btn-link btn-small"
                    :disabled="isTestingQuery"
                    @click="testQuery('classes')"
                  >
                    {{ isTestingQuery ? 'Testing...' : 'Test Query' }}
                  </button>
                  <button class="btn-link btn-small" @click="resetQuery('classes')">
                    Reset to Default
                  </button>
                </div>
              </div>
              <textarea
                v-model="classesQuery"
                class="query-textarea"
                rows="10"
                spellcheck="false"
              ></textarea>
              <div
                v-if="testResults.classes"
                class="test-result"
                :class="testResults.classes.valid ? 'success' : 'error'"
              >
                <AppIcon
                  :name="testResults.classes.valid ? 'check-circle' : 'x-circle'"
                  :size="14"
                />
                <span>{{
                  testResults.classes.valid
                    ? `Valid (${testResults.classes.resultCount} results)`
                    : testResults.classes.error
                }}</span>
              </div>
            </div>

            <!-- Properties Query -->
            <div class="query-group">
              <div class="query-header">
                <h4>Properties Query</h4>
                <div class="query-actions">
                  <button
                    class="btn-link btn-small"
                    :disabled="isTestingQuery"
                    @click="testQuery('properties')"
                  >
                    {{ isTestingQuery ? 'Testing...' : 'Test Query' }}
                  </button>
                  <button class="btn-link btn-small" @click="resetQuery('properties')">
                    Reset to Default
                  </button>
                </div>
              </div>
              <textarea
                v-model="propertiesQuery"
                class="query-textarea"
                rows="10"
                spellcheck="false"
              ></textarea>
              <div
                v-if="testResults.properties"
                class="test-result"
                :class="testResults.properties.valid ? 'success' : 'error'"
              >
                <AppIcon
                  :name="testResults.properties.valid ? 'check-circle' : 'x-circle'"
                  :size="14"
                />
                <span>{{
                  testResults.properties.valid
                    ? `Valid (${testResults.properties.resultCount} results)`
                    : testResults.properties.error
                }}</span>
              </div>
            </div>

            <!-- Individuals Query -->
            <div class="query-group">
              <div class="query-header">
                <h4>Individuals Query</h4>
                <div class="query-actions">
                  <button
                    class="btn-link btn-small"
                    :disabled="isTestingQuery"
                    @click="testQuery('individuals')"
                  >
                    {{ isTestingQuery ? 'Testing...' : 'Test Query' }}
                  </button>
                  <button class="btn-link btn-small" @click="resetQuery('individuals')">
                    Reset to Default
                  </button>
                </div>
              </div>
              <textarea
                v-model="individualsQuery"
                class="query-textarea"
                rows="10"
                spellcheck="false"
              ></textarea>
              <div
                v-if="testResults.individuals"
                class="test-result"
                :class="testResults.individuals.valid ? 'success' : 'error'"
              >
                <AppIcon
                  :name="testResults.individuals.valid ? 'check-circle' : 'x-circle'"
                  :size="14"
                />
                <span>{{
                  testResults.individuals.valid
                    ? `Valid (${testResults.individuals.resultCount} results)`
                    : testResults.individuals.error
                }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Ontology Element Browser (Collapsible) -->
        <div v-if="cacheEnabled && cacheStats" class="collapsible-section">
          <button
            class="section-header"
            :aria-expanded="expandedSections.browser"
            @click="toggleSection('browser')"
          >
            <span class="expand-icon" :class="{ expanded: expandedSections.browser }">
              <AppIcon name="chevron-right" :size="14" />
            </span>
            <h3>Cached Elements Browser</h3>
            <span class="element-count tabular">{{ cacheStats.totalCount }} total</span>
          </button>
          <div v-show="expandedSections.browser" class="section-content">
            <p class="section-description">Click any element to copy its IRI to the clipboard.</p>

            <!-- Browser Controls -->
            <div class="browser-controls">
              <div class="search-box">
                <input
                  v-model="browserSearch"
                  type="text"
                  placeholder="Search elements by IRI, label, or description..."
                  class="search-input"
                  @input="onBrowserSearchChange"
                />
              </div>
              <div class="filter-row">
                <div class="filter-buttons">
                  <button
                    v-for="type in elementTypes"
                    :key="type.value"
                    :class="['filter-btn', { active: browserFilter.includes(type.value) }]"
                    :aria-pressed="browserFilter.includes(type.value)"
                    @click="toggleFilter(type.value)"
                  >
                    <AppIcon :name="type.icon" :size="13" />
                    {{ type.label }}
                    <span class="filter-count tabular">{{ getTypeCount(type.value) }}</span>
                  </button>
                </div>
                <div
                  v-if="browserCopyMessage"
                  class="copy-notification"
                  :class="browserCopyMessageType"
                >
                  {{ browserCopyMessage }}
                </div>
              </div>
            </div>

            <!-- Browser Results -->
            <div class="browser-results">
              <div v-if="isBrowserLoading" class="browser-loading">
                <span class="spinner"></span>
                Loading elements...
              </div>
              <div v-else-if="browserElements.length === 0" class="browser-empty">
                No elements found matching your search.
              </div>
              <div v-else class="element-list">
                <div
                  v-for="element in browserElements"
                  :key="element.iri"
                  class="element-item"
                  @click="selectElement(element)"
                >
                  <div class="element-header">
                    <AppIcon :name="getElementIcon(element.type)" :size="14" class="element-icon" />
                    <span class="element-label">{{
                      element.label || element.localName || 'Unnamed'
                    }}</span>
                    <span class="element-type">{{ element.type }}</span>
                  </div>
                  <div class="element-iri">{{ element.iri }}</div>
                  <div v-if="element.description" class="element-description">
                    {{ element.description }}
                  </div>
                  <div v-if="element.type === 'property'" class="element-meta">
                    <span v-if="(element as any).propertyType" class="meta-tag">
                      {{ (element as any).propertyType }}
                    </span>
                    <span v-if="(element as any).domain?.length" class="meta-tag">
                      domain: {{ (element as any).domain.length }}
                    </span>
                    <span v-if="(element as any).range?.length" class="meta-tag">
                      range: {{ (element as any).range.length }}
                    </span>
                  </div>
                  <div
                    v-if="element.type === 'individual' && (element as any).classes?.length"
                    class="element-meta"
                  >
                    <span class="meta-tag"> types: {{ (element as any).classes.length }} </span>
                  </div>
                </div>
              </div>

              <!-- Load More Button -->
              <div v-if="hasMoreElements" class="load-more">
                <button class="btn-secondary btn-small" @click="loadMoreElements">Load More</button>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- Save Actions -->
      <div class="settings-actions">
        <button class="btn-secondary" @click="resetToDefaults">Reset All to Defaults</button>
        <button class="btn-primary" @click="saveSettings">Save Settings</button>
      </div>

      <div v-if="saveMessage" class="save-message" :class="saveMessageType">
        {{ saveMessage }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import type { IconName } from '@/components/ui/icons'
import { ref, computed, onMounted } from 'vue'
import { useConnectionStore } from '@/stores/connection'
import { useOntologyCacheStore } from '@/stores/ontologyCache'
import {
  getCacheSettings,
  saveCacheSettings,
  type GlobalCacheSettings,
} from '@/services/preferences/appSettings'
import {
  DEFAULT_CACHE_CONFIG,
  type CacheConfig,
  type CacheStats,
  type CacheMetadata,
  type AnyOntologyElement,
  type OntologyElementType,
} from '@/types/ontologyCache'

const connectionStore = useConnectionStore()
const cacheStore = useOntologyCacheStore()

// State
const selectedBackendId = ref('')
const cacheEnabled = ref(false)
const ttlHours = ref(24)
const maxElements = ref(50000)
const classesQuery = ref('')
const propertiesQuery = ref('')
const individualsQuery = ref('')
const globalSettings = ref<GlobalCacheSettings>(getCacheSettings())
const saveMessage = ref('')
const saveMessageType = ref<'success' | 'error'>('success')
const isRefreshing = ref(false)
const isTestingQuery = ref(false)
const cacheStats = ref<CacheStats | null>(null)
const cacheMetadata = ref<CacheMetadata | null>(null)
const testResults = ref<Record<string, { valid: boolean; error?: string; resultCount?: number }>>(
  {}
)

// Collapsible sections state
const expandedSections = ref({
  config: true,
  queries: false,
  browser: false,
  global: false,
})

// Browser state
const browserSearch = ref('')
const browserFilter = ref<OntologyElementType[]>(['class', 'property', 'individual'])
const browserElements = ref<AnyOntologyElement[]>([])
const browserLimit = ref(50)
const isBrowserLoading = ref(false)
const browserCopyMessage = ref('')
const browserCopyMessageType = ref<'success' | 'error'>('success')

const elementTypes = [
  { value: 'class' as const, label: 'Classes', icon: 'box' as IconName },
  { value: 'property' as const, label: 'Properties', icon: 'link' as IconName },
  { value: 'individual' as const, label: 'Individuals', icon: 'target' as IconName },
]

// Computed
const backends = computed(() => connectionStore.backends)
const selectedBackend = computed(() => {
  if (!selectedBackendId.value) return null
  return backends.value.find((b) => b.id === selectedBackendId.value) || null
})

const refreshIntervalMinutes = computed({
  get: () => Math.round(globalSettings.value.refreshCheckInterval / 60000),
  set: (val) => {
    globalSettings.value.refreshCheckInterval = val * 60000
  },
})

const hasMoreElements = computed(() => {
  if (!cacheStats.value) return false
  return browserElements.value.length < cacheStats.value.totalCount
})

// Methods
function toggleSection(section: keyof typeof expandedSections.value) {
  expandedSections.value[section] = !expandedSections.value[section]
}

function toggleFilter(type: OntologyElementType) {
  const index = browserFilter.value.indexOf(type)
  if (index > -1) {
    browserFilter.value.splice(index, 1)
  } else {
    browserFilter.value.push(type)
  }
  loadBrowserElements()
}

function getTypeCount(type: OntologyElementType): number {
  if (!cacheStats.value) return 0
  switch (type) {
    case 'class':
      return cacheStats.value.classCount
    case 'property':
      return cacheStats.value.propertyCount
    case 'individual':
      return cacheStats.value.individualCount
    default:
      return 0
  }
}

function getElementIcon(type: OntologyElementType): IconName {
  const typeObj = elementTypes.find((t) => t.value === type)
  return typeObj?.icon || 'info'
}

async function loadBrowserElements() {
  if (!selectedBackendId.value) return

  isBrowserLoading.value = true
  try {
    const results = await cacheStore.searchElements(selectedBackendId.value, {
      query: browserSearch.value,
      types: browserFilter.value.length > 0 ? browserFilter.value : undefined,
      limit: browserLimit.value,
      caseSensitive: false,
      prefixOnly: false,
    })

    browserElements.value = results.map((r) => r.element)
  } catch (error) {
    console.error('Failed to load browser elements:', error)
    browserElements.value = []
  } finally {
    isBrowserLoading.value = false
  }
}

function loadMoreElements() {
  browserLimit.value += 50
  loadBrowserElements()
}

let searchDebounceTimeout: ReturnType<typeof setTimeout>
function onBrowserSearchChange() {
  clearTimeout(searchDebounceTimeout)
  searchDebounceTimeout = setTimeout(() => {
    browserLimit.value = 50 // Reset limit on new search
    loadBrowserElements()
  }, 300)
}

async function selectElement(element: AnyOntologyElement) {
  try {
    // Copy IRI to clipboard
    await navigator.clipboard.writeText(element.iri)

    // Show success message in browser controls
    browserCopyMessage.value = `Copied: ${element.label || element.localName || 'IRI'}`
    browserCopyMessageType.value = 'success'

    // Clear message after 3 seconds
    setTimeout(() => {
      browserCopyMessage.value = ''
    }, 3000)
  } catch (error) {
    console.error('Failed to copy to clipboard:', error)
    browserCopyMessage.value = 'Failed to copy'
    browserCopyMessageType.value = 'error'

    setTimeout(() => {
      browserCopyMessage.value = ''
    }, 3000)
  }
}

function onBackendChange() {
  if (!selectedBackend.value) return

  const config = selectedBackend.value.cacheConfig || DEFAULT_CACHE_CONFIG
  cacheEnabled.value = config.enabled
  ttlHours.value = Math.round(config.ttl / 3600000)
  maxElements.value = config.maxElements
  classesQuery.value = config.queries.classes
  propertiesQuery.value = config.queries.properties
  individualsQuery.value = config.queries.individuals
  testResults.value = {}

  // Load cache stats and browser
  loadCacheStats()
  loadBrowserElements()
}

async function onCacheEnabledChange() {
  if (!cacheEnabled.value) {
    cacheStats.value = null
    cacheMetadata.value = null
    browserElements.value = []
  } else {
    // Load existing cache stats first
    await loadCacheStats()

    // If no cache exists, automatically fetch it
    if (!cacheStats.value && selectedBackendId.value) {
      console.log('Cache enabled but no data exists, triggering initial fetch...')
      await refreshCache()
    } else {
      // Just load browser elements if cache already exists
      loadBrowserElements()
    }
  }
}

async function loadCacheStats() {
  if (!selectedBackendId.value) return

  try {
    const validation = await cacheStore.validateCache(selectedBackendId.value)
    if (validation.exists) {
      const stats = await cacheStore.getStats(selectedBackendId.value)
      const cache = await cacheStore.getCache(selectedBackendId.value)
      cacheStats.value = stats
      cacheMetadata.value = cache ? cache.metadata : null
    } else {
      cacheStats.value = null
      cacheMetadata.value = null
    }
  } catch (error) {
    console.error('Failed to load cache stats:', error)
  }
}

async function refreshCache() {
  if (!selectedBackendId.value) return

  isRefreshing.value = true
  try {
    await cacheStore.refreshCache(selectedBackendId.value, false)
    await loadCacheStats()
    loadBrowserElements()
    saveMessage.value = 'Cache refreshed successfully!'
    saveMessageType.value = 'success'
  } catch (error) {
    saveMessage.value = `Failed to refresh cache: ${error instanceof Error ? error.message : 'Unknown error'}`
    saveMessageType.value = 'error'
  } finally {
    isRefreshing.value = false
    setTimeout(() => {
      saveMessage.value = ''
    }, 3000)
  }
}

async function clearCache() {
  if (!selectedBackendId.value) return

  if (!confirm('Are you sure you want to clear the cache? This cannot be undone.')) {
    return
  }

  try {
    await cacheStore.invalidateCache(selectedBackendId.value)
    cacheStats.value = null
    cacheMetadata.value = null
    browserElements.value = []
    saveMessage.value = 'Cache cleared successfully!'
    saveMessageType.value = 'success'
  } catch (error) {
    saveMessage.value = `Failed to clear cache: ${error instanceof Error ? error.message : 'Unknown error'}`
    saveMessageType.value = 'error'
  } finally {
    setTimeout(() => {
      saveMessage.value = ''
    }, 3000)
  }
}

async function testQuery(type: 'classes' | 'properties' | 'individuals') {
  if (!selectedBackendId.value) return

  const queryMap = {
    classes: classesQuery.value,
    properties: propertiesQuery.value,
    individuals: individualsQuery.value,
  }

  isTestingQuery.value = true
  try {
    const result = await window.electronAPI.cache.testQuery(selectedBackendId.value, queryMap[type])
    testResults.value[type] = result
  } catch (error) {
    testResults.value[type] = {
      valid: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  } finally {
    isTestingQuery.value = false
  }
}

function resetQuery(type: 'classes' | 'properties' | 'individuals') {
  const defaults = DEFAULT_CACHE_CONFIG.queries
  switch (type) {
    case 'classes':
      classesQuery.value = defaults.classes
      break
    case 'properties':
      propertiesQuery.value = defaults.properties
      break
    case 'individuals':
      individualsQuery.value = defaults.individuals
      break
  }
  testResults.value[type] = undefined as any
}

async function saveSettings() {
  try {
    // Save backend-specific config
    if (selectedBackend.value) {
      const cacheConfig: CacheConfig = {
        enabled: cacheEnabled.value,
        ttl: ttlHours.value * 3600000,
        maxElements: maxElements.value,
        queries: {
          classes: classesQuery.value,
          properties: propertiesQuery.value,
          individuals: individualsQuery.value,
        },
      }

      // Update backend config via connectionStore
      await connectionStore.updateBackend(selectedBackend.value.id, {
        cacheConfig,
      })
    }

    // Save global settings
    saveCacheSettings(globalSettings.value)

    saveMessage.value = 'Settings saved successfully!'
    saveMessageType.value = 'success'
  } catch (error) {
    saveMessage.value = `Failed to save settings: ${error instanceof Error ? error.message : 'Unknown error'}`
    saveMessageType.value = 'error'
  } finally {
    setTimeout(() => {
      saveMessage.value = ''
    }, 3000)
  }
}

function resetToDefaults() {
  globalSettings.value = {
    enableAutocomplete: true,
    defaultTtl: 24 * 60 * 60 * 1000,
    defaultMaxElements: 50000,
    autoRefresh: true,
    refreshCheckInterval: 5 * 60 * 1000,
  }

  if (selectedBackend.value) {
    cacheEnabled.value = false
    ttlHours.value = 24
    maxElements.value = 50000
    classesQuery.value = DEFAULT_CACHE_CONFIG.queries.classes
    propertiesQuery.value = DEFAULT_CACHE_CONFIG.queries.properties
    individualsQuery.value = DEFAULT_CACHE_CONFIG.queries.individuals
    testResults.value = {}
  }

  saveMessage.value = 'Reset to default values. Click Save to apply.'
  saveMessageType.value = 'success'
  setTimeout(() => {
    saveMessage.value = ''
  }, 3000)
}

function formatTimestamp(timestamp?: number): string {
  if (!timestamp) return 'Never'
  const date = new Date(timestamp)
  const now = new Date()
  const diff = now.getTime() - date.getTime()

  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''} ago`
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`
  return `${days} day${days > 1 ? 's' : ''} ago`
}

onMounted(() => {
  globalSettings.value = getCacheSettings()

  // Auto-select first backend if available
  if (backends.value.length > 0 && !selectedBackendId.value) {
    selectedBackendId.value = backends.value[0].id
    onBackendChange()
  }
})
</script>

<style scoped>
/* Collapsible sections */
.collapsible-section {
  margin-bottom: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.section-header {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 12px 9px 10px;
  background: transparent;
  border: none;
  text-align: left;
  transition: background-color var(--dur-fast) ease;
}

.section-header:hover {
  background: var(--color-bg-subtle);
}

.section-header h3 {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.expand-icon {
  display: flex;
  color: var(--color-text-tertiary);
  transition: transform var(--dur-base) var(--ease-out);
}

.expand-icon.expanded {
  transform: rotate(90deg);
}

.element-count {
  margin-left: auto;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
}

.section-content {
  padding: 14px 14px 2px;
  border-top: 1px solid var(--color-border);
  animation: rise-in var(--dur-base) var(--ease-out) both;
}

.section-description {
  margin: 0 0 14px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.5;
}

/* Cache status */
.cache-status {
  margin-bottom: 14px;
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-subtle);
}

.cache-status h4 {
  margin: 0 0 8px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.status-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px 16px;
  margin-bottom: 12px;
}

.status-item {
  display: flex;
  flex-direction: column-reverse;
  gap: 1px;
}

.status-label {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.status-value {
  font-size: var(--text-md);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}

.no-cache-message {
  margin-bottom: 12px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.cache-actions {
  display: flex;
  gap: 6px;
}

.cache-actions .spinner {
  width: 12px;
  height: 12px;
}

/* Query editors */
.query-group {
  margin-bottom: 16px;
}

.query-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.query-header h4 {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-text-primary);
}

.query-actions {
  display: flex;
  gap: 4px;
}

.query-actions .btn-link {
  height: auto;
  padding: 2px 4px;
}

.query-textarea {
  display: block;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-bg-input);
  color: var(--color-text-primary);
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  line-height: 1.55;
  resize: vertical;
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-fast) ease;
}

.query-textarea:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-alpha);
}

.query-group .test-result {
  align-items: center;
  margin-top: 6px;
  animation: rise-in var(--dur-base) var(--ease-out) both;
}

/* Element browser */
.browser-controls {
  margin-bottom: 10px;
}

.search-box {
  margin-bottom: 8px;
}

.search-input {
  width: 100%;
  height: var(--control-lg);
  padding: 0 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-bg-input);
  color: var(--color-text-primary);
  font-size: var(--text-base);
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-fast) ease;
}

.search-input:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-alpha);
}

.filter-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: var(--control-sm);
}

.filter-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: var(--control-sm);
  padding: 0 9px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: 500;
  transition:
    background-color var(--dur-fast) ease,
    border-color var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.filter-btn:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-hover);
}

.filter-btn.active {
  background: var(--color-primary-alpha);
  border-color: transparent;
  color: var(--color-primary-text);
}

.filter-count {
  opacity: 0.7;
}

.copy-notification {
  font-size: var(--text-sm);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  animation: rise-in var(--dur-base) var(--ease-out) both;
}

.copy-notification.success {
  color: var(--color-success);
}

.copy-notification.error {
  color: var(--color-error);
}

.browser-results {
  max-height: 420px;
  margin-bottom: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow-y: auto;
}

.browser-loading,
.browser-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 16px;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.element-item {
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border);
  cursor: pointer;
  transition: background-color var(--dur-fast) ease;
}

.element-item:last-child {
  border-bottom: none;
}

.element-item:hover {
  background: var(--color-bg-subtle);
}

.element-item:active {
  background: var(--color-bg-hover);
}

.element-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}

.element-icon {
  color: var(--color-text-tertiary);
}

.element-label {
  flex: 1;
  min-width: 0;
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.element-type {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.element-iri {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  word-break: break-all;
}

.element-description {
  margin-top: 3px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.45;
}

.element-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}

.meta-tag {
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-active);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.load-more {
  display: flex;
  justify-content: center;
  padding: 10px;
  border-top: 1px solid var(--color-border);
}
</style>
