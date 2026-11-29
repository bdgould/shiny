import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import { ICONS, type IconName } from '../ui/icons'
import ResultsBody from '../results/ResultsBody.vue'

describe('AppIcon', () => {
  it('draws the named icon as a decorative stroked svg', () => {
    const w = mount(AppIcon, { props: { name: 'trash' } })
    const svg = w.find('svg')
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.attributes('width')).toBe('16')
    expect(svg.attributes('stroke')).toBe('currentColor')
    expect(w.findAll('path')).toHaveLength(ICONS.trash.length)
  })

  it('honours the size prop and renders non-path shapes', () => {
    const w = mount(AppIcon, { props: { name: 'copy', size: 24 } })
    expect(w.find('svg').attributes('height')).toBe('24')
    expect(w.find('rect').attributes('rx')).toBe('2')
    expect(
      mount(AppIcon, { props: { name: 'database' } })
        .find('ellipse')
        .exists()
    ).toBe(true)
    expect(mount(AppIcon, { props: { name: 'target' } }).findAll('circle')).toHaveLength(3)
  })

  it('has geometry for every icon name', () => {
    for (const name of Object.keys(ICONS) as IconName[]) {
      const shapes = ICONS[name]
      expect(shapes.length, name).toBeGreaterThan(0)
      for (const [tag, attrs] of shapes) {
        expect(['path', 'circle', 'rect', 'ellipse'], name).toContain(tag)
        if (tag === 'path') expect(attrs.d, name).toMatch(/^[Mm]/)
      }
    }
  })
})

describe('ResultsBody', () => {
  const ResultsViewStub = defineComponent({
    name: 'ResultsView',
    props: { results: { type: Object, default: null }, queryType: { type: String, default: null } },
    template: '<div class="stub-results-view">{{ queryType }}</div>',
  })
  const base = {
    isExecuting: false,
    error: null,
    results: null,
    queryType: null,
    emptyHint: 'Write a query and click Execute.',
  }
  const mountBody = (props: object = {}) =>
    mount(ResultsBody, {
      props: { ...base, ...props },
      global: { stubs: { ResultsView: ResultsViewStub } },
    })

  it('teaches the next step when there is nothing to show', () => {
    const w = mountBody()
    expect(w.find('.empty').text()).toContain('No results yet')
    expect(w.find('.empty').text()).toContain('Write a query and click Execute.')
    expect(w.find('.progress-line').exists()).toBe(false)
  })

  it('shows a progress line and a skeleton table while running', () => {
    const w = mountBody({ isExecuting: true, error: 'stale error' })
    expect(w.find('.progress-line').exists()).toBe(true)
    expect(w.find('.loading').attributes('role')).toBe('status')
    expect(w.find('.loading').text()).toBe('Executing query...')
    expect(w.findAll('.skeleton-row')).toHaveLength(7)
    expect(w.find('.error').exists()).toBe(false)
  })

  it('shows the failure message ahead of stale results', () => {
    const w = mountBody({
      error: 'Parse error at line 1',
      results: { queryType: 'SELECT', data: {} },
    })
    expect(w.find('.error-title').text()).toBe('Query failed')
    expect(w.find('.error').text()).toBe('Parse error at line 1')
    expect(w.find('.stub-results-view').exists()).toBe(false)
  })

  it('marks results fresh only just after a run finishes', async () => {
    vi.useFakeTimers()
    const results = { queryType: 'SELECT', data: {} }
    const w = mountBody({ results })
    // Already-loaded results (pane re-shown) do not replay the entrance
    expect(w.find('.results').classes()).not.toContain('results-fresh')

    await w.setProps({ isExecuting: true })
    await w.setProps({ isExecuting: false })
    expect(w.find('.results').classes()).toContain('results-fresh')

    vi.advanceTimersByTime(600)
    await w.vm.$nextTick()
    expect(w.find('.results').classes()).not.toContain('results-fresh')

    // A new run cancels the pending reset, and unmounting clears the timer
    await w.setProps({ isExecuting: true })
    await w.setProps({ isExecuting: false })
    await w.setProps({ isExecuting: true })
    await w.setProps({ isExecuting: false })
    expect(vi.getTimerCount()).toBe(1)
    w.unmount()
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })

  it('renders results with their query type', () => {
    const w = mountBody({ results: { queryType: 'ASK', data: true }, queryType: 'ASK' })
    expect(w.find('.results .stub-results-view').text()).toBe('ASK')
    expect(w.find('.empty').exists()).toBe(false)
  })
})
