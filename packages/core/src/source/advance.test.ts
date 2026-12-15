import { describe, expect, it } from "vitest";
import {
  answering,
  payloadOf,
  rig,
  sourced,
  without,
} from "./catalogue.fixtures.js";

const UPCOMING = "/napi/mweb/comingSoon";
const RELEASE = {
  id: "237176",
  title: "Avengers: Doomsday (2026)",
  sluggedTitle: "avengers-doomsday-2026",
  releaseDateQueryParam: "2026-12-18",
};
const MOVIE = {
  id: RELEASE.id,
  title: RELEASE.title,
  calendar: "avengers-doomsday-2026-237176",
};
const CALENDAR = `/napi/movieCalendar/${MOVIE.calendar}`;

describe("advance tickets", () => {
  it("keeps the identity used for listings separate from the calendar key", async () => {
    const { fetch, source } = rig(answering(UPCOMING, [RELEASE, RELEASE]));
    expect(payloadOf(await source.upcoming())).toEqual([MOVIE]);
    expect(fetch.requests.map(({ path }) => path)).toEqual([
      `${UPCOMING}?raw=true&page=1&pageSize=250`,
    ]);
  });

  it("reads the days with screenings near the area, including previews and gaps", async () => {
    const { fetch, source } = rig(
      answering(CALENDAR, {
        movieCalendar: {
          showtimeDates: ["2027-01-01", "2026-12-17", "2026-12-17"],
        },
        hasCalendar: true,
      }),
    );
    expect(payloadOf(await source.datesFor(MOVIE, "75006&zip=1"))).toEqual([
      "2026-12-17",
      "2027-01-01",
    ]);
    expect(fetch.requests.map(({ path }) => path)).toEqual([
      `${CALENDAR}?zip=75006%26zip%3D1`,
    ]);
  });

  it("can read an explicit absence of dates", async () => {
    const source = sourced(
      answering(CALENDAR, { movieCalendar: null, hasCalendar: false }),
    );
    expect(payloadOf(await source.datesFor(MOVIE, "75006"))).toEqual([]);
  });

  it("refuses a list containing an incomplete film", async () => {
    for (const field of ["id", "title", "sluggedTitle"]) {
      const source = sourced(
        answering(UPCOMING, [RELEASE, without(RELEASE, field)]),
      );
      expect((await source.upcoming()).ok).toBe(false);
    }
  });

  it("distinguishes a failed calendar from a film without local dates", async () => {
    const source = sourced(
      answering(CALENDAR, {
        movieCalendar: null,
        hasCalendar: false,
        error: "service unavailable",
      }),
    );
    expect((await source.datesFor(MOVIE, "75006")).ok).toBe(false);
  });

  it("refuses malformed calendars instead of falling back to today", async () => {
    for (const showtimeDates of [
      null,
      "2026-12-17",
      ["2026-02-30"],
      ["2026-12-17", 18],
    ]) {
      const source = sourced(
        answering(CALENDAR, { movieCalendar: { showtimeDates } }),
      );
      expect((await source.datesFor(MOVIE, "75006")).ok).toBe(false);
    }
  });
});
