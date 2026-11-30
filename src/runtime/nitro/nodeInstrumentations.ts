import type { Instrumentation } from '@opentelemetry/instrumentation'
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'

interface NodeInstrumentationsState {
  instrumentations: Instrumentation[]
  pathFilter: (path: string) => boolean
  redactedQueryParameterNames: string[]
  httpRedactedQueryParameterNames: string[]
  redactQuery: (query: string) => string
}

// Copied from `@opentelemetry/instrumentation-http`, which does not export it.
// Its `redactedQueryParams` options replace this built-in list instead of
// extending it, and its README asks callers to repeat the entries they want to
// keep. Until names are added, passing this list behaves like passing nothing.
export const HTTP_DEFAULT_REDACTED_QUERY_PARAMETERS = [
  'sig',
  'Signature',
  'AWSAccessKeyId',
  'X-Goog-Signature',
  'X-Amz-Signature',
  'X-Amz-Credential',
  'X-Amz-Security-Token',
]

// In dev, the worker entry loads this file from the package before the
// single-file server bundle, which contains its own copy of this module. The
// state lives on `globalThis` so both copies share one set of
// instrumentations instead of patching every module twice.
const STATE_KEY = Symbol.for('@scayle/nuxt-opentelemetry/node-instrumentations')

const globalState = globalThis as typeof globalThis & {
  [STATE_KEY]?: NodeInstrumentationsState
}

const createState = (): NodeInstrumentationsState => {
  // The path filter and the query redaction depend on runtime config and the
  // public assets, which are not available yet when this module is evaluated
  // from the entry. The SDK plugin sets them before the server handles its
  // first request.
  const state: NodeInstrumentationsState = {
    instrumentations: [],
    pathFilter: (_path) => false,
    redactedQueryParameterNames: [],
    httpRedactedQueryParameterNames: [
      ...HTTP_DEFAULT_REDACTED_QUERY_PARAMETERS,
    ],
    redactQuery: (query) => query,
  }
  state.instrumentations = getNodeAutoInstrumentations({
    '@opentelemetry/instrumentation-http': {
      // The instrumentation keeps this array by reference and reads it on every
      // request, so `setQueryRedaction` adds the configured names to it later.
      redactedQueryParams: state.httpRedactedQueryParameterNames,
      redactedQueryParamsServer: state.httpRedactedQueryParameterNames,
      ignoreIncomingRequestHook: (req) =>
        req.url ? state.pathFilter(req.url) : false,
    },
    '@opentelemetry/instrumentation-undici': {
      ignoreRequestHook: ({ path }) => state.pathFilter(path),
      // The undici instrumentation has no redaction option. Attributes from
      // this hook replace the ones it computed before the span starts.
      startSpanHook: ({ origin, path }) => {
        if (
          state.redactedQueryParameterNames.length === 0 ||
          !path.includes('?')
        ) {
          return {}
        }
        const url = new URL(path, origin)
        const redactedQuery = state.redactQuery(url.search.substring(1))
        if (`?${redactedQuery}` === url.search) {
          return {}
        }
        url.search = redactedQuery
        // Plain attribute keys, because importing the semantic conventions
        // package here would pull a module the `nitro` chunk shares.
        return {
          'url.full': url.toString(),
          'url.query': url.search,
        }
      },
    },
  })
  return state
}

const state = (globalState[STATE_KEY] ??= createState())

/**
 * Sets the filter that drops HTTP and undici spans for a path.
 *
 * Called by the SDK plugin once the runtime config is available, because the
 * instrumentations in {@link nodeInstrumentations} are created before it.
 *
 * @param filter Returns `true` for paths that should not produce spans
 */
export function setPathFilter(filter: (path: string) => boolean): void {
  state.pathFilter = filter
}

/**
 * Sets the query parameters whose values are redacted on HTTP and undici spans.
 *
 * Called by the SDK plugin once the runtime config is available, because the
 * instrumentations in {@link nodeInstrumentations} are created before it. With
 * an empty list, both instrumentations keep their default behavior.
 *
 * @param parameterNames The decoded names of the query parameters to redact
 * @param redactQuery Returns the given query string (without `?`) with the values of `parameterNames` redacted
 */
export function setQueryRedaction(
  parameterNames: string[],
  redactQuery: (query: string) => string,
): void {
  state.redactedQueryParameterNames = parameterNames
  state.redactQuery = redactQuery
  // Mutated in place because the HTTP instrumentation holds this array. It
  // starts over from the defaults so a repeated call keeps no earlier names.
  state.httpRedactedQueryParameterNames.splice(
    0,
    Infinity,
    ...HTTP_DEFAULT_REDACTED_QUERY_PARAMETERS,
    ...parameterNames,
  )
}

/**
 * The auto-instrumentations for the Node.js server.
 *
 * An instrumentation installs its module hooks when it is constructed and can
 * only patch modules loaded after that. The Nitro server bundle loads its
 * dependencies (for example `redis` through a storage plugin) before any Nitro
 * plugin runs, so the server entry loads this module before the application.
 * The SDK plugin passes these same instances to `NodeSDK`, which attaches the
 * tracer and meter providers.
 */
export const nodeInstrumentations = state.instrumentations
