import os
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse

from .open_meteo import OpenMeteo, WeatherServiceError
from .schemas import AddLocation, Location, Place, Weather
from .store import AlreadySaved, LocationStore

DEFAULT_DB = Path(__file__).resolve().parent.parent / "weather.db"


def create_app(db_path: str | Path, http_client: httpx.Client) -> FastAPI:
    app = FastAPI(title="Weather")
    store = LocationStore(db_path)
    open_meteo = OpenMeteo(http_client)

    @app.exception_handler(WeatherServiceError)
    def weather_service_error(_: Request, exc: WeatherServiceError) -> JSONResponse:
        return JSONResponse(status_code=502, content={"detail": str(exc)})

    @app.get("/api/cities")
    def search_cities(q: str = Query(max_length=100)) -> list[Place]:
        """Cities matching a name, for the search suggestions."""
        q = q.strip()
        return open_meteo.search(q) if q else []

    @app.get("/api/locations")
    def list_locations() -> list[Location]:
        return store.list()

    @app.post("/api/locations", status_code=201)
    def add_location(body: AddLocation) -> Location:
        query = body.query.strip()
        if not query:
            raise HTTPException(400, "Enter a city name.")

        matches = open_meteo.search(query)
        if body.place_id is not None:
            matches = [m for m in matches if m.place_id == body.place_id]
        if not matches:
            raise HTTPException(404, f"No city matches “{query}”. Check the spelling.")

        place = matches[0]
        try:
            return store.add(place)
        except AlreadySaved:
            label = ", ".join(p for p in (place.name, place.region, place.country) if p)
            raise HTTPException(409, f"{label} is already on your list.")

    @app.delete("/api/locations/{location_id}", status_code=204)
    def remove_location(location_id: int) -> None:
        if not store.remove(location_id):
            raise HTTPException(404, "That city isn’t on your list.")

    @app.get("/api/locations/{location_id}/weather")
    def get_weather(location_id: int) -> Weather:
        location = store.get(location_id)
        if location is None:
            raise HTTPException(404, "That city isn’t on your list.")
        return open_meteo.forecast(location.latitude, location.longitude)

    return app


app = create_app(
    db_path=os.environ.get("WEATHER_DB", DEFAULT_DB),
    http_client=httpx.Client(timeout=10),
)
