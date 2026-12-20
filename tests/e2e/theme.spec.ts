import { test, expect } from "./fixtures";

test.describe("light/dark mode", () => {
  test("follows a dark system theme on first visit", async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: "Dark mode" })).toHaveAttribute("aria-pressed", "true");
  });

  test("follows a light system theme on first visit", async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByRole("button", { name: "Dark mode" })).toHaveAttribute("aria-pressed", "false");
  });

  test("toggle switches theme, changes colours, and survives a reload", async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    const bgBefore = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    await page.getByRole("button", { name: "Dark mode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(bgBefore);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: "Dark mode" })).toHaveAttribute("aria-pressed", "true");
  });

  test("a saved choice wins over the system theme", async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript(() => localStorage.setItem("theme", "light"));
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("theme is applied before the main script runs (no flash)", async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    // Block the main module: the theme must already be set by the blocking script in <head>.
    await page.route("**/js/main.js", (route) => route.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("ignores a corrupted saved value", async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => localStorage.setItem("theme", "purple"));
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("toggle works from the keyboard", async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await page.getByRole("button", { name: "Dark mode" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.keyboard.press("Space");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });
});

test.describe("theme switch animation", () => {
  test("the turned-away side of the card is fully hidden, so snapshots can't show it mirrored", async ({ page, github }) => {
    await page.goto("/");
    await expect(page.locator("#cardBack")).toHaveCSS("visibility", "hidden");
    await page.locator(".face-front [data-flip]").click();
    await expect(page.locator("#cardBack")).toHaveCSS("visibility", "visible");
    await expect(page.locator("#cardFront")).toHaveCSS("visibility", "hidden");
  });

  test("phones and Safari fade the colours instead of snapshotting the page", async ({ page, github, isMobile, browserName }) => {
    test.skip(!isMobile && browserName !== "webkit", "desktop Chromium and Firefox use the circle reveal");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    await page.evaluate(() => {
      (window as any).__vt = 0;
      const start = (document as any).startViewTransition?.bind(document);
      if (start) (document as any).startViewTransition = (cb: () => void) => ((window as any).__vt++, start(cb));
    });
    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.locator("#themeToggle").click();
    await expect(page.locator("html")).toHaveClass(/theme-fading/);
    await expect(page.locator("html")).not.toHaveClass(/theme-fading/);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).not.toBe(before);
    expect(await page.evaluate(() => (window as any).__vt)).toBe(0);
  });

  test("desktop Chromium reveals the new theme with a view transition", async ({ page, github, isMobile, browserName }) => {
    test.skip(isMobile || browserName !== "chromium", "circle reveal is for desktop Chromium");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    await page.evaluate(() => {
      (window as any).__vt = 0;
      const start = (document as any).startViewTransition.bind(document);
      (document as any).startViewTransition = (cb: () => void) => ((window as any).__vt++, start(cb));
    });
    await page.locator("#themeToggle").click();
    expect(await page.evaluate(() => (window as any).__vt)).toBe(1);
    await expect(page.locator("html")).not.toHaveClass(/theme-switching/);
  });
});
