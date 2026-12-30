"""Client for the two Open-Meteo endpoints the app uses."""

import logging

import httpx

from .schemas import CurrentWeather, DailyForecast, Place, Weather

logger = logging.getLogger(__name__)

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
MAX_MATCHES = 5
FORECAST_DAYS = 5

# WMO weather interpretation codes, as documented by Open-Meteo.
DESCRIPTIONS = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Freezing fog",
    51: "Light drizzle",
    53: "Drizzle",
    55: "Heavy drizzle",
    56: "Light freezing drizzle",
    57: "Freezing drizzle",
    61: "Light rain",
    63: "Rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Freezing rain",
    71: "Light snow",
    73: "Snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Light showers",
    81: "Showers",
    82: "Violent showers",
    85: "Light snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with hail",
    97: "Heavy thunderstorm",
    99: "Thunderstorm with heavy hail",
}


class WeatherServiceError(Exception):
    """Open-Meteo was unreachable or returned something we can't use."""


class OpenMeteo:
    def __init__(self, client: httpx.Client):
        self._client = client

    def search(self, query: str) -> list[Place]:
        data = self._get(GEOCODING_URL, {"name": query, "count": MAX_MATCHES})
        try:
            # "results" is left out entirely when nothing matches.
            return [
                Place(
                    place_id=match["id"],
                    name=match["name"],
                    region=match.get("admin1"),
                    country=match.get("country"),
                    latitude=match["latitude"],
                    longitude=match["longitude"],
                )
                for match in data.get("results", [])
            ]
        except (AttributeError, KeyError, TypeError, ValueError) as exc:
            raise _unexpected("geocoding") from exc

    def forecast(self, latitude: float, longitude: float) -> Weather:
        data = self._get(
            FORECAST_URL,
            {
                "latitude": latitude,
                "longitude": longitude,
                "current": "temperature_2m,apparent_temperature,relative_humidity_2m,"
                "wind_speed_10m,weather_code,is_day",
                "daily": "weather_code,temperature_2m_max,temperature_2m_min,"
                "precipitation_probability_max",
                "timezone": "auto",
                "forecast_days": FORECAST_DAYS,
            },
        )
        try:
            current, daily = data["current"], data["daily"]
            return Weather(
                current=CurrentWeather(
                    time=current["time"],
                    temperature=current["temperature_2m"],
                    feels_like=current["apparent_temperature"],
                    humidity=current["relative_humidity_2m"],
                    wind_speed=current["wind_speed_10m"],
                    weather_code=current["weather_code"],
                    description=describe(current["weather_code"]),
                    is_day=current["is_day"],
                ),
                daily=[
                    DailyForecast(
                        date=date,
                        weather_code=code,
                        description=describe(code),
                        high=high,
                        low=low,
                        precipitation_chance=chance,
                    )
                    for date, code, high, low, chance in zip(
                        daily["time"],
                        daily["weather_code"],
                        daily["temperature_2m_max"],
                        daily["temperature_2m_min"],
                        daily["precipitation_probability_max"],
                        strict=True,
                    )
                ],
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise _unexpected("forecast") from exc

    def _get(self, url: str, params: dict) -> dict:
        try:
            response = self._client.get(url, params=params)
            response.raise_for_status()
            return response.json()
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Open-Meteo request failed: %s", exc)
            raise WeatherServiceError(
                "The weather service isn’t responding. Try again in a minute."
            ) from exc


def describe(code: int | None) -> str:
    return DESCRIPTIONS.get(code, "Unknown conditions")


def _unexpected(kind: str) -> WeatherServiceError:
    logger.warning("Open-Meteo %s response had an unexpected shape", kind)
    return WeatherServiceError("The weather service sent something unreadable. Try again in a minute.")
