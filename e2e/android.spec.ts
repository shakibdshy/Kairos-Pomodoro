import { expect, test } from "./helpers";

test.describe("Android capability mode", () => {
  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => {
      (window as unknown as Record<string, unknown>).__KAIROS_PLATFORM__ =
        "android";
    });
    await page.goto("/#/settings");
    await expect(page.getByText("App Settings")).toBeVisible();
  });

  test("hides desktop-only settings tabs and the Updates section", async ({
    page,
  }) => {
    await expect(page.getByRole("button", { name: "Hotkeys" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Backup & Restore" }),
    ).toHaveCount(0);
    await expect(page.getByText("Automatic update checks")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Privacy & Data" }).first(),
    ).toBeVisible();
  });

  test("shows Android privacy copy and offers direct Clear All Data", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Privacy & Data" }).first().click();
    await expect(page.getByText(/no network requests/i)).toBeVisible();
    await expect(page.getByText(/no update check/i)).toBeVisible();

    await page.getByRole("button", { name: "Clear All Data" }).click();
    await expect(
      page.getByRole("button", { name: "Delete Everything" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Export First/i }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Delete Everything" }).click();
    await expect(
      page.getByText(/All data cleared successfully/i),
    ).toBeVisible();
  });

  test("viewport is edge-to-edge ready for Android safe areas", async ({
    page,
  }) => {
    const content = await page.getAttribute("meta[name=viewport]", "content");
    expect(content).toContain("viewport-fit=cover");
  });

  test("links the hosted privacy policy from Privacy & Data", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Privacy & Data" }).first().click();

    await page.getByRole("button", { name: "Read the Privacy Policy" }).click();

    // The harness opener mock records every URL handed to the OS opener.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as Record<string, unknown>).__OPENER_URLS__ as
              | string[]
              | undefined,
        ),
      )
      .toContain("https://shakibdshy.github.io/Kairos-Pomodoro/privacy");
  });
});
