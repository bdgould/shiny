<template>
  <div class="toast-container">
    <TransitionGroup name="toast">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        :class="['toast', `toast-${toast.type}`]"
        :role="toast.type === 'error' ? 'alert' : 'status'"
        @click="removeToast(toast.id)"
      >
        <div class="toast-content">
          <AppIcon
            :name="getIcon(toast.type)"
            :size="16"
            class="toast-icon"
            :data-icon="getIcon(toast.type)"
          />
          <span class="toast-message">{{ toast.message }}</span>
          <button
            v-if="toast.action"
            class="toast-action"
            type="button"
            @click.stop="runAction(toast)"
          >
            {{ toast.action.label }}
          </button>
        </div>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import { useToast, type Toast, type ToastType } from '@/composables/useToast'
import AppIcon from '@/components/ui/AppIcon.vue'
import type { IconName } from '@/components/ui/icons'

const { toasts, remove } = useToast()

function removeToast(id: string): void {
  remove(id)
}

function runAction(toast: Toast): void {
  toast.action?.onClick()
  remove(toast.id)
}

function getIcon(type: ToastType): IconName {
  switch (type) {
    case 'success':
      return 'check-circle'
    case 'warning':
      return 'alert'
    case 'error':
      return 'x-circle'
    case 'info':
    default:
      return 'info'
  }
}
</script>

<style scoped>
.toast-container {
  position: fixed;
  right: 16px;
  bottom: 44px;
  z-index: 10000;
  display: flex;
  flex-direction: column-reverse;
  gap: 8px;
  pointer-events: none;
}

.toast {
  min-width: 260px;
  max-width: 440px;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-bg-elevated);
  box-shadow: var(--shadow-lg);
  color: var(--color-text-primary);
  pointer-events: auto;
  cursor: pointer;
}

.toast-content {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.toast-icon {
  margin-top: 1px;
}

.toast-info .toast-icon {
  color: var(--color-primary-text);
}

.toast-success .toast-icon {
  color: var(--color-success);
}

.toast-warning .toast-icon {
  color: var(--color-warning);
}

.toast-error .toast-icon {
  color: var(--color-error);
}

.toast-message {
  flex: 1;
  font-size: var(--text-base);
  line-height: 1.4;
  user-select: text;
}

.toast-action {
  flex-shrink: 0;
  margin: -2px -2px -2px 0;
  padding: 3px 8px;
  background: transparent;
  color: var(--color-primary-text);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: 500;
  transition: background-color var(--dur-fast) ease;
}

.toast-action:hover {
  background: var(--color-bg-hover);
}

/* Toasts rise from the corner and the stack closes up when one leaves */
.toast-enter-active {
  transition:
    opacity var(--dur-base) ease,
    transform var(--dur-slow) var(--ease-out);
}

.toast-leave-active {
  position: absolute;
  right: 0;
  transition:
    opacity var(--dur-fast) ease,
    transform var(--dur-base) ease-in;
}

.toast-enter-from {
  opacity: 0;
  transform: translateY(var(--shift-md)) scale(var(--scale-enter));
}

.toast-leave-to {
  opacity: 0;
  transform: translateX(var(--shift-md));
}

.toast-move {
  transition: transform var(--dur-slow) var(--ease-out);
}
</style>
