<template>
  <div class="drawer-resizer" :class="{ resizing: isResizing }" @mousedown="startResize"></div>
</template>

<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { useSidebarStore } from '@/stores/sidebar'

const sidebarStore = useSidebarStore()
const isResizing = ref(false)

const MIN_WIDTH = 200
const MAX_WIDTH = 600

function startResize(event: MouseEvent) {
  event.preventDefault()
  isResizing.value = true

  const startX = event.clientX
  const startWidth = sidebarStore.drawerWidth

  function handleMouseMove(e: MouseEvent) {
    if (!isResizing.value) return

    const deltaX = e.clientX - startX
    const newWidth = startWidth + deltaX

    // Clamp to min/max bounds
    const clampedWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, newWidth))
    sidebarStore.setDrawerWidth(clampedWidth)
  }

  function handleMouseUp() {
    isResizing.value = false
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
  }

  document.addEventListener('mousemove', handleMouseMove)
  document.addEventListener('mouseup', handleMouseUp)
}

// Cleanup on unmount
onBeforeUnmount(() => {
  if (isResizing.value) {
    isResizing.value = false
  }
})
</script>

<style scoped>
/* A zero-width handle that overlaps the drawer edge, so it costs no layout */
.drawer-resizer {
  position: relative;
  width: 0;
  height: 100%;
  flex-shrink: 0;
  z-index: 5;
}

.drawer-resizer::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: -4px;
  width: 7px;
  cursor: col-resize;
}

.drawer-resizer::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: -2px;
  width: 2px;
  background: var(--color-primary);
  opacity: 0;
  transition: opacity var(--dur-fast) ease;
  pointer-events: none;
}

.drawer-resizer:hover::after {
  opacity: 1;
  transition-delay: 120ms;
}

.drawer-resizer.resizing::after {
  opacity: 1;
}
</style>
