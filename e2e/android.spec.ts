import { dismissAchievementDialog, expect, test } from "./helpers";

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

  test("applies native Android system-bar insets to safe-area spacing", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.evaluate(() => {
      const hook = (
        window as unknown as {
          __kairosNativeInsets?: (insets: Record<string, number>) => void;
        }
      ).__kairosNativeInsets;
      hook?.({ top: 52, right: 4, bottom: 24, left: 6 });
    });

    const values = await page.evaluate(() => {
      const root = document.documentElement;
      const nav = document.querySelector("nav.fixed");
      const main = document.querySelector("#root > div");
      return {
        top: root.style.getPropertyValue("--kairos-inset-top"),
        right: root.style.getPropertyValue("--kairos-inset-right"),
        bottom: root.style.getPropertyValue("--kairos-inset-bottom"),
        left: root.style.getPropertyValue("--kairos-inset-left"),
        navPad: nav ? getComputedStyle(nav).paddingBottom : null,
        navLeft: nav ? getComputedStyle(nav).left : null,
        navRight: nav ? getComputedStyle(nav).right : null,
        mainPadding: main
          ? [
              getComputedStyle(main).paddingTop,
              getComputedStyle(main).paddingRight,
              getComputedStyle(main).paddingLeft,
            ]
          : null,
      };
    });

    expect(values.top).toBe("52px");
    expect(values.right).toBe("4px");
    expect(values.bottom).toBe("24px");
    expect(values.left).toBe("6px");
    expect(values.navPad).toBe("24px");
    expect(values.navLeft).toBe("6px");
    expect(values.navRight).toBe("4px");
    expect(values.mainPadding).toEqual(["52px", "4px", "6px"]);
  });

  test("applies native insets to onboarding and modal overlays", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.evaluate(() => {
      const hook = (
        window as unknown as {
          __kairosNativeInsets?: (insets: Record<string, number>) => void;
        }
      ).__kairosNativeInsets;
      hook?.({ top: 52, right: 4, bottom: 24, left: 6 });
    });

    const paddingOf = (selector: string) =>
      page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const style = getComputedStyle(el);
        return {
          top: style.paddingTop,
          right: style.paddingRight,
          bottom: style.paddingBottom,
          left: style.paddingLeft,
        };
      }, selector);

    await page.goto("/#/onboarding");
    expect(await paddingOf("#root > div")).toEqual({
      top: "68px",
      right: "20px",
      bottom: "40px",
      left: "22px",
    });

    await page.goto("/#/tasks");
    await expect(page.getByText("Your Tasks")).toBeVisible();
    await dismissAchievementDialog(page);
    await page.getByRole("button", { name: "Add Task" }).click();

    expect(await paddingOf(".kairos-safe-frame")).toEqual({
      top: "68px",
      right: "20px",
      bottom: "40px",
      left: "22px",
    });
    const maxHeight = await page
      .locator(".kairos-modal-panel")
      .evaluate((el) => getComputedStyle(el).maxHeight);
    expect(maxHeight).toBe("807px");
  });
});
