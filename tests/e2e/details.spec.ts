import { test, expect } from "./fixtures";

test.describe("card details", () => {
  test("header clock shows the time in India", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "the clock is hidden on small screens");
    await page.goto("/");
    await expect(page.locator("#clock")).toHaveText(/^\d{1,2}:\d{2} (AM|PM) IST$/);
    await expect(page.locator("#clock")).toHaveAttribute("datetime", /\+05:30$/);
  });

  test("the card tilts toward the mouse and settles when it leaves", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "tilt only runs with a mouse");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const tilt = page.locator(".card-tilt");
    const box = (await tilt.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
    await expect.poll(() => tilt.evaluate((el) => el.style.getPropertyValue("--ry"))).not.toBe("");
    const ry = parseFloat(await tilt.evaluate((el) => el.style.getPropertyValue("--ry")));
    expect(ry).toBeGreaterThan(0);
    expect(Math.abs(ry)).toBeLessThanOrEqual(3);
    await page.mouse.move(5, 5);
    await expect.poll(() => tilt.evaluate((el) => el.style.getPropertyValue("--ry"))).toBe("0deg");
  });

  test("the card stays still when reduced motion is requested", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "tilt only runs with a mouse");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const tilt = page.locator(".card-tilt");
    const box = (await tilt.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
    await page.waitForTimeout(200);
    expect(await tilt.evaluate((el) => el.style.getPropertyValue("--ry"))).toBe("");
  });

  test("scratching the card reveals the email", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "drawn with a mouse here; touch uses the same pointer events");
    await page.goto("/");
    const scratch = page.locator("#scratch");
    await scratch.scrollIntoViewIfNeeded();
    const box = (await page.locator(".scratch-canvas").boundingBox())!;
    for (let row = 0; row < 4; row++) {
      const y = box.y + 20 + row * 42;
      await page.mouse.move(box.x + 8, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 8, y, { steps: 16 });
      await page.mouse.up();
    }
    await expect(scratch).toHaveClass(/is-revealed/);
  });

  test("keyboard users can reveal the email with the Reveal button", async ({ page, github }) => {
    await page.goto("/");
    await page.locator(".scratch-reveal").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#scratch")).toHaveClass(/is-revealed/);
    await expect(page.locator(".scratch-email")).toHaveAttribute("href", "mailto:abhinavsirohi077@gmail.com");
  });

  test("Copy email in the contact tile copies the address", async ({ page, github, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    await page.locator(".scratch-reveal").click();
    await page.locator("[data-copy-email]").click();
    await expect(page.locator("#toastText")).toHaveText("Email copied");
  });

  test("social links have accessible names and open the right profiles", async ({ page, github }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "GitHub", exact: true })).toHaveAttribute("href", "https://github.com/abhinav077");
    await expect(page.getByRole("link", { name: "LinkedIn", exact: true })).toHaveAttribute("href", /linkedin\.com\/in\/abhinav-sirohi/);
    await expect(page.getByRole("link", { name: "LeetCode", exact: true })).toHaveAttribute("href", /leetcode\.com/);
    await expect(page.getByRole("link", { name: "Email", exact: true })).toHaveAttribute("href", "mailto:abhinavsirohi077@gmail.com");
  });
});
