# Dashboard

Charts of what the backend does: speed, errors, cache use and calls to Open-Meteo. It runs on this
computer for stress tests, or on Grafana Cloud for the live app.

## On this computer

It is [Grafana's all-in-one image](https://github.com/grafana/docker-otel-lgtm), which
the backend reaches through [OpenTelemetry](https://opentelemetry.io/). Everything stays on this
computer, with no account and no limit on events. It needs Docker, and about 4 GB of disk.

```sh
cd observability && docker compose up -d     # http://localhost:3000/d/weather
cd fake-open-meteo && npm start              # http://127.0.0.1:8100
cd backend && npm run start:observed         # http://127.0.0.1:8001
cd fake-open-meteo && npm run load -- --cities 200 --users 100 --seconds 60
```

Grafana signs in with `admin` / `admin` if it asks. The backend uses the
[fake Open-Meteo](../fake-open-meteo/README.md), whose delays and failures show up on the charts.
Weather is cached for 10 seconds here. `WEATHER_CACHE_SECONDS` changes that.

Visitor limits are off, so the load test isn't turned away. Start the backend with `LIMITS=on` to see
them work: refused requests show up as 429.

If port 3000 is taken, use `GRAFANA_PORT=3300 docker compose up -d`.

`docker compose down` stops it and keeps the history. Add `-v` to delete the history too.

### See the steps inside a request

```sh
TRACE_SHARE=0.05 npm run start:observed
```

This records 1 request in 20 step by step, and lists the slow ones at the bottom of the dashboard.
Use 1 to record all of them. It more than halves the speed, so leave it out when testing for speed.

### Reading the response times

They are measured inside the backend. When Node is at 100%, requests also wait in line before the
backend sees them, so trust the times the load test prints instead.

## On Grafana Cloud, for the live app

The backend sends nothing until the first variable below is set. It sends counts and timings only:
no visitor addresses, no searches and no coordinates.

1. Create a free account at [grafana.com](https://grafana.com/). In its portal, open your stack,
   choose **Configure** on the **OpenTelemetry** tile, and create a token.
2. On Railway, add these to the backend service, with the values from that page. Keep them out of
   the repository, because the token is a secret.

   | Variable | Value |
   | --- | --- |
   | `OTEL_EXPORTER_OTLP_ENDPOINT` | The address, ending in `/otlp` |
   | `OTEL_EXPORTER_OTLP_HEADERS` | `Authorization=Basic%20` followed by the long code |

3. In Grafana, choose **Dashboards**, **New**, **Import**, and upload `dashboard.json`. Set
   **Measured** at the top to **every minute**, and save the dashboard with that setting.

The charts start after a few minutes. If they stay empty, look for `metrics export failed` in the
Railway logs. `Unauthorized` means that the token is wrong. The app keeps working either way.

Sending once a minute keeps the backend from sleeping on Railway's free plan, which uses more of its
monthly allowance. To stop, delete the two variables.

Don't run load tests against the live app. Don't put the local dashboard online either: it lets
anyone in as an administrator.

## How it is wired

`backend/src/telemetry.ts` does the measuring. `start:observed` loads it, and so does any other start
that has `OTEL_EXPORTER_OTLP_ENDPOINT`. Otherwise nothing is measured or sent. The dashboard is
`dashboard.json`. Changes made in Grafana aren't written back to it, so export the dashboard and
replace the file to keep them.
