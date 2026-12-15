import { describe, expect, it, jest } from "@jest/globals";
import { REFERENCE } from "@seatscout/client";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { BackHandler } from "react-native";
import { asking, NEAR, PLAYING, submit } from "../../test/ask.js";
import { ON_ANDROID } from "../design-system/platform.js";

const MOVIE = {
  id: "237176",
  title: "Avengers: Doomsday (2026)",
  calendar: "avengers-doomsday-2026-237176",
};
const read = <T,>(payload: T) =>
  ({ ok: true, payload, fetchedAt: 1000, attempts: 1 }) as const;

const press = async (name: string) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

const browsing = async () => {
  const phone = await asking({
    terms: { ...NEAR, when: { kind: "any" }, formats: ["IMAX"], partySize: 3 },
    playing: PLAYING,
  });
  const upcoming = jest
    .spyOn(phone.seatscout, "upcoming")
    .mockResolvedValue(read([MOVIE]));
  const dates = jest.spyOn(phone.seatscout, "datesFor");
  await fireEvent.changeText(
    screen.getByLabelText("Film"),
    "avengers doomsday",
  );
  expect(upcoming).not.toHaveBeenCalled();
  await press("Advance tickets");
  expect(screen.getByLabelText("Film")).toHaveDisplayValue("avengers doomsday");
  expect(dates).not.toHaveBeenCalled();
  return { ...phone, dates };
};

describe("advance tickets", () => {
  it("offers the first local preview, then searches the chosen day with the existing preferences", async () => {
    const { found, dates } = await browsing();
    dates.mockResolvedValue(read(["2026-09-18", "2026-12-17", "2026-12-18"]));
    await press(MOVIE.title);
    expect(dates).toHaveBeenCalledWith(MOVIE, NEAR.area);
    expect(screen.getByText("Searching with IMAX")).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: "Thu 17 Dec" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "Fri 18 Sep" })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "Fri 18 Dec" }));
    await submit();
    expect(found).toHaveBeenCalledWith(
      {
        ...NEAR,
        movie: MOVIE.id,
        title: MOVIE.title,
        date: "2026-12-18",
        formats: ["IMAX"],
        partySize: 3,
      },
      REFERENCE,
    );
  });

  it("keeps an upcoming film without local dates out of search and lets the user go back", async () => {
    const { dates } = await browsing();
    dates.mockResolvedValue(read([]));
    await press(MOVIE.title);
    expect(screen.getByText(/No dates listed near 75234/)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Find seats" })).toBeNull();
    await press("Upcoming films");
    await press("Back to films");
    expect(screen.getByLabelText("Film")).toHaveDisplayValue(
      "avengers doomsday",
    );
    await fireEvent.changeText(screen.getByLabelText("Film"), "");
    await press("Akira");
    expect(
      screen.getByRole("button", { name: "Find seats" }),
    ).toBeOnTheScreen();
  });

  it("explains a refusal and handles the back key one step at a time", async () => {
    const listen = jest.spyOn(BackHandler, "addEventListener");
    const { dates } = await browsing();
    dates.mockResolvedValue({
      ok: false,
      reason: "refused",
      attempts: 1,
      fetchedAt: 1000,
    });
    await press(MOVIE.title);
    expect(screen.getByText(/Try again in a few minutes/)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Find seats" })).toBeNull();
    if (!ON_ANDROID) {
      listen.mockRestore();
      return;
    }
    const back = async () => {
      await act(async () => {
        expect(
          listen.mock.calls.at(-1)?.[1]({
            type: "hardwareBackPress",
            timeStamp: 1000,
          }),
        ).toBe(true);
      });
    };
    await back();
    expect(screen.getByRole("button", { name: MOVIE.title })).toBeOnTheScreen();
    await back();
    expect(
      screen.getByRole("header", { name: "Which movie?" }),
    ).toBeOnTheScreen();
    listen.mockRestore();
  });
});
