<template>
  <div class="settings-view">
    <div class="settings-header">
      <h2>Prefix Management</h2>
      <p class="settings-description">
        Manage system-wide SPARQL prefixes that can be used in your queries. These prefixes must
        still be explicitly added to your queries to work - autocomplete functionality will be added
        in a future update.
      </p>
    </div>

    <div class="settings-content">
      <div class="settings-section">
        <h3>Prefix Definitions</h3>

        <div class="prefix-table">
          <div class="prefix-table-header">
            <div class="prefix-col">Prefix</div>
            <div class="namespace-col">Namespace URI</div>
            <div class="actions-col"></div>
          </div>

          <div v-if="settings.prefixes.length === 0" class="empty-state">
            No prefixes defined. Add your first prefix below.
          </div>

          <div v-for="(prefix, index) in settings.prefixes" :key="index" class="prefix-row">
            <div class="prefix-col">
              <code>{{ prefix.prefix }}</code>
            </div>
            <div class="namespace-col">
              <code class="namespace-uri">{{ prefix.namespace }}</code>
            </div>
            <div class="actions-col">
              <button
                class="btn-icon btn-danger btn-delete"
                title="Remove prefix"
                aria-label="Remove prefix"
                @click="removePrefix(index)"
              >
                <AppIcon name="trash" :size="14" />
              </button>
            </div>
          </div>
        </div>

        <div class="add-prefix-form">
          <div class="form-row">
            <div class="form-group prefix-input">
              <label for="new-prefix">Prefix</label>
              <input
                id="new-prefix"
                v-model="newPrefix.prefix"
                type="text"
                placeholder="e.g., schema"
                @keyup.enter="addPrefix"
              />
            </div>
            <div class="form-group namespace-input">
              <label for="new-namespace">Namespace URI</label>
              <input
                id="new-namespace"
                v-model="newPrefix.namespace"
                type="text"
                placeholder="e.g., http://schema.org/"
                @keyup.enter="addPrefix"
              />
            </div>
            <div class="form-group add-button-group">
              <label>&nbsp;</label>
              <button class="btn-add btn-secondary" @click="addPrefix">
                <AppIcon name="plus" :size="12" />
                Add Prefix
              </button>
            </div>
          </div>
          <span v-if="addError" class="error-text">{{ addError }}</span>
        </div>
      </div>

      <div class="settings-section">
        <h3>Import / Export</h3>

        <div class="import-export-group">
          <div class="form-group">
            <label>Export Prefixes</label>
            <p class="help-text">Export all prefixes in Turtle format (@prefix style).</p>
            <button class="btn-secondary" @click="exportPrefixes">Export as Turtle</button>
          </div>

          <div class="form-group">
            <label for="import-text">Import Prefixes</label>
            <p class="help-text">
              Paste Turtle-style prefix definitions (@prefix) or load from a .ttl file. Existing
              prefixes with the same name will be replaced.
            </p>
            <div class="import-controls">
              <button class="btn-secondary import-load" @click="loadPrefixFile">
                Load from File
              </button>
            </div>
            <textarea
              id="import-text"
              v-model="importText"
              placeholder="@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .&#10;@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> ."
              rows="6"
            ></textarea>
            <button class="btn-secondary import-apply" @click="importPrefixes">
              Import from Turtle
            </button>
            <span v-if="importError" class="error-text">{{ importError }}</span>
          </div>
        </div>
      </div>

      <div class="settings-actions">
        <button class="btn-secondary" @click="resetToDefaults">Reset to Defaults</button>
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
import { ref, onMounted } from 'vue'
import {
  getPrefixSettings,
  savePrefixSettings,
  type PrefixManagementSettings,
  type PrefixDefinition,
} from '@/services/preferences/appSettings'

const settings = ref<PrefixManagementSettings>({
  prefixes: [],
})

const newPrefix = ref<PrefixDefinition>({
  prefix: '',
  namespace: '',
})

const importText = ref('')
const addError = ref('')
const importError = ref('')
const saveMessage = ref('')
const saveMessageType = ref<'success' | 'error'>('success')

onMounted(() => {
  loadSettings()
})

function loadSettings() {
  settings.value = getPrefixSettings()
}

function addPrefix() {
  addError.value = ''

  // Validate inputs
  if (!newPrefix.value.prefix.trim()) {
    addError.value = 'Prefix name is required'
    return
  }

  if (!newPrefix.value.namespace.trim()) {
    addError.value = 'Namespace URI is required'
    return
  }

  // Check for duplicate prefix
  const existingIndex = settings.value.prefixes.findIndex(
    (p) => p.prefix === newPrefix.value.prefix.trim()
  )

  if (existingIndex !== -1) {
    // Replace existing prefix
    settings.value.prefixes[existingIndex] = {
      prefix: newPrefix.value.prefix.trim(),
      namespace: newPrefix.value.namespace.trim(),
    }
  } else {
    // Add new prefix
    settings.value.prefixes.push({
      prefix: newPrefix.value.prefix.trim(),
      namespace: newPrefix.value.namespace.trim(),
    })
  }

  // Clear form
  newPrefix.value.prefix = ''
  newPrefix.value.namespace = ''
}

function removePrefix(index: number) {
  settings.value.prefixes.splice(index, 1)
}

function exportPrefixes() {
  const turtleText = settings.value.prefixes
    .map((p) => `@prefix ${p.prefix}: <${p.namespace}> .`)
    .join('\n')

  // Create a blob and download
  const blob = new Blob([turtleText], { type: 'text/turtle' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'prefixes.ttl'
  a.click()
  URL.revokeObjectURL(url)

  saveMessage.value = 'Prefixes exported successfully!'
  saveMessageType.value = 'success'
  setTimeout(() => {
    saveMessage.value = ''
  }, 3000)
}

async function loadPrefixFile() {
  importError.value = ''

  try {
    const result = await window.electronAPI.files.openPrefixFile()

    if ('error' in result) {
      // User canceled or error occurred
      if (result.error !== 'No file selected') {
        importError.value = `Failed to load file: ${result.error}`
      }
      return
    }

    // Replace textarea content with file content
    importText.value = result.content

    saveMessage.value = 'File loaded successfully. Review and click "Import from Turtle" to apply.'
    saveMessageType.value = 'success'
    setTimeout(() => {
      saveMessage.value = ''
    }, 3000)
  } catch {
    importError.value = 'Failed to load file. Please try again.'
  }
}

function importPrefixes() {
  importError.value = ''

  if (!importText.value.trim()) {
    importError.value = 'Please paste Turtle prefix definitions'
    return
  }

  try {
    // Parse Turtle-style prefix definitions
    // Match @prefix prefix: <namespace> . format
    const prefixRegex = /@prefix\s+(\S+):\s*<([^>]+)>\s*\./g
    const matches = [...importText.value.matchAll(prefixRegex)]

    if (matches.length === 0) {
      importError.value =
        'No valid prefix definitions found. Expected format: @prefix prefix: <namespace> .'
      return
    }

    // Import prefixes (replace duplicates)
    let importCount = 0
    matches.forEach((match) => {
      const prefix = match[1].trim()
      const namespace = match[2].trim()

      const existingIndex = settings.value.prefixes.findIndex((p) => p.prefix === prefix)

      if (existingIndex !== -1) {
        // Replace existing
        settings.value.prefixes[existingIndex] = { prefix, namespace }
      } else {
        // Add new
        settings.value.prefixes.push({ prefix, namespace })
      }

      importCount++
    })

    importText.value = ''
    saveMessage.value = `Successfully imported ${importCount} prefix${importCount !== 1 ? 'es' : ''}!`
    saveMessageType.value = 'success'
    setTimeout(() => {
      saveMessage.value = ''
    }, 3000)
  } catch {
    importError.value = 'Failed to parse prefix definitions. Please check the format.'
  }
}

function saveSettings() {
  try {
    savePrefixSettings(settings.value)
    saveMessage.value = 'Settings saved successfully!'
    saveMessageType.value = 'success'
    setTimeout(() => {
      saveMessage.value = ''
    }, 3000)
  } catch {
    saveMessage.value = 'Failed to save settings'
    saveMessageType.value = 'error'
    setTimeout(() => {
      saveMessage.value = ''
    }, 3000)
  }
}

function resetToDefaults() {
  settings.value = {
    prefixes: [
      { prefix: 'rdf', namespace: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#' },
      { prefix: 'rdfs', namespace: 'http://www.w3.org/2000/01/rdf-schema#' },
      { prefix: 'owl', namespace: 'http://www.w3.org/2002/07/owl#' },
      { prefix: 'xsd', namespace: 'http://www.w3.org/2001/XMLSchema#' },
      { prefix: 'skos', namespace: 'http://www.w3.org/2004/02/skos/core#' },
      { prefix: 'dcterms', namespace: 'http://purl.org/dc/terms/' },
      { prefix: 'foaf', namespace: 'http://xmlns.com/foaf/0.1/' },
    ],
  }
  saveMessage.value = 'Reset to default values. Click Save to apply.'
  saveMessageType.value = 'success'
  setTimeout(() => {
    saveMessage.value = ''
  }, 3000)
}
</script>

<style scoped>
.prefix-table {
  margin-bottom: 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.prefix-table-header {
  display: flex;
  padding: 6px 6px 6px 12px;
  background: var(--color-bg-subtle);
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.prefix-row {
  display: flex;
  padding: 3px 6px 3px 12px;
  border-bottom: 1px solid var(--color-border);
  transition: background-color var(--dur-fast) ease;
}

.prefix-row:last-child {
  border-bottom: none;
}

.prefix-row:hover {
  background: var(--color-bg-subtle);
}

.prefix-col {
  flex: 0 0 150px;
  display: flex;
  align-items: center;
}

.namespace-col {
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;
}

.namespace-uri {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.actions-col {
  flex: 0 0 32px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

/* Remove appears with the row it acts on */
.btn-delete {
  opacity: 0;
}

.prefix-row:hover .btn-delete,
.btn-delete:focus-visible {
  opacity: 1;
}

.empty-state {
  padding: 28px 20px;
  text-align: center;
  color: var(--color-text-secondary);
}

code {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  user-select: text;
}

.prefix-col code {
  color: var(--color-primary-text);
}

.prefix-col code::after {
  content: ':';
  color: var(--color-text-tertiary);
}

.form-row {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}

.form-row .form-group {
  margin-bottom: 0;
}

.prefix-input {
  flex: 0 0 180px;
}

.namespace-input {
  flex: 1;
  min-width: 0;
}

.add-button-group {
  flex: 0 0 auto;
}

.error-text {
  display: block;
  margin-top: 6px;
  font-size: var(--text-sm);
  color: var(--color-error);
  line-height: 1.4;
}

.import-export-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.import-export-group .help-text {
  margin: 0 0 8px;
}

.import-load {
  margin-bottom: 8px;
}

.import-apply {
  margin-top: 8px;
}

.form-group textarea {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}
</style>
