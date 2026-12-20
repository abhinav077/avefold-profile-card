import { test, expect } from "./fixtures";

test.describe("projects side of the card", () => {
  test("See projects flips the card and moves focus to the projects heading", async ({ page, github }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "See projects" }).click();
    await expect(page.locator("#profileCard")).toHaveAttribute("data-side", "back");
    await expect(page.getByRole("heading", { name: "Projects" })).toBeFocused();
    await expect(page.getByRole("link", { name: "pairrun on GitHub" })).toHaveAttribute("href", "https://github.com/abhinav077/pairrun");
  });

  test("the hidden side can't be reached with the keyboard", async ({ page, github }) => {
    await page.goto("/");
    await expect(page.locator("#cardBack")).toHaveJSProperty("inert", true);
    await page.getByRole("button", { name: "See projects" }).click();
    await expect(page.locator("#cardFront")).toHaveJSProperty("inert", true);
    await expect(page.locator("#cardBack")).toHaveJSProperty("inert", false);
    // Tabbing from the projects heading never lands on anything on the hidden front side.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const onFront = await page.evaluate(() => !!document.activeElement?.closest("#cardFront"));
      expect(onFront).toBe(false);
    }
  });

  test("Back to profile and Escape both return to the front", async ({ page, github }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "See projects" }).click();
    await page.getByRole("button", { name: "Back to profile" }).click();
    await expect(page.locator("#profileCard")).toHaveAttribute("data-side", "front");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();

    await page.getByRole("button", { name: "See projects" }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator("#profileCard")).toHaveAttribute("data-side", "front");
  });
});
