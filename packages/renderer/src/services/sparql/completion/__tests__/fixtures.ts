import type { OntologyCache } from '@/types/ontologyCache'

const EX = 'http://example.org/hr#'
const GEO = 'http://data.acme.com/geo/'

/** A small cache: an HR vocabulary in one namespace and a few places in another. */
export function sampleCache(lastUpdated = 1000): OntologyCache {
  const el = (ns: string, localName: string, label?: string, description?: string) => ({
    iri: ns + localName,
    namespace: ns,
    localName,
    label,
    description,
  })
  return {
    metadata: {
      backendId: 'b1',
      lastUpdated,
      ttl: 1000,
      version: 1,
      stats: {
        classCount: 3,
        propertyCount: 4,
        individualCount: 2,
        totalCount: 9,
        namespaceCount: 2,
      },
    },
    classes: [
      { ...el(EX, 'Person', 'Person', 'A human being'), type: 'class' },
      { ...el(EX, 'PersonnelFile', 'Personnel file'), type: 'class' },
      { ...el(GEO, 'Place', 'Place'), type: 'class' },
    ],
    properties: [
      {
        ...el(EX, 'firstName', 'given name'),
        type: 'property',
        propertyType: 'datatype',
        domain: [EX + 'Person'],
        range: ['http://www.w3.org/2001/XMLSchema#string'],
      },
      {
        ...el(EX, 'worksFor', 'works for'),
        type: 'property',
        propertyType: 'object',
        domain: [],
        range: [],
      },
      { ...el(EX, 'person_id'), type: 'property', propertyType: 'datatype', domain: [], range: [] },
      {
        ...el(GEO, 'locatedIn', 'located in'),
        type: 'property',
        propertyType: 'object',
        domain: [],
        range: [],
      },
    ],
    individuals: [
      { ...el(EX, 'alice', 'Alice Smith'), type: 'individual', classes: [EX + 'Person'] },
      // A local name that cannot be written as a prefixed name
      { iri: GEO + 'city/New(York)', type: 'individual', classes: [] },
    ],
    namespaces: { ns1: EX, ns2: GEO },
  }
}

export { EX, GEO }
