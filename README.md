# Weather

Save a list of cities and see the current weather and a 5-day forecast for each one.
FastAPI backend, React + Vite frontend, data from [Open-Meteo](https://open-meteo.com/).
No API key needed.

## Run it

You need Python 3.10+ and Node 20.19+ or 22.12+. Use two terminals.

**Backend**, on http://127.0.0.1:8000 (interactive API docs at `/docs`):

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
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
pip install -r requirements-dev.txt
pytest
```

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/cities?q=chi` | Cities matching a name, for the search suggestions |
| `GET /api/locations` | Saved cities |
| `POST /api/locations` | Save a city: `{"query": "Chicago"}`, plus an optional `place_id` to pick a specific match |
| `DELETE /api/locations/{id}` | Remove a city |
| `GET /api/locations/{id}/weather` | Current weather and forecast for a saved city |

Errors come back as `{"detail": "..."}`: 404 for no match, 409 for a city already saved, and
502 when Open-Meteo is down or sends something unusable.

## How it works

- **Storage.** Saved cities live in SQLite at `backend/weather.db`, so they survive a restart.
  Set `WEATHER_DB` to use another path. Coordinates are stored when a city is added, so
  refreshing doesn't geocode again.
- **Ambiguous names.** There are many Springfields. Suggestions show the region and country, and
  submitting plain text takes Open-Meteo's top match. The browser sends a place id, not
  coordinates, and the backend looks the place up itself.
- **One weather request per city.** A failure affects one card and not the page. If a refresh
  fails, the card keeps its last data and says it is out of date. The trade-off is more
  requests than Open-Meteo's multi-location call would need.
- **No caching.** Refresh always asks Open-Meteo for new data.
- **Units.** The API is metric. The °C/°F switch converts in the browser and is remembered there.

## Layout

```
backend/app/main.py         routes
backend/app/open_meteo.py   geocoding and forecast client
backend/app/store.py        SQLite storage
frontend/src/App.tsx        state and page
frontend/src/groundwork/    design system: tokens, components, font (unmodified copy)
```

## Credits

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Icons from
[Heroicons](https://heroicons.com/) (MIT). Public Sans font (SIL Open Font License, in
`frontend/src/groundwork/fonts`).
