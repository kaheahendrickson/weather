# Weather

**Live site:** https://weather-peach-two-90.vercel.app. The first visit after a quiet spell can take a few
seconds, because the free backend sleeps when idle.

**About the build:** [session recap](https://claude.ai/artifact/5rnf6fdnXb4ovbKSD6uVGz) and
[self-evaluation](https://claude.ai/artifact/RULeJXH8yNAEvGAj3mHuML).

Add cities by name and see the current weather and a 5-day forecast for each.
Your cities are saved in your browser. The backend can also show everyone a list of featured
cities, which starts empty.
NestJS backend, React + Vite frontend, data from [Open-Meteo](https://open-meteo.com/).
No API key needed.

## Run it

You need Node 22.13 or newer. Use two terminals.

**Backend**, on http://127.0.0.1:8000 (interactive API docs at `/docs`):

```sh
cd backend
npm install
npm run start:dev
```

**Frontend**, on http://localhost:5173:

```sh
cd frontend
npm install
npm run dev
```

**To add or change featured cities**, use the command line in the `backend` folder, after the backend
has been started or built once. The page shows the change when it is reloaded.

```sh
npm run featured -- list
npm run featured -- add "New York"
npm run featured -- remove "New York"
```

Vite forwards `/api` to the backend, so the browser never calls Open-Meteo itself.

**Tests** (no network needed):

```sh
cd backend
npm test
```

GitHub Actions runs these, a type check, the fake's tests and the frontend build on every pull request.

**Stress and error tests** run against a [fake Open-Meteo](fake-open-meteo/README.md), with delays and
outages you switch on while it runs. [Ready-made stress tests](stress/README.md) send many pretend visitors,
and a [local dashboard](observability/README.md) charts them.

## Assumptions

- **Visitors' own cities stay in their browser, not behind the API.** The brief asks for a backend that
  adds, lists and removes locations. The app went on a public site without sign-in, where a shared list
  could be changed or wiped by anyone. The cost is that the API has no add or remove, and a list doesn't
  follow you to another browser.
- **Weather up to 15 minutes old is fresh enough.** Open-Meteo's current readings change about that
  often, so Refresh can return the same numbers.
- **A typed name means the best-known match.** The suggestions show region and country for the rest.
- **Use is non-commercial**, as Open-Meteo's free plan requires.

## AI tool usage

Built with Claude Code. Claude wrote all of the code, tests and documentation, and did the research,
the stress tests and the reviews. I set the direction and made the main decisions, including NestJS,
the 15-minute cache, keeping cities in the browser and where to host it, and I merged the pull requests.
Changes to main have to pass automated checks: backend tests, type checks and the frontend build. The
frontend has no automated tests of its own.

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/cities?q=chi` | Cities matching a name, for the search suggestions |
| `GET /api/weather?latitude=41.85&longitude=-87.65` | Weather for a featured city or a visitor's own, with `fetchedAt` and `stale` |
| `GET /api/locations` | The featured cities |

The featured cities can't be changed through the API.

Errors come back as `{"statusCode", "error", "message"}`: 400 for invalid input, 429 for too many requests, 502 when Open-Meteo is down or sends something unusable,
and 503 when the backend is holding back calls to it.

## How it works

- **Two lists.** Everyone sees the featured cities, and they change only from the command line. A visitor's own
  cities are kept in their browser's local storage, up to 20, so nobody else sees or changes them.
  They stay on that one browser and go when its data is cleared.
- **Storage.** The featured cities live in SQLite at `backend/weather.db`, so they survive a restart.
  It uses Node's built-in `node:sqlite`, so there is no database or native module to install.
  Node 22 prints a warning that this module is experimental.
  Set `WEATHER_DB` to use another path. Coordinates are stored when a city is added, so
  refreshing doesn't geocode again.
- **Search results.** Open-Meteo's place data comes from GeoNames and includes islands, parks and
  airports. Only cities, towns and villages are offered, with those of known population first.
  It also matches old and foreign names, so apart from the top match, places whose name doesn't
  contain the searched words are left out.
- **Ambiguous names.** There are many Springfields. Suggestions show the region and country, and
  submitting plain text takes the top match. The `featured` command also takes the top match,
  lists the others, and accepts a place id to pick one.
- **One weather request per city.** A failure affects one card and not the page. If a refresh
  fails, the card keeps its last data and says it is out of date. Data the page
  can't draw also affects only its own card. The trade-off is more requests than Open-Meteo's
  multi-location call would need.
- **Undo.** Removing your own cities can be undone, which puts them back in the same place. One Undo
  covers every city removed since its message appeared.
- **Two layouts.** Desktop shows a card per city. Below 640px, each city is a row that opens in
  place, and adding a city has its own screen. Both share the same state and data code.
- **Shared cache.** The backend keeps each city's weather in memory for 15 minutes and gives
  everyone the same copy, so Open-Meteo gets at most one call per city in that time. Current
  conditions come from 15-minutely data, so Refresh returns the same copy until then. Requests
  at the same moment share one call. If Open-Meteo is down, a copy up to 3 hours old is shown and
  marked as out of date. Searches are kept for 24 hours. A restart empties the cache, and each
  server process would have its own.
- **Staying current.** An open page asks for new weather every 15 minutes while it is visible, and
  every 5 minutes for a city that couldn't be refreshed. After a failure, the backend asks
  Open-Meteo again after 10 seconds at the earliest, or later when it has paused its calls.
- **Daily icons.** Open-Meteo's code for a day is its most severe moment. When rain or snow is less
  than 20% likely, the icon shows the day's cloud cover instead.
- **Today's chance of rain.** Open-Meteo's chance for a day also covers the hours that have passed. For
  today, the backend takes the highest of the hours still to come in the city, also from a saved copy.
- **Units.** The API is metric. The °F/°C switch converts in the browser and is remembered there.
  It starts on °F for US English browsers and °C for others.

## Limits

Open-Meteo's free service allows [600 calls a minute, 5,000 an hour and 10,000 a day](https://open-meteo.com/en/terms),
and can block an address that misuses it. These keep one visitor, or many, from using that up.

| Limit | Value |
| --- | --- |
| All calls to Open-Meteo | 480 a minute, 4,000 an hour, 8,000 a day |
| Of those, for searches, and for visitors' own cities | 180 a minute, 1,500 an hour, 2,800 a day each |
| Searches per visitor | 40 a minute, 200 an hour or a day |
| Weather per visitor | 240 a minute, 1,200 an hour, 2,000 a day |
| Of those, forecasts that no saved copy can answer | 30 a minute, 240 an hour, 300 a day |
| Any other route per visitor | 120 a minute, 2,000 an hour, 10,000 a day |
| Featured cities | 20 |
| Calls to Open-Meteo at once | 10, of which 2 are only for the featured cities |
| Waiting for a call | 40, for up to 5 seconds. The featured cities have their own line and go first |

- The shares leave enough for the featured cities, so they keep updating when the rest is used up.
- A forecast counts as 1.2 calls, because it asks for 12 variables and Open-Meteo counts each 10 as one.
- Featured cities and saved copies never count as new forecasts, so a visitor who used theirs up still sees those.
- Calls are counted in SQLite, so a restart doesn't reset them. Limits per visitor are in memory.
- When calls run out, weather up to 3 hours old is shown and marked as out of date.
- After Open-Meteo answers 429, calls stop for a minute, doubling each time up to an hour, or for as
  long as it asks. After 5 outages in a row they stop for 30 seconds.
- The numbers are starting points. They are in `call-budget.ts`, `gate.ts`, `visitor-limits.ts` and
  `visitor-limits.module.ts`.

## Deploy

The frontend runs on Vercel and the backend on [Railway](https://railway.com). Vercel serves the page
and forwards `/api` to Railway (`frontend/vercel.json`), so the browser only talks to one address.

**Backend, on Railway.** One service from this repository:

| Service setting | Value |
| --- | --- |
| Root directory | `/backend` |
| Build command | `npm run build` |
| Start command | `node dist/main` |
| Health check path | `/health` |
| Volume | Mounted at `/data`. Without it, the featured cities are lost on every deploy |

| Variable | Value |
| --- | --- |
| `WEATHER_DB` | `/data/weather.db` |
| `ORIGIN_SECRET` | A long random value, such as from `openssl rand -hex 32`. Requests whose `x-origin-secret` header doesn't match are refused, so nobody can skip Vercel. Without it, the backend only listens on its own machine and the health check fails |
| `VISITOR_IP_HEADER` | `x-vercel-forwarded-for`. The header with the visitor's address. Without it, all visitors share one limit. Railway replaces the usual headers |

Keep it at one replica, because the cache and the limits per visitor are in memory. To change the
featured cities, run `npm run featured` in a Railway shell (`railway ssh`).

**Frontend, on Vercel.** One project from this repository, with `frontend` as its root directory:

| Variable | Value |
| --- | --- |
| `BACKEND_URL` | The backend's Railway address, with `https://` and no slash at the end |
| `ORIGIN_SECRET` | The same value as on Railway |

Vercel's firewall also allows one rate-limit rule on the free plan, set in its dashboard:
100 requests a minute per address on `/api` is a good start.

**Dashboard, optional.** The backend can send its measurements to Grafana Cloud. It sends nothing until
you [set it up](observability/README.md#on-grafana-cloud-for-the-live-app).

**After the first deployment**, check that the backend's own address answers 403 on `/api/locations`,
and that the visitor's address arrives, so that each visitor gets their own limit.

On Railway's free plan the backend sleeps when idle, and the first request after that can fail. The
page tries once more after 3 seconds. The cache and the limits per visitor start again after a sleep.

## Layout

```
backend/src/cities/         search suggestions
backend/src/access/         trusted proxy and limits per visitor
backend/src/locations/      featured cities: routes, rules and SQLite storage
backend/src/open-meteo/     geocoding and forecast client, its cache and call limits
backend/test/               tests, and a check that the API and frontend types match
fake-open-meteo/            stand-in for Open-Meteo, for stress and error tests
stress/                     stress tests with k6, and one real page in Chrome
observability/              dashboard, for stress tests and the live app
frontend/src/useCities.ts   both lists of cities, their weather, and the actions on them
frontend/src/ownCities.ts   the visitor's own cities in local storage
frontend/src/App.tsx        page shell, and the choice between the two layouts
frontend/src/groundwork/    design system: tokens, components, font (unmodified copy)
```

## Credits

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Icons from
[Heroicons](https://heroicons.com/) (MIT). Public Sans font (SIL Open Font License, in
`frontend/src/groundwork/fonts`).
