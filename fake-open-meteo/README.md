# Fake Open-Meteo

A stand-in for the Open-Meteo search and forecast API, for stress and error tests. Delays and
failures are switched on and off over HTTP while it runs. The weather is made up, but the same
place and day always give the same values. It has no dependencies to install.

## Run the app against it

Use three terminals. These ports and `backend/fake.db` are separate from the normal app's, so both
backends can run at once. Stop the normal frontend first, because Vite runs one dev server per
project.

```sh
cd fake-open-meteo && npm start       # http://127.0.0.1:8100
cd backend && npm run start:fake      # http://127.0.0.1:8001
cd frontend && npm run dev:fake       # http://localhost:5174
```

Search finds about 25 real cities, such as Chicago, Springfield, Honolulu and Tokyo, plus
`Testville 1` to `Testville 10000`. Any other name has no match.

## Controls

```sh
# See the settings, counts and latest 50 requests
curl http://127.0.0.1:8100/control

# Answer forecasts after 3 to 5 seconds
curl -X PATCH http://127.0.0.1:8100/control -d '{"forecast": {"delayMs": 3000, "jitterMs": 2000}}'

# Take everything down for 60 seconds
curl -X PATCH http://127.0.0.1:8100/control -d '{"all": {"failure": "error", "forSeconds": 60}}'

# Drop the connection for 3 in 10 searches
curl -X PATCH http://127.0.0.1:8100/control -d '{"search": {"failure": "disconnect", "failureRate": 0.3}}'

# Back to normal, with the counts at zero
curl -X POST http://127.0.0.1:8100/control/reset
```

A change names `search`, `forecast` or `all`, and leaves every setting it doesn't name as it was.

| Setting | Meaning |
| --- | --- |
| `delayMs` | Wait this long before answering or failing |
| `jitterMs` | Wait up to this much longer, at random |
| `failure` | One of the kinds below, or `none` |
| `status` | HTTP status for `error`, 503 unless set. 429 is Open-Meteo's rate limit |
| `failureRate` | Share of requests that fail, from 0 to 1. 1 unless set |
| `forSeconds` | Return this endpoint to normal after this long |

| Failure | What the app gets |
| --- | --- |
| `error` | An error status with a JSON body |
| `hang` | No answer. The backend gives up after 5 seconds |
| `disconnect` | A dropped connection |
| `cut-off` | Half an answer, then a dropped connection |
| `bad-json` | Status 200 with an HTML page |
| `wrong-shape` | Status 200 with JSON that lacks the expected fields |

## From another device

By default only this computer can reach the fake. To control it from elsewhere, listen on another
address and set a token, which is then required for `/control`:

```sh
HOST=0.0.0.0 CONTROL_TOKEN=choose-a-long-secret npm start
curl -H 'Authorization: Bearer choose-a-long-secret' http://<address>:8100/control
```

The token travels unencrypted, so use this on a private network such as Tailscale, not the open
internet. The fake weather itself needs no token.

## Load test

```sh
npm run load -- --cities 200 --users 100 --seconds 30
```

It searches for that many Testvilles, then has the users ask for their weather nonstop. It
reports speed, answers and how many calls reached the fake. Set any delay or failure before or
during the run, but keep search working while it finds the cities. With a token, set
`CONTROL_TOKEN` here too.

It first checks that the backend really uses this fake, and stops if not. Never aim a load test at
the real Open-Meteo, which limits use and can block you.

## The backend's cache

The backend normally keeps weather for 15 minutes and searches for 24 hours, which would hide most
disruptions. `start:fake` turns that off, so every failure shows as a 502. Requests for the same
city at the same moment still share one call.

To see the "out of date" copies instead, use a short cache:

```sh
WEATHER_CACHE_SECONDS=10 npm run start:fake
```

The backend refuses to start with this setting unless `OPEN_METEO_URL` points at a fake.

## The backend's limits

`start:fake` also turns off the backend's protections: the limits per visitor, the cap on calls to
Open-Meteo, the pauses after failures and the 20-city maximum. To test them, turn them on:

```sh
LIMITS=on npm run start:fake
```

The load test needs them off.

## Tests

`npm test` here covers the fake. The backend's own `npm test` also runs the backend against it.
A request parameter or weather field the fake doesn't know gets a 400, so add it to
`forecast.js` when the app starts using it.
