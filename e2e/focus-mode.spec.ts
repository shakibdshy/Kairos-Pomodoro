import { expect, test } from "./helpers";

/**
 * Focus Mode is app-level UI state (`useUIStore.isFullscreenFocus`), not an OS
 * fullscreen call. Nothing covered it before, so a regression here was
 * invisible to the suite.
 */
test.describe("Focus mode", () => {
  test("entering focus mode swaps the layout and offers an exit", async ({
    page,
  }) => {
    // The shared fixture has already loaded the app on the timer page.
    const aside = page.locator("aside");
    await expect(aside).toBeVisible();

    // Idle controls advertise "Enter Focus Mode" and no exit control exists.
    await expect(page.getByTitle("Enter Focus Mode")).toBeVisible();
    await expect(page.getByTitle("Exit Focus Mode")).toHaveCount(0);

    await page.getByTitle("Enter Focus Mode").click();

    // The sidebar is the load-bearing part of this mode: it animates to zero
    // width so the countdown centres on the screen. Asserting only that the
    // exit control exists would pass even if every animation were dead.
    await expect(aside).toHaveCSS("opacity", "0");
    const width = await aside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    expect(width).toBeLessThan(2);

    await expect(page.getByTitle("Exit Focus Mode").first()).toBeVisible();
  });

  test("does not enter focus mode when a session starts", async ({ page }) => {
    // Regression: START FOCUS used to force Focus Mode on. That control starts
    // a session; Focus Mode stays behind the expand control.
    await page.getByRole("button", { name: /start focus/i }).click();

    await expect(page.getByTitle("Exit Focus Mode")).toHaveCount(0);
    const aside = page.locator("aside");
    await expect(aside).toBeVisible();
    const width = await aside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    expect(width).toBeGreaterThan(100);
  });

  test("exiting focus mode restores the normal controls", async ({ page }) => {
    await page.getByTitle("Enter Focus Mode").click();
    await expect(page.getByTitle("Exit Focus Mode").first()).toBeVisible();

    await page.getByTitle("Exit Focus Mode").first().click();

    await expect(page.getByTitle("Enter Focus Mode")).toBeVisible();
    await expect(page.getByTitle("Exit Focus Mode")).toHaveCount(0);
  });
});
