from pydantic import BaseModel, Field


class Place(BaseModel):
    """A geocoding match. `place_id` is Open-Meteo's own id for the place."""

    place_id: int
    name: str
    region: str | None = None
    country: str | None = None
    latitude: float
    longitude: float


class Location(Place):
    """A place the user has saved."""

    id: int


class AddLocation(BaseModel):
    query: str = Field(max_length=100)
    # Set when the user picked a specific match; otherwise the top match is used.
    place_id: int | None = None


class CurrentWeather(BaseModel):
    time: str
    temperature: float | None
    feels_like: float | None
    humidity: float | None
    wind_speed: float | None
    weather_code: int | None
    description: str
    is_day: bool


class DailyForecast(BaseModel):
    date: str
    weather_code: int | None
    description: str
    high: float | None
    low: float | None
    precipitation_chance: float | None


class Weather(BaseModel):
    """Metric units. Times are local to the city."""

    current: CurrentWeather
    daily: list[DailyForecast]
