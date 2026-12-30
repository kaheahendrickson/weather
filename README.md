# Weather

Save a list of cities and see the current weather and a 5-day forecast for each one.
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

Vite forwards `/api` to the backend, so the browser never calls Open-Meteo itself.

**Tests** (no network needed):

```sh
cd backend
npm test
```

**Stress and error tests** run against a [fake Open-Meteo](fake-open-meteo/README.md), with delays and
outages you switch on while it runs.

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/cities?q=chi` | Cities matching a name, for the search suggestions |
| `GET /api/locations` | Saved cities |
| `POST /api/locations` | Save a city: `{"query": "Chicago"}`, plus an optional `placeId` to pick a specific match |
| `DELETE /api/locations/{id}` | Remove a city |
| `POST /api/locations/{id}/restore` | Undo the latest removal |
| `GET /api/locations/{id}/weather` | Current weather and forecast for a saved city, with `fetchedAt` and `stale` |

Errors come back as `{"statusCode", "error", "message"}`: 400 for invalid input, 404 for no match,
409 for a city already saved, and 502 when Open-Meteo is down or sends something unusable.

## How it works

- **Storage.** Saved cities live in SQLite at `backend/weather.db`, so they survive a restart.
  It uses Node's built-in `node:sqlite`, so there is no database or native module to install.
  Node 22 prints a warning that this module is experimental.
  Set `WEATHER_DB` to use another path. Coordinates are stored when a city is added, so
  refreshing doesn't geocode again.
- **Search results.** Open-Meteo's place data comes from GeoNames and includes islands, parks and
  airports. Only cities, towns and villages are offered, with those of known population first.
- **Ambiguous names.** There are many Springfields. Suggestions show the region and country, and
  submitting plain text takes the top match. The browser sends a place id, not
  coordinates, and the backend looks the place up itself.
- **One weather request per city.** A failure affects one card and not the page. If a refresh
  fails, the card keeps its last data and says it is out of date. The trade-off is more
  requests than Open-Meteo's multi-location call would need.
- **Undo.** Removing a city hides its row, so undo puts it back in the same place in the list.
  Only the latest removal is kept.
- **Two layouts.** Desktop shows a card per city. Below 640px, each city is a row that opens in
  place, and adding a city has its own screen. Both share the same state and data code.
- **Shared cache.** The backend keeps each city's weather in memory for 15 minutes and gives
  everyone the same copy, so Open-Meteo gets at most one call per city in that time. Current
  conditions come from 15-minutely data, so Refresh returns the same copy until then. Requests
  at the same moment share one call. If Open-Meteo is down, a copy up to 3 hours old is shown and
  marked as out of date. Searches are kept for 24 hours. A restart empties the cache, and each
  server process would have its own.
- **Units.** The API is metric. The °F/°C switch converts in the browser and is remembered there.
  It starts on °F for US English browsers and °C for others.

## Layout

```
backend/src/cities/         search suggestions
backend/src/locations/      saved cities: routes, rules and SQLite storage
backend/src/open-meteo/     geocoding and forecast client
fake-open-meteo/            stand-in for Open-Meteo, for stress and error tests
frontend/src/useCities.ts   saved cities, their weather, and the actions on them
frontend/src/App.tsx        page shell, and the choice between the two layouts
frontend/src/groundwork/    design system: tokens, components, font (unmodified copy)
```

## Credits

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Icons from
[Heroicons](https://heroicons.com/) (MIT). Public Sans font (SIL Open Font License, in
`frontend/src/groundwork/fonts`).
