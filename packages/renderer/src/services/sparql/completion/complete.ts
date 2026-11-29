import type { AnyOntologyElement, OntologyElementType } from '@/types/ontologyCache'
import {
  positionInQuery,
  tokenAtCursor,
  variablesIn,
  type CursorToken,
  type QueryPosition,
} from './cursorContext'
import { searchIndex, type IndexedElement, type OntologyIndex } from './ontologyIndex'
import { PrefixTable, parseDeclaredPrefixes, splitIri, type PrefixBinding } from './prefixes'
import {
  CORE_VOCABULARY,
  SPARQL_AGGREGATES,
  SPARQL_FUNCTIONS,
  SPARQL_KEYWORDS,
  type StaticCompletion,
} from './vocabulary'

export type SuggestionKind =
  'class' | 'property' | 'individual' | 'prefix' | 'namespace' | 'variable' | 'keyword' | 'function'

/** An editor-neutral completion: the Monaco adapter turns these into completion items. */
export interface Suggestion {
  /** What the list shows, which is also what gets inserted unless `insertText` differs */
  label: string
  /** Secondary text beside the label, such as an element's human-readable label */
  description?: string
  detail: string
  kind: SuggestionKind
  insertText: string
  /** `insertText` uses snippet placeholders */
  snippet?: boolean
  /** Text the editor matches typed characters against */
  filterText: string
  sortText: string
  /** Columns on the cursor's line that the insertion replaces (1-based, end-exclusive) */
  startColumn: number
  endColumn: number
  /** Markdown shown in the details pane */
  documentation?: string
  /** A PREFIX declaration the query needs before the inserted text is valid */
  declarePrefix?: { prefix: string; namespace: string }
  /** Reopen the suggestion list after inserting, to continue into the next part */
  retrigger?: boolean
}

export interface CompletionRequest {
  /** The whole query */
  text: string
  /** 1-based cursor position */
  lineNumber: number
  column: number
  /** Index of the active backend's ontology cache, or null when there is none */
  index: OntologyIndex | null
  /** Prefixes from Prefix Management settings */
  settingsPrefixes: ReadonlyArray<{ prefix: string; namespace: string }>
}

export interface CompletionResult {
  suggestions: Suggestion[]
  /** More matched than were returned, so the list must be recomputed as typing continues */
  incomplete: boolean
}

const ELEMENT_LIMIT = 50
const NAMESPACE_LIMIT = 8
const EMPTY: CompletionResult = { suggestions: [], incomplete: false }

/** Sort groups: lower sorts first when the editor's own match score ties */
const GROUP = { element: '1', core: '2', prefix: '3', keyword: '4', function: '5' } as const

const rank = (group: string, index: number) => `${group}${String(index).padStart(4, '0')}`

/** Element types that fit a position in a triple pattern. */
function preferredTypes(position: QueryPosition): OntologyElementType[] | undefined {
  switch (position.kind) {
    case 'subject':
      return ['individual', 'class']
    case 'predicate':
      return ['property']
    case 'object':
      return position.afterType ? ['class'] : ['individual', 'class']
    default:
      return undefined
  }
}

function describeType(element: AnyOntologyElement): string {
  if (element.type === 'class') return 'Class'
  if (element.type === 'individual') return 'Individual'
  const kinds = {
    object: 'Object property',
    datatype: 'Datatype property',
    annotation: 'Annotation property',
  }
  return kinds[element.propertyType] ?? 'Property'
}

function documentElement(element: AnyOntologyElement, prefixes: PrefixTable): string {
  const parts: string[] = []
  if (element.label) parts.push(`**${element.label}**`)
  if (element.description) parts.push(element.description)
  parts.push(`\`${element.iri}\``)
  const list = (iris: string[]) => iris.map((iri) => `\`${prefixes.write(iri).text}\``).join(', ')
  if (element.type === 'property') {
    if (element.domain?.length) parts.push(`Domain: ${list(element.domain)}`)
    if (element.range?.length) parts.push(`Range: ${list(element.range)}`)
  }
  if (element.type === 'individual' && element.classes?.length) {
    parts.push(`Type: ${list(element.classes)}`)
  }
  return parts.join('\n\n')
}

const needsDeclaring = (binding: PrefixBinding | null | undefined) =>
  binding && binding.source !== 'query'
    ? { prefix: binding.prefix, namespace: binding.namespace }
    : undefined

interface Range {
  startColumn: number
  endColumn: number
}

/** A cached element written the way the query should refer to it. */
function elementSuggestion(
  item: IndexedElement,
  prefixes: PrefixTable,
  range: Range,
  form: 'prefixed' | 'iri',
  order: number
): Suggestion {
  const written =
    form === 'iri' ? { text: `<${item.iri}>`, binding: null } : prefixes.write(item.iri)
  const label = item.label && item.label !== item.localName ? item.label : undefined
  return {
    label: written.text,
    description: label,
    detail: describeType(item.element),
    kind: item.type,
    insertText: written.text,
    // The written form first so typing a prefix or `<` keeps matching, then the names
    filterText: `${written.text} ${item.localName} ${item.label}`.trim(),
    sortText: rank(GROUP.element, order),
    ...range,
    documentation: documentElement(item.element, prefixes),
    declarePrefix: needsDeclaring(written.binding),
  }
}

/** Core RDF/RDFS/OWL terms that match, skipping anything the cache already supplied. */
function coreSuggestions(
  prefixes: PrefixTable,
  range: Range,
  query: string,
  seen: ReadonlySet<string>,
  namespace: string | undefined,
  preferred: OntologyElementType[] | undefined
): Suggestion[] {
  const needle = query.toLowerCase()
  const out: Array<Suggestion & { fits: boolean }> = []
  for (const term of CORE_VOCABULARY) {
    if (seen.has(term.iri)) continue
    const { namespace: termNamespace, localName } = splitIri(term.iri)
    if (namespace !== undefined && termNamespace !== namespace) continue
    // Short fragments match from the start only, so `per` does not drag in rdf:Property
    const name = localName.toLowerCase()
    if (needle && !(name.startsWith(needle) || (needle.length >= 4 && name.includes(needle))))
      continue
    const written = prefixes.write(term.iri)
    // Without a prefix for its namespace a core term would insert a long IRI nobody asked for
    if (!written.binding) continue
    out.push({
      label: written.text,
      detail:
        term.type === 'property' ? 'Property' : term.type === 'class' ? 'Class' : 'Individual',
      kind: term.type,
      insertText: written.text,
      filterText: `${written.text} ${localName}`,
      sortText: '',
      ...range,
      documentation: `\`${term.iri}\``,
      declarePrefix: needsDeclaring(written.binding),
      fits: !preferred || preferred.includes(term.type),
    })
  }
  return out
    .sort((a, b) => Number(b.fits) - Number(a.fits))
    .map(({ fits: _fits, ...suggestion }, index) => ({
      ...suggestion,
      sortText: rank(GROUP.core, index),
    }))
}

function staticSuggestions(
  items: ReadonlyArray<StaticCompletion>,
  kind: 'keyword' | 'function',
  range: Range
): Suggestion[] {
  return items.map((item, index) => ({
    label: item.label,
    detail: item.detail,
    kind,
    insertText: item.insertText ?? item.label,
    snippet: item.snippet,
    filterText: item.label,
    sortText: rank(kind === 'keyword' ? GROUP.keyword : GROUP.function, index),
    ...range,
  }))
}

const SOURCE_LABEL = {
  query: 'Declared in this query',
  settings: 'Saved prefix',
  cache: 'From the ontology cache',
} as const

/** `PREFIX |`: offer every known prefix the query has not declared, cache namespaces first. */
function completePrefixName(
  typed: string,
  prefixes: PrefixTable,
  index: OntologyIndex | null,
  range: Range
) {
  const usage = (binding: PrefixBinding) => index?.namespaces.get(binding.namespace) ?? 0
  const candidates = prefixes.bindings
    .filter((b) => b.source !== 'query' && b.prefix.toLowerCase().startsWith(typed.toLowerCase()))
    .sort((a, b) => usage(b) - usage(a))
  return candidates.map<Suggestion>((binding, order) => ({
    label: `${binding.prefix}:`,
    description: `<${binding.namespace}>`,
    detail: usage(binding) ? `${usage(binding)} cached terms` : SOURCE_LABEL[binding.source],
    kind: 'prefix',
    insertText: `${binding.prefix}: <${binding.namespace}>`,
    filterText: `${binding.prefix}:`,
    sortText: rank(GROUP.prefix, order),
    ...range,
    documentation: `\`PREFIX ${binding.prefix}: <${binding.namespace}>\``,
  }))
}

/** `PREFIX ex: |`: offer the namespace this prefix usually means, then the cache's namespaces. */
function completePrefixIri(
  prefix: string,
  typed: string,
  prefixes: PrefixTable,
  index: OntologyIndex | null,
  range: Range
): Suggestion[] {
  const declared = new Set(
    prefixes.bindings.filter((b) => b.source === 'query').map((b) => b.namespace)
  )
  const namespaces: string[] = []
  const own = prefixes.forPrefix(prefix)
  if (own && own.source !== 'query') namespaces.push(own.namespace)
  for (const namespace of index?.namespaces.keys() ?? []) namespaces.push(namespace)
  for (const binding of prefixes.bindings) namespaces.push(binding.namespace)

  const needle = typed.toLowerCase()
  const unique = [...new Set(namespaces)].filter(
    (ns) => !declared.has(ns) && ns.toLowerCase().includes(needle)
  )
  return unique.map<Suggestion>((namespace, order) => {
    const count = index?.namespaces.get(namespace) ?? 0
    return {
      label: `<${namespace}>`,
      detail: count ? `${count} cached terms` : SOURCE_LABEL.settings,
      kind: 'namespace',
      insertText: `<${namespace}>`,
      filterText: `<${namespace}>`,
      sortText: rank(GROUP.prefix, order),
      ...range,
    }
  })
}

function completeVariable(
  token: Extract<CursorToken, { kind: 'variable' }>,
  request: CompletionRequest
) {
  const lines = request.text.split('\n')
  const line = lines[request.lineNumber - 1] ?? ''
  const sigil = line[token.startColumn - 1] ?? '?'
  // Leave out the variable being typed so it does not suggest itself
  lines[request.lineNumber - 1] =
    line.slice(0, token.startColumn - 1) + line.slice(token.endColumn - 1)
  return variablesIn(lines.join('\n'))
    .sort()
    .map<Suggestion>((name, order) => ({
      label: `${sigil}${name}`,
      detail: 'Variable',
      kind: 'variable',
      insertText: `${sigil}${name}`,
      filterText: `${sigil}${name}`,
      sortText: rank(GROUP.element, order),
      startColumn: token.startColumn,
      endColumn: token.endColumn,
    }))
}

/**
 * Completions for the cursor position in a SPARQL query. Ontology terms and the
 * prefixes they need come from the cache index; keywords and functions fill in
 * where the grammar allows them.
 */
export function complete(request: CompletionRequest): CompletionResult {
  const lines = request.text.split('\n')
  const line = lines[request.lineNumber - 1] ?? ''
  const token = tokenAtCursor(line, request.column)
  if (token.kind === 'none') return EMPTY

  const range: Range = { startColumn: token.startColumn, endColumn: token.endColumn }
  const textBeforeToken =
    lines.slice(0, request.lineNumber - 1).join('\n') +
    (request.lineNumber > 1 ? '\n' : '') +
    line.slice(0, token.startColumn - 1)
  const position = positionInQuery(textBeforeToken)
  const { index } = request
  const prefixes = new PrefixTable(
    parseDeclaredPrefixes(request.text),
    request.settingsPrefixes,
    index?.namespaces.keys()
  )

  if (position.kind === 'prefix-name') {
    const typed = token.kind === 'word' ? token.text : token.kind === 'prefixed' ? token.prefix : ''
    return { suggestions: completePrefixName(typed, prefixes, index, range), incomplete: false }
  }
  if (position.kind === 'prefix-iri') {
    const typed = token.kind === 'iri' ? token.text : ''
    return {
      suggestions: completePrefixIri(position.prefix, typed, prefixes, index, range),
      incomplete: false,
    }
  }
  if (token.kind === 'variable') {
    return { suggestions: completeVariable(token, request), incomplete: false }
  }

  const preferred = preferredTypes(position)

  if (token.kind === 'iri') {
    const found = index
      ? searchIndex(index, { query: token.text, mode: 'iri', preferred, limit: ELEMENT_LIMIT })
      : { matches: [], truncated: false }
    const elements = found.matches.map((match, order) =>
      elementSuggestion(match.item, prefixes, range, 'iri', order)
    )
    // Namespaces let the user narrow to a vocabulary before picking a term
    const needle = token.text.toLowerCase()
    const namespaces = [...(index?.namespaces ?? [])]
      .filter(([ns]) => ns.toLowerCase().startsWith(needle) && ns.length > needle.length)
      .slice(0, NAMESPACE_LIMIT)
      .map<Suggestion>(([namespace, count], order) => ({
        label: `<${namespace}`,
        detail: `Namespace, ${count} cached terms`,
        kind: 'namespace',
        insertText: `<${namespace}`,
        filterText: `<${namespace}`,
        sortText: rank(GROUP.prefix, order),
        startColumn: range.startColumn,
        // Keep a closing bracket that is already there
        endColumn: request.column,
        retrigger: true,
      }))
    return { suggestions: [...elements, ...namespaces], incomplete: found.truncated }
  }

  if (token.kind === 'prefixed') {
    const binding = prefixes.forPrefix(token.prefix)
    if (!binding) return EMPTY
    const found = index
      ? searchIndex(index, {
          query: token.local,
          mode: 'name',
          preferred,
          namespace: binding.namespace,
          limit: ELEMENT_LIMIT,
        })
      : { matches: [], truncated: false }
    const elements = found.matches.map((match, order) =>
      elementSuggestion(match.item, prefixes, range, 'prefixed', order)
    )
    const seen = new Set(found.matches.map((match) => match.item.iri))
    const core = coreSuggestions(prefixes, range, token.local, seen, binding.namespace, preferred)
    return { suggestions: [...elements, ...core], incomplete: found.truncated }
  }

  // A bare word: ontology terms by name or label, prefixes to continue from, and keywords
  const inTriple = position.kind !== 'other'
  const wantsTerms = token.text.length > 0 || inTriple
  const found =
    index && wantsTerms
      ? searchIndex(index, { query: token.text, mode: 'name', preferred, limit: ELEMENT_LIMIT })
      : { matches: [], truncated: false }
  const elements = found.matches.map((match, order) =>
    elementSuggestion(match.item, prefixes, range, 'prefixed', order)
  )
  const seen = new Set(found.matches.map((match) => match.item.iri))
  const core = token.text
    ? coreSuggestions(prefixes, range, token.text, seen, undefined, preferred)
    : []

  const typed = token.text.toLowerCase()
  const prefixSuggestions = prefixes.bindings
    .filter((binding) => binding.prefix && binding.prefix.toLowerCase().startsWith(typed))
    .map<Suggestion>((binding, order) => ({
      label: `${binding.prefix}:`,
      description: `<${binding.namespace}>`,
      detail: SOURCE_LABEL[binding.source],
      kind: 'prefix',
      insertText: `${binding.prefix}:`,
      filterText: `${binding.prefix}:`,
      sortText: rank(GROUP.prefix, order),
      ...range,
      declarePrefix: needsDeclaring(binding),
      retrigger: true,
    }))

  const suggestions: Suggestion[] = [...elements, ...core, ...prefixSuggestions]

  if (position.kind === 'predicate') {
    suggestions.push({
      label: 'a',
      detail: 'Shorthand for rdf:type',
      kind: 'keyword',
      insertText: 'a',
      filterText: 'a',
      sortText: rank(GROUP.keyword, 0),
      ...range,
    })
  }
  // Keywords open statements; functions belong in expressions and SELECT clauses
  if (position.kind === 'subject' || position.kind === 'other') {
    suggestions.push(...staticSuggestions(SPARQL_KEYWORDS, 'keyword', range))
  }
  if (position.kind === 'other') {
    suggestions.push(
      ...staticSuggestions([...SPARQL_AGGREGATES, ...SPARQL_FUNCTIONS], 'function', range)
    )
  }

  return { suggestions, incomplete: found.truncated }
}
