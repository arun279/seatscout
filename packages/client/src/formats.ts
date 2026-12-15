import {
  type Catalogue,
  distinctFormats,
  type Format,
  type Source,
} from "@seatscout/core";
import type { openCatalogue } from "./catalogue.js";
import type { Cooldown } from "./cooldown.js";
import type { SearchTerms } from "./search.js";

export interface ListedFormats {
  readonly names: readonly Format[];
  readonly unavailable: readonly Format[];
  readonly status: "complete" | "partial" | "unreachable";
  readonly refusedUntil: number | null;
}

const collect = (
  names: Set<string>,
  checkable: Set<string>,
  { bookable, unbookable, unidentified }: Catalogue,
) => {
  for (const { presentation } of bookable)
    for (const format of presentation.formats) {
      names.add(format);
      checkable.add(format.toLowerCase());
    }
  for (const { presentation } of unidentified)
    for (const format of presentation.formats) names.add(format);
  for (const { showtime } of unbookable)
    for (const format of showtime.presentation.formats) names.add(format);
};

const statusOf = (read: number, total: number) =>
  read === total ? "complete" : read ? "partial" : "unreachable";

export const openFormats =
  (
    resolve: ReturnType<typeof openCatalogue>,
    source: Source,
    cooldown: Cooldown,
  ) =>
  async (
    { movie, area, dates }: Pick<SearchTerms, "movie" | "area" | "dates">,
    signal?: { readonly aborted: boolean },
  ): Promise<ListedFormats> => {
    const names = new Set<Format>();
    const checkable = new Set<string>();
    let read = 0;
    let refusedUntil: number | null = null;
    for (const date of dates) {
      if (signal?.aborted) break;
      const reading = await resolve({ movie, date, area }, source);
      if (reading.ok) {
        read++;
        collect(names, checkable, reading.payload);
      } else if (reading.reason === "refused") {
        refusedUntil = cooldown.until();
        break;
      }
    }
    const listed = distinctFormats([...names].sort());
    return {
      names: listed,
      unavailable: listed.filter((name) => !checkable.has(name.toLowerCase())),
      refusedUntil,
      status: statusOf(read, dates.length),
    };
  };
