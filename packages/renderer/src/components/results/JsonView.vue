<template>
  <div class="json-view">
    <div class="code-with-lines">
      <div class="line-numbers">
        <div v-for="lineNum in lineCount" :key="lineNum" class="line-number">{{ lineNum }}</div>
      </div>
      <pre class="code-content">{{ formattedData }}</pre>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  data: any
}>()

const formattedData = computed(() => {
  try {
    return JSON.stringify(props.data, null, 2)
  } catch {
    return String(props.data)
  }
})

const lineCount = computed(() => {
  return formattedData.value.split('\n').length
})
</script>

<style scoped>
.json-view {
  height: 100%;
  overflow: auto;
  padding: 12px 14px;
}
</style>
