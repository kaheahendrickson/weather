import { Place } from '../open-meteo/place.js';
import { LocationsService } from './locations.service.js';

const USAGE = `Change the featured cities, which everyone sees.

  npm run featured -- list
  npm run featured -- add <city> [place id]
  npm run featured -- remove <city or number>

Put names with spaces in quotes. "add" takes the best match and lists the others with their
place ids. "remove" takes a name or a number from "list".`;

const label = (place: Place) =>
  [place.name, place.region, place.country].filter(Boolean).join(', ');

/** Runs one command and returns what to print. Throws a message when it can't be done. */
export async function featuredCommand(
  locations: LocationsService,
  [command, target = '', extra]: string[],
): Promise<string> {
  const text = target.trim();
  if (command === 'list') {
    const saved = locations.list();
    return saved.map((city) => `${city.id}  ${label(city)}`).join('\n') || 'No featured cities.';
  }

  if (command === 'add' && text) {
    const placeId = extra === undefined ? undefined : Number(extra);
    if (placeId !== undefined && !Number.isInteger(placeId)) {
      throw new Error(`${extra} isn’t a place id. Put names with spaces in quotes.`);
    }
    const { added, others } = await locations.add(text, placeId);
    const lines = others.map((place) => `  ${place.placeId}  ${label(place)}`);
    return [
      `Added ${label(added)}.`,
      ...(lines.length ? ['Other matches, by place id:', ...lines] : []),
    ].join('\n');
  }

  if (command === 'remove' && text) {
    const found = locations
      .list()
      .filter((city) => String(city.id) === text || city.name.toLowerCase() === text.toLowerCase());
    const [city] = found;
    if (!city) throw new Error(`${text} isn’t a featured city.`);
    if (found.length > 1) {
      const lines = found.map((match) => `  ${match.id}  ${label(match)}`);
      throw new Error(['Several cities match. Use a number:', ...lines].join('\n'));
    }
    locations.remove(city.id);
    return `Removed ${label(city)}.`;
  }

  throw new Error(USAGE);
}
