import { expect, test } from "./helpers";

/**
 * Focus Mode is app-level UI state (`useUIStore.isFullscreenFocus`): it hides
 * the in-app chrome and centres the countdown inside the existing window — the
 * v1.7.0 behaviour. It must never ask the OS window to go fullscreen.
 *
 * The browser e2e harness aliases `@tauri-apps/api/window` to a mock that
 * records any OS fullscreen request on `window.__e2eFullscreen`, so the specs
 * can assert that none was made.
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
    // width so the countdown centres on the screen.
    await expect(aside).toHaveCSS("opacity", "0");
    await expect
      .poll(async () =>
        aside.evaluate((el) => el.getBoundingClientRect().width),
      )
      .toBeLessThan(2);

    await expect(page.getByTitle("Exit Focus Mode").first()).toBeVisible();

    // In-app only: the OS window must stay windowed.
    expect(await page.evaluate(() => window.__e2eFullscreen)).toBeUndefined();
  });

  test("starting a session enters app-level focus mode, not OS fullscreen", async ({
    page,
  }) => {
    // v1.7.0: START FOCUS starts the session and enters Focus Mode in-app.
    await page.getByRole("button", { name: /start focus/i }).click();

    await expect(page.getByRole("button", { name: "PAUSE" })).toBeVisible();

    const aside = page.locator("aside");
    await expect(aside).toHaveCSS("opacity", "0");
    await expect
      .poll(async () =>
        aside.evaluate((el) => el.getBoundingClientRect().width),
      )
      .toBeLessThan(2);

    await expect(page.getByTitle("Exit Focus Mode").first()).toBeVisible();
    expect(await page.evaluate(() => window.__e2eFullscreen)).toBeUndefined();
  });

  test("sidebar START SESSION starts the timer without entering focus mode", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "START SESSION" }).click();

    await expect(page.getByRole("button", { name: "PAUSE" })).toBeVisible();
    await expect(page.getByTitle("Enter Focus Mode")).toBeVisible();
    await expect(page.getByTitle("Exit Focus Mode")).toHaveCount(0);

    const width = await page
      .locator("aside")
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeGreaterThan(100);
  });

  test("exiting focus mode restores the normal controls", async ({ page }) => {
    await page.getByTitle("Enter Focus Mode").click();
    await expect(page.getByTitle("Exit Focus Mode").first()).toBeVisible();

    await page.getByTitle("Exit Focus Mode").first().click();

    await expect(page.getByTitle("Enter Focus Mode")).toBeVisible();
    await expect(page.getByTitle("Exit Focus Mode")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCSS("opacity", "1");
  });
});
