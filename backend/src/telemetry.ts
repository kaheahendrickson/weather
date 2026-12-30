// Sends measurements to a dashboard: the local one with `npm run start:observed`, or the one named
// by OTEL_EXPORTER_OTLP_ENDPOINT. Not loaded otherwise. See ../observability.
import { diag, DiagConsoleLogger, DiagLogLevel, metrics } from '@opentelemetry/api';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core';
import { RuntimeNodeInstrumentation } from '@opentelemetry/instrumentation-runtime-node';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { subscribe } from 'node:diagnostics_channel';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { register } from 'node:module';

/** Express adds the matched route while it handles the request. */
type Request = IncomingMessage & { route?: { path: string } };

// Recording the steps inside requests more than halves the speed, so it is off unless asked for.
const recordSteps = Number(process.env.TRACE_SHARE) > 0;

// Without this, a wrong token or address would fail silently.
diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);

process.env.OTEL_SERVICE_NAME ??= 'weather-api';
// A fixed name, so that the charts carry on after a restart. There is only one replica.
process.env.OTEL_RESOURCE_ATTRIBUTES ??= 'service.instance.id=backend';
process.env.OTEL_NODE_RESOURCE_DETECTORS ??= 'env';
process.env.OTEL_LOGS_EXPORTER ??= 'none';
process.env.OTEL_TRACES_SAMPLER ??= 'parentbased_traceidratio';
process.env.OTEL_TRACES_SAMPLER_ARG ??= process.env.TRACE_SHARE;

// NestJS 12 is made of ES modules, which can only be instrumented through this hook.
if (recordSteps) register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);

const sdk = new NodeSDK({
  ...(recordSteps ? { traceExporter: new OTLPTraceExporter() } : { spanProcessors: [] }),
  metricReaders: [
    new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
      exportIntervalMillis: Number(process.env.OTEL_METRIC_EXPORT_INTERVAL ?? 60_000),
      exportTimeoutMillis: 4000,
    }),
  ],
  instrumentations: [
    // Covers fetch, which is how the app calls Open-Meteo.
    new UndiciInstrumentation(),
    new RuntimeNodeInstrumentation(),
    ...(recordSteps
      ? [new HttpInstrumentation(), new ExpressInstrumentation(), new NestInstrumentation()]
      : []),
  ],
});
sdk.start();
// HttpInstrumentation measures requests too, so only one of them may.
if (!recordSteps) measureRequests();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void sdk.shutdown());
}

/** Times every request using Node's own events, under the names OpenTelemetry uses. */
function measureRequests() {
  const durations = metrics
    .getMeter('weather')
    .createHistogram('http.server.request.duration', {
      unit: 's',
      advice: {
        explicitBucketBoundaries: [
          0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10,
        ],
      },
    });
  const started = new WeakMap<Request, number>();
  subscribe('http.server.request.start', (message) => {
    started.set((message as { request: Request }).request, performance.now());
  });
  subscribe('http.server.response.finish', (message) => {
    const { request, response } = message as { request: Request; response: ServerResponse };
    const start = started.get(request);
    if (start === undefined) return;
    durations.record((performance.now() - start) / 1000, {
      'http.request.method': request.method,
      'http.response.status_code': response.statusCode,
      // Such as /api/locations/:id. Missing when no route matched.
      'http.route': request.route?.path,
    });
  });
}
