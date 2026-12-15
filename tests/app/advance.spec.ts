import { expect, test } from "@playwright/test";
import { answeredByTheCorpus, violationsOn } from "./app.fixtures.js";

test("advance tickets reach the chosen screening's checkout after a fresh seat check", {
  tag: "@accessibility",
}, async ({ page }) => {
  const title = "Resident Evil (2026)";
  await page.clock.setFixedTime(new Date("2026-09-10T12:00:00Z"));
  await answeredByTheCorpus(page, {
    "/napi/mweb/comingSoon": {
      status: 200,
      body: JSON.stringify([
        { id: "245893", title, sluggedTitle: "resident-evil-2026" },
      ]),
    },
    "/napi/movieCalendar/resident-evil-2026-245893": {
      status: 200,
      body: JSON.stringify({
        hasCalendar: true,
        movieCalendar: { showtimeDates: ["2026-09-19", "2026-09-20"] },
      }),
    },
  });
  await page.addInitScript(() => {
    window.open = (url) => {
      window.sessionStorage.setItem("checkout", String(url));
      return null;
    };
  });
  await page.goto("/?area=75006&date=any&theater=aacbt");
  await page.getByRole("button", { name: "Pick a movie" }).click();
  await page.getByRole("button", { name: "Advance tickets" }).click();
  await page.getByRole("textbox", { name: "Film" }).fill("resident");
  const film = page.getByRole("button", { name: title });
  await expect(film).toBeVisible();
  expect(await violationsOn(page)).toEqual([]);
  await film.click();
  await page.getByRole("radio", { name: "Sun 20 Sep" }).click();
  expect(await violationsOn(page)).toEqual([]);
  await page.getByRole("button", { name: "Find seats" }).click();
  await page.getByTestId("seats").first().click();
  const checked = page.waitForResponse(
    (response) =>
      response.url().includes("/napi/seatMap/") &&
      response.request().method() === "GET",
  );
  await page.getByRole("button", { name: /^Take / }).click();
  await checked;
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("checkout")))
    .toContain("sdate=2026-09-20%2B");
  const url = new URL(
    await page.evaluate(() => sessionStorage.getItem("checkout") ?? ""),
  );
  expect(url.host).toBe("tickets.fandango.com");
  expect(url.searchParams.get("mid")).toBe("245893");
  expect(url.searchParams.get("tid")).toBe("aacbt");
});
