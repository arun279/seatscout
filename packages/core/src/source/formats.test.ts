import { describe, expect, it } from "vitest";
import {
  catalogueOf,
  everyShowtime,
  GROUPINGS,
  groupingCapture,
  instead,
  payloadOf,
  readingOf,
  TODAY,
  WIDE_RELEASE,
} from "./catalogue.fixtures.js";

import { featuresOf } from "./formats.js";

describe("screening formats and amenities", () => {
  it("retains both the structured formats and the screening labels in the captures", async () => {
    const tally = new Map<string, number>();
    for (const [movie, date] of GROUPINGS)
      for (const showtime of everyShowtime(await catalogueOf(movie, date))) {
        const formats = showtime.presentation.formats.join("+");
        tally.set(formats, (tally.get(formats) ?? 0) + 1);
      }

    expect(Object.fromEntries(tally)).toEqual({
      "3D": 2,
      "": 715,
      "35mm": 4,
      Laser: 149,
      XL: 14,
      XD: 118,
      "D-BOX+XD": 89,
      "Dolby Cinema": 36,
      SDX: 24,
      ScreenX: 10,
      "D-BOX": 48,
      DFX: 8,
      "D-BOX+DFX": 8,
      IMAX: 16,
      "Dolby Atmos+The Big Show": 6,
      "IMAX+IMAX with Laser": 20,
      "Laser+ScreenX": 15,
      "Dolby Atmos+HDR by Barco": 6,
      "Sony Digital": 5,
    });
  });

  it("names the Amenities it recognises and says nothing about the rest", async () => {
    const tally = new Map<string, number>();
    for (const [movie, date] of GROUPINGS)
      for (const showtime of everyShowtime(await catalogueOf(movie, date))) {
        const amenities = showtime.presentation.amenities.join("+");
        tally.set(amenities, (tally.get(amenities) ?? 0) + 1);
      }

    expect(Object.fromEntries(tally)).toEqual({
      Recliners: 525,
      "Accessibility Devices+Closed Captioning+Recliners": 162,
      "": 256,
      "Accessibility Devices+Dine-In+Recliners": 76,
      "Accessibility Devices+Closed Captioning": 134,
      "Accessibility Devices": 64,
      "Accessibility Devices+Recliners": 76,
    });
  });

  it("accepts new screening labels while keeping comfort and seating separate", async () => {
    const capture = groupingCapture(WIDE_RELEASE, TODAY);
    const carried = async (label: string) => {
      const [showtime] = everyShowtime(
        payloadOf(
          await readingOf(instead(capture, "amenities", [{ name: label }])),
        ),
      );
      return {
        formats: showtime?.presentation.formats,
        amenities: showtime?.presentation.amenities,
      };
    };

    expect(await carried("CINEMARK XD")).toEqual({
      formats: ["XD"],
      amenities: [],
    });
    expect(await carried("recliner seats")).toEqual({
      formats: [],
      amenities: ["Recliners"],
    });
    expect(await carried("Reserved seating")).toEqual({
      formats: [],
      amenities: [],
    });
    expect(await carried(" RPX ")).toEqual({
      formats: ["RPX"],
      amenities: [],
    });
  });

  it("keeps language and event information out of formats and unifies film gauges", () => {
    const labels = [
      "Hindi with English Subtitles",
      "English Subtitles",
      "Open Captions",
      "Fathom Features",
      "Alternative Content",
      "IMAX® 70MM Film",
      "IMAX 70mm",
      "35MM Film",
      "35MM FILM",
    ];
    expect(featuresOf(labels.map((name) => ({ name }))).formats).toEqual([
      "35mm",
      "IMAX 70mm",
    ]);
  });

  it("combines formats per showtime without copying a sibling’s labels or trusting malformed metadata", async () => {
    const row = {
      dateLocal: "2026-12-17T13:00:00-06:00",
      expired: false,
      isSoldOut: false,
      ticketingJumpPageURL: "https://tickets.invalid",
    };
    const group = {
      movieID: "237176",
      hasReservedSeating: true,
      amenities: [
        { name: "Cinemark XD" },
        { name: "Reserved seating" },
        { name: "Recliner Seats" },
      ],
      showtimes: [
        {
          ...row,
          id: 1,
          filmFormat: [
            { filterName: "Infinity Vision" },
            { filterName: "XD" },
            { filterName: "   " },
            null,
          ],
        },
        {
          ...row,
          id: 2,
          filmFormat: [{ filterName: "Future format" }, { filterName: 5 }],
        },
        { ...row, id: 3, filmFormat: "invalid" },
      ],
    };
    const theater = {
      formattedID: "aacbt",
      name: "Cinemark",
      variants: [{ amenityGroups: [group] }],
    };
    const listed = payloadOf(
      await readingOf({ theaterShowtimes: { theaters: [theater] } }),
    );
    expect(
      listed.bookable.map(({ presentation }) => presentation.formats),
    ).toEqual([["Infinity Vision", "XD"], ["Future format", "XD"], ["XD"]]);
  });
});
