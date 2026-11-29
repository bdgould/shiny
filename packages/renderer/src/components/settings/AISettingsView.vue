<template>
  <div class="settings-view">
    <div class="settings-header">
      <h2>AI Configuration</h2>
      <p class="settings-description">
        Configure OpenAI-compatible endpoints for AI features. Enter your API credentials and test
        the connection.
      </p>
    </div>

    <div class="settings-content">
      <div class="settings-section">
        <h3>Endpoint Configuration</h3>

        <div class="form-group">
          <label for="ai-endpoint">API Base URL</label>
          <input
            id="ai-endpoint"
            v-model="settings.endpoint"
            type="url"
            placeholder="https://api.openai.com/v1"
          />
          <span class="help-text"
            >Base URL for OpenAI-compatible API (without /chat/completions)</span
          >
        </div>

        <div class="form-group">
          <label for="ai-api-key">API Key</label>
          <div class="password-input">
            <input
              id="ai-api-key"
              v-model="settings.apiKey"
              :type="showApiKey ? 'text' : 'password'"
              placeholder="sk-..."
              autocomplete="off"
            />
            <button
              type="button"
              class="btn-toggle-visibility btn-icon"
              :title="showApiKey ? 'Hide API key' : 'Show API key'"
              :aria-label="showApiKey ? 'Hide API key' : 'Show API key'"
              :aria-pressed="showApiKey"
              @click="showApiKey = !showApiKey"
            >
              <AppIcon :name="showApiKey ? 'eye-off' : 'eye'" :size="15" />
            </button>
          </div>
          <span class="help-text">Your API key will be stored in browser local storage</span>
        </div>

        <div class="form-group">
          <label for="ai-model">Model</label>
          <div class="model-input-container">
            <div class="model-input-group">
              <select
                v-if="!useCustomModel && availableModels.length > 0"
                id="ai-model"
                v-model="settings.model"
                class="model-select"
              >
                <option value="" disabled>Select a model...</option>
                <option v-for="model in availableModels" :key="model" :value="model">
                  {{ model }}
                </option>
              </select>
              <input
                v-else
                id="ai-model"
                v-model="settings.model"
                type="text"
                placeholder="gpt-3.5-turbo"
              />
              <button
                type="button"
                class="btn-fetch-models btn-secondary"
                :disabled="isFetchingModels || !settings.endpoint || !settings.apiKey"
                @click="fetchModels"
              >
                {{ isFetchingModels ? 'Fetching...' : 'Fetch Models' }}
              </button>
            </div>
            <label v-if="availableModels.length > 0" class="checkbox-label">
              <input v-model="useCustomModel" type="checkbox" />
              <span>Use custom model name</span>
            </label>
          </div>
          <span v-if="modelWarning" class="help-text warning">{{ modelWarning }}</span>
          <span v-else class="help-text">
            {{
              availableModels.length > 0
                ? 'Select a model or enter a custom one'
                : 'Click "Fetch Models" to load available models, or type your own'
            }}
          </span>
        </div>
      </div>

      <div class="settings-section">
        <h3>Advanced Options</h3>

        <div class="form-group">
          <label for="ai-temperature">Temperature</label>
          <div class="input-with-unit">
            <input
              id="ai-temperature"
              v-model.number="settings.temperature"
              type="number"
              min="0"
              max="2"
              step="0.1"
            />
            <span class="unit">{{ settings.temperature }}</span>
          </div>
          <span class="help-text"
            >Controls randomness (0.0 = deterministic, 2.0 = very random)</span
          >
        </div>

        <div class="form-group">
          <label for="ai-max-tokens">Max Tokens</label>
          <input
            id="ai-max-tokens"
            v-model.number="settings.maxTokens"
            type="number"
            min="1"
            max="32000"
            step="1"
          />
          <span class="help-text">Maximum number of tokens in the response</span>
        </div>

        <div class="form-group">
          <label for="ai-context-budget">Context Budget (tokens)</label>
          <input
            id="ai-context-budget"
            v-model.number="settings.contextTokenBudget"
            type="number"
            min="2000"
            max="2000000"
            step="1000"
          />
          <span class="help-text"
            >Approximate size limit for each chat request. When a conversation grows past it, older
            tool results are trimmed and the oldest turns are replaced by a summary. Set it below
            your model's context window.</span
          >
        </div>

        <div class="form-group">
          <label for="ai-summary-model">Summarization Model</label>
          <input
            id="ai-summary-model"
            v-model="settings.summaryModel"
            type="text"
            list="ai-summary-model-options"
            :placeholder="settings.model || 'Same as chat model'"
          />
          <datalist id="ai-summary-model-options">
            <option v-for="model in availableModels" :key="model" :value="model" />
          </datalist>
          <span class="help-text"
            >Model used to summarize older turns. Leave blank to use the chat model; a smaller,
            cheaper model works well here.</span
          >
        </div>
      </div>

      <div class="settings-section">
        <h3>Query Context</h3>
        <p class="help-text">
          Provide project-specific context (best practices, naming conventions, common patterns)
          that the AI can retrieve on-demand when writing queries.
        </p>

        <div class="form-group">
          <label class="checkbox-label">
            <input v-model="queryContextSettings.enabled" type="checkbox" />
            <span>Enable Query Context</span>
          </label>
          <span class="help-text"
            >When enabled, the AI can use the getQueryContext tool to retrieve this content</span
          >
        </div>

        <div v-if="queryContextSettings.enabled" class="form-group">
          <label for="query-context-content">Context Content (Markdown)</label>
          <textarea
            id="query-context-content"
            v-model="queryContextSettings.content"
            class="context-textarea"
            placeholder="# SPARQL Best Practices

## Naming Conventions
- Use camelCase for variable names
- Prefix temporary variables with underscore

## Common Patterns
```sparql
# Pattern for fetching labels
?entity rdfs:label ?label .
FILTER(LANG(?label) = 'en')
```

## Domain-Specific Notes
- Always include the graph pattern for...
"
            rows="12"
          ></textarea>
          <span class="help-text"
            >Enter markdown content describing your project's SPARQL conventions and patterns</span
          >
        </div>
      </div>

      <div class="settings-section">
        <h3>Test Connection</h3>
        <p class="help-text">Send a test request to verify your configuration</p>

        <button
          class="btn-test btn-secondary"
          :disabled="isTesting || !settings.apiKey"
          @click="testConnection"
        >
          <span v-if="isTesting" class="spinner"></span>
          <AppIcon v-else name="plug" :size="14" />
          {{ isTesting ? 'Testing...' : 'Test Endpoint' }}
        </button>

        <div
          v-if="testResult"
          class="test-result"
          :class="testResult.success ? 'success' : 'error'"
        >
          <div class="test-result-header">
            <AppIcon :name="testResult.success ? 'check-circle' : 'x-circle'" :size="15" />
            {{ testResult.success ? 'Connection successful!' : 'Connection failed' }}
          </div>
          <div v-if="testResult.url" class="test-result-content">
            <strong>URL:</strong>
            <p class="url-text">{{ testResult.url }}</p>
          </div>
          <div v-if="testResult.response" class="test-result-content">
            <strong>Response:</strong>
            <p>{{ testResult.response }}</p>
          </div>
          <div v-if="testResult.error" class="test-result-content">
            <strong>Error:</strong>
            <p>{{ testResult.error }}</p>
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
  getAISettings,
  saveAISettings,
  testAIConnection,
  fetchAIModels,
  getQueryContextSettings,
  saveQueryContextSettings,
  type AIConnectionSettings,
  type QueryContextSettings,
} from '@/services/preferences/appSettings'

const settings = ref<AIConnectionSettings>({
  endpoint: 'https://api.openai.com/v1',
  model: 'gpt-3.5-turbo',
  apiKey: '',
  temperature: 0.7,
  maxTokens: 1000,
  contextTokenBudget: 24000,
  summaryModel: '',
})

const queryContextSettings = ref<QueryContextSettings>({
  enabled: false,
  content: '',
})

const saveMessage = ref('')
const saveMessageType = ref<'success' | 'error'>('success')
const showApiKey = ref(false)
const isTesting = ref(false)
const isFetchingModels = ref(false)
const availableModels = ref<string[]>([])
const useCustomModel = ref(false)
const modelWarning = ref('')
const testResult = ref<{
  success: boolean
  response?: string
  error?: string
  url?: string
} | null>(null)

onMounted(() => {
  loadSettings()
})

function loadSettings() {
  settings.value = getAISettings()
  queryContextSettings.value = getQueryContextSettings()
}

function saveSettings() {
  try {
    saveAISettings(settings.value)
    saveQueryContextSettings(queryContextSettings.value)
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
    endpoint: 'https://api.openai.com/v1',
    model: 'gpt-3.5-turbo',
    apiKey: '',
    temperature: 0.7,
    maxTokens: 1000,
    contextTokenBudget: 24000,
    summaryModel: '',
  }
  queryContextSettings.value = {
    enabled: false,
    content: '',
  }
  testResult.value = null
  availableModels.value = []
  useCustomModel.value = false
  modelWarning.value = ''
  saveMessage.value = 'Reset to default values. Click Save to apply.'
  saveMessageType.value = 'success'
  setTimeout(() => {
    saveMessage.value = ''
  }, 3000)
}

async function fetchModels() {
  if (!settings.value.endpoint || !settings.value.apiKey) {
    return
  }

  isFetchingModels.value = true
  modelWarning.value = ''

  try {
    const result = await fetchAIModels(settings.value.endpoint, settings.value.apiKey)
    if (result.success && result.models) {
      availableModels.value = result.models
      useCustomModel.value = false // Switch to select mode when models are fetched
      checkModelInList()
      if (result.models.length === 0) {
        modelWarning.value = 'No models returned from the endpoint'
      }
    } else {
      modelWarning.value = result.error || 'Failed to fetch models'
    }
  } catch (error) {
    modelWarning.value = error instanceof Error ? error.message : 'Failed to fetch models'
  } finally {
    isFetchingModels.value = false
  }
}

function checkModelInList() {
  if (availableModels.value.length === 0) {
    modelWarning.value = ''
    return
  }

  if (!settings.value.model) {
    modelWarning.value = ''
    return
  }

  if (!availableModels.value.includes(settings.value.model)) {
    modelWarning.value = `Model "${settings.value.model}" not found in available models list`
  } else {
    modelWarning.value = ''
  }
}

async function testConnection() {
  if (!settings.value.apiKey) {
    testResult.value = {
      success: false,
      error: 'API key is required',
    }
    return
  }

  isTesting.value = true
  testResult.value = null

  try {
    const result = await testAIConnection(settings.value)
    testResult.value = result
  } catch (error) {
    testResult.value = {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    }
  } finally {
    isTesting.value = false
  }
}
</script>

<style scoped>
.password-input {
  position: relative;
  display: flex;
  align-items: center;
}

.password-input input {
  padding-right: 36px !important;
}

.btn-toggle-visibility {
  position: absolute;
  right: 3px;
  width: 26px;
  height: 26px;
}

.model-input-container {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.model-input-group {
  display: flex;
  gap: 8px;
  align-items: stretch;
}

.model-input-group input,
.model-input-group select {
  flex: 1;
  min-width: 0;
}

.btn-test {
  margin-top: 10px;
}

/* The connection test reports several fields, so it stacks */
.test-result {
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
  padding: 12px;
  animation: rise-in var(--dur-base) var(--ease-out) both;
}

.test-result-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-base);
  font-weight: 600;
}

.test-result-content strong {
  display: block;
  margin-bottom: 2px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.test-result-content p {
  margin: 0;
  color: var(--color-text-primary);
  line-height: 1.5;
  white-space: pre-wrap;
  word-wrap: break-word;
}

.url-text {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  word-break: break-all;
}

.form-group textarea.context-textarea {
  min-height: 200px;
  padding: 10px 12px;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}
</style>
