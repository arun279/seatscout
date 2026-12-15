import {
  narrowingOf,
  type SearchTerms,
  type SeatProfile,
} from "@seatscout/client";
import type { Terms } from "./terms.js";
import { daysIn } from "./when.js";

export const askedFrom = (
  terms: Terms,
  profile: SeatProfile,
  today: string,
): SearchTerms | null =>
  terms.movie === undefined || terms.area === undefined
    ? null
    : {
        movie: terms.movie,
        dates: daysIn(terms, today),
        area: terms.area,
        partySize: terms.partySize,
        accessibleSeating: terms.accessibleSeating === true,
        profile,
        ...narrowingOf(terms),
      };

export const keyOf = (asked: SearchTerms): string => JSON.stringify(asked);
