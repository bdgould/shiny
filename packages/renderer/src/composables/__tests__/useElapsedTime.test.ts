import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { formatElapsed, useElapsedTime } from '../useElapsedTime'

describe('formatElapsed', () => {
  it.each([
    [0, '0.0s'],
    [1250, '1.3s'],
    [9940, '9.9s'],
    [10_000, '10s'],
    [59_900, '59s'],
    [60_000, '1:00'],
    [125_000, '2:05'],
  ])('formats %ims as %s', (ms, expected) => {
    expect(formatElapsed(ms)).toBe(expected)
  })
})

describe('useElapsedTime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('counts up while active and restarts from zero on the next run', async () => {
    const active = ref(false)
    const scope = effectScope()
    const elapsed = scope.run(() => useElapsedTime(active))!
    expect(elapsed.value).toBe('0.0s')

    active.value = true
    await nextTick()
    vi.advanceTimersByTime(1500)
    expect(elapsed.value).toBe('1.5s')

    // Stopping freezes the label at its last value
    active.value = false
    await nextTick()
    vi.advanceTimersByTime(5000)
    expect(elapsed.value).toBe('1.5s')

    active.value = true
    await nextTick()
    expect(elapsed.value).toBe('0.0s')
    vi.advanceTimersByTime(300)
    expect(elapsed.value).toBe('0.3s')
    scope.stop()
  })

  it('starts immediately when already active and stops with its scope', () => {
    const scope = effectScope()
    const elapsed = scope.run(() => useElapsedTime(ref(true), 50))!
    vi.advanceTimersByTime(200)
    expect(elapsed.value).toBe('0.2s')

    scope.stop()
    vi.advanceTimersByTime(1000)
    expect(elapsed.value).toBe('0.2s')
    expect(vi.getTimerCount()).toBe(0)
  })
})
