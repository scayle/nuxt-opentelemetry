# @scayle/nuxt-opentelemetry

<div align="center">
  <img src="https://cdn-prod.scayle.com/public/media/general/SCAYLE-Commerce-Engine-header.png" />
</div>

<div align="center">
  <h1>@scayle/nuxt-opentelemetry</h1>
</div>

<div align="center">
  <h4><a href="https://scayle.dev/en/core-documentation/storefront-guide/storefront-application/integrations/open-telemetry">Documentation</a> | <a href="https://www.scayle.com/">Website</a></h4>
</div>

<div align="center">
  A Nuxt module for OpenTelemetry integration.
</div>
<br/>
<div align="center">
  <a href="https://www.npmjs.com/package/@scayle/nuxt-opentelemetry"><img src="https://img.shields.io/npm/v/@scayle/nuxt-opentelemetry/latest.svg?style=flat&colorB=007ec6" /></a>
  <a href="https://www.npmjs.com/package/@scayle/nuxt-opentelemetry"><img src="https://img.shields.io/npm/dm/@scayle/nuxt-opentelemetry.svg?style=flat&colorB=007ec6" /></a>
  <a href="https://www.npmjs.com/package/@scayle/nuxt-opentelemetry"><img src="https://img.shields.io/badge/license-MIT-blue.svg" /></a>
  <a href="https://nuxt.com"><img src="https://img.shields.io/badge/Nuxt-18181B?logo=nuxt.js" /></a>
</div>

This module shows you how your Nuxt server handles requests. Every request that Nitro handles becomes a
trace span, and the spans are exported with OpenTelemetry to the observability backend you choose.

## Features

- **Request spans:** one server span per Nitro request, named `METHOD route`. Attributes follow the
  [Semantic Conventions for HTTP Spans v1.26.0](https://github.com/open-telemetry/semantic-conventions/blob/v1.26.0/docs/http/http-spans.md#http-server).
  See [What a request span records](#what-a-request-span-records).
- **Readable span names:** the route name comes from the matched Vue route for server-rendered pages, the
  matched Nitro route otherwise, or the request path as a last resort. `pathReplace` can merge
  routes that only differ by a locale prefix.
- **Error reporting:** responses with a 5xx status mark the span as an error. Errors thrown while
  handling a request are recorded as exceptions on the span.
- **Instrumentation of your server dependencies** (`node-server` preset): outgoing HTTP and `fetch`
  requests, and the other libraries covered by the
  [Node.js auto-instrumentations](https://github.com/open-telemetry/opentelemetry-js-contrib/tree/main/packages/auto-instrumentations-node),
  show up as child spans.
- **Runtime metrics** (`node-server` preset): Node.js runtime metrics are exported next to the traces.
- **OTLP export:** traces and metrics go out over OTLP. With the `vercel` preset, `@vercel/otel` handles
  the export.
- **Request filtering and privacy controls:** skip paths with `pathBlocklist`, capture selected headers
  with `requestHeaders` and `responseHeaders`, and redact query parameter values with
  `queryParamRedaction`.
- **Log correlation:** server log lines carry the `trace_id` and `span_id` of the active span.
  See [Linking logs to traces](#linking-logs-to-traces).
- **Custom setup:** turn the automatic setup off and register `NitroInstrumentation` in your own
  OpenTelemetry SDK. See [Custom instrumentation](#custom-instrumentation).

## Requirements

- Node.js 22 or later.
- Nuxt 3.13 or later.
- The `node-server` or a Vercel Nitro preset. Other presets are not officially supported. The module
  logs a warning and uses the Node.js setup when a preset does not start with `node` and does not
  include `vercel`.

## Installation

```bash
# Using pnpm
pnpm add @scayle/nuxt-opentelemetry

# Using yarn
yarn add @scayle/nuxt-opentelemetry

# Using npm
npm install @scayle/nuxt-opentelemetry
```

## Usage

Add the module to your Nuxt configuration. With the defaults, every Nitro request produces a span.

```ts
// File: nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@scayle/nuxt-opentelemetry'],
  runtimeConfig: {
    opentelemetry: {
      // Set default runtime config options here.
      // They can be overridden at runtime with NUXT_OPENTELEMETRY_ environment variables.
      // The options that can be set at runtime are listed under "Module configuration".
    },
  },
  opentelemetry: {
    // Set build-time module configuration options here.
  },
})
```

The exporters send data to the OTLP endpoint that the standard OpenTelemetry environment variables
describe, for example `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_SERVICE_NAME`. See the
[OTLP exporter configuration](https://opentelemetry.io/docs/languages/sdk-configuration/otlp-exporter/)
and the [general SDK configuration](https://opentelemetry.io/docs/languages/sdk-configuration/general/)
of OpenTelemetry for all variables.

## What a request span records

The span starts when Nitro hands the request to its router. Attributes that the module sets:

| When                                                                     | Attributes                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Span start                                                               | `http.request.method`, `url.path`, `url.scheme`, `network.protocol.name`, `network.protocol.version`, `client.address`, `client.port`, `server.address`, `server.port`, `network.peer.address`, `network.peer.port`, `user_agent.original` |
| Span start, when the URL has a query string                              | `url.query` (see [Redacting query parameters](#redacting-query-parameters))                                                                                                                                                                |
| Span start, for each header in `requestHeaders` that the request carries | `http.request.header.{name}`                                                                                                                                                                                                               |
| Before the response is sent                                              | `http.route`, and the span name updates to `METHOD route`                                                                                                                                                                                  |
| After the response                                                       | `http.response.status_code`, and `http.response.header.{name}` for each header in `responseHeaders` that the response carries                                                                                                              |
| On a 5xx response                                                        | `error.type` and the span status `ERROR`                                                                                                                                                                                                   |
| On a thrown error                                                        | the exception as a span event, `error.type` set to the error name, and the cause as a second exception when it is an `Error`                                                                                                               |

The span status is `OK` for every response below 500, including 4xx responses.

## Module configuration

You can set each option as a module option in the `opentelemetry` key of your Nuxt configuration. The
options with an environment variable can also change at runtime, because the module copies them into
the private runtime config.

An environment variable only overrides an option that has a value in the built runtime config. Nitro
drops options without a value when it builds the runtime config. `pathBlocklist` and `pathReplace` have
no default, so set them in the module options as well, even to an initial value, before you override
them with an environment variable.

| Option                           | Environment variable                                  | Type               | Default |
| -------------------------------- | ----------------------------------------------------- | ------------------ | ------- |
| `enabled`                        | `NUXT_OPENTELEMETRY_ENABLED`                          | `boolean`          | `true`  |
| `pathBlocklist`                  | `NUXT_OPENTELEMETRY_PATH_BLOCKLIST`                   | `string`           | none    |
| `pathReplace`                    | `NUXT_OPENTELEMETRY_PATH_REPLACE`                     | `[string, string]` | none    |
| `queryParamRedaction`            | `NUXT_OPENTELEMETRY_QUERY_PARAM_REDACTION`            | `string`           | `''`    |
| `requestHeaders`                 | `NUXT_OPENTELEMETRY_REQUEST_HEADERS`                  | `string[]`         | `[]`    |
| `responseHeaders`                | `NUXT_OPENTELEMETRY_RESPONSE_HEADERS`                 | `string[]`         | `[]`    |
| `disableAutomaticInitialization` | `NUXT_OPENTELEMETRY_DISABLE_AUTOMATIC_INITIALIZATION` | `boolean`          | `false` |
| `include`                        | none, build time only                                 | `string[]`         | none    |
| `exclude`                        | none, build time only                                 | `string[]`         | none    |

### `enabled`

Turns the module on or off. With `enabled: false` at build time, the module installs no plugins and
does not change the server entry. With `enabled: false` at runtime, the plugins are installed, but
Nitro requests produce no spans. Other instrumentations can still create spans.

### `pathBlocklist`

Skips requests whose path matches the pattern. The value is a regular expression string or a plain
string. If the value is not a valid regular expression, the module checks whether the path contains it.
For example, `{ pathBlocklist: '^/api/up' }` skips spans for health check requests.

With the `node-server` preset, the same filter also drops the incoming HTTP and the outgoing `fetch`
spans of the `@opentelemetry/instrumentation-http` and `@opentelemetry/instrumentation-undici`
instrumentations. These two instrumentations also skip requests for the Nuxt build output (`/_nuxt`,
`/_fonts`, `/__nuxt_vite_node__`) and for public assets.

### `pathReplace`

Rewrites the route that the span name and `http.route` use. It is an array with two elements. The first
is the pattern to match, as a regular expression string or plain string. The second is the replacement
text. Use it to get one span name for paths that only differ by a locale prefix.

```ts
export default defineNuxtConfig({
  opentelemetry: {
    pathReplace: ['^/(en|de|fr)/', '/:locale/'],
  },
})
```

### `queryParamRedaction`

Replaces the values of the listed query parameters before the spans are exported. See
[Redacting query parameters](#redacting-query-parameters).

### `requestHeaders` and `responseHeaders`

Select the headers that the module adds as span attributes. The module matches header names
case-insensitively and writes them in lowercase to `http.request.header.{name}` and
`http.response.header.{name}`. Headers that are not present on the request or response are skipped.

```ts
export default defineNuxtConfig({
  opentelemetry: {
    requestHeaders: ['x-custom-header', 'accept'],
    responseHeaders: ['content-type'],
  },
})
```

At runtime, pass the list as JSON, for example `NUXT_OPENTELEMETRY_REQUEST_HEADERS=["x-custom-header", "accept"]`
and `NUXT_OPENTELEMETRY_RESPONSE_HEADERS=["content-type"]`. Header values can contain personal data,
so select only the headers you need.

### `disableAutomaticInitialization`

Stops the module from starting an OpenTelemetry SDK. You then create the SDK in a Nitro plugin and
register `NitroInstrumentation` yourself. See [Custom instrumentation](#custom-instrumentation).

### `include` and `exclude`

The module passes these two build-time options to `import-in-the-middle`, which hooks the modules that
the instrumentations patch. `include` is an array of module identifiers to hook, and `exclude` is an
array of module identifiers to leave out. Read more about their behavior in the
[`import-in-the-middle` documentation](https://github.com/nodejs/import-in-the-middle?tab=readme-ov-file#only-intercepting-hooked-modules).
They apply to the `node-server` preset.

## Redacting query parameters

URLs such as `/api/users?token=secret&page=2` can leak sensitive values into your tracing backend.
`queryParamRedaction` replaces the value of each listed parameter before the span is exported. The path
and the parameter names stay visible. By default, no parameter is redacted.

The value is a comma-separated string of parameter names. The module matches names case-sensitively,
after decoding them. A parameter without `=` has no value and stays as it is. A parameter with an
empty value is redacted.

```ts
export default defineNuxtConfig({
  opentelemetry: {
    queryParamRedaction: 'token,email',
  },
})
```

At runtime, set `NUXT_OPENTELEMETRY_QUERY_PARAM_REDACTION=token,email`. The `url.query` value
`token=secret&page=2` then becomes `token=[REDACTED]&page=2`.

The option covers these span attributes:

- `url.query` on the Nitro request span, with the value `[REDACTED]`. When no route matches and the span
  name falls back to the request path, the span name and `http.route` are redacted the same way.
- With the `node-server` preset, `url.query` on incoming and `url.full` on outgoing
  `@opentelemetry/instrumentation-http` spans. This instrumentation writes `REDACTED` and keeps
  redacting its built-in list (`sig`, `X-Amz-Signature`, and similar). It rebuilds the whole query
  string, so the encoding of the other parameters can change.
- With the `node-server` preset, `url.full` and `url.query` on `@opentelemetry/instrumentation-undici`
  spans, with the value `[REDACTED]`.

The option does not cover these cases:

- With the `vercel` preset, spans that `@vercel/otel` creates for outgoing requests.
- With `disableAutomaticInitialization`, everything except the Nitro request span, and only when you
  pass `queryParamRedaction` to `NitroInstrumentation` yourself.
- Other auto-instrumentations.

## Linking logs to traces

With JSON logging enabled in [`@scayle/storefront-nuxt`](https://www.npmjs.com/package/@scayle/storefront-nuxt)
(`storefront.log.json` or `NUXT_PUBLIC_STOREFRONT_LOG_JSON=true`), every server-side log line written while a
traced request is handled carries the `trace_id` and `span_id` of the active span. Log backends can use these
fields to link a log line to the trace this module exports.

## Custom instrumentation

To use your own instrumentation setup, set `disableAutomaticInitialization` to `true`. The module then
starts no SDK, and you create one in a Nitro plugin in your `./server/plugins` directory. The example
below builds a basic setup with `@opentelemetry/sdk-node`.

To customize the HTTP request span, import the `NitroInstrumentation` class from
`@scayle/nuxt-opentelemetry/instrumentation` and register it in your SDK. Import it in server code
only. Its configuration accepts `enabled`, `routeNameHook`, `ignoreRequestHook`, `requestHeaders`,
`responseHeaders`, and `queryParamRedaction`.

```ts
// File: server/plugins/instrumentation.ts
import { defineNitroPlugin } from 'nitropack/runtime/plugin'
import type { NitroApp } from 'nitropack/types'
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'
import { NitroInstrumentation } from '@scayle/nuxt-opentelemetry/instrumentation'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto'

export default defineNitroPlugin((_nitroApp: NitroApp) => {
  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter(),
    metricReader: new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
    }),
    instrumentations: [
      getNodeAutoInstrumentations(),
      new NitroInstrumentation({
        // Custom configuration
      }),
    ],
  })

  sdk.start()
})
```

A Nitro plugin runs after the server has loaded its dependencies, and an instrumentation can only patch
modules loaded after it is created. Instrumentations created in the plugin therefore miss modules the
server loads at startup, for example `redis` when a storage driver imports it. To trace those, register
the instrumentations before the server starts, for example with a file passed to `node --import`.

## License

Licensed under the [MIT License](https://opensource.org/license/mit/)

## What is SCAYLE?

[SCAYLE](https://scayle.com) is a full-featured e-commerce software solution that comes with flexible APIs.
Within SCAYLE, you can manage all aspects of your shop, such as products, stocks, customers, and transactions.

Learn more about [SCAYLE’s architecture](https://scayle.dev/en/core-documentation/welcome-to-scayle/getting-started) and commerce modules in the Docs.

## Other channels

- [LinkedIn](https://www.linkedin.com/company/scaylecommerce/)
- [Jobs](https://careers.smartrecruiters.com/ABOUTYOUGmbH/scayle)
