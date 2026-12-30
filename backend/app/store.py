"""Saved locations, kept in SQLite."""

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from .schemas import Location, Place

SCHEMA = """
CREATE TABLE IF NOT EXISTS locations (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    place_id  INTEGER NOT NULL UNIQUE,
    name      TEXT NOT NULL,
    region    TEXT,
    country   TEXT,
    latitude  REAL NOT NULL,
    longitude REAL NOT NULL
)
"""


class AlreadySaved(Exception):
    pass


class LocationStore:
    def __init__(self, path: str | Path):
        self._path = path
        with self._connect() as db:
            db.execute(SCHEMA)

    def list(self) -> list[Location]:
        with self._connect() as db:
            rows = db.execute("SELECT * FROM locations ORDER BY id").fetchall()
        return [Location(**row) for row in rows]

    def get(self, location_id: int) -> Location | None:
        with self._connect() as db:
            row = db.execute(
                "SELECT * FROM locations WHERE id = ?", (location_id,)
            ).fetchone()
        return Location(**row) if row else None

    def add(self, place: Place) -> Location:
        try:
            with self._connect() as db:
                cursor = db.execute(
                    "INSERT INTO locations"
                    " (place_id, name, region, country, latitude, longitude)"
                    " VALUES (:place_id, :name, :region, :country, :latitude, :longitude)",
                    place.model_dump(),
                )
        except sqlite3.IntegrityError as exc:
            raise AlreadySaved from exc
        return Location(id=cursor.lastrowid, **place.model_dump())

    def remove(self, location_id: int) -> bool:
        with self._connect() as db:
            cursor = db.execute("DELETE FROM locations WHERE id = ?", (location_id,))
        return cursor.rowcount > 0

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        # One short-lived connection per call: FastAPI runs sync endpoints in a
        # thread pool and SQLite connections can't be shared across threads.
        db = sqlite3.connect(self._path)
        db.row_factory = lambda cursor, row: {
            column[0]: value for column, value in zip(cursor.description, row)
        }
        try:
            with db:  # commit on success, roll back on error
                yield db
        finally:
            db.close()
