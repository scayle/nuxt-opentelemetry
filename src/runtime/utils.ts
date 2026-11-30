import type { H3Event } from 'h3'

export function getReplace(pathReplace?: string[]): (path: string) => string {
  if (!pathReplace || pathReplace.length !== 2) {
    return (path: string) => path
  }

  try {
    const regex = new RegExp(pathReplace[0])
    return (path: string) => path.replace(regex, pathReplace[1])
  } catch {
    return (path: string) => path.replace(pathReplace[0], pathReplace[1])
  }
}

export function getFilter(pathBlocklist?: string): (path: string) => boolean {
  if (!pathBlocklist) {
    return (_path: string) => false
  }

  try {
    const regex = new RegExp(pathBlocklist)
    return (path: string) => regex.test(path)
  } catch {
    return (path: string) => path.includes(pathBlocklist)
  }
}

/**
 * Replaces the value of a redacted query parameter in span attributes.
 */
export const REDACTED_QUERY_VALUE = '[REDACTED]'

/**
 * Splits the `queryParamRedaction` option into a list of query parameter names.
 *
 * Used by the SDK plugins and the Nitro instrumentation to read the option
 * from the runtime config.
 *
 * @param queryParamRedaction Comma-separated query parameter names, for example `'token,email'`
 * @returns The trimmed, non-empty parameter names. An empty list when the option is not set.
 */
export function getRedactedQueryParameterNames(
  queryParamRedaction?: unknown,
): string[] {
  // Nuxt parses environment variable overrides, so a JSON array value like
  // `["token"]`, as `requestHeaders` uses it, arrives as an array.
  let names: string[] = []
  if (Array.isArray(queryParamRedaction)) {
    names = queryParamRedaction.filter((name) => typeof name === 'string')
  } else if (typeof queryParamRedaction === 'string') {
    names = queryParamRedaction.split(',')
  }

  return names.map((name) => name.trim()).filter((name) => name !== '')
}

/**
 * Replaces the values of the given query parameters with `[REDACTED]`.
 *
 * Used before a query string is recorded as a span attribute, so that values
 * like tokens never reach the OpenTelemetry backend. Parameter names stay
 * visible. Names are decoded before matching and compared case-sensitively.
 * Parameters that are not redacted keep their original encoding. A parameter
 * without `=` has no value and is kept as it is.
 *
 * @param query The raw query string without the leading `?`
 * @param parameterNames The decoded names of the parameters to redact
 * @returns The query string with the matching values replaced. The input when no names are given.
 *
 * @example
 * ```ts
 * redactQueryParameters('token=secret&page=2', ['token'])
 * // 'token=[REDACTED]&page=2'
 * ```
 */
export function redactQueryParameters(
  query: string,
  parameterNames: string[],
): string {
  if (parameterNames.length === 0 || query === '') {
    return query
  }

  const redactedNames = new Set(parameterNames)

  return query
    .split('&')
    .map((pair) => {
      const separatorIndex = pair.indexOf('=')
      if (separatorIndex === -1) {
        return pair
      }
      const [decodedName] = new URLSearchParams(pair).keys()
      if (decodedName === undefined || !redactedNames.has(decodedName)) {
        return pair
      }
      return `${pair.slice(0, separatorIndex)}=${REDACTED_QUERY_VALUE}`
    })
    .join('&')
}

export function getRouteName(
  event: H3Event,
  replace: (path: string) => string,
): string | undefined {
  const matchedRoute =
    event.context.matchedVueRoute?.[event.path]?.path ??
    event.context.matchedRoute?.path ??
    event.path

  if (matchedRoute) {
    return replace(matchedRoute)
  }

  return undefined
}
