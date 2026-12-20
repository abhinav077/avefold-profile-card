import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";

test.describe("content and layout", () => {
  test("shows name, role and three skills", async ({ page, github }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Abhinav Sirohi" })).toBeVisible();
    await expect(page.locator(".role")).toHaveText("Software Developer");
    const skills = page.locator(".skill-name");
    await expect(skills).toHaveCount(3);
    await expect(skills).toHaveText(["TypeScript", "React & Next.js", "Node.js & PostgreSQL"]);
  });

  for (const width of [320, 375, 768, 1024, 1440]) {
    test(`no horizontal scrolling at ${width}px`, async ({ page, github }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await expect(page.locator(".stats")).toBeAttached();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("two columns on wide screens, one column on phones", async ({ page, github }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const card = await page.locator(".card").boundingBox();
    const panel = await page.locator(".gh").boundingBox();
    expect(panel!.x).toBeGreaterThan(card!.x + card!.width);

    await page.setViewportSize({ width: 375, height: 800 });
    const card2 = await page.locator(".card").boundingBox();
    const panel2 = await page.locator(".gh").boundingBox();
    expect(panel2!.y).toBeGreaterThan(card2!.y + card2!.height);
  });

  test("interactive controls are at least 44px tall on phones", async ({ page, github }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/");
    const heights = await page.locator(".card .button, .topbar .button").evaluateAll((els) =>
      // Layout height, so an entrance animation's scale doesn't count.
      els.map((el) => (el as HTMLElement).offsetHeight),
    );
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`no accessibility violations in ${scheme} mode`, async ({ page, github }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.locator(".stats")).toBeAttached();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    });
  }

  test("skip link moves focus to the main content", async ({ page, github }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });
});

test.describe("scroll reveals", () => {
  test("tiles skipped by a fast jump are still revealed", async ({ page, github }) => {
    await page.setViewportSize({ width: 844, height: 340 }); // a phone on its side: short screen
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    await expect(page.locator("#ghBody .tile").first()).toBeAttached();
    // One jump to the very bottom, like a fling or a scroll-to-end: the tiles never touch the screen.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator("#ghBody .tile:not(.is-in)")).toHaveCount(0);
    await expect(page.locator("#ghBody .tile-heatmap .hm-grid")).not.toHaveClass(/is-waiting/);
  });
});
