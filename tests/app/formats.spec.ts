import { expect, test } from "@playwright/test";
import { answeredByTheCorpus, violationsOn } from "./app.fixtures.js";

const listing = {
  dateLocal: "2026-12-17T16:20:00-06:00",
  expired: false,
  isSoldOut: false,
  ticketingJumpPageURL: "https://tickets.invalid",
};

const theater = {
  formattedID: "aacbt",
  name: "Cinemark Dallas XD and IMAX",
  variants: [
    {
      amenityGroups: [
        {
          movieID: "237176",
          hasReservedSeating: true,
          amenities: [{ name: "Cinemark XD" }, { name: "Reserved seating" }],
          showtimes: [
            {
              ...listing,
              id: 574452216,
              filmFormat: [{ filterName: "Infinity Vision" }],
            },
            { ...listing, id: 556124533, filmFormat: [] },
            {
              ...listing,
              id: 556124537,
              isSoldOut: true,
              filmFormat: [{ filterName: "RPX" }],
            },
          ],
        },
      ],
    },
  ],
};

test("a new format narrows the listing before any seat maps are read", {
  tag: "@accessibility",
}, async ({ page }) => {
  const seats: string[] = [];
  await answeredByTheCorpus(page);
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "GET" && path.startsWith("/napi/seatMap/"))
      seats.push(path);
  });
  await page.route("**/napi/theaterShowtimeGroupings/**", async (route) => {
    await route.fulfill({
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
      },
      json: { theaterShowtimes: { theaters: [theater] } },
    });
  });
  await page.goto(
    "/ask?term=narrowing&movie=237176&area=75006&date=2026-12-17&partySize=2",
  );
  await page.getByRole("button", { name: "Infinity Vision" }).click();
  await expect(page.getByText("No seat maps to check for RPX.")).toBeVisible();
  expect(await violationsOn(page)).toEqual([]);
  expect(seats).toEqual([]);
  await page.getByRole("button", { name: "Find seats" }).click();
  await expect(page.getByTestId("format-Infinity Vision")).toBeVisible();
  await expect(page.getByTestId("format-XD")).toBeVisible();
  expect(seats).toEqual(["/napi/seatMap/574452216"]);
});
