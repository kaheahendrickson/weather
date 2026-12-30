# Local dashboard

Charts of what the backend does during a stress test: speed, errors, cache use and calls to
Open-Meteo. It is [Grafana's all-in-one image](https://github.com/grafana/docker-otel-lgtm), which
the backend reaches through [OpenTelemetry](https://opentelemetry.io/). Everything stays on this
computer, with no account and no limit on events. It needs Docker, and about 4 GB of disk.

## Use it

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

## See the steps inside a request

```sh
TRACE_SHARE=0.05 npm run start:observed
```

This records 1 request in 20 step by step, and lists the slow ones at the bottom of the dashboard.
Use 1 to record all of them. It more than halves the speed, so leave it out when testing for speed.

## Reading the response times

They are measured inside the backend. When Node is at 100%, requests also wait in line before the
backend sees them, so trust the times the load test prints instead.

## How it is wired

`backend/src/telemetry.ts` loads before the app, and only with `start:observed`. The other ways of
starting the backend don't measure or send anything. The dashboard is `dashboard.json`. Changes made in
Grafana aren't written back to it, so export the dashboard and replace the file to keep them.
