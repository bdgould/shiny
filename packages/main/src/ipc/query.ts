import { ipcMain } from 'electron'
import { getBackendService } from '../services/index.js'
import { BackendFactory } from '../backends/BackendFactory.js'
import { isAuthorizedSender } from './security.js'

const MAX_REQUEST_ID_LENGTH = 128

// In-flight queries that can be cancelled, keyed by sender and the renderer's request id
const inFlight = new Map<string, AbortController>()

function requestKey(event: Electron.IpcMainInvokeEvent, requestId: string): string {
  return `${event.sender?.id ?? 0}:${requestId}`
}

function isValidRequestId(requestId: unknown): requestId is string {
  return (
    typeof requestId === 'string' &&
    requestId.length > 0 &&
    requestId.length <= MAX_REQUEST_ID_LENGTH
  )
}

// Execute SPARQL query
ipcMain.handle('query:execute', async (event, { query, backendId, requestId }) => {
  // 1. Validate sender
  if (!isAuthorizedSender(event.senderFrame)) {
    throw new Error('Unauthorized IPC sender')
  }

  // 2. Validate input
  if (typeof query !== 'string') {
    throw new Error('Invalid query parameter')
  }

  if (typeof backendId !== 'string' || !backendId) {
    throw new Error('Invalid backend ID')
  }

  if (query.length > 100000) {
    throw new Error('Query too large (max 100KB)')
  }

  if (requestId !== undefined && !isValidRequestId(requestId)) {
    throw new Error('Invalid request ID')
  }

  // A request id makes the query cancellable through query:cancel
  const key = requestId === undefined ? null : requestKey(event, requestId)
  const controller = key ? new AbortController() : null
  if (key && controller) inFlight.set(key, controller)

  try {
    // 3. Get backend service
    const backendService = getBackendService()

    // 4. Load backend config
    const config = await backendService.getBackend(backendId)
    if (!config) {
      throw new Error(`Backend not found: ${backendId}`)
    }

    console.log('[Query] Executing query against backend:', {
      id: config.id,
      name: config.name,
      type: config.type,
      endpoint: config.endpoint,
      providerConfig: config.providerConfig,
    })

    // 5. Load credentials (if any)
    const credentials = await backendService.getCredentials(backendId)

    // 6. Get provider for backend type
    const provider = BackendFactory.getProvider(config.type)

    // 7. Execute query via provider
    const result = await provider.execute(
      config,
      query,
      credentials || undefined,
      controller?.signal
    )

    // Return structured response
    return result
  } catch (error: unknown) {
    console.error('[Query] Query execution error:', error)
    if (error instanceof Error) {
      throw new Error(`Query execution failed: ${error.message}`, { cause: error })
    }
    throw new Error('Query execution failed: Unknown error', { cause: error })
  } finally {
    if (key && inFlight.get(key) === controller) inFlight.delete(key)
  }
})

// Cancel a query started with a request id. Resolves true if one was running.
ipcMain.handle('query:cancel', (event, { requestId } = {}) => {
  if (!isAuthorizedSender(event.senderFrame)) {
    throw new Error('Unauthorized IPC sender')
  }

  if (!isValidRequestId(requestId)) {
    throw new Error('Invalid request ID')
  }

  const key = requestKey(event, requestId)
  const controller = inFlight.get(key)
  if (!controller) return false
  inFlight.delete(key)
  controller.abort()
  return true
})
