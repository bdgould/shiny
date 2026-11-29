<template>
  <div
    class="app"
    @dragenter="handleDragEnter"
    @dragleave="handleDragLeave"
    @dragover="handleDragOver"
    @drop="handleDrop"
  >
    <TopBar />
    <div class="app-content">
      <IconSidebar />
      <MainPane />
    </div>
    <FormatSelectorDialog
      :formats="pickerFormats"
      :open="isPickerOpen"
      :title="pickerTitle"
      @select="selectFormat"
      @close="closePicker"
    />

    <!-- Drag Overlay -->
    <Transition name="fade">
      <div v-if="isDragging" class="drag-overlay">
        <div class="drag-overlay-content">
          <AppIcon name="file" :size="32" class="drag-overlay-icon" />
          <div class="drag-overlay-text">Drop a SPARQL query here to open in Shiny</div>
        </div>
      </div>
    </Transition>

    <!-- Loading Overlay -->
    <Transition name="fade">
      <div v-if="isLoading" class="loading-overlay">
        <div class="loading-card">
          <span class="spinner"></span>
          <span class="loading-text">Loading file...</span>
        </div>
      </div>
    </Transition>

    <!-- Toast Container -->
    <ToastContainer />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import TopBar from './components/layout/TopBar.vue'
import IconSidebar from './components/sidebar/IconSidebar.vue'
import MainPane from './components/layout/MainPane.vue'
import FormatSelectorDialog from './components/dialogs/FormatSelectorDialog.vue'
import ToastContainer from './components/ui/ToastContainer.vue'
import AppIcon from './components/ui/AppIcon.vue'
import { useConnectionStore } from './stores/connection'
import { useTabsStore } from './stores/tabs'
import { useFileDragDrop } from './composables/useFileDragDrop'
import { useResultsExport } from './composables/useResultsExport'
import { useToast } from './composables/useToast'
import { useAppShortcuts } from './composables/useAppShortcuts'
import type { QueryFileData } from './types/electron'

const connectionStore = useConnectionStore()
const tabsStore = useTabsStore()
const { warning, error } = useToast()
const { requestSave, selectFormat, closePicker, pickerFormats, isPickerOpen, pickerTitle } =
  useResultsExport()

// Keyboard shortcuts and the native menu commands they share
useAppShortcuts()

// Drag and drop functionality
const { isDragging, isLoading, handleDragEnter, handleDragLeave, handleDragOver, handleDrop } =
  useFileDragDrop()

// Load backends and restore tabs on app startup
onMounted(async () => {
  try {
    // Load backends first
    await connectionStore.loadBackends()

    // Restore tabs from previous session
    tabsStore.restoreFromLocalStorage()

    // Initialize background cache refresh
    const { useCacheRefresh } = await import('./composables/useCacheRefresh')
    useCacheRefresh()
  } catch (error) {
    console.error('Failed to initialize app on startup:', error)
  }
})

// Listen for files opened via OS (double-click .rq file)
let removeFileOpenedListener: (() => void) | null = null
let removeMenuNewListener: (() => void) | null = null
let removeMenuSaveListener: (() => void) | null = null
let removeMenuOpenListener: (() => void) | null = null
let removeMenuSaveResultsListener: (() => void) | null = null

onMounted(async () => {
  // Import file operations composable
  const { useFileOperations } = await import('./composables/useFileOperations')
  const { saveQuery, openQuery } = useFileOperations()

  // Listen for native menu events
  removeMenuNewListener = window.electronAPI.menu.onNewQuery(() => {
    tabsStore.createTab()
  })

  removeMenuSaveListener = window.electronAPI.menu.onSaveQuery(async () => {
    await saveQuery()
  })

  removeMenuOpenListener = window.electronAPI.menu.onOpenQuery(async () => {
    await openQuery()
  })

  removeMenuSaveResultsListener = window.electronAPI.menu.onSaveResults(async () => {
    await requestSave()
  })

  // Listen for files opened via OS (double-click .rq file)
  removeFileOpenedListener = window.electronAPI.files.onFileOpened(async (data: QueryFileData) => {
    try {
      // Extract filename from file path
      const fileName = data.filePath.split('/').pop()?.replace(/\.rq$/, '') || 'Untitled'

      // Find backend by ID or name - always default to null if not found
      let backendId: string | null = null
      if (data.metadata) {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        let backend = connectionStore.backends.find((b) => b.id === data.metadata!.id)
        if (!backend) {
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
          backend = connectionStore.backends.find((b) => b.name === data.metadata!.name)
        }

        if (backend) {
          backendId = backend.id
        } else {
          // Show non-blocking warning and default to empty
          warning(
            `Backend "${data.metadata.name}" not found. Please select a backend manually.`,
            5000
          )
        }
      }

      // Create new tab with file content
      tabsStore.openFileInNewTab({
        content: data.content,
        filePath: data.filePath,
        fileName,
        backendId,
      })

      // eslint-disable-next-line no-console
      console.log('File opened successfully via OS:', data.filePath)
    } catch (err) {
      console.error('Error handling file opened event:', err)
      error(`Error opening file: ${err instanceof Error ? err.message : 'Unknown error'}`, 5000)
    }
  })
})

onUnmounted(() => {
  if (removeFileOpenedListener) {
    removeFileOpenedListener()
  }
  if (removeMenuNewListener) {
    removeMenuNewListener()
  }
  if (removeMenuSaveListener) {
    removeMenuSaveListener()
  }
  if (removeMenuOpenListener) {
    removeMenuOpenListener()
  }
  if (removeMenuSaveResultsListener) {
    removeMenuSaveResultsListener()
  }
})
</script>

<style scoped>
.app {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}

.app-content {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

/* File drop target: the whole window becomes the drop zone */
.drag-overlay {
  position: absolute;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: var(--color-bg-scrim);
  pointer-events: none;
}

.drag-overlay-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  height: 100%;
  border: 2px dashed var(--color-primary-text);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-bg-main) 88%, transparent);
  color: var(--color-primary-text);
  animation: pop-in var(--dur-slow) var(--ease-out) both;
}

.drag-overlay-text {
  font-size: var(--text-lg);
  font-weight: 500;
  color: var(--color-text-primary);
}

.loading-overlay {
  position: absolute;
  inset: 0;
  z-index: 9998;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-bg-scrim);
}

.loading-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 18px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-elevated);
  box-shadow: var(--shadow-lg);
  color: var(--color-primary-text);
}

.loading-text {
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-text-primary);
}
</style>
