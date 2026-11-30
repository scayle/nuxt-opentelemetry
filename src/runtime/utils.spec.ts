import { describe, it, expect } from 'vitest'
import {
  getFilter,
  getRedactedQueryParameterNames,
  getReplace,
  redactQueryParameters,
} from './utils'

describe('instrumentation setup utils', () => {
  describe('getFilter', () => {
    it('basic filter', () => {
      const filter = getFilter('hello')
      expect(filter('/en/hello')).toBe(true)
      expect(filter('/en/goodbye')).toBe(false)
    })

    it('regex filter', () => {
      const filter = getFilter('.ell')
      expect(filter('/en/hello')).toBe(true)
      expect(filter('/en/goodbye')).toBe(false)
    })

    it('non-regex filter', () => {
      const filter = getFilter('hello_:)')
      expect(filter('/en/hello_:)')).toBe(true)
      expect(filter('/en/hello')).toBe(false)
      expect(filter('/en/goodbye')).toBe(false)
    })

    it('empty filter', () => {
      const filter = getFilter()
      expect(filter('/en/hello')).toBe(false)
      expect(filter('/en/goodbye')).toBe(false)
    })
  })

  describe('getReplace', () => {
    it('basic replace', () => {
      const replace = getReplace(['hello', 'goodbye'])
      expect(replace('/en/hello')).toEqual('/en/goodbye')
    })

    it('regex replace', () => {
      const replace = getReplace(['^/(de|en)/', '/:locale/'])
      expect(replace('/en/hello')).toEqual('/:locale/hello')
    })

    it('empty replace', () => {
      expect(getReplace([])('/en/hello')).toEqual('/en/hello')
      expect(getReplace()('/en/hello')).toEqual('/en/hello')
    })
  })

  describe('getRedactedQueryParameterNames', () => {
    it('splits, trims and drops empty names', () => {
      expect(getRedactedQueryParameterNames(' token, email ,,')).toEqual([
        'token',
        'email',
      ])
    })

    it('accepts an array from a JSON environment variable value', () => {
      expect(getRedactedQueryParameterNames(['token', ' email', 1])).toEqual([
        'token',
        'email',
      ])
    })

    it('returns an empty list when the option is not set', () => {
      expect(getRedactedQueryParameterNames()).toEqual([])
      expect(getRedactedQueryParameterNames('')).toEqual([])
      expect(getRedactedQueryParameterNames(123)).toEqual([])
    })
  })

  describe('redactQueryParameters', () => {
    it('replaces the value of a listed parameter', () => {
      expect(redactQueryParameters('token=secret&page=2', ['token'])).toBe(
        'token=[REDACTED]&page=2',
      )
    })

    it('returns the input unchanged for an empty list', () => {
      expect(redactQueryParameters('token=secret&a=b%20c', [])).toBe(
        'token=secret&a=b%20c',
      )
    })

    it('matches names case-sensitively', () => {
      expect(
        redactQueryParameters('Token=secret&token=secret', ['token']),
      ).toBe('Token=secret&token=[REDACTED]')
    })

    it('redacts every occurrence of a repeated parameter', () => {
      expect(redactQueryParameters('token=a&page=1&token=b', ['token'])).toBe(
        'token=[REDACTED]&page=1&token=[REDACTED]',
      )
    })

    it('keeps parameters without a value and redacts empty values', () => {
      expect(redactQueryParameters('token&debug', ['token'])).toBe(
        'token&debug',
      )
      expect(redactQueryParameters('token=&page=1', ['token'])).toBe(
        'token=[REDACTED]&page=1',
      )
    })

    it('matches encoded names and keeps their raw form', () => {
      expect(
        redactQueryParameters('session%5Bid%5D=secret&access+token=secret', [
          'session[id]',
          'access token',
        ]),
      ).toBe('session%5Bid%5D=[REDACTED]&access+token=[REDACTED]')
    })

    it('keeps the original encoding of parameters that are not redacted', () => {
      expect(
        redactQueryParameters('q=a+b%20c&token=secret&price=%E2%82%AC5', [
          'token',
        ]),
      ).toBe('q=a+b%20c&token=[REDACTED]&price=%E2%82%AC5')
    })
  })
})
