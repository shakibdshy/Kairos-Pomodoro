import { expect, type Page, test } from "@playwright/test";
import { dismissAchievementDialog } from "./helpers";

const ROUTES = [
  "/",
  "/tasks",
  "/calendar",
  "/analytics",
  "/journal",
  "/settings",
] as const;

const VIEWPORTS = [
  { name: "phone-320", width: 320, height: 640, touch: true },
  { name: "phone-360", width: 360, height: 800, touch: true },
  { name: "phone-390", width: 390, height: 844, touch: true },
  { name: "phone-landscape", width: 844, height: 390, touch: true },
  { name: "tablet-600", width: 600, height: 960, touch: true },
  { name: "tablet-768", width: 768, height: 1024, touch: true },
  { name: "desktop-1024", width: 1024, height: 768, touch: false },
  { name: "desktop-1440", width: 1440, height: 900, touch: false },
] as const;

async function settle(page: Page) {
  await page.waitForTimeout(300);
  await dismissAchievementDialog(page);
}

test.describe("responsive layout matrix", () => {
  for (const viewport of VIEWPORTS) {
    test(`${viewport.name} keeps every screen inside the viewport`, async ({
      browser,
    }) => {
      const baseURL = test.info().project.use.baseURL as string;
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        baseURL,
      });
      const page = await context.newPage();
      try {
        for (const route of ROUTES) {
          await page.goto(`/#${route}`);
          await settle(page);
          const metrics = await page.evaluate(() => {
            const nav = document.querySelector("nav.fixed");
            const sidebar = document.querySelector("aside");
            const visible = (el: Element | null) => {
              if (!el) return false;
              const style = getComputedStyle(el);
              const rect = el.getBoundingClientRect();
              return (
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                rect.width > 0
              );
            };
            return {
              docWidth: document.documentElement.scrollWidth,
              viewportWidth: innerWidth,
              // The app frame is overflow-hidden and main is its own scroll
              // container, so documentElement.scrollWidth can miss content
              // overflowing inside main — measure the scroller directly.
              scrollerOverflow: (() => {
                const scroller = document.getElementById("main-content");
                return scroller
                  ? scroller.scrollWidth - scroller.clientWidth
                  : 0;
              })(),
              mobileNav: visible(nav),
              sidebar: visible(sidebar),
            };
          });
          expect(
            metrics.docWidth,
            `${viewport.name} ${route} horizontal overflow`,
          ).toBeLessThanOrEqual(metrics.viewportWidth);
          expect(
            metrics.scrollerOverflow,
            `${viewport.name} ${route} overflow inside main scroll container`,
          ).toBeLessThanOrEqual(1);
          const compact =
            viewport.width < 768 || viewport.name === "phone-landscape";
          if (compact) {
            expect(
              metrics.mobileNav,
              `${viewport.name} ${route} mobile nav`,
            ).toBe(true);
            expect(
              metrics.sidebar,
              `${viewport.name} ${route} sidebar hidden`,
            ).toBe(false);
          } else {
            expect(metrics.sidebar, `${viewport.name} ${route} sidebar`).toBe(
              true,
            );
          }
        }
      } finally {
        await context.close();
      }
    });
  }
});
