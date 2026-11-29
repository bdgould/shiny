/**
 * Prefix knowledge for the editor: which prefixes a query declares, which the
 * user manages in settings, and which namespaces the ontology cache contains.
 */

export type PrefixSource = 'query' | 'settings' | 'cache'

export interface PrefixBinding {
  prefix: string
  namespace: string
  /** `query` bindings are already declared; the others need a PREFIX line adding */
  source: PrefixSource
}

/** Conventional names for namespaces that turn up in most ontologies */
export const WELL_KNOWN_PREFIXES: Readonly<Record<string, string>> = {
  'http://www.w3.org/1999/02/22-rdf-syntax-ns#': 'rdf',
  'http://www.w3.org/2000/01/rdf-schema#': 'rdfs',
  'http://www.w3.org/2002/07/owl#': 'owl',
  'http://www.w3.org/2001/XMLSchema#': 'xsd',
  'http://www.w3.org/2004/02/skos/core#': 'skos',
  'http://www.w3.org/2008/05/skos-xl#': 'skosxl',
  'http://purl.org/dc/elements/1.1/': 'dc',
  'http://purl.org/dc/terms/': 'dcterms',
  'http://xmlns.com/foaf/0.1/': 'foaf',
  'http://schema.org/': 'schema',
  'https://schema.org/': 'schema',
  'http://www.w3.org/ns/prov#': 'prov',
  'http://www.w3.org/ns/shacl#': 'sh',
  'http://www.w3.org/ns/dcat#': 'dcat',
  'http://www.w3.org/ns/org#': 'org',
  'http://www.w3.org/2006/time#': 'time',
  'http://www.w3.org/2003/01/geo/wgs84_pos#': 'geo',
  'http://www.opengis.net/ont/geosparql#': 'geosparql',
  'http://rdfs.org/ns/void#': 'void',
  'http://purl.org/vocab/vann/': 'vann',
  'http://qudt.org/schema/qudt/': 'qudt',
  'http://www.w3.org/2006/vcard/ns#': 'vcard',
}

const PREFIX_DECLARATION = /\bPREFIX\s+([A-Za-z][\w-]*)?:\s*<([^>\s]*)>/gi
const PN_LOCAL = /^[A-Za-z0-9_](?:[\w.-]*[\w-])?$/

/** Prefixes declared in a query's prologue, by prefix name (`''` for the default prefix). */
export function parseDeclaredPrefixes(queryText: string): Map<string, string> {
  const declared = new Map<string, string>()
  for (const match of queryText.matchAll(PREFIX_DECLARATION)) {
    declared.set(match[1] ?? '', match[2])
  }
  return declared
}

/** Splits an IRI at its last `#` or `/` into namespace and local name. */
export function splitIri(iri: string): { namespace: string; localName: string } {
  const hash = iri.lastIndexOf('#')
  const cut = hash > 0 ? hash : iri.lastIndexOf('/')
  if (cut <= 0 || cut >= iri.length - 1) return { namespace: '', localName: iri }
  return { namespace: iri.slice(0, cut + 1), localName: iri.slice(cut + 1) }
}

/**
 * A readable prefix for a namespace nobody has named, taken from the last
 * meaningful part of its path or, failing that, its host.
 * `http://data.acme.com/hr/ontology#` gives `hr`; version segments are skipped.
 */
export function derivePrefixName(namespace: string, taken: ReadonlySet<string>): string {
  const withoutScheme = namespace.replace(/^[a-z][a-z0-9+.-]*:\/*/i, '').replace(/[#/]+$/, '')
  const [host = '', ...path] = withoutScheme.split(/[/#]/)
  const generic =
    /^(ontology|ontologies|ont|ns|vocab|vocabulary|schema|core|def|terms|resource|data|id|owl|rdf|\d[\d.]*|v\d[\d.]*)$/i
  const fromPath = [...path].reverse().find((part) => part && !generic.test(part))
  const hostLabels = host
    .split('.')
    .filter((label) => !/^(www|data|purl|w3id|ns|vocab)$/i.test(label))
  const candidate = fromPath ?? hostLabels[0] ?? host
  const base =
    candidate
      .replace(/\.[a-z]{2,4}$/i, '')
      .replace(/[^A-Za-z0-9]+/g, '')
      .replace(/^\d+/, '')
      .toLowerCase()
      .slice(0, 12) || 'ns'

  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}${n}`)) n += 1
  return `${base}${n}`
}

/**
 * Every prefix the editor can offer, in priority order: declared in the query,
 * then managed in settings, then named from the namespaces in the cache.
 */
export class PrefixTable {
  readonly bindings: PrefixBinding[] = []
  private readonly byPrefix = new Map<string, PrefixBinding>()
  private readonly byNamespace = new Map<string, PrefixBinding>()

  constructor(
    declared: ReadonlyMap<string, string>,
    settings: ReadonlyArray<{ prefix: string; namespace: string }>,
    cacheNamespaces: Iterable<string> = []
  ) {
    for (const [prefix, namespace] of declared) this.add(prefix, namespace, 'query')
    for (const { prefix, namespace } of settings) this.add(prefix, namespace, 'settings')
    for (const namespace of cacheNamespaces) {
      if (!namespace || this.byNamespace.has(namespace)) continue
      const known = WELL_KNOWN_PREFIXES[namespace]
      const prefix =
        known && !this.byPrefix.has(known)
          ? known
          : derivePrefixName(namespace, new Set(this.byPrefix.keys()))
      this.add(prefix, namespace, 'cache')
    }
  }

  private add(prefix: string, namespace: string, source: PrefixSource): void {
    // A name already bound (by a higher-priority source) cannot be reused for another namespace
    if (!namespace || this.byPrefix.has(prefix)) return
    const binding = { prefix, namespace, source }
    this.bindings.push(binding)
    this.byPrefix.set(prefix, binding)
    if (!this.byNamespace.has(namespace)) this.byNamespace.set(namespace, binding)
  }

  forPrefix(prefix: string): PrefixBinding | undefined {
    return this.byPrefix.get(prefix)
  }

  forNamespace(namespace: string): PrefixBinding | undefined {
    return this.byNamespace.get(namespace)
  }

  /**
   * The prefixed form of an IRI, using the longest matching namespace, or null
   * when no prefix covers it or the remainder is not a legal local name.
   */
  shorten(iri: string): { binding: PrefixBinding; local: string } | null {
    let best: PrefixBinding | null = null
    for (const binding of this.byNamespace.values()) {
      if (
        iri.startsWith(binding.namespace) &&
        binding.namespace.length > (best?.namespace.length ?? 0)
      ) {
        best = binding
      }
    }
    if (!best) return null
    const local = iri.slice(best.namespace.length)
    return PN_LOCAL.test(local) ? { binding: best, local } : null
  }

  /** How to write an IRI in a query: `ex:Person` when a prefix fits, `<iri>` otherwise. */
  write(iri: string): { text: string; binding: PrefixBinding | null } {
    const short = this.shorten(iri)
    return short
      ? { text: `${short.binding.prefix}:${short.local}`, binding: short.binding }
      : { text: `<${iri}>`, binding: null }
  }
}

/**
 * Where to insert a PREFIX declaration: after the last existing PREFIX or BASE
 * line, or at the very top when the query has none.
 * @returns the 1-based position to insert at, and the text to insert
 */
export function prefixDeclarationEdit(
  queryText: string,
  prefix: string,
  namespace: string
): { lineNumber: number; column: number; text: string } {
  const lines = queryText.split('\n')
  let lastDeclaration = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(PREFIX|BASE)\b/i.test(lines[i])) lastDeclaration = i
    else if (lines[i].trim() && !lines[i].trim().startsWith('#')) break
  }
  const declaration = `PREFIX ${prefix}: <${namespace}>`
  if (lastDeclaration === lines.length - 1) {
    // The prologue is the whole document: append rather than point past the last line
    return {
      lineNumber: lines.length,
      column: lines[lastDeclaration].length + 1,
      text: `\n${declaration}`,
    }
  }
  if (lastDeclaration >= 0) {
    return { lineNumber: lastDeclaration + 2, column: 1, text: `${declaration}\n` }
  }
  // Keep a blank line between a fresh prologue and the query body
  return { lineNumber: 1, column: 1, text: `${declaration}\n${lines[0].trim() ? '\n' : ''}` }
}
