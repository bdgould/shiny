/**
 * AI tool that reads Shiny's own configuration: the settings pages and the
 * configured backends. Read-only, and secrets never leave this module: the AI
 * API key is reported only as set or not, and URL userinfo is stripped.
 * Backend credentials live in the main process and never reach the renderer.
 */

import type { BackendConfig } from '../../types/backends'
import {
  getAISettings,
  getCacheSettings,
  getPrefixSettings,
  getQueryContextSettings,
  getQuerySettings,
  getSparqlFormattingSettings,
} from '../preferences/appSettings'
import { getViewPreferences } from '../preferences/viewPreferences'

export const SETTINGS_SECTIONS = [
  'query',
  'ai',
  'cache',
  'formatting',
  'prefixes',
  'queryContext',
  'resultViews',
  'backends',
] as const

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

export interface SettingsToolContext {
  backends?: BackendConfig[]
  /** Backend of the active tab, flagged in the backends section */
  activeBackendId?: string | null
}

interface Outcome {
  success: boolean
  result?: unknown
  error?: string
}

/** Drop any user:password@ from a URL; leave unparseable text alone */
export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (!parsed.username && !parsed.password) return url
    parsed.username = ''
    parsed.password = ''
    return parsed.toString()
  } catch {
    return url
  }
}

function parseProviderConfig(raw: string | undefined): unknown {
  if (!raw) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

function describeBackend(backend: BackendConfig, activeBackendId: string | null | undefined) {
  const cache = backend.cacheConfig
  return {
    id: backend.id,
    name: backend.name,
    type: backend.type,
    endpoint: redactUrl(backend.endpoint),
    authType: backend.authType,
    allowInsecure: backend.allowInsecure ?? false,
    activeInCurrentTab: backend.id === activeBackendId,
    providerConfig: parseProviderConfig(backend.providerConfig),
    ontologyCache: cache
      ? {
          enabled: cache.enabled,
          ttlMs: cache.ttl,
          maxElements: cache.maxElements,
          customQueries: Object.values(cache.queries ?? {}).some(Boolean),
        }
      : null,
  }
}

const readers: Record<SettingsSection, (context: SettingsToolContext) => unknown> = {
  query: () => getQuerySettings(),
  ai: () => {
    const { apiKey, endpoint, summaryModel, ...rest } = getAISettings()
    return {
      ...rest,
      endpoint: redactUrl(endpoint),
      summaryModel: summaryModel || null,
      apiKeySet: apiKey.trim() !== '',
    }
  },
  cache: () => getCacheSettings(),
  formatting: () => getSparqlFormattingSettings(),
  prefixes: () => getPrefixSettings().prefixes,
  queryContext: () => {
    const { enabled, content } = getQueryContextSettings()
    return {
      enabled,
      characters: content.length,
      note: 'Read the content itself with getQueryContext.',
    }
  },
  resultViews: () => getViewPreferences(),
  backends: ({ backends = [], activeBackendId }) =>
    backends.map((b) => describeBackend(b, activeBackendId)),
}

/**
 * Shiny's settings, either one section or all of them.
 */
export function getAppSettings(
  args: Record<string, unknown>,
  context: SettingsToolContext = {}
): Outcome {
  const requested = args.section == null || args.section === '' ? null : String(args.section)
  if (requested !== null && !(SETTINGS_SECTIONS as readonly string[]).includes(requested)) {
    return {
      success: false,
      error: `Unknown settings section "${requested}". Valid sections: ${SETTINGS_SECTIONS.join(', ')}`,
    }
  }

  const sections = requested ? [requested as SettingsSection] : SETTINGS_SECTIONS
  const settings: Record<string, unknown> = {}
  for (const section of sections) {
    settings[section] = readers[section](context)
  }

  return {
    success: true,
    result: {
      ...settings,
      notes:
        'Durations are in milliseconds. Secrets (API key, backend credentials) are never included.',
    },
  }
}
