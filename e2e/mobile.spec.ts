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
  test("timer actions and five-tab bottom nav fit without overlap", async ({
    page,
  }) => {
    await openTimerAt320(page);

    const idle = await page.evaluate(() => {
      const nav = document.querySelector("nav.fixed");
      if (!nav) return null;
      const navBox = nav.getBoundingClientRect();
      const rawTabs = [...nav.querySelectorAll("button")].map((tab) => {
        const box = tab.getBoundingClientRect();
        const label = tab.querySelector("span:last-child");
        const labelBox = label?.getBoundingClientRect();
        const before = getComputedStyle(tab, "::before");
        const hitLeft = box.left + (Number.parseFloat(before.left) || 0);
        const hitRight = box.right - (Number.parseFloat(before.right) || 0);
        return {
          label: (tab.textContent ?? "").trim().toUpperCase(),
          left: box.left,
          right: box.right,
          labelLeft: labelBox?.left ?? 0,
          labelRight: labelBox?.right ?? 0,
          hitLeft,
          hitRight,
          fill: tab.querySelector("svg")?.getAttribute("fill") ?? null,
          labelFits: label ? label.scrollWidth <= label.clientWidth + 1 : true,
        };
      });
      // Later siblings paint over earlier ones, so an overlapping hit slop is
      // taken by the tab on the right. Measure the real non-overlapping area.
      const tabs = rawTabs.map((tab, index) => {
        const next = rawTabs[index + 1];
        const left = Math.max(0, tab.hitLeft);
        const right = Math.min(
          index === rawTabs.length - 1 ? innerWidth : next.hitLeft,
          tab.hitRight,
        );
        return { ...tab, hitWidth: Math.max(0, right - left) };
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
    expect(idle.tabs).toHaveLength(5);
    expect(idle.tabs.map((tab) => tab.label)).toEqual([
      "TIMER",
      "TASKS",
      "CALENDAR",
      "ANALYTICS",
      "SETTINGS",
    ]);
    expect(idle.tabs[0].fill).toBe("currentColor");
    expect(idle.tabs.slice(1).every((tab) => tab.fill === "none")).toBe(true);
    for (const tab of idle.tabs) {
      expect(tab.left).toBeGreaterThanOrEqual(-0.5);
      expect(tab.right).toBeLessThanOrEqual(idle.viewportWidth + 0.5);
      expect(tab.labelFits).toBe(true);
      expect(tab.hitWidth).toBeGreaterThanOrEqual(48);
    }
    // Tabs are equal-width cells, so the even-rhythm invariant is uniform
    // label-center pitch (not uniform edge gaps), and labels never overlap.
    const labelEdges = idle.tabs
      .slice(1)
      .map((tab, index) => tab.labelLeft - idle.tabs[index].labelRight);
    for (const edge of labelEdges) {
      expect(edge).toBeGreaterThan(0);
    }
    const labelCenters = idle.tabs.map(
      (tab) => (tab.labelLeft + tab.labelRight) / 2,
    );
    const centerPitches = labelCenters
      .slice(1)
      .map((center, index) => center - labelCenters[index]);
    for (const pitch of centerPitches) {
      expect(pitch).toBeGreaterThan(0);
      expect(Math.abs(pitch - centerPitches[0])).toBeLessThanOrEqual(0.75);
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
      const card = el.closest('[role="button"]');
      const tag = card?.querySelector("span");
      return {
        opacity: row ? getComputedStyle(row).opacity : "0",
        width: box.width,
        height: box.height,
        right: box.right,
        docWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        tag: tag
          ? {
              text: tag.textContent?.trim() ?? "",
              scrollWidth: tag.scrollWidth,
              clientWidth: tag.clientWidth,
            }
          : null,
      };
    });
    expect(metrics.opacity).toBe("1");
    expect(metrics.width).toBeGreaterThanOrEqual(36);
    expect(metrics.height).toBeGreaterThanOrEqual(36);
    expect(metrics.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);
    expect(metrics.tag).not.toBeNull();
    if (metrics.tag) {
      expect(metrics.tag.scrollWidth).toBeLessThanOrEqual(
        metrics.tag.clientWidth + 1,
      );
    }
  });

  test("task card category tag stays readable with coarse touch targets", async ({
    browser,
  }) => {
    const baseURL = test.info().project.use.baseURL as string;
    const context = await browser.newContext({
      viewport: MOBILE,
      hasTouch: true,
      baseURL,
    });
    const page = await context.newPage();
    try {
      await page.goto("/#/tasks");
      await expect(page.getByText("Your Tasks")).toBeVisible();
      await dismissAchievementDialog(page);

      const metrics = await page
        .getByTitle("Edit task")
        .first()
        .evaluate((el) => {
          const card = el.closest('[role="button"]');
          const tag = card?.querySelector("span");
          const buttons = card
            ? [...card.querySelectorAll("button")].map((b) =>
                b.getBoundingClientRect(),
              )
            : [];
          const tagBox = tag?.getBoundingClientRect();
          return {
            coarse: matchMedia("(pointer: coarse)").matches,
            tagText: tag?.textContent?.trim() ?? "",
            tagScrollWidth: tag?.scrollWidth ?? 0,
            tagClientWidth: tag?.clientWidth ?? 0,
            minTarget: Math.min(
              ...buttons.map((b) => Math.min(b.width, b.height)),
            ),
            docWidth: document.documentElement.scrollWidth,
            viewportWidth: innerWidth,
            tagRight: tagBox?.right ?? 0,
            tagTop: tagBox?.top ?? 0,
            actionsLeft: buttons.length
              ? Math.min(...buttons.map((b) => b.left))
              : 0,
            actionsTop: buttons.length
              ? Math.min(...buttons.map((b) => b.top))
              : 0,
            tagBottom: tagBox?.bottom ?? 0,
          };
        });
      expect(metrics.coarse).toBe(true);
      expect(metrics.minTarget).toBeGreaterThanOrEqual(48);
      expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);
      expect(metrics.tagScrollWidth).toBeLessThanOrEqual(
        metrics.tagClientWidth + 1,
      );
      // Project tag and actions share one row on the card.
      expect(metrics.actionsTop).toBeLessThan(metrics.tagBottom + 24);
    } finally {
      await context.close();
    }
  });

  test("tablet-width touch cards keep row actions visible", async ({
    browser,
  }) => {
    const baseURL = test.info().project.use.baseURL as string;
    const context = await browser.newContext({
      viewport: { width: 900, height: 900 },
      hasTouch: true,
      baseURL,
    });
    const page = await context.newPage();
    try {
      await page.goto("/#/tasks");
      await expect(page.getByText("Your Tasks")).toBeVisible();
      await dismissAchievementDialog(page);

      const opacity = await page
        .getByTitle("Edit task")
        .first()
        .evaluate((el) => {
          const row = el.parentElement;
          return row ? getComputedStyle(row).opacity : "0";
        });
      expect(opacity).toBe("1");
    } finally {
      await context.close();
    }
  });

  test("mini player clears the nav and fits at 320px", async ({ page }) => {
    await openTimerAt320(page);
    await page.getByRole("button", { name: "START FOCUS" }).click();
    await expect(page.getByRole("button", { name: "PAUSE" })).toBeVisible();
    await dismissAchievementDialog(page);
    await page.getByTitle("Exit Focus Mode").click();
    await page.goto("/#/tasks");
    await expect(page.getByText("Your Tasks")).toBeVisible();
    await dismissAchievementDialog(page);

    const metrics = await page.evaluate(() => {
      const player = document.querySelector(".kairos-mini-player");
      const nav = document.querySelector("nav.fixed");
      if (!player || !nav) return null;
      const playerBox = player.getBoundingClientRect();
      const navBox = nav.getBoundingClientRect();
      const skip = [...player.querySelectorAll("button")].find(
        (b) => b.getAttribute("title") === "Skip Phase",
      );
      const badge = [...player.querySelectorAll("span")].find(
        (s) => (s.textContent ?? "").trim().toUpperCase() === "FOCUS",
      );
      const time = [...player.querySelectorAll("span")].find((s) =>
        /^\d+m(\s\d+s)?$/.test((s.textContent ?? "").trim()),
      );
      const badgeBox = badge?.getBoundingClientRect();
      const timeBox = time?.getBoundingClientRect();
      return {
        left: playerBox.left,
        right: playerBox.right,
        bottom: playerBox.bottom,
        navTop: navBox.top,
        viewportWidth: innerWidth,
        skipVisible: skip
          ? getComputedStyle(skip).display !== "none" &&
            skip.getBoundingClientRect().width > 0
          : false,
        badgeRight: badgeBox?.right ?? 0,
        timeLeft: timeBox?.left ?? 0,
        badgeVisible: !!badge,
        timeVisible: !!time,
      };
    });

    expect(metrics).not.toBeNull();
    if (!metrics) return;
    expect(metrics.left).toBeGreaterThanOrEqual(-0.5);
    expect(metrics.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
    expect(metrics.bottom).toBeLessThanOrEqual(metrics.navTop + 0.5);
    expect(metrics.skipVisible).toBe(true);
    // The phase badge and live time sit side by side without overlapping.
    expect(metrics.badgeVisible).toBe(true);
    expect(metrics.timeVisible).toBe(true);
    expect(metrics.timeLeft).toBeGreaterThan(metrics.badgeRight + 1);
  });

  test("calendar header controls fit within 320px", async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await page.goto("/#/calendar");
    await expect(page.getByText("Your Weekly Timeline")).toBeVisible();
    await dismissAchievementDialog(page);

    const metrics = await page.evaluate(() => {
      const heading = [...document.querySelectorAll("h1")].find((h) =>
        (h.textContent ?? "").includes("Weekly Timeline"),
      );
      const header = heading?.parentElement?.parentElement;
      if (!header) return null;
      const buttons = [...header.querySelectorAll("button")].map((b) => {
        const r = b.getBoundingClientRect();
        return {
          label: (b.getAttribute("aria-label") ?? b.textContent ?? "").trim(),
          top: r.top,
          left: r.left,
          right: r.right,
          width: r.width,
          height: r.height,
        };
      });
      return {
        viewportWidth: innerWidth,
        docWidth: document.documentElement.scrollWidth,
        contentScrollWidth: heading?.closest(".max-w-7xl")?.scrollWidth ?? 0,
        contentClientWidth: heading?.closest(".max-w-7xl")?.clientWidth ?? 0,
        buttons,
      };
    });

    expect(metrics).not.toBeNull();
    if (!metrics) return;
    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);
    expect(metrics.contentScrollWidth).toBeLessThanOrEqual(
      metrics.contentClientWidth + 1,
    );
    expect(metrics.buttons.length).toBeGreaterThanOrEqual(4);
    for (const button of metrics.buttons) {
      expect(button.left).toBeGreaterThanOrEqual(-0.5);
      expect(button.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
      expect(button.width).toBeGreaterThanOrEqual(32);
      expect(button.height).toBeGreaterThanOrEqual(32);
    }
    const addTime = metrics.buttons.find((b) => /add time/i.test(b.label));
    expect(addTime).toBeDefined();
    expect(addTime?.height).toBeLessThanOrEqual(44.5);
    expect(addTime?.width).toBeLessThanOrEqual(44.5);
    // The week navigation stays on one compact row alongside the icon button.
    const prev = metrics.buttons.find((b) => b.label === "Previous week");
    const next = metrics.buttons.find((b) => b.label === "Next week");
    const today = metrics.buttons.find((b) => /^today$/i.test(b.label));
    expect(prev).toBeDefined();
    expect(next).toBeDefined();
    expect(today).toBeDefined();
    if (prev && next && today && addTime) {
      // The icon-only Add Time pill shares one row with the week navigation.
      expect(prev.left).toBeGreaterThanOrEqual(addTime.right - 0.5);
      expect(prev.left).toBeGreaterThanOrEqual(-0.5);
      expect(Math.abs(prev.top - next.top)).toBeLessThanOrEqual(6);
      expect(today.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
      expect(today.right).toBeGreaterThan(next.right);
    }
  });

  test("tasks controls fit within 320px", async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await page.goto("/#/tasks");
    await expect(page.getByText("Your Tasks")).toBeVisible();
    await dismissAchievementDialog(page);

    const metrics = await page.evaluate(() => {
      const search = document.querySelector(
        'input[placeholder="Search tasks..."]',
      );
      const row = search?.closest("div.flex.flex-col");
      const buttons = [...(row?.querySelectorAll("button") ?? [])].map((b) => {
        const r = b.getBoundingClientRect();
        return {
          label: (b.getAttribute("aria-label") ?? b.textContent ?? "").trim(),
          top: r.top,
          left: r.left,
          right: r.right,
          width: r.width,
          height: r.height,
        };
      });
      return {
        viewportWidth: innerWidth,
        docWidth: document.documentElement.scrollWidth,
        buttons,
      };
    });

    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);
    const list = metrics.buttons.find((b) => b.label === "List view");
    const grid = metrics.buttons.find((b) => b.label === "Grid view");
    const add = metrics.buttons.find((b) => /add task/i.test(b.label));
    expect(list).toBeDefined();
    expect(grid).toBeDefined();
    expect(add).toBeDefined();
    for (const button of metrics.buttons) {
      expect(button.left).toBeGreaterThanOrEqual(-0.5);
      expect(button.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.width).toBeGreaterThanOrEqual(44);
    }
    if (list && add) {
      expect(Math.abs(list.top - add.top)).toBeLessThanOrEqual(1);
    }
  });

  test("typography stays within four sizes, two weights, and legible minimums", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of [
      "/",
      "/tasks",
      "/calendar",
      "/analytics",
      "/journal",
      "/settings",
    ]) {
      await page.goto(`/#${route}`);
      await page.waitForTimeout(700);
      await dismissAchievementDialog(page);
      const metrics = await page.evaluate(() => {
        const visible = (el: Element) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.visibility !== "hidden" &&
            style.display !== "none" &&
            !el.closest(".sr-only")
          );
        };
        const hasDirectText = (el: Element) =>
          [...el.childNodes].some(
            (node) =>
              node.nodeType === Node.TEXT_NODE &&
              (node.textContent ?? "").trim().length > 0,
          );
        const texts = [
          ...document.querySelectorAll(
            "h1,h2,h3,h4,p,span,button,a,label,input",
          ),
        ].filter((el) => {
          // Only inputs carry a usable `value`; a button's `value` is "" and
          // would shadow direct text like the calendar's "Today" button.
          const text =
            el.tagName === "INPUT"
              ? (el as HTMLInputElement).value
              : el.textContent;
          return (
            visible(el) &&
            (hasDirectText(el) || el.tagName === "INPUT") &&
            (text?.trim().length ?? 0) > 0
          );
        });
        const sizes = [
          ...new Set(texts.map((el) => getComputedStyle(el).fontSize)),
        ];
        const weights = [
          ...new Set(texts.map((el) => getComputedStyle(el).fontWeight)),
        ];
        const paragraphs = [...document.querySelectorAll("p")].filter(
          (el) =>
            visible(el) &&
            (el.textContent ?? "").trim().length > 40 &&
            getComputedStyle(el).textTransform !== "uppercase",
        );
        return {
          sizes,
          weights,
          minSize: Math.min(
            ...texts.map((el) => parseFloat(getComputedStyle(el).fontSize)),
          ),
          minParagraph: Math.min(
            ...paragraphs.map((el) =>
              parseFloat(getComputedStyle(el).fontSize),
            ),
          ),
        };
      });
      expect(metrics.sizes.length, `${route} sizes`).toBeLessThanOrEqual(4);
      expect(metrics.weights.length, `${route} weights`).toBeLessThanOrEqual(2);
      expect(metrics.minSize, `${route} min text`).toBeGreaterThanOrEqual(11);
      expect(
        metrics.minParagraph,
        `${route} min paragraph`,
      ).toBeGreaterThanOrEqual(14);
    }
  });

  test("primary timer action stays in the thumb zone on tall phones", async ({
    page,
  }) => {
    for (const viewport of [
      { width: 375, height: 667 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/#/");
      await page.waitForSelector("text=START FOCUS");
      await dismissAchievementDialog(page);
      const metrics = await page.evaluate(() => {
        const start = [...document.querySelectorAll("#root button")].find((b) =>
          (b.textContent ?? "").includes("START FOCUS"),
        );
        const nav = document.querySelector("nav.fixed");
        if (!start || !nav) return null;
        const box = start.getBoundingClientRect();
        const navBox = nav.getBoundingClientRect();
        return {
          ratio: box.top / innerHeight,
          left: box.left,
          right: box.right,
          bottom: box.bottom,
          navTop: navBox.top,
          viewportWidth: innerWidth,
        };
      });
      expect(metrics).not.toBeNull();
      if (!metrics) continue;
      expect(metrics.ratio).toBeGreaterThanOrEqual(2 / 3);
      expect(metrics.left).toBeGreaterThanOrEqual(-0.5);
      expect(metrics.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
      expect(metrics.bottom).toBeLessThanOrEqual(metrics.navTop + 0.5);
    }
  });

  test("skip link reaches main content and reduced motion is honored", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#/tasks");
    await expect(page.getByText("Your Tasks")).toBeVisible();
    await dismissAchievementDialog(page);

    const skip = page.locator(".kairos-skip-link");
    await expect(skip).toHaveCount(1);
    await skip.focus();
    const top = await skip.evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(0);
    await skip.click();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(
      "main-content",
    );

    await page.emulateMedia({ reducedMotion: "reduce" });
    const duration = await page
      .locator(".kairos-mobile-nav-tab")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(parseFloat(duration)).toBeLessThan(0.01);
  });

  test("Journal remains reachable from the mobile Settings header", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#/settings");
    await expect(page.getByText("App Settings")).toBeVisible();
    await dismissAchievementDialog(page);
    await page.getByRole("button", { name: "Journal" }).click();
    await expect(page).toHaveURL(/#\/journal$/);
    await expect(
      page.getByRole("heading", { name: "Journal" }).first(),
    ).toBeVisible();
  });

  test("analytics Today cards use a two-column layout on phones", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 711 });
    await page.goto("/#/analytics");
    await expect(page.getByText("Your Focus Insights")).toBeVisible();
    await dismissAchievementDialog(page);
    const metrics = await page.evaluate(() => {
      const heading = [...document.querySelectorAll("h2")].find(
        (h) => (h.textContent ?? "").trim() === "Today",
      );
      const grid = heading?.nextElementSibling;
      if (!grid) return null;
      const cards = [...grid.children].map((card) => {
        const r = card.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width };
      });
      return {
        display: getComputedStyle(grid).display,
        columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
        cards,
        viewportWidth: innerWidth,
        docWidth: document.documentElement.scrollWidth,
      };
    });
    expect(metrics).not.toBeNull();
    if (!metrics) return;
    expect(metrics.display).toBe("grid");
    expect(metrics.columns).toBe(2);
    expect(metrics.cards.length).toBe(3);
    // First two cards sit side by side.
    expect(metrics.cards[0].top).toBeCloseTo(metrics.cards[1].top, 0);
    expect(metrics.cards[1].left).toBeGreaterThan(metrics.cards[0].left);
    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);
  });

  test("grid view switches task cards to a two-column layout", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 711 });
    await page.goto("/#/tasks");
    await expect(page.getByText("Your Tasks")).toBeVisible();
    await dismissAchievementDialog(page);

    const gridButton = page.getByRole("button", { name: "Grid view" });
    await gridButton.click();
    await expect(gridButton).toHaveAttribute("aria-pressed", "true");

    const metrics = await page.evaluate(() => {
      const grid = document.querySelector(".kairos-task-grid");
      if (!grid) return null;
      const cards = [...grid.children].map((card) => {
        const r = card.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right };
      });
      return {
        display: getComputedStyle(grid).display,
        columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
        cards,
        viewportWidth: innerWidth,
        docWidth: document.documentElement.scrollWidth,
      };
    });
    expect(metrics).not.toBeNull();
    if (!metrics) return;
    expect(metrics.display).toBe("grid");
    expect(metrics.columns).toBe(2);
    expect(metrics.cards.length).toBeGreaterThanOrEqual(2);
    expect(metrics.cards[0].top).toBeCloseTo(metrics.cards[1].top, 0);
    expect(metrics.cards[1].left).toBeGreaterThan(metrics.cards[0].left);
    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);

    // Grid tiles expose the full action set through a corner action menu.
    await page
      .locator(".kairos-task-grid button[title='Task actions']")
      .first()
      .click();
    await expect(
      page.getByRole("button", { name: "Edit task" }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Delete task/i }).first(),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "List view" }).click();
    await expect(page.locator(".kairos-task-grid")).toHaveCount(0);
  });

  test("calendar day pills fit their columns and the grid flows at full height", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 711 });
    await page.goto("/#/calendar");
    await expect(page.getByText("Your Weekly Timeline")).toBeVisible();
    await dismissAchievementDialog(page);

    const metrics = await page.evaluate(() => {
      const pills = [
        ...document.querySelectorAll("button.kairos-calendar-day"),
      ].map((b) => {
        const r = b.getBoundingClientRect();
        return {
          left: r.left,
          right: r.right,
          width: r.width,
          height: r.height,
        };
      });
      const heading = [...document.querySelectorAll("h1")].find((h) =>
        (h.textContent ?? "").includes("Weekly Timeline"),
      );
      const pageRoot = heading?.closest(".max-w-7xl");
      const wrapper = pageRoot
        ? [...pageRoot.children].find((el) =>
            String(el.className).includes("md:flex-1"),
          )
        : null;
      const gridBody = [...document.querySelectorAll("div")].find(
        (el) =>
          String(el.className).includes("pt-8") &&
          el.querySelector('button[aria-label="Create time block"]'),
      );
      return {
        pills,
        wrapperOverflow: wrapper ? getComputedStyle(wrapper).overflowY : null,
        gridHeight: gridBody
          ? Math.round(gridBody.getBoundingClientRect().height)
          : 0,
        viewportWidth: innerWidth,
        docWidth: document.documentElement.scrollWidth,
      };
    });

    expect(metrics.pills).toHaveLength(7);
    for (let index = 0; index < metrics.pills.length; index += 1) {
      const pill = metrics.pills[index];
      expect(pill.left).toBeGreaterThanOrEqual(-0.5);
      expect(pill.right).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
      expect(pill.height).toBeGreaterThanOrEqual(44);
      if (index > 0) {
        expect(pill.left).toBeGreaterThanOrEqual(
          metrics.pills[index - 1].right - 0.5,
        );
      }
    }
    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.viewportWidth);
    expect(metrics.wrapperOverflow).toBe("visible");
    expect(metrics.gridHeight).toBeGreaterThan(400);
  });
});
