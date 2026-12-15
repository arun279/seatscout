import { describe, expect, it } from "@jest/globals";
import { termsOf } from "@seatscout/view-logic";
import { REFERENCE } from "@seatscout/client";
import { cleanup, fireEvent, screen } from "@testing-library/react-native";
import { asking, PLAYING, submit, WHOLE } from "../../test/ask.js";

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

const handedOut = (found: Awaited<ReturnType<typeof asking>>["found"]) =>
  found.mock.calls.at(-1)?.[0];

describe("the narrowing terms the Ask sheet carries", () => {
  it("hands out every Format, Comfort and Chain chip pressed, in the order each set lists them", async () => {
    const { found } = await asking({
      focus: "narrowing",
      terms: { ...WHOLE, movie: "245893", date: "2026-09-20" },
      script: {},
    });
    await screen.findByRole("button", { name: "IMAX" });

    await press("IMAX");
    await press("Dolby Cinema");
    await press("Recliners");
    await press("AMC");
    await submit();

    expect(handedOut(found)).toMatchObject({
      formats: ["Dolby Cinema", "IMAX"],
      amenities: ["Recliners"],
      chains: ["AMC"],
    });
  });

  it("waits for a tap before loading a range longer than the default week", async () => {
    const { reads } = await asking({
      focus: "narrowing",
      terms: termsOf({ ...WHOLE, date: "2026-09-19..2026-09-30" }, WHOLE.date),
      playing: PLAYING,
    });
    expect(
      screen.getByRole("button", { name: "Load formats for 12 days" }),
    ).toBeOnTheScreen();
    expect(reads).toEqual([]);
  });

  it("can retry a format lookup without losing the chips already selected", async () => {
    const { found } = await asking({
      focus: "narrowing",
      terms: { ...WHOLE, movie: "245893", date: "2026-09-20", formats: ["XD"] },
      script: {
        sequences: {
          "/napi/theaterShowtimeGroupings/245893/2026-09-20": [503, 503, 503],
        },
      },
    });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Retry formats" }),
    );
    await fireEvent.press(await screen.findByRole("button", { name: "IMAX" }));
    await submit();
    expect(handedOut(found)?.formats).toEqual(["IMAX", "XD"]);
  });

  it("lets a moviegoer remove a previous selection when the listing cannot be reached", async () => {
    const { found } = await asking({
      focus: "narrowing",
      terms: { ...WHOLE, formats: ["Infinity Vision"] },
    });
    await screen.findByRole("button", { name: "Retry formats" });
    expect(screen.queryByRole("button", { name: "IMAX" })).toBeNull();
    await press("Infinity Vision");
    await submit();
    expect(handedOut(found)).toEqual(WHOLE);
  });

  it("shows the chips the query already holds as chosen, and lets one be taken out", async () => {
    const { found } = await asking({
      focus: "narrowing",
      terms: { ...WHOLE, formats: ["IMAX"], chains: ["AMC", "Landmark"] },
    });

    expect(screen.getByRole("button", { name: "IMAX" })).toBeSelected();
    await press("AMC");
    await submit();

    expect(handedOut(found)).toMatchObject({
      formats: ["IMAX"],
      chains: ["Landmark"],
    });
  });

  it("offers the Theaters playing near the area as chips once they are read, and hands out the one pressed", async () => {
    const { found } = await asking({
      focus: "narrowing",
      terms: WHOLE,
      playing: PLAYING,
    });

    await fireEvent.press(
      await screen.findByRole("button", {
        name: "Cinemark Dallas XD and IMAX",
      }),
    );
    await submit();

    expect(handedOut(found)?.theaters).toEqual(["aacbt"]);
  });

  it("can remove a theater outside the new area", async () => {
    const { found } = await asking({
      focus: "narrowing",
      terms: termsOf({ ...WHOLE, theaters: ["aaxju"] }, WHOLE.date),
      playing: PLAYING,
    });
    await press("aaxju");
    await submit();
    expect(handedOut(found)).toEqual(WHOLE);
  });

  it("offers no Theater until the area's Theaters are read", async () => {
    await asking({ focus: "narrowing", terms: WHOLE });

    expect(screen.queryByText("Theater")).toBeNull();
  });

  it("shows accessible seating on when the query asks for it, and off when it does not", async () => {
    await asking({
      focus: "partySize",
      terms: { ...WHOLE, accessibleSeating: true },
    });
    expect(
      screen.getByRole("switch", { name: "Accessible seating" }),
    ).toBeChecked();
    await cleanup();

    await asking({ focus: "partySize", terms: WHOLE });
    expect(
      screen.getByRole("switch", { name: "Accessible seating" }),
    ).not.toBeChecked();
  });

  it("hands out accessible seating once it is switched on", async () => {
    const { found } = await asking({ focus: "partySize", terms: WHOLE });

    await fireEvent.press(
      screen.getByRole("switch", { name: "Accessible seating" }),
    );
    await submit();

    expect(handedOut(found)?.accessibleSeating).toBe(true);
  });

  it("hands out the time window's two ends as the clock a window is asked by, and drops an end that was cleared", async () => {
    const { found } = await asking({
      focus: "window",
      terms: { ...WHOLE, until: "23:00" },
    });

    await press("From, Any time");
    await fireEvent(
      screen.getByTestId("time-picker"),
      "change",
      { type: "set", nativeEvent: {} },
      new Date(2026, 8, 19, 18, 30),
    );
    await press("Clear, Until");
    await submit();

    expect(handedOut(found)).toEqual({ ...WHOLE, from: "18:30" });
  });

  it("hands out the Seat Profile it was opened with when nothing in it moved", async () => {
    const { found } = await asking({ focus: "narrowing", terms: WHOLE });

    await submit();

    expect(found.mock.calls.at(-1)?.[1]).toBe(REFERENCE);
  });
});
