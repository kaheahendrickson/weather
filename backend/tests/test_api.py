"""API tests. Open-Meteo is replaced by a fake transport, so no network is used."""

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app

CHICAGO = {
    "id": 4887398,
    "name": "Chicago",
    "admin1": "Illinois",
    "country": "United States",
    "latitude": 41.85,
    "longitude": -87.65,
}
SPRINGFIELDS = [
    {"id": 1, "name": "Springfield", "admin1": "Missouri", "latitude": 37.2, "longitude": -93.3},
    {"id": 2, "name": "Springfield", "admin1": "Illinois", "latitude": 39.8, "longitude": -89.6},
]
FORECAST = {
    "current": {
        "time": "2026-01-05T09:15",
        "temperature_2m": -3.4,
        "apparent_temperature": -9.1,
        "relative_humidity_2m": 71,
        "wind_speed_10m": 22.3,
        "weather_code": 73,
        "is_day": 1,
    },
    "daily": {
        "time": ["2026-01-05", "2026-01-06"],
        "weather_code": [73, 3],
        "temperature_2m_max": [-1.0, 2.5],
        "temperature_2m_min": [-8.0, -4.0],
        "precipitation_probability_max": [90, None],
    },
}


class FakeOpenMeteo:
    def __init__(self):
        self.places = {"Chicago": [CHICAGO], "Springfield": SPRINGFIELDS}
        self.forecast = httpx.Response(200, json=FORECAST)
        self.requests = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.host == "geocoding-api.open-meteo.com":
            results = self.places.get(request.url.params["name"])
            return httpx.Response(200, json={"results": results} if results else {})
        if isinstance(self.forecast, Exception):
            raise self.forecast
        return self.forecast


@pytest.fixture
def upstream():
    return FakeOpenMeteo()


@pytest.fixture
def db_path(tmp_path):
    return tmp_path / "test.db"


@pytest.fixture
def api(upstream, db_path):
    client = httpx.Client(transport=httpx.MockTransport(upstream))
    return TestClient(create_app(db_path, client))


def add(api, query, **extra):
    return api.post("/api/locations", json={"query": query, **extra})


def test_add_list_and_remove(api):
    created = add(api, " Chicago ")
    assert created.status_code == 201
    assert created.json()["region"] == "Illinois"
    assert api.get("/api/locations").json() == [created.json()]

    url = f"/api/locations/{created.json()['id']}"
    assert api.delete(url).status_code == 204
    assert api.get("/api/locations").json() == []
    assert api.delete(url).status_code == 404


def test_locations_survive_a_restart(api, db_path):
    add(api, "Chicago")
    restarted = TestClient(create_app(db_path, httpx.Client()))
    assert [c["name"] for c in restarted.get("/api/locations").json()] == ["Chicago"]


def test_ambiguous_name_uses_top_match_unless_one_is_picked(api):
    assert add(api, "Springfield").json()["region"] == "Missouri"
    assert add(api, "Springfield", place_id=2).json()["region"] == "Illinois"


def test_adding_the_same_city_twice_is_rejected(api):
    add(api, "Chicago")
    again = add(api, "Chicago")
    assert again.status_code == 409
    assert "already on your list" in again.json()["detail"]
    assert len(api.get("/api/locations").json()) == 1


def test_unknown_and_blank_names(api, upstream):
    assert add(api, "Nowhereville").status_code == 404
    assert add(api, "Chicago", place_id=999).status_code == 404
    upstream.requests.clear()
    assert add(api, "   ").status_code == 400
    assert api.get("/api/cities", params={"q": " "}).json() == []
    assert upstream.requests == []


def test_weather_is_reshaped_for_the_frontend(api, upstream):
    location_id = add(api, "Chicago").json()["id"]
    weather = api.get(f"/api/locations/{location_id}/weather").json()

    assert weather["current"]["temperature"] == -3.4
    assert weather["current"]["description"] == "Snow"
    assert weather["current"]["is_day"] is True
    assert weather["daily"][1] == {
        "date": "2026-01-06",
        "weather_code": 3,
        "description": "Overcast",
        "high": 2.5,
        "low": -4.0,
        "precipitation_chance": None,
    }
    sent = upstream.requests[-1].url.params
    assert (sent["latitude"], sent["longitude"]) == ("41.85", "-87.65")


@pytest.mark.parametrize(
    "failure",
    [
        httpx.ConnectTimeout("timed out"),
        httpx.Response(500),
        httpx.Response(200, text="not json"),
        httpx.Response(200, json={"current": {}}),
        httpx.Response(200, json=[]),
    ],
)
def test_upstream_failures_become_a_502(api, upstream, failure):
    location_id = add(api, "Chicago").json()["id"]
    upstream.forecast = failure
    response = api.get(f"/api/locations/{location_id}/weather")
    assert response.status_code == 502
    assert "weather service" in response.json()["detail"]


def test_weather_for_an_unsaved_city(api):
    assert api.get("/api/locations/123/weather").status_code == 404
