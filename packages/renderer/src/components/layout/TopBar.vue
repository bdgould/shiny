<template>
  <header class="top-bar">
    <div class="logo">
      <img src="@/assets/images/shiny.png" alt="" width="24" height="24" />
      <h1>Shiny</h1>
      <span class="subtitle">SPARQL Client</span>
    </div>
    <div class="actions">
      <!-- Theme toggle and other actions will go here -->
    </div>
  </header>
</template>

<script setup lang="ts"></script>

<style scoped>
.top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: var(--top-bar-height);
  padding: 0 14px;
  background: var(--color-bg-header);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  user-select: none;
}

.logo img {
  display: block;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-sm);
}

.logo h1 {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--color-text-primary);
}

.subtitle {
  padding-left: 8px;
  border-left: 1px solid var(--color-border-strong);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.actions {
  display: flex;
  gap: 4px;
}
</style>
