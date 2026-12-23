import { expect, type Page, test } from "@playwright/test";
import { dismissAchievementDialog } from "./helpers";

const MOBILE = { width: 320, height: 640 };

async function openTimerAt320(page: Page) {
  await page.setViewportSize(MOBILE);
  await page.goto("/#/");
  await page.waitForSelector("text=START FOCUS", { timeout: 15_000 });
  await dismissAchievementDialog(page);
}

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * 320px is the narrowest width the app supports (older phones / split-screen).
 * These checks guard against the action rows overflowing, bottom-nav labels
 * colliding, or controls sliding under fixed chrome.
 */
test.describe("320px mobile layout", () => {
  test("timer actions and six-tab bottom nav fit without overlap", async ({
    page,
  }) => {
    await openTimerAt320(page);

    const idle = await page.evaluate(() => {
      const nav = document.querySelector("nav.fixed");
      if (!nav) return null;
      const navBox = nav.getBoundingClientRect();
      const tabs = [...nav.querySelectorAll("button")].map((tab) => {
        const box = tab.getBoundingClientRect();
        const label = tab.querySelector("span:last-child");
        return {
          left: box.left,
          right: box.right,
          labelFits: label ? label.scrollWidth <= label.clientWidth + 1 : true,
        };
      });
      const start = [...document.querySelectorAll("#root button")].find((b) =>
        (b.textContent ?? "").includes("START FOCUS"),
      );
      return {
        viewportWidth: innerWidth,
        docWidth: document.documentElement.scrollWidth,
        navTop: navBox.top,
        tabs,
        startBottom: start?.getBoundingClientRect().bottom ?? 0,
      };
    });

    expect(idle).not.toBeNull();
    if (!idle) return;
    expect(idle.docWidth).toBeLessThanOrEqual(idle.viewportWidth);
    expect(idle.tabs).toHaveLength(6);
    for (const tab of idle.tabs) {
      expect(tab.left).toBeGreaterThanOrEqual(-0.5);
      expect(tab.right).toBeLessThanOrEqual(idle.viewportWidth + 0.5);
      expect(tab.labelFits).toBe(true);
    }
    expect(idle.startBottom).toBeLessThanOrEqual(idle.navTop);

    await page.getByRole("button", { name: "START FOCUS" }).click();
    await expect(page.getByRole("button", { name: "PAUSE" })).toBeVisible();

    const focus = await page.evaluate(() => {
      const boxOf = (el: Element | null | undefined): Box | null => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      };
      const find = (text: RegExp, title?: string) =>
        [...document.querySelectorAll("#root button")].find(
          (b) =>
            text.test((b.textContent ?? "").trim()) ||
            (title !== undefined && b.getAttribute("title") === title),
        );
      const exit = find(/$^/, "Exit Focus Mode");
      const controls = [
        find(/^PAUSE$/),
        find(/^Finish$/),
        find(/^Abandon$/),
        [...document.querySelectorAll("#root button")].find(
          (b) => b.getAttribute("aria-label") === "Reset",
        ),
      ].map(boxOf);
      return {
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
        exit: boxOf(exit),
        controls,
      };
    });

    expect(focus.controls.every(Boolean)).toBe(true);
    const exit = focus.exit;
    expect(exit).not.toBeNull();
    for (const box of focus.controls) {
      if (!box) continue;
      expect(box.left).toBeGreaterThanOrEqual(-0.5);
      expect(box.right).toBeLessThanOrEqual(focus.viewportWidth + 0.5);
      expect(box.bottom).toBeLessThanOrEqual(focus.viewportHeight + 0.5);
      if (!exit) continue;
      const overlaps =
        box.left < exit.right &&
        box.right > exit.left &&
        box.top < exit.bottom &&
        box.bottom > exit.top;
      expect(overlaps).toBe(false);
    }

    await page.getByTitle("Exit Focus Mode").click();
    await expect(page.getByTitle("Enter Focus Mode")).toBeVisible();

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const nav = document.querySelector("nav.fixed");
          const finish = [...document.querySelectorAll("#root button")].find(
            (b) => (b.textContent ?? "").trim() === "Finish",
          );
          if (!nav || !finish) return Infinity;
          return (
            finish.getBoundingClientRect().bottom -
            nav.getBoundingClientRect().top
          );
        }),
      )
      .toBeLessThanOrEqual(0);
  });

  test("task cards expose visible touch actions on mobile", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE);
    await page.goto("/#/tasks");
    await expect(page.getByText("Your Tasks")).toBeVisible();
    await dismissAchievementDialog(page);

    const edit = page.getByTitle("Edit task").first();
    await expect(edit).toBeVisible();
    const metrics = await edit.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const row = el.parentElement;
      return {
        opacity: row ? getComputedStyle(row).opacity : "0",
        width: box.width,
        height: box.height,
        right: box.right,
        docWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
      };
    });
    expect(metrics.opacity).toBe("1");
    expect(metrics.width).toBeGreaterThanOrEqual(36);
    expect(metrics.height).toBeGreaterThanOrEqual(36);
    expect(metrics.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);
  });
});
