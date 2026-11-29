<template>
  <div class="settings-view">
    <div class="settings-header">
      <h2>Query Connection Settings</h2>
      <p class="settings-description">
        Configure connection timeouts and query execution parameters. These settings will be applied
        to all backend connections.
      </p>
    </div>

    <div class="settings-content">
      <div class="settings-section">
        <h3>Connection</h3>

        <div class="form-group">
          <label for="connection-timeout">Connection Timeout</label>
          <div class="input-with-unit">
            <input
              id="connection-timeout"
              v-model.number="settings.connectionTimeout"
              type="number"
              min="1000"
              max="300000"
              step="1000"
            />
            <span class="unit">ms</span>
          </div>
          <span class="help-text">Maximum time to wait for initial connection (1-300 seconds)</span>
        </div>

        <div class="form-group">
          <label for="query-timeout">Query Timeout</label>
          <div class="input-with-unit">
            <input
              id="query-timeout"
              v-model.number="settings.queryTimeout"
              type="number"
              min="1000"
              max="3600000"
              step="1000"
            />
            <span class="unit">ms</span>
          </div>
          <span class="help-text">Maximum time to wait for query execution (1-3600 seconds)</span>
        </div>
      </div>

      <div class="settings-section">
        <h3>Retry Configuration</h3>

        <div class="form-group">
          <label for="max-retries">Maximum Retries</label>
          <input
            id="max-retries"
            v-model.number="settings.maxRetries"
            type="number"
            min="0"
            max="10"
            step="1"
          />
          <span class="help-text">Number of retry attempts for failed queries (0-10)</span>
        </div>

        <div class="form-group">
          <label for="retry-delay">Retry Delay</label>
          <div class="input-with-unit">
            <input
              id="retry-delay"
              v-model.number="settings.retryDelay"
              type="number"
              min="100"
              max="60000"
              step="100"
            />
            <span class="unit">ms</span>
          </div>
          <span class="help-text">Delay between retry attempts (100-60000 ms)</span>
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
import { ref, onMounted } from 'vue'
import {
  getQuerySettings,
  saveQuerySettings,
  type QueryConnectionSettings,
} from '@/services/preferences/appSettings'

const settings = ref<QueryConnectionSettings>({
  connectionTimeout: 30000,
  queryTimeout: 300000,
  maxRetries: 3,
  retryDelay: 1000,
})

const saveMessage = ref('')
const saveMessageType = ref<'success' | 'error'>('success')

onMounted(() => {
  loadSettings()
})

function loadSettings() {
  settings.value = getQuerySettings()
}

function saveSettings() {
  try {
    saveQuerySettings(settings.value)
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
    connectionTimeout: 30000,
    queryTimeout: 300000,
    maxRetries: 3,
    retryDelay: 1000,
  }
  saveMessage.value = 'Reset to default values. Click Save to apply.'
  saveMessageType.value = 'success'
  setTimeout(() => {
    saveMessage.value = ''
  }, 3000)
}
</script>
