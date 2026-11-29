<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <component
      :is="shape[0]"
      v-for="(shape, index) in ICONS[name]"
      :key="index"
      v-bind="shape[1]"
    />
  </svg>
</template>

<script setup lang="ts">
import { ICONS, type IconName } from './icons'

withDefaults(defineProps<{ name: IconName; size?: number | string }>(), { size: 16 })
</script>

<style scoped>
.app-icon {
  flex-shrink: 0;
  display: block;
}
</style>
