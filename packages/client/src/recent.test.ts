import { REFERENCE } from "@seatscout/core";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { openRecentSearches } from "./recent.js";
import type { SearchTerms } from "./search.js";
import { inMemoryStore, type RecentSearch } from "./store.js";

const KEY = "seatscout.recent.v2";
const ONE_DATE_KEY = "seatscout.recent.v1";

const TONIGHT: RecentSearch = {
  movie: "245569",
  dates: ["2026-08-28"],
  area: "75006",
  partySize: 2,
};

const searches: fc.Arbitrary<RecentSearch> = fc.record({
  movie: fc.constantFrom("245569", "243819", "246329"),
  dates: fc.constantFrom<RecentSearch["dates"]>(
    ["2026-08-28"],
    ["2026-08-28", "2026-08-29"],
    ["2026-08-28..2026-08-30"],
    ["any"],
  ),
  area: fc.constantFrom("75006", "75234"),
  partySize: fc.integer({ min: 1, max: 3 }),
});

const holding = (held: Readonly<Record<string, unknown>>) => {
  const store = inMemoryStore();
  return openRecentSearches({
    read: (key) => Promise.resolve(held[key]),
    write: store.write,
  });
};

const lastDistinct = (asked: readonly RecentSearch[], kept: number) =>
  asked
    .toReversed()
    .filter(
      (search, at, all) =>
        all.findIndex(
          (other) => JSON.stringify(other) === JSON.stringify(search),
        ) === at,
    )
    .slice(0, kept);

describe("the searches a device remembers", () => {
  it("remembers none on a device that has run none", async () => {
    expect(await openRecentSearches(inMemoryStore()).remembered()).toEqual([]);
  });

  it("offers the newest first, never the same search twice, and at most five, for any sequence of searches", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(searches, { minLength: 0, maxLength: 12 }),
        async (asked) => {
          const recent = openRecentSearches(inMemoryStore());
          for (const search of asked) await recent.remember(search);

          expect(await recent.remembered()).toEqual(lastDistinct(asked, 5));
        },
      ),
      { numRuns: 200 },
    );
  });

  it("hands back the history as it now stands when a search is remembered", async () => {
    const recent = openRecentSearches(inMemoryStore());
    await recent.remember(TONIGHT);

    expect(await recent.remember({ ...TONIGHT, partySize: 3 })).toEqual([
      { ...TONIGHT, partySize: 3 },
      TONIGHT,
    ]);
  });

  it("keeps both of two searches remembered at the same time, in the order they were asked", async () => {
    const store = inMemoryStore();
    const recent = openRecentSearches(store);
    const larger = { ...TONIGHT, partySize: 3 };

    expect(
      await Promise.all([recent.remember(TONIGHT), recent.remember(larger)]),
    ).toEqual([[TONIGHT], [larger, TONIGHT]]);
    expect(await store.read(KEY)).toEqual([larger, TONIGHT]);
  });

  it("tells whoever is listening once a search it remembers has been written, and stops when they leave", async () => {
    const store = inMemoryStore();
    const recent = openRecentSearches(store);
    const heard: unknown[] = [];
    const leave = recent.subscribe(() => {
      void store.read(KEY).then((held) => heard.push(held));
    });

    await recent.remember(TONIGHT);
    leave();
    await recent.remember({ ...TONIGHT, partySize: 3 });
    await store.read(KEY);

    expect(heard).toEqual([[TONIGHT]]);
  });

  it("keeps the history under a key that names the shape it stores", async () => {
    const store = inMemoryStore();
    await openRecentSearches(store).remember(TONIGHT);

    expect(await store.read(KEY)).toEqual([TONIGHT]);
  });

  it("keeps seating and filter choices distinct and leaves the profile out of history", async () => {
    const store = inMemoryStore();
    const asked: RecentSearch & SearchTerms = {
      ...TONIGHT,
      dates: ["2026-08-28"],
      accessibleSeating: true,
      profile: { ...REFERENCE, targetDepth: 0.4 },
      theaters: [],
      formats: ["Infinity Vision"],
      from: "16:00",
    };
    const recent = openRecentSearches(store);
    await recent.remember(TONIGHT);
    await recent.remember(asked);
    expect(await recent.remembered()).toStrictEqual([
      {
        ...TONIGHT,
        accessibleSeating: true,
        formats: ["Infinity Vision"],
        from: "16:00",
      },
      TONIGHT,
    ]);
  });

  it("keeps the title a film was picked by beside it, in place of the same search kept without one", async () => {
    const store = inMemoryStore();
    const recent = openRecentSearches(store);
    const titled = { ...TONIGHT, title: "The Dog Stars (2026)" };
    await recent.remember(TONIGHT);

    expect(await recent.remember(titled)).toEqual([titled]);
    expect(await store.read(KEY)).toEqual([titled]);
  });

  it("reads back a search kept with its title, title and all", async () => {
    const titled = { ...TONIGHT, title: "The Dog Stars (2026)" };

    expect(await holding({ [KEY]: [titled] }).remembered()).toEqual([titled]);
  });

  it("forgets what the device holds when it was not written by this build, and starts again over it", async () => {
    const held: unknown[] = [
      "245569",
      { ...TONIGHT },
      [TONIGHT, { ...TONIGHT, partySize: "2" }],
      [{ ...TONIGHT, movie: 245569 }],
      [{ ...TONIGHT, dates: "2026-08-28" }],
      [{ ...TONIGHT, dates: [] }],
      [{ ...TONIGHT, dates: [20260828] }],
      [{ ...TONIGHT, dates: ["2026-08-28", 20260829] }],
      [{ ...TONIGHT, area: 75006 }],
      [{ ...TONIGHT, title: 245569 }],
      [null],
    ];
    const read: unknown[] = [];
    for (const value of held) {
      const recent = holding({ [KEY]: value, [ONE_DATE_KEY]: [TONIGHT] });
      read.push([await recent.remembered(), await recent.remember(TONIGHT)]);
    }

    expect(read).toEqual(held.map(() => [[], [TONIGHT]]));
  });

  it("carries a history kept one date to a search, each search on its own date", async () => {
    const recent = holding({
      [ONE_DATE_KEY]: [
        { movie: "245569", date: "2026-08-28", area: "75006", partySize: 2 },
        { movie: "243819", date: "2026-08-29", area: "75234", partySize: 1 },
      ],
    });

    expect(await recent.remembered()).toEqual([
      TONIGHT,
      {
        movie: "243819",
        dates: ["2026-08-29"],
        area: "75234",
        partySize: 1,
      },
    ]);
  });

  it("forgets a history kept one date to a search that this build cannot read", async () => {
    const earlier: unknown[] = [
      "245569",
      [{ movie: "245569", date: 20260828, area: "75006", partySize: 2 }],
      [{ movie: "245569", area: "75006", partySize: 2 }],
      [null],
    ];
    const read: unknown[] = [];
    for (const value of earlier)
      read.push(await holding({ [ONE_DATE_KEY]: value }).remembered());

    expect(read).toEqual(earlier.map(() => []));
  });
});
