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

    // Idle controls advertise "Enter Focus Mode" and no exit control exists.
    await expect(page.getByTitle("Enter Focus Mode")).toBeVisible();
    await expect(page.getByTitle("Exit Focus Mode")).toHaveCount(0);

    await page.getByTitle("Enter Focus Mode").click();

    // The exit affordances appear: the floating one in the layout and the one
    // in the timer controls.
    await expect(page.getByTitle("Exit Focus Mode").first()).toBeVisible();
  });

  test("exiting focus mode restores the normal controls", async ({ page }) => {
    await page.getByTitle("Enter Focus Mode").click();
    await expect(page.getByTitle("Exit Focus Mode").first()).toBeVisible();

    await page.getByTitle("Exit Focus Mode").first().click();

    await expect(page.getByTitle("Enter Focus Mode")).toBeVisible();
    await expect(page.getByTitle("Exit Focus Mode")).toHaveCount(0);
  });
});