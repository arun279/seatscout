import {
  EVERY_AMENITY,
  EVERY_CHAIN,
  type ShowtimeTerms,
} from "@seatscout/core";
import { isRecord, type KeyValueStore, type RecentSearch } from "./store.js";

const KEY = "seatscout.recent.v2";
const ONE_DATE_KEY = "seatscout.recent.v1";
const KEPT = 5;

const areStrings = (value: unknown): value is readonly string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((item) => typeof item === "string");

const validList = (value: unknown, allowed?: readonly string[]) =>
  value === undefined ||
  (areStrings(value) &&
    value.every((name) => name.trim() && (!allowed || allowed.includes(name))));

const validFilters = (value: Readonly<Record<string, unknown>>) =>
  validList(value["formats"]) &&
  validList(value["theaters"]) &&
  validList(value["chains"], EVERY_CHAIN) &&
  validList(value["amenities"], EVERY_AMENITY) &&
  [value["from"], value["until"]].every(
    (time) => time === undefined || typeof time === "string",
  ) &&
  (value["accessibleSeating"] === undefined ||
    typeof value["accessibleSeating"] === "boolean");

const isSearch = (value: unknown): value is RecentSearch =>
  isRecord(value) &&
  typeof value["movie"] === "string" &&
  ["undefined", "string"].includes(typeof value["title"]) &&
  areStrings(value["dates"]) &&
  validFilters(value) &&
  typeof value["area"] === "string" &&
  typeof value["partySize"] === "number";

const isHistory = (value: unknown): value is readonly RecentSearch[] =>
  Array.isArray(value) && value.every(isSearch);

const onItsDate = (search: unknown): unknown =>
  isRecord(search)
    ? {
        movie: search["movie"],
        dates: [search["date"]],
        area: search["area"],
        partySize: search["partySize"],
      }
    : null;

const selected = <Name extends string>(
  names: readonly Name[] | undefined,
): names is readonly Name[] => Boolean(names?.length);

export const narrowingOf = ({
  formats,
  chains,
  theaters,
  amenities,
  from,
  until,
}: ShowtimeTerms): ShowtimeTerms => ({
  ...(selected(formats) && { formats }),
  ...(selected(chains) && { chains }),
  ...(selected(theaters) && { theaters }),
  ...(selected(amenities) && { amenities }),
  ...(from && { from }),
  ...(until && { until }),
});

export const recentKey = (search: RecentSearch): string =>
  JSON.stringify([
    search.movie,
    search.dates,
    search.area,
    search.partySize,
    search.accessibleSeating === true,
    narrowingOf(search),
  ]);

export const openRecentSearches = (
  store: KeyValueStore,
): {
  readonly remembered: () => Promise<readonly RecentSearch[]>;
  readonly remember: (search: RecentSearch) => Promise<RecentSearch[]>;
  readonly subscribe: (onChange: () => void) => () => void;
} => {
  const listeners = new Set<() => void>();
  const remembered = async (): Promise<readonly RecentSearch[]> => {
    const held = await store.read(KEY);
    if (held !== undefined) return isHistory(held) ? held : [];
    const earlier = await store.read(ONE_DATE_KEY);
    const migrated = Array.isArray(earlier) ? earlier.map(onItsDate) : earlier;
    return isHistory(migrated) ? migrated : [];
  };
  const keep = async (search: RecentSearch) => {
    const asked: RecentSearch = {
      movie: search.movie,
      ...(search.title !== undefined && { title: search.title }),
      dates: search.dates,
      area: search.area,
      partySize: search.partySize,
      ...(search.accessibleSeating && { accessibleSeating: true }),
      ...narrowingOf(search),
    };
    const key = recentKey(asked);
    const history = [
      asked,
      ...(await remembered()).filter((earlier) => recentKey(earlier) !== key),
    ].slice(0, KEPT);
    await store.write(KEY, history);
    for (const listener of listeners) listener();
    return history;
  };
  let last: Promise<unknown> = Promise.resolve();
  return {
    remembered,
    remember: (search: RecentSearch) => {
      const keeping = last.then(() => keep(search));
      last = keeping;
      return keeping;
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
};
