/** Static SPARQL vocabulary offered alongside what the ontology cache provides. */

export interface StaticCompletion {
  label: string
  detail: string
  /** Text to insert when it differs from the label */
  insertText?: string
  /** True when `insertText` uses `${1:placeholder}` snippet syntax */
  snippet?: boolean
}

/** Query forms, clauses and graph-pattern keywords */
export const SPARQL_KEYWORDS: ReadonlyArray<StaticCompletion> = [
  { label: 'SELECT', detail: 'Query form' },
  { label: 'CONSTRUCT', detail: 'Query form' },
  { label: 'DESCRIBE', detail: 'Query form' },
  { label: 'ASK', detail: 'Query form' },
  { label: 'WHERE', detail: 'Graph pattern' },
  { label: 'FROM', detail: 'Dataset clause' },
  { label: 'NAMED', detail: 'Named graph' },
  { label: 'PREFIX', detail: 'Namespace prefix' },
  { label: 'BASE', detail: 'Base IRI' },
  { label: 'DISTINCT', detail: 'Remove duplicates' },
  { label: 'REDUCED', detail: 'Permit duplicates' },
  { label: 'ORDER BY', detail: 'Sort results', insertText: 'ORDER BY ${1:?var}', snippet: true },
  { label: 'LIMIT', detail: 'Limit results', insertText: 'LIMIT ${1:10}', snippet: true },
  { label: 'OFFSET', detail: 'Skip results', insertText: 'OFFSET ${1:0}', snippet: true },
  { label: 'OPTIONAL', detail: 'Optional pattern' },
  { label: 'GRAPH', detail: 'Named graph pattern' },
  { label: 'UNION', detail: 'Alternative patterns' },
  {
    label: 'FILTER',
    detail: 'Filter results',
    insertText: 'FILTER (${1:?var} ${2:=} ${3:value})',
    snippet: true,
  },
  {
    label: 'BIND',
    detail: 'Bind variable',
    insertText: 'BIND (${1:expression} AS ${2:?var})',
    snippet: true,
  },
  { label: 'VALUES', detail: 'Inline data' },
  { label: 'SERVICE', detail: 'Federated query' },
  { label: 'MINUS', detail: 'Remove matches' },
  { label: 'EXISTS', detail: 'Test existence' },
  { label: 'NOT EXISTS', detail: 'Test non-existence' },
  { label: 'GROUP BY', detail: 'Group results', insertText: 'GROUP BY ${1:?var}', snippet: true },
  { label: 'HAVING', detail: 'Filter groups' },
  { label: 'AS', detail: 'Alias' },
]

/** Aggregate functions */
export const SPARQL_AGGREGATES: ReadonlyArray<StaticCompletion> = [
  { label: 'COUNT', detail: 'Count values', insertText: 'COUNT(${1:?var})', snippet: true },
  { label: 'SUM', detail: 'Sum values', insertText: 'SUM(${1:?var})', snippet: true },
  { label: 'MIN', detail: 'Minimum value', insertText: 'MIN(${1:?var})', snippet: true },
  { label: 'MAX', detail: 'Maximum value', insertText: 'MAX(${1:?var})', snippet: true },
  { label: 'AVG', detail: 'Average value', insertText: 'AVG(${1:?var})', snippet: true },
  { label: 'SAMPLE', detail: 'Sample value', insertText: 'SAMPLE(${1:?var})', snippet: true },
  {
    label: 'GROUP_CONCAT',
    detail: 'Concatenate values',
    insertText: 'GROUP_CONCAT(${1:?var}; SEPARATOR="${2:,}")',
    snippet: true,
  },
]

/** Built-in functions */
export const SPARQL_FUNCTIONS: ReadonlyArray<StaticCompletion> = [
  { label: 'STR', detail: 'Convert to string', insertText: 'STR(${1:?var})', snippet: true },
  { label: 'LANG', detail: 'Get language tag', insertText: 'LANG(${1:?var})', snippet: true },
  {
    label: 'LANGMATCHES',
    detail: 'Match language tag',
    insertText: 'LANGMATCHES(${1:?lang}, "${2:en}")',
    snippet: true,
  },
  { label: 'DATATYPE', detail: 'Get datatype', insertText: 'DATATYPE(${1:?var})', snippet: true },
  { label: 'BOUND', detail: 'Test if bound', insertText: 'BOUND(${1:?var})', snippet: true },
  { label: 'IRI', detail: 'Create IRI', insertText: 'IRI(${1:?var})', snippet: true },
  { label: 'URI', detail: 'Create URI', insertText: 'URI(${1:?var})', snippet: true },
  { label: 'BNODE', detail: 'Create blank node', insertText: 'BNODE()', snippet: true },
  {
    label: 'CONCAT',
    detail: 'Concatenate strings',
    insertText: 'CONCAT(${1:?var1}, ${2:?var2})',
    snippet: true,
  },
  { label: 'STRLEN', detail: 'String length', insertText: 'STRLEN(${1:?var})', snippet: true },
  { label: 'UCASE', detail: 'Uppercase', insertText: 'UCASE(${1:?var})', snippet: true },
  { label: 'LCASE', detail: 'Lowercase', insertText: 'LCASE(${1:?var})', snippet: true },
  {
    label: 'CONTAINS',
    detail: 'String contains',
    insertText: 'CONTAINS(${1:?var}, "${2:text}")',
    snippet: true,
  },
  {
    label: 'STRSTARTS',
    detail: 'String starts with',
    insertText: 'STRSTARTS(${1:?var}, "${2:text}")',
    snippet: true,
  },
  {
    label: 'STRENDS',
    detail: 'String ends with',
    insertText: 'STRENDS(${1:?var}, "${2:text}")',
    snippet: true,
  },
  {
    label: 'REGEX',
    detail: 'Regular expression',
    insertText: 'REGEX(${1:?var}, "${2:pattern}")',
    snippet: true,
  },
  {
    label: 'REPLACE',
    detail: 'Replace string',
    insertText: 'REPLACE(${1:?var}, "${2:pattern}", "${3:replacement}")',
    snippet: true,
  },
  {
    label: 'IF',
    detail: 'Conditional',
    insertText: 'IF(${1:condition}, ${2:true}, ${3:false})',
    snippet: true,
  },
  {
    label: 'COALESCE',
    detail: 'First non-null',
    insertText: 'COALESCE(${1:?var1}, ${2:?var2})',
    snippet: true,
  },
  { label: 'NOW', detail: 'Current datetime', insertText: 'NOW()' },
  { label: 'YEAR', detail: 'Extract year', insertText: 'YEAR(${1:?date})', snippet: true },
  { label: 'MONTH', detail: 'Extract month', insertText: 'MONTH(${1:?date})', snippet: true },
  { label: 'DAY', detail: 'Extract day', insertText: 'DAY(${1:?date})', snippet: true },
]

/**
 * Terms from the vocabularies every ontology builds on. Caches usually hold a
 * backend's own classes and properties, not `rdfs:label` or `owl:Class`, so these
 * are offered after cache matches to keep the core vocabulary reachable.
 */
export const CORE_VOCABULARY: ReadonlyArray<{
  iri: string
  type: 'class' | 'property' | 'individual'
}> = [
  ...term('http://www.w3.org/1999/02/22-rdf-syntax-ns#', 'property', [
    'type',
    'first',
    'rest',
    'value',
  ]),
  ...term('http://www.w3.org/1999/02/22-rdf-syntax-ns#', 'class', [
    'Property',
    'List',
    'langString',
  ]),
  ...term('http://www.w3.org/2000/01/rdf-schema#', 'property', [
    'label',
    'comment',
    'subClassOf',
    'subPropertyOf',
    'domain',
    'range',
    'seeAlso',
    'isDefinedBy',
  ]),
  ...term('http://www.w3.org/2000/01/rdf-schema#', 'class', [
    'Class',
    'Resource',
    'Literal',
    'Datatype',
  ]),
  ...term('http://www.w3.org/2002/07/owl#', 'class', [
    'Class',
    'ObjectProperty',
    'DatatypeProperty',
    'AnnotationProperty',
    'NamedIndividual',
    'Ontology',
    'Thing',
    'Restriction',
  ]),
  ...term('http://www.w3.org/2002/07/owl#', 'property', [
    'sameAs',
    'equivalentClass',
    'equivalentProperty',
    'inverseOf',
    'disjointWith',
    'imports',
  ]),
  ...term('http://www.w3.org/2001/XMLSchema#', 'class', [
    'string',
    'integer',
    'decimal',
    'double',
    'boolean',
    'date',
    'dateTime',
    'anyURI',
  ]),
  ...term('http://www.w3.org/2004/02/skos/core#', 'property', [
    'prefLabel',
    'altLabel',
    'definition',
    'broader',
    'narrower',
    'related',
    'inScheme',
  ]),
  ...term('http://www.w3.org/2004/02/skos/core#', 'class', ['Concept', 'ConceptScheme']),
]

function term<T extends 'class' | 'property' | 'individual'>(
  namespace: string,
  type: T,
  names: string[]
): Array<{ iri: string; type: T }> {
  return names.map((name) => ({ iri: namespace + name, type }))
}
