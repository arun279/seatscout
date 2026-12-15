import {
  openSource,
  type Source,
  type SourceDependencies,
} from "@seatscout/core";
import { openCooldown } from "./cooldown.js";
import { openCatalogue } from "./catalogue.js";
import { openFormats } from "./formats.js";
import { SOURCE_LIMITS, type SourceLimits } from "./limits.js";
import { openProfile } from "./profile.js";
import { openProgramme } from "./programme.js";
import { openRecentSearches } from "./recent.js";
import { openSearch, type SearchDependencies } from "./search.js";
import { inMemoryStore, type KeyValueStore } from "./store.js";
import { openVerification } from "./verify.js";

export interface SeatScoutDependencies
  extends Omit<SourceDependencies, "policy"> {
  readonly store?: KeyValueStore;
  readonly limits?: SourceLimits;
}

export interface SeatScout {
  readonly programme: ReturnType<typeof openProgramme>;
  readonly formats: ReturnType<typeof openFormats>;
  readonly search: ReturnType<typeof openSearch>;
  readonly verify: ReturnType<typeof openVerification>;
  readonly profile: ReturnType<typeof openProfile>;
  readonly recent: ReturnType<typeof openRecentSearches>;
}

const openListings = (deps: SearchDependencies, discovery: Source) => {
  const resolve = openCatalogue(deps);
  return {
    formats: openFormats(resolve, discovery, deps.cooldown),
    search: openSearch(deps, resolve),
  };
};

export const createSeatScout = (deps: SeatScoutDependencies): SeatScout => {
  const store = deps.store ?? inMemoryStore();
  const limits = deps.limits ?? SOURCE_LIMITS;
  const cooldown = openCooldown({
    store,
    now: deps.now,
    lastsMs: limits.refusalCooldownMs,
  });
  const opened = () =>
    cooldown.guarded(openSource({ ...deps, policy: limits }));
  const catalogue = { source: opened(), store, now: deps.now, limits };
  return {
    programme: openProgramme({ ...catalogue, source: opened() }),
    ...openListings({ ...catalogue, cooldown }, opened()),
    verify: openVerification(catalogue),
    profile: openProfile(store),
    recent: openRecentSearches(store),
  };
};
