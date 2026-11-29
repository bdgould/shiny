/**
 * AI Tool definitions for the chat assistant
 * These tools allow the AI to search ontology and execute SPARQL queries
 */

import type { OpenAITool } from '../../types/aiChat'
import { SETTINGS_SECTIONS } from './appSettingsTools'

/**
 * Tool: Search ontology for classes, properties, or individuals
 */
export const searchOntologyTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'searchOntology',
    description:
      'Search the ontology cache for classes, properties, or individuals by keyword. ' +
      'Use this to find IRIs, labels, and descriptions of ontology elements that might be ' +
      "relevant to the user's query.",
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The search term to look for in IRIs, labels, and descriptions',
        },
        types: {
          type: 'string',
          description:
            'Comma-separated list of element types to search: class, property, individual. ' +
            'If not specified, searches all types.',
          enum: [
            'class',
            'property',
            'individual',
            'class,property',
            'class,individual',
            'property,individual',
            'class,property,individual',
          ],
        },
        limit: {
          type: 'string',
          description: 'Maximum number of results to return (default: 10, max: 50)',
        },
      },
      required: ['query'],
    },
  },
}

/**
 * Tool: Get details about a specific class by IRI
 */
export const getClassDetailsTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'getClassDetails',
    description:
      'Get detailed information about a specific OWL class by its IRI. ' +
      'Returns the class label, description, and other metadata if available.',
    parameters: {
      type: 'object',
      properties: {
        iri: {
          type: 'string',
          description: 'The full IRI of the class to look up',
        },
      },
      required: ['iri'],
    },
  },
}

/**
 * Tool: Get details about a specific property by IRI
 */
export const getPropertyDetailsTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'getPropertyDetails',
    description:
      'Get detailed information about a specific OWL property by its IRI. ' +
      'Returns the property type (object/datatype/annotation), label, description, domain, and range.',
    parameters: {
      type: 'object',
      properties: {
        iri: {
          type: 'string',
          description: 'The full IRI of the property to look up',
        },
      },
      required: ['iri'],
    },
  },
}

/**
 * Tool: List ontology elements (classes, properties, individuals)
 */
export const listOntologyElementsTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'listOntologyElements',
    description:
      'List classes, properties, or individuals from the ontology cache. ' +
      'Use this to browse the ontology without searching. Results are paginated. ' +
      'Call with increasing page numbers to get more results.',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          description: 'The type of elements to list',
          enum: ['class', 'property', 'individual'],
        },
        page: {
          type: 'string',
          description: 'Page number (1-based, default: 1). Each page returns up to 20 items.',
        },
        pageSize: {
          type: 'string',
          description: 'Number of items per page (default: 20, max: 1000)',
        },
      },
      required: ['type'],
    },
  },
}

/**
 * Tool: Execute a SPARQL query (requires user approval)
 */
export const runSparqlQueryTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'runSparqlQuery',
    description:
      'Execute a SPARQL query against the connected backend. ' +
      'IMPORTANT: This action requires user approval before execution. ' +
      'Use this tool to test queries, validate syntax, or gather data from the knowledge graph.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The SPARQL query to execute',
        },
        limit: {
          type: 'string',
          description: 'Optional LIMIT clause override (max 100 results for safety)',
        },
      },
      required: ['query'],
    },
  },
}

/**
 * Tool: Refresh the ontology cache for a backend
 */
export const refreshOntologyCacheTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'refreshOntologyCache',
    description:
      'Refresh the ontology cache for the current backend. ' +
      'Use this when the ontology data might be stale or when you encounter missing classes/properties. ' +
      'The refresh fetches fresh data from the knowledge graph backend.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
}

/**
 * Tool: Get user-defined query context
 */
export const getQueryContextTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'getQueryContext',
    description:
      'Retrieve user-defined query context containing SPARQL best practices, ' +
      'common patterns, naming conventions, and domain-specific guidance. ' +
      'Use when you need project-specific conventions or recommended patterns.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
}

/**
 * Tool: Read the query in the active editor tab
 */
export const getCurrentQueryTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'getCurrentQuery',
    description:
      'Read the SPARQL query currently open in the active editor tab, exactly as it is now, ' +
      'together with the state of its last run (no results, running, failed with an error, or ' +
      'results available with their size). Use this before discussing or changing "my query", ' +
      'and to check whether there are results worth reading with getQueryResults.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
}

/**
 * Tool: Page through the results shown in the active tab
 */
export const getQueryResultsTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'getQueryResults',
    description:
      'Read the results the user currently sees for the active editor tab, from the last time ' +
      'the query was run. Does not run anything. Results are paginated: SELECT returns rows, ' +
      'CONSTRUCT and DESCRIBE return triples, ASK returns the boolean. Check totalPages and ' +
      'hasMore, and request further pages only as far as the question needs. ' +
      'queryChangedSinceRun is true when the editor text no longer matches the query that ' +
      'produced these results.',
    parameters: {
      type: 'object',
      properties: {
        page: {
          type: 'string',
          description: 'Page number (1-based, default: 1)',
        },
        pageSize: {
          type: 'string',
          description: 'Rows or triples per page (default: 20, max: 100)',
        },
      },
      required: [],
    },
  },
}

/**
 * Tool: Read Shiny's own settings
 */
export const getAppSettingsTool: OpenAITool = {
  type: 'function',
  function: {
    name: 'getAppSettings',
    description:
      "Read Shiny's configuration (read-only): query timeouts and retries, AI assistant " +
      'settings, ontology cache defaults, SPARQL formatting rules, prefix definitions, ' +
      'whether query context is enabled, the default result views, and the configured ' +
      'backends (name, type, endpoint, auth type, and which one the active tab uses). ' +
      'Use it to answer questions about how the app is set up or to explain behaviour that ' +
      'depends on a setting. Secrets are never returned. Omit section to read everything.',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          description: 'Only this section of the settings (default: all sections)',
          enum: [...SETTINGS_SECTIONS],
        },
      },
      required: [],
    },
  },
}

/**
 * All available tools for the AI assistant
 */
export const aiTools: OpenAITool[] = [
  searchOntologyTool,
  listOntologyElementsTool,
  getClassDetailsTool,
  getPropertyDetailsTool,
  runSparqlQueryTool,
  refreshOntologyCacheTool,
  getQueryContextTool,
  getCurrentQueryTool,
  getQueryResultsTool,
  getAppSettingsTool,
]

/**
 * Tools that require user approval before execution
 */
export const toolsRequiringApproval = new Set(['runSparqlQuery'])

/**
 * Check if a tool requires user approval
 */
export function requiresApproval(toolName: string): boolean {
  return toolsRequiringApproval.has(toolName)
}
