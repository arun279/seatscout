import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { fakeUpstream, type UpstreamScript } from "@seatscout/core/testing";

export const ASKING = "/?area=75006&date=2026-09-20&partySize=2";

const WCAG: readonly string[] = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
];

const CROSS_ORIGIN = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
};

export const answeredByTheCorpus = async (
  page: Page,
  routes?: UpstreamScript["routes"],
): Promise<void> => {
  const upstream = fakeUpstream({
    seed: 4,
    routes,
    standInAuditoriums: true,
    standInTheaters: true,
  });
  await page.route("https://www.fandango.com/napi/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CROSS_ORIGIN });
      return;
    }
    const answer = await upstream(route.request().url());
    await route.fulfill({
      status: answer.status,
      contentType: "application/json",
      headers: CROSS_ORIGIN,
      body: await answer.text(),
    });
  });
};

const idsSharedOn = (page: Page): Promise<readonly string[]> =>
  page.evaluate(() => {
    const counted = new Map<string, number>();
    for (const element of document.querySelectorAll("[id]"))
      counted.set(element.id, (counted.get(element.id) ?? 0) + 1);
    return [...counted].filter(([, count]) => count > 1).map(([id]) => id);
  });

export const violationsOn = async (
  page: Page,
): Promise<readonly { readonly id: string; readonly targets: unknown }[]> => [
  ...(
    await new AxeBuilder({ page }).withTags([...WCAG]).analyze()
  ).violations.map((violation) => ({
    id: violation.id,
    targets: violation.nodes.map((node) => node.target),
  })),
  ...(await idsSharedOn(page)).map((id) => ({
    id: "id-shared",
    targets: [`#${id}`],
  })),
];
