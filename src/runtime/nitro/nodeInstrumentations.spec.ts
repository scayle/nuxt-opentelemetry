import { describe, expect, it } from 'vitest'
import type { HttpInstrumentationConfig } from '@opentelemetry/instrumentation-http'
// The instrumentation does not export its default list, so this deep import is
// the only way to notice when an upgrade changes it.
import { DEFAULT_QUERY_STRINGS_TO_REDACT } from '@opentelemetry/instrumentation-http/build/src/internal-types'
import { redactQueryParameters } from '../utils'
import {
  HTTP_DEFAULT_REDACTED_QUERY_PARAMETERS as HTTP_DEFAULTS,
  nodeInstrumentations,
  setQueryRedaction,
} from './nodeInstrumentations'

const getHttpConfig = (): HttpInstrumentationConfig => {
  const httpInstrumentation = nodeInstrumentations.find(
    (instrumentation) =>
      instrumentation.instrumentationName ===
      '@opentelemetry/instrumentation-http',
  )
  return httpInstrumentation!.getConfig() as HttpInstrumentationConfig
}

describe('setQueryRedaction', () => {
  it('starts with the HTTP instrumentation defaults', () => {
    expect(getHttpConfig().redactedQueryParams).toEqual(HTTP_DEFAULTS)
    expect(getHttpConfig().redactedQueryParamsServer).toEqual(HTTP_DEFAULTS)
  })

  it('adds the names to the HTTP instrumentation config', () => {
    setQueryRedaction(['token'], (query) => query)

    expect(getHttpConfig().redactedQueryParams).toEqual([
      ...HTTP_DEFAULTS,
      'token',
    ])
    expect(getHttpConfig().redactedQueryParamsServer).toEqual([
      ...HTTP_DEFAULTS,
      'token',
    ])
  })

  it('keeps no names from an earlier call', () => {
    setQueryRedaction(['token'], (query) => query)
    setQueryRedaction(['email'], (query) => query)

    expect(getHttpConfig().redactedQueryParams).toEqual([
      ...HTTP_DEFAULTS,
      'email',
    ])
    expect(getHttpConfig().redactedQueryParamsServer).toEqual([
      ...HTTP_DEFAULTS,
      'email',
    ])

    setQueryRedaction([], (query) => query)

    expect(getHttpConfig().redactedQueryParams).toEqual(HTTP_DEFAULTS)
  })
})

describe('http default redaction list', () => {
  it('matches the defaults of the installed instrumentation-http', () => {
    // A mismatch after an upgrade means consumers would lose a built-in entry.
    expect(HTTP_DEFAULTS).toEqual([...DEFAULT_QUERY_STRINGS_TO_REDACT])
  })
})

describe('undici startSpanHook', () => {
  const origin = 'https://api.example.com'

  const getStartSpanHook = () => {
    const undiciInstrumentation = nodeInstrumentations.find(
      (instrumentation) =>
        instrumentation.instrumentationName ===
        '@opentelemetry/instrumentation-undici',
    )
    // `@opentelemetry/instrumentation-undici` is not a direct dependency, so its
    // config type is declared here.
    const { startSpanHook } = undiciInstrumentation!.getConfig() as {
      startSpanHook: (request: {
        origin: string
        path: string
      }) => Record<string, string>
    }
    return (path: string) => startSpanHook({ origin, path })
  }

  const redactToken = () =>
    setQueryRedaction(['token'], (query) =>
      redactQueryParameters(query, ['token']),
    )

  it('keeps the attributes of the instrumentation when nothing is redacted', () => {
    setQueryRedaction([], (query) => query)

    expect(getStartSpanHook()('/users?token=secret')).toEqual({})
  })

  it('keeps the attributes of the instrumentation for a path without a query', () => {
    redactToken()

    expect(getStartSpanHook()('/users')).toEqual({})
  })

  it('keeps the attributes of the instrumentation when no listed parameter is present', () => {
    redactToken()

    expect(getStartSpanHook()('/users?page=2')).toEqual({})
  })

  it('redacts the listed parameter in url.full and url.query', () => {
    redactToken()

    // The instrumentation writes `url.query` with the leading `?`, like
    // `URL.search`, so the redacted value does the same.
    expect(getStartSpanHook()('/users?token=secret&page=2')).toEqual({
      'url.full': `${origin}/users?token=[REDACTED]&page=2`,
      'url.query': '?token=[REDACTED]&page=2',
    })
  })
})
