import {
  type Catalogue,
  narrowed,
  type Reading,
  type ShowtimeTerms,
  type Source,
} from "@seatscout/core";
import { type CachedCatalogue, isRecord, type KeyValueStore } from "./store.js";

const CACHE_FOR_MS = 2 * 60 * 60 * 1000;
const ENTRY_SHAPE = 2;

export interface ListingTerms {
  readonly movie: string;
  readonly date: string;
  readonly area: string;
}

export interface CatalogueTerms extends ListingTerms, ShowtimeTerms {}

export interface CatalogueDependencies {
  readonly source: Source;
  readonly store: KeyValueStore;
  readonly now: () => number;
  readonly cacheForMs?: number | undefined;
}

const isCached = (value: unknown): value is CachedCatalogue =>
  isRecord(value) &&
  typeof value["fetchedAt"] === "number" &&
  isRecord(value["catalogue"]) &&
  Array.isArray(value["catalogue"]["bookable"]) &&
  Array.isArray(value["catalogue"]["unbookable"]) &&
  Array.isArray(value["catalogue"]["unidentified"]);

const keyOf = (terms: ListingTerms) =>
  `seatscout.catalogue.v${ENTRY_SHAPE}.${JSON.stringify([terms.movie, terms.date, terms.area])}`;

export const openCatalogue = (deps: CatalogueDependencies) => {
  const cacheFor = deps.cacheForMs ?? CACHE_FOR_MS;
  const pending = new Map<string, Promise<Reading<Catalogue>>>();
  const load = async (
    terms: ListingTerms,
    source: Source,
  ): Promise<Reading<Catalogue>> => {
    const key = keyOf(terms);
    const held = await deps.store.read(key);
    if (isCached(held) && deps.now() - held.fetchedAt < cacheFor)
      return {
        ok: true,
        payload: held.catalogue,
        fetchedAt: held.fetchedAt,
        attempts: 0,
      };
    const reading = await source.showtimesFor(
      terms.movie,
      terms.date,
      terms.area,
    );
    if (!reading.ok) return reading;
    await deps.store.write(key, {
      fetchedAt: reading.fetchedAt,
      catalogue: reading.payload,
    });
    return reading;
  };

  return async (
    terms: CatalogueTerms,
    source: Source = deps.source,
  ): Promise<Reading<Catalogue>> => {
    const key = keyOf(terms);
    const request =
      pending.get(key) ??
      load(terms, source).finally(() => pending.delete(key));
    pending.set(key, request);
    const reading = await request;
    return reading.ok
      ? { ...reading, payload: narrowed(reading.payload, terms) }
      : reading;
  };
};
