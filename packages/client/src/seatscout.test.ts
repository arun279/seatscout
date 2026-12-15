import { REFERENCE } from "@seatscout/core";
import { fakeUpstream } from "@seatscout/core/testing";
import { describe, expect, it } from "vitest";
import type { SearchTerms } from "./search.js";
import { SOURCE_LIMITS } from "./limits.js";
import { createSeatScout, type SeatScoutDependencies } from "./seatscout.js";
import { inMemoryStore, type RecentSearch } from "./store.js";

const AT = 1000;
const LISTING = "/napi/theaterShowtimeGroupings/245893/2026-09-20";

const ON_THE_DATE: [string] = ["2026-09-20"];

const TONIGHT: SearchTerms & RecentSearch = {
  movie: "245893",
  dates: ON_THE_DATE,
  area: "75006",
  partySize: 2,
  accessibleSeating: false,
};

const composed = (
  overrides: Partial<SeatScoutDependencies> = {},
  sequences: Readonly<Record<string, readonly number[]>> = {},
) => {
  const upstream = fakeUpstream({
    seed: 4,
    standInAuditoriums: true,
    standInTheaters: true,
    sequences,
  });
  const seatscout = createSeatScout({
    fetch: upstream,
    now: () => AT,
    wait: () => Promise.resolve(),
    random: () => 0.5,
    ...overrides,
  });
  return {
    seatscout,
    listingsRead: () =>
      upstream.requests.filter((request) => request.path.startsWith(LISTING))
        .length,
    asked: () => upstream.requests.length,
  };
};

describe("a SeatScout", () => {
  it("searches through the Source it is given and settles with ranked Seat Groups", async () => {
    const { seatscout } = composed();

    const settled = await seatscout.search(TONIGHT).done;

    expect(settled.phase).toBe("settled");
    expect(settled.coverage.candidates).toBe(506);
    expect(settled.results.length).toBeGreaterThan(0);
    expect(settled.results.map((result) => result.score)).toEqual(
      settled.results.map((result) => result.score).toSorted((a, b) => b - a),
    );
  });

  it("holds the listing on the device it was given, so a second search reads the Source once", async () => {
    const { seatscout, listingsRead } = composed();

    await seatscout.search(TONIGHT).done;
    await seatscout.search(TONIGHT).done;

    expect(listingsRead()).toBe(1);
  });

  it("names what is playing near an area on a date through the same transport, titled", async () => {
    const { seatscout } = composed();

    const reading = await seatscout.programme("75006", "2026-09-20");
    if (!reading.ok)
      throw new Error(`the programme answered ${reading.reason}`);

    expect(reading.payload.theaters).toHaveLength(25);
    expect(reading.payload.movies).toContainEqual({
      id: "245893",
      title: "Resident Evil (2026)",
    });
  });

  it("keeps a programme whose every schedule fails from blocking advance tickets or seat searches", async () => {
    const nearby = await composed().seatscout.programme("75006", "2026-09-20");
    if (!nearby.ok) throw new Error("the corpus lost its area");
    const { seatscout } = composed({
      fetch: fakeUpstream({
        seed: 4,
        standInAuditoriums: true,
        standInTheaters: true,
        routes: { "/napi/mweb/comingSoon": { status: 200, body: "[]" } },
        sequences: Object.fromEntries(
          nearby.payload.theaters.map((theater) => [
            `/napi/theaterMovieShowtimes/${theater.id}`,
            [500, 500, 500],
          ]),
        ),
      }),
    });

    const programme = await seatscout.programme("75006", "2026-09-20");
    expect((await seatscout.upcoming()).ok).toBe(true);
    const settled = await seatscout.search(TONIGHT).done;

    expect(programme.ok && programme.payload.unreached).toHaveLength(25);
    expect(settled.phase).toBe("settled");
    expect(settled.coverage.checked).toBe(48);
  });

  it("re-verifies a result it found through the same Source", async () => {
    const { seatscout } = composed();
    const settled = await seatscout.search(TONIGHT).done;
    const [best] = settled.results;
    if (best === undefined) throw new Error("the search found nothing");

    const verified = await seatscout.verify(best);

    expect(verified.ok).toBe(true);
  });

  it("remembers the Profile and the searches on the store it is given, so a root opened later over the same store finds them", async () => {
    const store = inMemoryStore();
    const closer = { ...REFERENCE, targetDepth: 0.4 };
    const first = composed({ store }).seatscout;
    await first.profile.remember(closer);
    await first.recent.remember({ ...TONIGHT, partySize: 3 });
    await first.recent.remember(TONIGHT);

    const relaunched = composed({ store }).seatscout;

    expect(await relaunched.profile.remembered()).toEqual(closer);
    expect(await relaunched.recent.remembered()).toEqual([
      { movie: "245893", dates: ON_THE_DATE, area: "75006", partySize: 2 },
      { movie: "245893", dates: ON_THE_DATE, area: "75006", partySize: 3 },
    ]);
  });

  it("remembers nothing across roots that were given no store", async () => {
    await composed().seatscout.profile.remember({
      ...REFERENCE,
      targetDepth: 0.4,
    });

    expect(await composed().seatscout.profile.remembered()).toEqual(REFERENCE);
  });
});

describe("a SeatScout the Source has refused", () => {
  it("records when the cooldown ends, so a root opened later over the same store asks the Source nothing until then", async () => {
    const store = inMemoryStore();
    const clock = { at: AT };
    const now = () => clock.at;
    const refused = await composed(
      { store, now },
      { [LISTING]: [403] },
    ).seatscout.search(TONIGHT).done;
    const relaunched = composed({ store, now });
    clock.at = AT + SOURCE_LIMITS.refusalCooldownMs - 1;

    const cooling = await relaunched.seatscout.search(TONIGHT).done;
    const programme = await relaunched.seatscout.programme(
      "75006",
      "2026-09-20",
    );

    expect(refused.refusedUntil).toBe(AT + SOURCE_LIMITS.refusalCooldownMs);
    expect(cooling.phase).toBe("unreachable");
    expect(cooling.refusedUntil).toBe(refused.refusedUntil);
    expect(programme.ok).toBe(false);
    expect(relaunched.asked()).toBe(0);
  });

  it("searches normally once the cooldown has passed", async () => {
    const store = inMemoryStore();
    const clock = { at: AT };
    const now = () => clock.at;
    await composed({ store, now }, { [LISTING]: [403] }).seatscout.search(
      TONIGHT,
    ).done;
    const relaunched = composed({ store, now });
    clock.at = AT + SOURCE_LIMITS.refusalCooldownMs;

    const settled = await relaunched.seatscout.search(TONIGHT).done;

    expect(settled.phase).toBe("settled");
    expect(settled.refusedUntil).toBeNull();
    expect(settled.coverage.checked).toBe(SOURCE_LIMITS.seatMapsPerStep);
  });

  it("reads within the limits it is given in place of the shipped ones", async () => {
    const limits = {
      ...SOURCE_LIMITS,
      seatMapsPerStep: 5,
      refusalCooldownMs: 1000,
    };
    const { seatscout } = composed({ limits });
    const refusing = composed({ limits }, { [LISTING]: [403] }).seatscout;

    expect((await seatscout.search(TONIGHT).done).coverage.checked).toBe(5);
    expect((await refusing.search(TONIGHT).done).refusedUntil).toBe(AT + 1000);
  });
});
