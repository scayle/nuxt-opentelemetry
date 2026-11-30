import {
  addPlugin,
  addServerTemplate,
  addTypeTemplate,
  createResolver,
  defineNuxtModule,
} from '@nuxt/kit'
import { defu } from 'defu'
import { getPublicAssets, nitroSetup, prepareEntry } from './utils'

export interface ModuleOptions {
  enabled: boolean
  pathBlocklist?: string
  /**
   * Comma-separated query parameter names whose values are replaced before
   * spans are exported, for example `'token,email'`. The path and the
   * parameter names stay visible. Names are matched case-sensitively.
   *
   * Covers `url.query` on the Nitro request span (value `[REDACTED]`, also in
   * the span name and `http.route` when they fall back to the request path),
   * `url.query` on incoming and `url.full` on outgoing
   * `@opentelemetry/instrumentation-http` spans (value `REDACTED`, together
   * with that instrumentation's built-in list), and `url.full` and `url.query`
   * on `@opentelemetry/instrumentation-undici` spans (value `[REDACTED]`).
   * The last two apply to the `node-server` preset only. On Vercel, spans that
   * `@vercel/otel` creates for outgoing requests are not redacted. With
   * `disableAutomaticInitialization`, only a `NitroInstrumentation` you create
   * with this option is covered.
   *
   * Runtime environment variable: `NUXT_OPENTELEMETRY_QUERY_PARAM_REDACTION`.
   */
  queryParamRedaction?: string
  pathReplace?: [string, string]
  include?: string[]
  exclude?: string[]
  requestHeaders?: string[]
  responseHeaders?: string[]
  disableAutomaticInitialization?: boolean
}

const PACKAGE_NAME = '__package_name'
const PACKAGE_VERSION = '__package_version'

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: PACKAGE_NAME,
    configKey: 'opentelemetry',
    version: PACKAGE_VERSION,
    compatibility: {
      bridge: false,
      nuxt: '>=3.13',
    },
  },
  defaults: {
    enabled: true,
    pathBlocklist: undefined,
    queryParamRedaction: '',
    pathReplace: undefined,
    responseHeaders: [],
    requestHeaders: [],
    disableAutomaticInitialization: false,
  },
  async setup(options, nuxt) {
    if (!options.enabled) {
      return
    }

    const resolver = createResolver(import.meta.url)

    // Private runtimeConfig
    nuxt.options.runtimeConfig.opentelemetry = defu(
      {
        pathBlocklist: undefined,
        // Not `undefined`: Nitro serializes the runtime config as JSON, which
        // drops the key, and environment variables only override existing keys.
        queryParamRedaction: '',
        pathReplace: undefined,
        responseHeaders: [],
        requestHeaders: [],
      },
      options,
    )

    addPlugin(resolver.resolve('./runtime/plugins/matchedVueRoutePlugin'))

    // Extend the H3 context based on the data we add in our route middleware
    const template = addTypeTemplate({
      filename: 'types/nuxt-opentelemetry.d.ts',
      getContents: () =>
        `// Auto-generated
        import type { RouteRecordNormalized } from '#vue-router'
        declare module 'h3' {
          interface H3EventContext {
            matchedVueRoute?: Record<string, RouteRecordNormalized>
          }
        }
        export {}`,
    })

    addServerTemplate({
      filename: '#opentelemetry/public-assets',
      getContents: async () => `
        export const assets = new Set([
          ${(await getPublicAssets(nuxt, resolver))
            .map((asset) => `'${asset}'`)
            .join(',')}
        ])
      `,
    })

    nuxt.hook('prepare:types', ({ references }) => {
      references.push({ path: template.dst })
    })

    nuxt.hooks.hook('nitro:init', async (nitro) => {
      await nitroSetup(nitro.options, nuxt.options.runtimeConfig.opentelemetry)
      prepareEntry(nitro, options)
    })
  },
})

declare module '@nuxt/schema' {
  interface RuntimeConfig {
    // Required because automatically generated types are not correct
    opentelemetry: ModuleOptions
  }
}
