import type { AnyOntologyElement, OntologyCache, OntologyElementType } from '@/types/ontologyCache'
import { splitIri } from './prefixes'

/** An ontology element with its search fields prepared once, at index time. */
export interface IndexedElement {
  element: AnyOntologyElement
  type: OntologyElementType
  iri: string
  iriLower: string
  namespace: string
  localName: string
  localLower: string
  label: string
  labelLower: string
}

export interface OntologyIndex {
  /** `lastUpdated` of the cache this was built from, used to notice a refresh */
  version: number
  elements: IndexedElement[]
  /** Namespace IRI to the number of elements in it, most used first */
  namespaces: Map<string, number>
}

export interface IndexSearch {
  /** Text typed so far: a name fragment, or the IRI so far when `mode` is `iri` */
  query: string
  mode: 'name' | 'iri'
  /** Element types that fit the cursor position; they rank ahead of the rest, which still appear */
  preferred?: ReadonlyArray<OntologyElementType>
  /** Only elements in this namespace */
  namespace?: string
  limit: number
}

export interface IndexMatch {
  item: IndexedElement
  score: number
  /** Whether the element's type fits the cursor position */
  preferred: boolean
}

function toIndexed(element: AnyOntologyElement): IndexedElement {
  const split = splitIri(element.iri)
  const namespace = element.namespace || split.namespace
  const localName = element.localName || split.localName
  const label = element.label ?? ''
  return {
    element,
    type: element.type,
    iri: element.iri,
    iriLower: element.iri.toLowerCase(),
    namespace,
    localName,
    localLower: localName.toLowerCase(),
    label,
    labelLower: label.toLowerCase(),
  }
}

/** Builds the in-memory index the editor searches on every keystroke. */
export function buildOntologyIndex(cache: OntologyCache): OntologyIndex {
  const elements = [...cache.classes, ...cache.properties, ...cache.individuals].map(toIndexed)
  const counts = new Map<string, number>()
  for (const item of elements) {
    if (item.namespace) counts.set(item.namespace, (counts.get(item.namespace) ?? 0) + 1)
  }
  const namespaces = new Map([...counts].sort((a, b) => b[1] - a[1]))
  return { version: cache.metadata.lastUpdated, elements, namespaces }
}

/** True when `query` starts at a word boundary inside `text`: `name` in `firstName` or `first_name`. */
function matchesAtWordStart(text: string, textLower: string, query: string): boolean {
  let from = 1
  for (;;) {
    const at = textLower.indexOf(query, from)
    if (at < 0) return false
    const ch = text[at]
    const previous = text[at - 1]
    if (
      /[\s_\-./]/.test(previous) ||
      (ch !== ch.toLowerCase() && previous === previous.toLowerCase())
    ) {
      return true
    }
    from = at + 1
  }
}

function scoreByName(item: IndexedElement, query: string): number {
  if (!query) return 1
  if (item.localLower === query) return 100
  if (item.labelLower === query) return 95
  if (item.localLower.startsWith(query)) return 90
  if (item.labelLower.startsWith(query)) return 80
  if (matchesAtWordStart(item.localName, item.localLower, query)) return 70
  if (matchesAtWordStart(item.label, item.labelLower, query)) return 65
  if (item.localLower.includes(query)) return 50
  if (item.labelLower.includes(query)) return 45
  return 0
}

function scoreByIri(item: IndexedElement, query: string): number {
  if (!query) return 1
  if (item.iriLower.startsWith(query)) return 90
  // `<Pers` is a name typed in IRI form, not the start of an IRI
  const byName = /[:/#]/.test(query) ? 0 : scoreByName(item, query) * 0.8
  if (byName > 0) return byName
  return item.iriLower.includes(query) ? 40 : 0
}

/** Ranked matches for what has been typed. `truncated` means more matched than `limit`. */
export function searchIndex(
  index: OntologyIndex,
  search: IndexSearch
): { matches: IndexMatch[]; truncated: boolean } {
  const query = search.query.toLowerCase()
  const score = search.mode === 'iri' ? scoreByIri : scoreByName
  const matches: IndexMatch[] = []

  for (const item of index.elements) {
    if (search.namespace !== undefined && item.namespace !== search.namespace) continue
    const value = score(item, query)
    if (value > 0) {
      const preferred = !search.preferred || search.preferred.includes(item.type)
      matches.push({ item, score: value, preferred })
    }
  }

  // Types that fit the position first, then best score; shorter names first among
  // equals, then alphabetical for stability
  matches.sort(
    (a, b) =>
      Number(b.preferred) - Number(a.preferred) ||
      b.score - a.score ||
      a.item.localName.length - b.item.localName.length ||
      a.item.localLower.localeCompare(b.item.localLower)
  )
  return { matches: matches.slice(0, search.limit), truncated: matches.length > search.limit }
}
